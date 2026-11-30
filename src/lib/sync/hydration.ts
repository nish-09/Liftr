import { createClient } from "@/lib/supabase/client";
import { usePlanStore } from "@/stores/usePlanStore";
import { useWorkoutStore, computeSessionElapsedMs } from "@/stores/useWorkoutStore";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { useBodyStore } from "@/stores/useBodyStore";
import { useExerciseStore } from "@/stores/useExerciseStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { useWaterStore } from "@/stores/useWaterStore";
import { useActivityStore } from "@/stores/useActivityStore";
import { useRoutineStore } from "@/stores/useRoutineStore";
import { DEFAULT_SYSTEM_EXERCISES } from "@/lib/constants/defaultExercises";
import { DEFAULT_VERIFIED_FOODS } from "@/lib/constants/defaultFoods";
import {
  DEFAULT_SYSTEM_PREP_EXERCISES,
  DEFAULT_SYSTEM_ROUTINES,
  SYSTEM_ROUTINE_IDS,
} from "@/lib/constants/defaultRoutines";
import { getLocalDateString, shiftLocalDate } from "@/lib/nutrition/dates";
import { flushOfflineSyncQueue, syncWorkoutSessionToSupabase } from "@/lib/sync/supabaseSync";
import {
  clearActiveWorkoutOffline,
  loadActiveWorkoutOffline,
  saveActiveWorkoutOffline,
} from "@/lib/offline/db";
import { resolveActiveWorkoutRecovery } from "@/lib/sync/workoutRecovery";
import { isValidUuid } from "@/lib/validation/schemas";
import {
  WorkoutPlanItem,
  WorkoutSessionItem,
  WeightLogItem,
  BodyMeasurementItem,
  UserBodyProfile,
  UserPreferences,
  PersonalRecordItem,
  Exercise,
  SessionExerciseItem,
  SetLogItem,
  PlanDayItem,
  PlanExerciseItem,
  FoodItem,
  FoodCategory,
  ServingUnit,
  MealLog,
  MealLogItem,
  MealType,
  NutritionTargets,
  NutritionGoalType,
  ActivityLevel,
  SavedMeal,
  SavedMealItem,
  WaterLogItem,
  DailyStepLog,
  StepSource,
  ActivityLogItem,
  ActivityType,
  PrepExerciseItem,
  WorkoutRoutine,
  WorkoutRoutineExercise,
  WorkoutSessionSection,
  WorkoutSectionExercise,
  WorkoutSectionSetLog,
  WorkoutStage,
} from "@/types";

export type HydrationErrorType = "network" | "auth" | "timeout" | "unknown";

export interface HydrationResult {
  success: boolean;
  errorType?: HydrationErrorType;
  error?: string;
}

const HYDRATION_TTL_MS = 60_000;
const HYDRATION_TIMEOUT_MS = 12_000;
const INITIAL_SESSION_LIMIT = 30;
const WEIGHT_LOG_INITIAL_LIMIT = 90;
const MEASUREMENT_INITIAL_LIMIT = 60;

const WORKOUT_SESSION_SELECT = `
  id,
  name,
  plan_id,
  plan_day_id,
  phase_id,
  started_at,
  completed_at,
  duration_seconds,
  is_paused,
  accumulated_elapsed_ms,
  current_segment_started_at,
  paused_at,
  status,
  current_stage,
  warmup_routine_id,
  mobility_routine_id,
  notes,
  total_volume,
  idempotency_key,
  updated_at,
  session_exercises (
    id,
    exercise_id,
    order_in_session,
    min_reps,
    max_reps,
    rest_duration,
    progression_increment,
    notes,
    is_completed,
    superset_group,
    set_logs (
      id,
      set_number,
      set_type,
      weight,
      reps,
      is_completed,
      rpe,
      previous_weight,
      previous_reps,
      target_weight,
      target_reps,
      notes
    )
  ),
  workout_session_sections (
    id,
    session_id,
    section_type,
    routine_id,
    routine_name,
    status,
    started_at,
    completed_at,
    skipped_at,
    skip_reason,
    accumulated_elapsed_ms,
    current_segment_started_at,
    duration_seconds,
    workout_section_exercises (
      id,
      section_id,
      prep_exercise_id,
      exercise_name,
      section_type,
      warmup_category,
      body_region,
      tracking_type,
      loading_type,
      is_unilateral,
      order_index,
      is_skipped,
      is_completed,
      notes,
      workout_section_set_logs (
        id,
        section_exercise_id,
        set_number,
        side,
        weight,
        reps,
        duration_seconds,
        target_reps,
        target_duration_seconds,
        target_weight,
        is_completed,
        is_skipped,
        completed_at,
        timer_started_at,
        accumulated_duration_ms,
        is_timer_running
      )
    )
  )
`;

const inFlightHydrationByUser = new Map<string, Promise<HydrationResult>>();
const lastHydratedAtByUser = new Map<string, number>();
const hasMoreHistoryByUser = new Map<string, boolean>();
const inFlightHistoryLoadByUser = new Map<string, Promise<{ loadedCount: number; error?: string }>>();

class HydrationTimeoutError extends Error {
  constructor(ms: number) {
    super(`Request timed out after ${Math.round(ms / 1000)}s`);
    this.name = "HydrationTimeoutError";
  }
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new HydrationTimeoutError(ms));
    }, ms);
    Promise.resolve(promise).then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function classifyHydrationError(err: unknown): { errorType: HydrationErrorType; message: string } {
  if (err instanceof HydrationTimeoutError) {
    return {
      errorType: "timeout",
      message: "Loading your data timed out. Please check your connection and try again.",
    };
  }
  const msg = err instanceof Error ? err.message : String(err || "Unknown error");
  const lower = msg.toLowerCase();
  if (
    lower.includes("jwt") ||
    lower.includes("auth") ||
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("not authenticated") ||
    lower.includes("permission denied")
  ) {
    return {
      errorType: "auth",
      message: "Your session expired or needs verification. Please sign in again or retry.",
    };
  }
  if (
    lower.includes("fetch") ||
    lower.includes("network") ||
    lower.includes("offline") ||
    lower.includes("enotfound") ||
    lower.includes("econn")
  ) {
    return {
      errorType: "network",
      message: "Unable to reach the cloud database. Check your internet connection.",
    };
  }
  return {
    errorType: "unknown",
    message: msg || "Failed to load your workout data.",
  };
}

/**
 * Clears cached hydration freshness and pagination flags (used on logout / account switch).
 */
export function clearHydrationCache(userId?: string): void {
  if (userId) {
    lastHydratedAtByUser.delete(userId);
    hasMoreHistoryByUser.delete(userId);
    inFlightHistoryLoadByUser.delete(userId);
    return;
  }
  lastHydratedAtByUser.clear();
  hasMoreHistoryByUser.clear();
  inFlightHistoryLoadByUser.clear();
}

/**
 * Returns whether additional older workout sessions may exist beyond the initial batch.
 */
export function hasMoreWorkoutHistory(userId: string): boolean {
  return Boolean(hasMoreHistoryByUser.get(userId));
}

/**
 * Fetches all user data from Supabase PostgreSQL and hydrates the local Zustand stores.
 * Always restores offline IndexedDB workout state immediately if offline or network fails.
 * Deduplicates concurrent calls per userId and honors the 60s freshness TTL unless `force: true`.
 */
export async function hydrateAllUserData(
  userId: string,
  options?: { force?: boolean }
): Promise<HydrationResult> {
  if (!isValidUuid(userId)) {
    return { success: false, errorType: "auth", error: "Invalid authenticated user identifier" };
  }

  if (!options?.force) {
    const lastSuccessAt = lastHydratedAtByUser.get(userId);
    if (lastSuccessAt && Date.now() - lastSuccessAt < HYDRATION_TTL_MS) {
      return { success: true };
    }
  }

  const existing = inFlightHydrationByUser.get(userId);
  if (existing) return existing;

  const task = performHydration(userId).finally(() => {
    inFlightHydrationByUser.delete(userId);
  });
  inFlightHydrationByUser.set(userId, task);
  return task;
}

async function performHydration(userId: string): Promise<HydrationResult> {
  // Always inspect IndexedDB first so offline / suspended workouts restore immediately
  const offlineSaved = await loadActiveWorkoutOffline(userId);
  const currentLocalActive = useWorkoutStore.getState().activeSession;

  const preRecovery = resolveActiveWorkoutRecovery({
    authenticatedUserId: userId,
    localIndexedDbSession: offlineSaved ?? null,
    zustandSession: currentLocalActive,
    cloudActiveSession: null,
    cloudCompletedIds: new Set(),
    cloudDiscardedIds: new Set(),
  });
  if (preRecovery.session) {
    useWorkoutStore.setState({
      activeSession: preRecovery.session,
      elapsedSeconds: Math.floor(computeSessionElapsedMs(preRecovery.session) / 1000),
    });
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    useWorkoutStore.getState().setSyncStatus("offline");
    return { success: true };
  }

  try {
    // 0. Flush any pending offline queue items before fetching fresh cloud state
    await flushOfflineSyncQueue(userId);

    const supabase = createClient();
    const ninetyDaysAgoDate = shiftLocalDate(getLocalDateString(), -90);

    const [
      prefsRes,
      bodyProfileRes,
      weightLogsRes,
      measurementsRes,
      plansRes,
      sessionsRes,
      prsRes,
      customExercisesRes,
      foodsRes,
      mealLogsRes,
      nutritionTargetsRes,
      savedMealsRes,
      waterLogsRes,
      waterTargetsRes,
      stepLogsRes,
      activityLogsRes,
      prepExercisesRes,
      routinesRes,
    ] = await withTimeout(
      Promise.all([
        supabase.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
        supabase.from("user_body_profiles").select("*").eq("user_id", userId).maybeSingle(),
        supabase
          .from("weight_logs")
          .select("*")
          .eq("user_id", userId)
          .order("recorded_at", { ascending: false })
          .limit(WEIGHT_LOG_INITIAL_LIMIT),
        supabase
          .from("body_measurements")
          .select("*")
          .eq("user_id", userId)
          .order("recorded_at", { ascending: false })
          .limit(MEASUREMENT_INITIAL_LIMIT),
        supabase
          .from("workout_plans")
          .select(`
            id,
            name,
            description,
            phase_id,
            warmup_routine_id,
            mobility_routine_id,
            is_active,
            created_at,
            updated_at,
            plan_days (
              id,
              day_number,
              name,
              notes,
              warmup_routine_id,
              mobility_routine_id,
              plan_exercises (
                id,
                exercise_id,
                order_in_day,
                target_sets,
                min_reps,
                max_reps,
                default_weight,
                rest_duration,
                progression_increment,
                progression_enabled,
                notes,
                set_type,
                warmup_sets,
                drop_sets,
                superset_group
              )
            )
          `)
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("workout_sessions")
          .select(WORKOUT_SESSION_SELECT)
          .eq("user_id", userId)
          .order("started_at", { ascending: false })
          .limit(INITIAL_SESSION_LIMIT),
        supabase.from("personal_records").select("*").eq("user_id", userId),
        supabase.from("exercises").select("*").eq("user_id", userId).eq("is_system", false),
        supabase
          .from("food_items")
          .select("*")
          .or(`and(is_verified.eq.true,user_id.is.null),user_id.eq.${userId}`),
        supabase
          .from("meal_logs")
          .select(`
            id,
            user_id,
            log_date,
            meal_type,
            notes,
            created_at,
            updated_at,
            meal_log_items (
              id,
              meal_log_id,
              user_id,
              food_item_id,
              food_name_snapshot,
              brand_snapshot,
              quantity,
              serving_unit,
              calories_snapshot,
              protein_snapshot,
              carbohydrates_snapshot,
              fat_snapshot,
              fibre_snapshot,
              sugar_snapshot,
              saturated_fat_snapshot,
              sodium_snapshot,
              logged_at,
              created_at,
              updated_at
            )
          `)
          .eq("user_id", userId)
          .gte("log_date", ninetyDaysAgoDate)
          .order("log_date", { ascending: false }),
        supabase.from("nutrition_targets").select("*").eq("user_id", userId).maybeSingle(),
        supabase
          .from("saved_meals")
          .select(`
            id,
            user_id,
            name,
            description,
            default_meal_type,
            created_at,
            updated_at,
            saved_meal_items (
              id,
              saved_meal_id,
              user_id,
              food_item_id,
              food_name_snapshot,
              brand_snapshot,
              quantity,
              serving_unit,
              calories_snapshot,
              protein_snapshot,
              carbohydrates_snapshot,
              fat_snapshot,
              fibre_snapshot,
              sugar_snapshot,
              saturated_fat_snapshot,
              sodium_snapshot
            )
          `)
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("water_logs")
          .select("*")
          .eq("user_id", userId)
          .gte("log_date", ninetyDaysAgoDate)
          .order("logged_at", { ascending: false }),
        supabase.from("water_targets").select("*").eq("user_id", userId).maybeSingle(),
        supabase
          .from("daily_step_logs")
          .select("*")
          .eq("user_id", userId)
          .gte("log_date", ninetyDaysAgoDate)
          .order("log_date", { ascending: false }),
        supabase
          .from("activity_logs")
          .select("*")
          .eq("user_id", userId)
          .gte("activity_date", ninetyDaysAgoDate)
          .order("activity_date", { ascending: false }),
        supabase
          .from("prep_exercises")
          .select("*")
          .or(`is_system.eq.true,user_id.eq.${userId}`),
        supabase
          .from("workout_routines")
          .select(`
            *,
            workout_routine_exercises (*)
          `)
          .or(`is_system.eq.true,user_id.eq.${userId}`)
          .order("created_at", { ascending: false }),
      ]),
      HYDRATION_TIMEOUT_MS
    );

    const firstQueryError =
      prefsRes.error ||
      bodyProfileRes.error ||
      weightLogsRes.error ||
      measurementsRes.error ||
      plansRes.error ||
      sessionsRes.error ||
      prsRes.error ||
      customExercisesRes.error ||
      foodsRes.error ||
      mealLogsRes.error ||
      nutritionTargetsRes.error ||
      savedMealsRes.error ||
      waterLogsRes.error ||
      waterTargetsRes.error ||
      stepLogsRes.error ||
      activityLogsRes.error ||
      prepExercisesRes.error ||
      routinesRes.error;

    if (firstQueryError) {
      throw new Error(firstQueryError.message || "Supabase hydration failed");
    }

    // --- 1. HYDRATE PREFERENCES STORE ---
    if (prefsRes.data) {
      const pr = prefsRes.data as Record<string, unknown>;
      const defaultStepTarget = Number(pr.default_step_target) || 10000;
      const parsedPrefs: UserPreferences = {
        id: String(pr.id),
        userId: String(pr.user_id),
        weightUnit: (pr.weight_unit as UserPreferences["weightUnit"]) || "kg",
        dateFormat: String(pr.date_format || "YYYY-MM-DD"),
        timeZone: String(pr.time_zone || "UTC"),
        defaultRestDuration: Number(pr.default_rest_duration) || 90,
        defaultRepRangeMin: Number(pr.default_rep_range_min) || 8,
        defaultRepRangeMax: Number(pr.default_rep_range_max) || 12,
        defaultProgressionIncrement: Number(pr.default_progression_increment) || 2.5,
        progressionSuggestionsEnabled: Boolean(pr.progression_suggestions_enabled ?? true),
        timerSoundEnabled: Boolean(pr.timer_sound_enabled ?? true),
        timerVibrateEnabled: Boolean(pr.timer_vibrate_enabled ?? true),
        browserNotificationsEnabled: Boolean(pr.browser_notifications_enabled ?? false),
        keepScreenAwake: Boolean(pr.keep_screen_awake ?? false),
        defaultStepTarget,
      };
      usePreferencesStore.getState().setPreferences(parsedPrefs);
      useActivityStore.setState((state) => ({ ...state, defaultStepTarget }));
    }

    // --- 2. HYDRATE BODY STORE ---
    if (bodyProfileRes.data) {
      const bp = bodyProfileRes.data as Record<string, unknown>;
      const parsedBodyProfile: UserBodyProfile = {
        id: String(bp.id || `bp-${userId}`),
        userId: String(bp.user_id),
        height: bp.height ? Number(bp.height) : null,
        heightUnit: (bp.height_unit as UserBodyProfile["heightUnit"]) || "cm",
        startingWeight: bp.starting_weight ? Number(bp.starting_weight) : null,
        targetWeight: bp.target_weight ? Number(bp.target_weight) : null,
        targetDate: (bp.target_date as string) || null,
        goalType: (bp.goal_type as UserBodyProfile["goalType"]) || "maintenance",
      };
      useBodyStore.setState((state) => ({ ...state, userBodyProfile: parsedBodyProfile }));
    }

    if (weightLogsRes.data) {
      const parsedLogs: WeightLogItem[] = weightLogsRes.data.map((w: Record<string, unknown>) => ({
        id: String(w.id),
        userId: String(w.user_id),
        weight: Number(w.weight),
        unit: (w.unit as WeightLogItem["unit"]) || "kg",
        recordedAt: String(w.recorded_at),
        notes: (w.notes as string) || null,
      }));
      useBodyStore.setState((state) => ({ ...state, weightLogs: parsedLogs }));
    }

    if (measurementsRes.data) {
      const parsedM: BodyMeasurementItem[] = measurementsRes.data.map((m: Record<string, unknown>) => ({
        id: String(m.id),
        userId: String(m.user_id),
        measurementType: m.measurement_type as BodyMeasurementItem["measurementType"],
        customName: (m.custom_name as string) || null,
        value: Number(m.value),
        unit: (m.unit as BodyMeasurementItem["unit"]) || "cm",
        recordedAt: String(m.recorded_at),
        notes: (m.notes as string) || null,
      }));
      useBodyStore.setState((state) => ({ ...state, bodyMeasurements: parsedM }));
    }

    // --- 3. HYDRATE EXERCISES STORE ---
    if (customExercisesRes.data) {
      const custom: Exercise[] = customExercisesRes.data.map((ex: Record<string, unknown>) => ({
        id: String(ex.id),
        userId: String(ex.user_id),
        name: String(ex.name),
        primaryMuscleGroup: ex.primary_muscle_group as Exercise["primaryMuscleGroup"],
        targetMusclePart: (ex.target_muscle_part as string) || null,
        secondaryMuscleGroups: (ex.secondary_muscle_groups as string[]) || [],
        equipment: ex.equipment as Exercise["equipment"],
        loadingType: (ex.loading_type as Exercise["loadingType"]) || null,
        weightUnit: (ex.weight_unit as Exercise["weightUnit"]) || "kg",
        defaultRestDuration:
          ex.default_rest_duration !== null && ex.default_rest_duration !== undefined
            ? Number(ex.default_rest_duration)
            : null,
        progressionIncrement:
          ex.progression_increment !== null && ex.progression_increment !== undefined
            ? Number(ex.progression_increment)
            : null,
        defaultMinReps:
          ex.default_min_reps !== null && ex.default_min_reps !== undefined
            ? Number(ex.default_min_reps)
            : null,
        defaultMaxReps:
          ex.default_max_reps !== null && ex.default_max_reps !== undefined
            ? Number(ex.default_max_reps)
            : null,
        description: (ex.description as string) || null,
        isSystem: false,
        isFavorite: Boolean(ex.is_favorite),
        isArchived: Boolean(ex.is_archived),
        createdAt: (ex.created_at as string) || undefined,
        updatedAt: (ex.updated_at as string) || undefined,
      }));

      const systemIds = new Set(DEFAULT_SYSTEM_EXERCISES.map((s) => s.id));
      const filteredCustom = custom.filter((c) => !systemIds.has(c.id));
      useExerciseStore.setState((state) => ({
        ...state,
        exercises: [...DEFAULT_SYSTEM_EXERCISES, ...filteredCustom],
      }));
    }

    // --- 4. HYDRATE WORKOUT PLANS STORE ---
    if (plansRes.data) {
      const parsedPlans: WorkoutPlanItem[] = plansRes.data.map((p: Record<string, unknown>) => {
        const rawDays = (p.plan_days as Record<string, unknown>[]) || [];
        const days: PlanDayItem[] = rawDays
          .sort((a, b) => Number(a.day_number) - Number(b.day_number))
          .map((d) => {
            const rawPEs = (d.plan_exercises as Record<string, unknown>[]) || [];
            const exercisesList: PlanExerciseItem[] = rawPEs
              .sort((a, b) => Number(a.order_in_day) - Number(b.order_in_day))
              .map((pe) => ({
                id: String(pe.id),
                planDayId: String(d.id),
                exerciseId: String(pe.exercise_id),
                orderInDay: Number(pe.order_in_day),
                targetSets: Number(pe.target_sets) || 3,
                minReps: Number(pe.min_reps) || 8,
                maxReps: Number(pe.max_reps) || 12,
                defaultWeight: Number(pe.default_weight) || 0,
                restDuration: Number(pe.rest_duration) || 90,
                progressionIncrement: Number(pe.progression_increment) || 2.5,
                progressionEnabled: pe.progression_enabled !== false,
                notes: (pe.notes as string) || null,
                setType: (pe.set_type as PlanExerciseItem["setType"]) || "normal",
                warmupSets: Number(pe.warmup_sets) || 0,
                dropSets: Number(pe.drop_sets) || 0,
                supersetGroup: (pe.superset_group as string) || null,
              }));

            return {
              id: String(d.id),
              planId: String(p.id),
              dayNumber: Number(d.day_number),
              name: String(d.name),
              notes: (d.notes as string) || null,
              warmupRoutineId: (d.warmup_routine_id as string) || null,
              mobilityRoutineId: (d.mobility_routine_id as string) || null,
              exercises: exercisesList,
            };
          });

        return {
          id: String(p.id),
          userId,
          name: String(p.name),
          description: (p.description as string) || "",
          phaseId: (p.phase_id as string) || null,
          warmupRoutineId: (p.warmup_routine_id as string) || null,
          mobilityRoutineId: (p.mobility_routine_id as string) || null,
          isActive: Boolean(p.is_active),
          createdAt: String(p.created_at),
          updatedAt: String(p.updated_at),
          days,
        };
      });

      usePlanStore.setState((state) => ({ ...state, plans: parsedPlans }));
    }

    // --- 5. HYDRATE WORKOUT SESSIONS (HISTORY + ACTIVE/PAUSED RECOVERY) ---
    if (sessionsRes.data) {
      const rawRows = sessionsRes.data as Record<string, unknown>[];
      hasMoreHistoryByUser.set(userId, rawRows.length >= INITIAL_SESSION_LIMIT);
      const parsedSessions: WorkoutSessionItem[] = rawRows.map((s) =>
        parseWorkoutSessionRow(s, userId)
      );

      const completedHistory = parsedSessions.filter((s) => s.status === "completed");
      const cloudCompletedIds = new Set(completedHistory.map((s) => s.id));
      const cloudDiscardedIds = new Set(
        parsedSessions.filter((s) => s.status === "discarded").map((s) => s.id)
      );
      useHistoryStore.setState((state) => ({ ...state, sessions: completedHistory }));

      // Reconcile local IndexedDB + Zustand + Supabase Cloud active workout deterministically
      const latestOffline = await loadActiveWorkoutOffline(userId);
      const latestZustand = useWorkoutStore.getState().activeSession;
      const cloudActive =
        parsedSessions.find((s) => s.status === "active" || s.status === "paused") || null;

      const decision = resolveActiveWorkoutRecovery({
        authenticatedUserId: userId,
        localIndexedDbSession: latestOffline ?? null,
        zustandSession: latestZustand,
        cloudActiveSession: cloudActive,
        cloudCompletedIds,
        cloudDiscardedIds,
      });

      if (decision.shouldClearLocal) {
        useWorkoutStore.setState({ activeSession: null, elapsedSeconds: 0 });
        void clearActiveWorkoutOffline(userId);
      } else if (decision.session) {
        useWorkoutStore.setState({
          activeSession: decision.session,
          elapsedSeconds: Math.floor(computeSessionElapsedMs(decision.session) / 1000),
          syncStatus: decision.shouldSyncToCloud ? "pending" : "synced",
        });
        void saveActiveWorkoutOffline(decision.session);
        if (decision.shouldSyncToCloud) {
          void syncWorkoutSessionToSupabase(decision.session);
        }
      }
    }

    // --- 6. HYDRATE PERSONAL RECORDS STORE ---
    if (prsRes.data) {
      const parsedPRs: PersonalRecordItem[] = prsRes.data.map((pr: Record<string, unknown>) => ({
        id: String(pr.id),
        userId,
        exerciseId: String(pr.exercise_id),
        prType: pr.pr_type as PersonalRecordItem["prType"],
        value: Number(pr.value),
        weight: Number(pr.weight),
        reps: Number(pr.reps),
        achievedAt: String(pr.achieved_at),
      }));
      useHistoryStore.setState((state) => ({ ...state, personalRecords: parsedPRs }));
    }

    // --- 7. HYDRATE NUTRITION STORE ---
    const existingFavSet = new Set(useNutritionStore.getState().favoriteFoodIds);
    if (foodsRes.data) {
      const dbFoods: FoodItem[] = (foodsRes.data as Record<string, unknown>[]).map((f) => {
        const id = String(f.id);
        const isFav = existingFavSet.has(id) || Boolean(f.is_favorite);
        return {
          id,
          userId: f.user_id ? String(f.user_id) : null,
          name: String(f.name),
          brand: (f.brand as string) || null,
          category: (f.category as FoodCategory) || "Indian Food",
          aliases: (f.aliases as string[]) || [],
          servingSize: Number(f.serving_size) || 1,
          servingUnit: (f.serving_unit as ServingUnit) || "serving",
          gramsPerServing:
            f.grams_per_serving !== null && f.grams_per_serving !== undefined
              ? Number(f.grams_per_serving)
              : null,
          unitWeightsGrams: (f.unit_weights_grams as Record<string, number>) || {},
          unitVolumesMl: (f.unit_volumes_ml as Record<string, number>) || {},
          calories: Number(f.calories) || 0,
          protein: Number(f.protein) || 0,
          carbohydrates: Number(f.carbohydrates) || 0,
          fat: Number(f.fat) || 0,
          fibre: Number(f.fibre) || 0,
          sugar:
            f.sugar !== null && f.sugar !== undefined ? Number(f.sugar) : null,
          saturatedFat:
            f.saturated_fat !== null && f.saturated_fat !== undefined
              ? Number(f.saturated_fat)
              : null,
          sodium:
            f.sodium !== null && f.sodium !== undefined ? Number(f.sodium) : null,
          source: String(f.source || "USDA / ICMR-NIN"),
          isVerified: Boolean(f.is_verified),
          isFavorite: isFav,
          createdAt: f.created_at ? String(f.created_at) : undefined,
          updatedAt: f.updated_at ? String(f.updated_at) : undefined,
        };
      });

      const mergedById = new Map<string, FoodItem>();
      for (const defFood of DEFAULT_VERIFIED_FOODS) {
        mergedById.set(defFood.id, {
          ...defFood,
          isFavorite: existingFavSet.has(defFood.id),
        });
      }
      for (const dbFood of dbFoods) {
        mergedById.set(dbFood.id, dbFood);
      }
      useNutritionStore.setState((state) => ({
        ...state,
        foods: Array.from(mergedById.values()),
      }));
    }

    if (mealLogsRes.data) {
      const parsedMeals: MealLog[] = (mealLogsRes.data as Record<string, unknown>[])
        .map((m) => {
          const rawItems = (m.meal_log_items as Record<string, unknown>[]) || [];
          const items: MealLogItem[] = rawItems
            .sort(
              (a, b) =>
                new Date(String(a.logged_at || a.created_at || 0)).getTime() -
                new Date(String(b.logged_at || b.created_at || 0)).getTime()
            )
            .map((it) => ({
              id: String(it.id),
              mealLogId: String(m.id),
              userId: String(it.user_id || userId),
              foodItemId: it.food_item_id ? String(it.food_item_id) : null,
              foodNameSnapshot: String(it.food_name_snapshot),
              brandSnapshot: (it.brand_snapshot as string) || null,
              quantity: Number(it.quantity) || 0,
              servingUnit: (it.serving_unit as ServingUnit) || "serving",
              caloriesSnapshot: Number(it.calories_snapshot) || 0,
              proteinSnapshot: Number(it.protein_snapshot) || 0,
              carbohydratesSnapshot: Number(it.carbohydrates_snapshot) || 0,
              fatSnapshot: Number(it.fat_snapshot) || 0,
              fibreSnapshot: Number(it.fibre_snapshot) || 0,
              sugarSnapshot:
                it.sugar_snapshot !== null && it.sugar_snapshot !== undefined
                  ? Number(it.sugar_snapshot)
                  : null,
              saturatedFatSnapshot:
                it.saturated_fat_snapshot !== null &&
                it.saturated_fat_snapshot !== undefined
                  ? Number(it.saturated_fat_snapshot)
                  : null,
              sodiumSnapshot:
                it.sodium_snapshot !== null && it.sodium_snapshot !== undefined
                  ? Number(it.sodium_snapshot)
                  : null,
              loggedAt: String(it.logged_at || m.created_at),
            }));

          return {
            id: String(m.id),
            userId: String(m.user_id || userId),
            logDate: String(m.log_date),
            mealType: (m.meal_type as MealType) || "breakfast",
            notes: (m.notes as string) || null,
            items,
            createdAt: m.created_at ? String(m.created_at) : undefined,
            updatedAt: m.updated_at ? String(m.updated_at) : undefined,
          };
        })
        .filter((m) => m.items.length > 0);

      useNutritionStore.setState((state) => ({ ...state, mealLogs: parsedMeals }));
    }

    if (nutritionTargetsRes.data) {
      const nt = nutritionTargetsRes.data as Record<string, unknown>;
      const parsedTargets: NutritionTargets = {
        id: String(nt.id),
        userId: String(nt.user_id || userId),
        dailyCalories: Number(nt.daily_calories) || 2200,
        proteinTarget: Number(nt.protein_target) || 140,
        carbsTarget: Number(nt.carbs_target) || 250,
        fatTarget: Number(nt.fat_target) || 70,
        fibreTarget: Number(nt.fibre_target) || 30,
        goalType: (nt.goal_type as NutritionGoalType) || "maintenance",
        activityLevel: (nt.activity_level as ActivityLevel) || "moderate",
        isEstimated: Boolean(nt.is_estimated),
        updatedAt: nt.updated_at ? String(nt.updated_at) : undefined,
      };
      useNutritionStore.setState((state) => ({ ...state, targets: parsedTargets }));
    }

    if (savedMealsRes.data) {
      const parsedSaved: SavedMeal[] = (savedMealsRes.data as Record<string, unknown>[]).map(
        (sm) => {
          const rawItems = (sm.saved_meal_items as Record<string, unknown>[]) || [];
          const items: SavedMealItem[] = rawItems.map((it) => ({
            id: String(it.id),
            savedMealId: String(sm.id),
            userId: String(it.user_id || userId),
            foodItemId: it.food_item_id ? String(it.food_item_id) : null,
            foodNameSnapshot: String(it.food_name_snapshot),
            brandSnapshot: (it.brand_snapshot as string) || null,
            quantity: Number(it.quantity) || 0,
            servingUnit: (it.serving_unit as ServingUnit) || "serving",
            caloriesSnapshot: Number(it.calories_snapshot) || 0,
            proteinSnapshot: Number(it.protein_snapshot) || 0,
            carbohydratesSnapshot: Number(it.carbohydrates_snapshot) || 0,
            fatSnapshot: Number(it.fat_snapshot) || 0,
            fibreSnapshot: Number(it.fibre_snapshot) || 0,
            sugarSnapshot:
              it.sugar_snapshot !== null && it.sugar_snapshot !== undefined
                ? Number(it.sugar_snapshot)
                : null,
            saturatedFatSnapshot:
              it.saturated_fat_snapshot !== null &&
              it.saturated_fat_snapshot !== undefined
                ? Number(it.saturated_fat_snapshot)
                : null,
            sodiumSnapshot:
              it.sodium_snapshot !== null && it.sodium_snapshot !== undefined
                ? Number(it.sodium_snapshot)
                : null,
          }));
          return {
            id: String(sm.id),
            userId: String(sm.user_id || userId),
            name: String(sm.name),
            description: (sm.description as string) || null,
            defaultMealType: (sm.default_meal_type as MealType) || "breakfast",
            items,
            createdAt: sm.created_at ? String(sm.created_at) : undefined,
            updatedAt: sm.updated_at ? String(sm.updated_at) : undefined,
          };
        }
      );
      useNutritionStore.setState((state) => ({ ...state, savedMeals: parsedSaved }));
    }

    // --- 8. HYDRATE WATER STORE ---
    if (waterLogsRes.data) {
      const parsedWater: WaterLogItem[] = (waterLogsRes.data as Record<string, unknown>[]).map(
        (w) => ({
          id: String(w.id),
          userId: String(w.user_id || userId),
          logDate: String(w.log_date),
          amountMl: Number(w.amount_ml) || 0,
          loggedAt: String(w.logged_at || w.created_at),
          notes: (w.notes as string) || null,
        })
      );
      useWaterStore.setState((state) => ({ ...state, waterLogs: parsedWater }));
    }
    if (waterTargetsRes.data) {
      const wt = waterTargetsRes.data as Record<string, unknown>;
      useWaterStore.setState((state) => ({
        ...state,
        dailyTargetMl: Number(wt.daily_target_ml) || 3000,
      }));
    }

    // --- 9. HYDRATE STEPS & ACTIVITY STORE ---
    if (stepLogsRes.data) {
      const parsedSteps: DailyStepLog[] = (stepLogsRes.data as Record<string, unknown>[]).map(
        (s) => ({
          id: String(s.id),
          userId: String(s.user_id || userId),
          logDate: String(s.log_date),
          totalSteps: Number(s.total_steps) || 0,
          stepTarget: Number(s.step_target) || 10000,
          source: (s.source as StepSource) || "manual",
          updatedAt: s.updated_at ? String(s.updated_at) : undefined,
        })
      );
      useActivityStore.setState((state) => ({ ...state, stepLogs: parsedSteps }));
    }
    if (activityLogsRes.data) {
      const parsedActs: ActivityLogItem[] = (
        activityLogsRes.data as Record<string, unknown>[]
      ).map((a) => ({
        id: String(a.id),
        userId: String(a.user_id || userId),
        activityType: (a.activity_type as ActivityType) || "walking",
        activityDate: String(a.activity_date),
        startTime: (a.start_time as string) || null,
        durationMinutes: Number(a.duration_minutes) || 0,
        distanceKm:
          a.distance_km !== null && a.distance_km !== undefined
            ? Number(a.distance_km)
            : null,
        steps: a.steps !== null && a.steps !== undefined ? Number(a.steps) : null,
        includesInDailySteps: a.includes_in_daily_steps !== false,
        estimatedCaloriesBurned: Number(a.estimated_calories_burned) || 0,
        bodyWeightUsedKg:
          a.body_weight_used_kg !== null && a.body_weight_used_kg !== undefined
            ? Number(a.body_weight_used_kg)
            : null,
        calorieEstimateSource: String(a.calorie_estimate_source || "MET"),
        notes: (a.notes as string) || null,
        createdAt: a.created_at ? String(a.created_at) : undefined,
        updatedAt: a.updated_at ? String(a.updated_at) : undefined,
      }));
      useActivityStore.setState((state) => ({ ...state, activityLogs: parsedActs }));
    }

    // --- 9. HYDRATE PREP EXERCISES & WARMUP/MOBILITY ROUTINES ---
    {
      const dbPreps: PrepExerciseItem[] = ((prepExercisesRes.data || []) as Record<string, unknown>[]).map(
        (pe) => ({
          id: String(pe.id),
          userId: pe.user_id ? String(pe.user_id) : null,
          name: String(pe.name),
          sectionType: (pe.section_type as PrepExerciseItem["sectionType"]) || "warmup",
          warmupCategory: (pe.warmup_category as PrepExerciseItem["warmupCategory"]) || null,
          bodyRegion: (pe.body_region as PrepExerciseItem["bodyRegion"]) || "full_body",
          trackingType: (pe.tracking_type as PrepExerciseItem["trackingType"]) || "reps",
          loadingType: (pe.loading_type as PrepExerciseItem["loadingType"]) || "bodyweight",
          defaultDurationSeconds:
            pe.default_duration_seconds !== null && pe.default_duration_seconds !== undefined
              ? Number(pe.default_duration_seconds)
              : null,
          defaultSets: Number(pe.default_sets) || 1,
          defaultReps:
            pe.default_reps !== null && pe.default_reps !== undefined
              ? Number(pe.default_reps)
              : null,
          isUnilateral: Boolean(pe.is_unilateral),
          notes: (pe.notes as string) || null,
          isSystem: Boolean(pe.is_system),
          createdAt: pe.created_at ? String(pe.created_at) : undefined,
          updatedAt: pe.updated_at ? String(pe.updated_at) : undefined,
        })
      );
      const dbPrepIds = new Set(dbPreps.map((p) => p.id));
      const mergedPreps = [
        ...dbPreps,
        ...DEFAULT_SYSTEM_PREP_EXERCISES.filter((sys) => !dbPrepIds.has(sys.id)),
      ];

      const dbRoutines: WorkoutRoutine[] = ((routinesRes.data || []) as Record<string, unknown>[]).map(
        (r) => {
          const rawREs = (r.workout_routine_exercises as Record<string, unknown>[]) || [];
          const exercises: WorkoutRoutineExercise[] = rawREs
            .sort((a, b) => Number(a.order_index) - Number(b.order_index))
            .map((rex) => ({
              id: String(rex.id),
              routineId: String(r.id),
              prepExerciseId: rex.prep_exercise_id ? String(rex.prep_exercise_id) : null,
              exerciseName: String(rex.exercise_name),
              sectionType: (rex.section_type as WorkoutRoutineExercise["sectionType"]) || "warmup",
              warmupCategory:
                (rex.warmup_category as WorkoutRoutineExercise["warmupCategory"]) || null,
              bodyRegion: (rex.body_region as WorkoutRoutineExercise["bodyRegion"]) || "full_body",
              trackingType:
                (rex.tracking_type as WorkoutRoutineExercise["trackingType"]) || "reps",
              loadingType:
                (rex.loading_type as WorkoutRoutineExercise["loadingType"]) || "bodyweight",
              orderIndex: Number(rex.order_index) || 0,
              targetSets: Number(rex.target_sets) || 1,
              targetReps:
                rex.target_reps !== null && rex.target_reps !== undefined
                  ? Number(rex.target_reps)
                  : null,
              targetDurationSeconds:
                rex.target_duration_seconds !== null &&
                rex.target_duration_seconds !== undefined
                  ? Number(rex.target_duration_seconds)
                  : null,
              targetWeight:
                rex.target_weight !== null && rex.target_weight !== undefined
                  ? Number(rex.target_weight)
                  : null,
              isUnilateral: Boolean(rex.is_unilateral),
              notes: (rex.notes as string) || null,
            }));

          return {
            id: String(r.id),
            userId: r.user_id ? String(r.user_id) : null,
            name: String(r.name),
            routineType: (r.routine_type as WorkoutRoutine["routineType"]) || "warmup",
            description: (r.description as string) || null,
            bodyRegion: (r.body_region as WorkoutRoutine["bodyRegion"]) || "full_body",
            estimatedDurationMinutes: Number(r.estimated_duration_minutes) || 6,
            isDefault: Boolean(r.is_default),
            isSystem: Boolean(r.is_system),
            exercises,
            createdAt: r.created_at ? String(r.created_at) : undefined,
            updatedAt: r.updated_at ? String(r.updated_at) : undefined,
          };
        }
      );

      const dbRoutineIds = new Set(dbRoutines.map((r) => r.id));
      const mergedRoutines = [
        ...dbRoutines,
        ...DEFAULT_SYSTEM_ROUTINES.filter((sys) => !dbRoutineIds.has(sys.id)),
      ];

      const userWarmupDefault =
        mergedRoutines.find((r) => r.routineType === "warmup" && !r.isSystem && r.isDefault)?.id ||
        mergedRoutines.find((r) => r.routineType === "warmup" && r.isDefault)?.id ||
        SYSTEM_ROUTINE_IDS.FULL_BODY_WARMUP;

      const userMobilityDefault =
        mergedRoutines.find((r) => r.routineType === "mobility" && !r.isSystem && r.isDefault)?.id ||
        mergedRoutines.find((r) => r.routineType === "mobility" && r.isDefault)?.id ||
        SYSTEM_ROUTINE_IDS.FULL_BODY_COOLDOWN;

      useRoutineStore.setState({
        prepExercises: mergedPreps,
        routines: mergedRoutines,
        defaultWarmupRoutineId: userWarmupDefault,
        defaultMobilityRoutineId: userMobilityDefault,
      });
    }

    lastHydratedAtByUser.set(userId, Date.now());
    return { success: true };
  } catch (err: unknown) {
    const classified = classifyHydrationError(err);
    console.error("Hydration from Supabase error:", classified.message);
    return { success: false, errorType: classified.errorType, error: classified.message };
  }
}

function parseWorkoutSessionRow(s: Record<string, unknown>, userId: string): WorkoutSessionItem {
  const rawSEs = (s.session_exercises as Record<string, unknown>[]) || [];
  const sessionExercises: SessionExerciseItem[] = rawSEs
    .sort((a, b) => Number(a.order_in_session) - Number(b.order_in_session))
    .map((se) => {
      const rawSets = (se.set_logs as Record<string, unknown>[]) || [];
      const sets: SetLogItem[] = rawSets
        .sort((a, b) => Number(a.set_number) - Number(b.set_number))
        .map((sl) => ({
          id: String(sl.id),
          sessionExerciseId: String(se.id),
          sessionId: String(s.id),
          exerciseId: String(se.exercise_id),
          setNumber: Number(sl.set_number),
          setType: (sl.set_type as SetLogItem["setType"]) || "normal",
          weight: Number(sl.weight) || 0,
          reps: Number(sl.reps) || 0,
          isCompleted: Boolean(sl.is_completed),
          rpe: sl.rpe ? Number(sl.rpe) : null,
          previousWeight:
            sl.previous_weight !== null && sl.previous_weight !== undefined
              ? Number(sl.previous_weight)
              : null,
          previousReps:
            sl.previous_reps !== null && sl.previous_reps !== undefined
              ? Number(sl.previous_reps)
              : null,
          targetWeight:
            sl.target_weight !== null && sl.target_weight !== undefined
              ? Number(sl.target_weight)
              : null,
          targetReps:
            sl.target_reps !== null && sl.target_reps !== undefined
              ? Number(sl.target_reps)
              : null,
          notes: (sl.notes as string) || null,
        }));

      return {
        id: String(se.id),
        sessionId: String(s.id),
        exerciseId: String(se.exercise_id),
        orderInSession: Number(se.order_in_session),
        minReps:
          se.min_reps !== null && se.min_reps !== undefined ? Number(se.min_reps) : null,
        maxReps:
          se.max_reps !== null && se.max_reps !== undefined ? Number(se.max_reps) : null,
        restDuration:
          se.rest_duration !== null && se.rest_duration !== undefined
            ? Number(se.rest_duration)
            : null,
        progressionIncrement:
          se.progression_increment !== null && se.progression_increment !== undefined
            ? Number(se.progression_increment)
            : null,
        notes: (se.notes as string) || null,
        isCompleted: Boolean(se.is_completed),
        supersetGroup: (se.superset_group as string) || null,
        sets,
      };
    });

  const rawSections = (s.workout_session_sections as Record<string, unknown>[]) || [];
  const parsedSections: WorkoutSessionSection[] | undefined =
    rawSections.length > 0
      ? rawSections.map((sec) => {
          const rawSecExs =
            (sec.workout_section_exercises as Record<string, unknown>[]) || [];
          const exercises: WorkoutSectionExercise[] = rawSecExs
            .sort((a, b) => Number(a.order_index) - Number(b.order_index))
            .map((se) => {
              const rawLogs =
                (se.workout_section_set_logs as Record<string, unknown>[]) || [];
              const sets: WorkoutSectionSetLog[] = rawLogs
                .sort((a, b) => Number(a.set_number) - Number(b.set_number))
                .map((sl) => ({
                  id: String(sl.id),
                  sectionExerciseId: String(se.id),
                  setNumber: Number(sl.set_number) || 1,
                  side: (sl.side as WorkoutSectionSetLog["side"]) || "none",
                  weight:
                    sl.weight !== null && sl.weight !== undefined ? Number(sl.weight) : null,
                  reps: sl.reps !== null && sl.reps !== undefined ? Number(sl.reps) : null,
                  durationSeconds:
                    sl.duration_seconds !== null && sl.duration_seconds !== undefined
                      ? Number(sl.duration_seconds)
                      : null,
                  targetReps:
                    sl.target_reps !== null && sl.target_reps !== undefined
                      ? Number(sl.target_reps)
                      : null,
                  targetDurationSeconds:
                    sl.target_duration_seconds !== null &&
                    sl.target_duration_seconds !== undefined
                      ? Number(sl.target_duration_seconds)
                      : null,
                  targetWeight:
                    sl.target_weight !== null && sl.target_weight !== undefined
                      ? Number(sl.target_weight)
                      : null,
                  isCompleted: Boolean(sl.is_completed),
                  isSkipped: Boolean(sl.is_skipped),
                  completedAt: (sl.completed_at as string) || null,
                  timerStartedAt:
                    sl.timer_started_at !== null && sl.timer_started_at !== undefined
                      ? Number(sl.timer_started_at)
                      : null,
                  accumulatedDurationMs: Number(sl.accumulated_duration_ms) || 0,
                  isTimerRunning: Boolean(sl.is_timer_running),
                }));

              return {
                id: String(se.id),
                sectionId: String(sec.id),
                prepExerciseId: se.prep_exercise_id ? String(se.prep_exercise_id) : null,
                exerciseName: String(se.exercise_name),
                sectionType:
                  (se.section_type as WorkoutSectionExercise["sectionType"]) || "warmup",
                warmupCategory:
                  (se.warmup_category as WorkoutSectionExercise["warmupCategory"]) || null,
                bodyRegion:
                  (se.body_region as WorkoutSectionExercise["bodyRegion"]) || "full_body",
                trackingType:
                  (se.tracking_type as WorkoutSectionExercise["trackingType"]) || "reps",
                loadingType:
                  (se.loading_type as WorkoutSectionExercise["loadingType"]) || "bodyweight",
                isUnilateral: Boolean(se.is_unilateral),
                orderIndex: Number(se.order_index) || 0,
                isSkipped: Boolean(se.is_skipped),
                isCompleted: Boolean(se.is_completed),
                notes: (se.notes as string) || null,
                sets,
              };
            });

          return {
            id: String(sec.id),
            sessionId: String(s.id),
            sectionType: sec.section_type as WorkoutSessionSection["sectionType"],
            routineId: sec.routine_id ? String(sec.routine_id) : null,
            routineName: (sec.routine_name as string) || null,
            status: (sec.status as WorkoutSessionSection["status"]) || "pending",
            startedAt: (sec.started_at as string) || null,
            completedAt: (sec.completed_at as string) || null,
            skippedAt: (sec.skipped_at as string) || null,
            skipReason: (sec.skip_reason as string) || null,
            accumulatedElapsedMs: Number(sec.accumulated_elapsed_ms) || 0,
            currentSegmentStartedAt:
              sec.current_segment_started_at !== null &&
              sec.current_segment_started_at !== undefined
                ? Number(sec.current_segment_started_at)
                : null,
            durationSeconds: Number(sec.duration_seconds) || 0,
            exercises,
          };
        })
      : undefined;

  const isPaused = Boolean(s.is_paused);
  const dbStatus = String(s.status || "completed");
  const resolvedStatus: WorkoutSessionItem["status"] =
    dbStatus === "active" && isPaused
      ? "paused"
      : (dbStatus as WorkoutSessionItem["status"]);

  return {
    id: String(s.id),
    userId,
    name: String(s.name),
    planId: (s.plan_id as string) || null,
    planDayId: (s.plan_day_id as string) || null,
    phaseId: (s.phase_id as string) || null,
    startedAt: String(s.started_at),
    completedAt: (s.completed_at as string) || null,
    durationSeconds: Number(s.duration_seconds) || 0,
    accumulatedElapsedMs:
      s.accumulated_elapsed_ms !== null && s.accumulated_elapsed_ms !== undefined
        ? Number(s.accumulated_elapsed_ms)
        : (Number(s.duration_seconds) || 0) * 1000,
    currentSegmentStartedAt:
      s.current_segment_started_at !== null && s.current_segment_started_at !== undefined
        ? Number(s.current_segment_started_at)
        : null,
    pausedAt: s.paused_at !== null && s.paused_at !== undefined ? Number(s.paused_at) : null,
    isPaused,
    updatedAt: s.updated_at ? new Date(String(s.updated_at)).getTime() : undefined,
    status: resolvedStatus,
    currentStage: (s.current_stage as WorkoutStage) || (resolvedStatus === "completed" ? "completed" : "main"),
    warmupRoutineId: (s.warmup_routine_id as string) || null,
    mobilityRoutineId: (s.mobility_routine_id as string) || null,
    sections: parsedSections,
    notes: (s.notes as string) || null,
    totalVolume: Number(s.total_volume) || 0,
    idempotencyKey: (s.idempotency_key as string) || null,
    exercises: sessionExercises,
  };
}

/**
 * Tier-2 lazy pagination: loads remaining completed workout sessions beyond the initial 30
 * for analytics/history routes without blocking initial app hydration.
 */
export async function loadRemainingWorkoutHistory(
  userId: string
): Promise<{ loadedCount: number; error?: string }> {
  if (!userId || !hasMoreHistoryByUser.get(userId)) {
    return { loadedCount: 0 };
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { loadedCount: 0 };
  }

  const existing = inFlightHistoryLoadByUser.get(userId);
  if (existing) return existing;

  const task = (async () => {
    try {
      const supabase = createClient();
      const { data, error } = await withTimeout(
        supabase
          .from("workout_sessions")
          .select(WORKOUT_SESSION_SELECT)
          .eq("user_id", userId)
          .eq("status", "completed")
          .order("started_at", { ascending: false })
          .range(INITIAL_SESSION_LIMIT, INITIAL_SESSION_LIMIT + 499),
        HYDRATION_TIMEOUT_MS
      );

      if (error) {
        throw new Error(error.message);
      }

      const parsedMore = (data || []).map((row) =>
        parseWorkoutSessionRow(row as Record<string, unknown>, userId)
      );

      hasMoreHistoryByUser.set(userId, false);

      if (parsedMore.length > 0) {
        useHistoryStore.setState((state) => {
          const merged = new Map<string, WorkoutSessionItem>();
          for (const s of state.sessions) merged.set(s.id, s);
          for (const s of parsedMore) {
            if (!merged.has(s.id)) merged.set(s.id, s);
          }
          return {
            ...state,
            sessions: Array.from(merged.values()).sort(
              (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
            ),
          };
        });
      }

      return { loadedCount: parsedMore.length };
    } catch (err) {
      const classified = classifyHydrationError(err);
      return { loadedCount: 0, error: classified.message };
    } finally {
      inFlightHistoryLoadByUser.delete(userId);
    }
  })();

  inFlightHistoryLoadByUser.set(userId, task);
  return task;
}
