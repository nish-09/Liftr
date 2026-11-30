import { createClient } from "@/lib/supabase/client";
import { usePlanStore } from "@/stores/usePlanStore";
import { useWorkoutStore, computeSessionElapsedMs } from "@/stores/useWorkoutStore";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { useBodyStore } from "@/stores/useBodyStore";
import { useExerciseStore } from "@/stores/useExerciseStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { DEFAULT_SYSTEM_EXERCISES } from "@/lib/constants/defaultExercises";
import { flushOfflineSyncQueue, syncWorkoutSessionToSupabase } from "@/lib/sync/supabaseSync";
import {
  clearActiveWorkoutOffline,
  loadActiveWorkoutOffline,
  saveActiveWorkoutOffline,
} from "@/lib/offline/db";
import { resolveActiveWorkoutRecovery } from "@/lib/sync/workoutRecovery";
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
  if (!userId) return { success: false, errorType: "auth", error: "No userId provided" };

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

    const [
      prefsRes,
      bodyProfileRes,
      weightLogsRes,
      measurementsRes,
      plansRes,
      sessionsRes,
      prsRes,
      customExercisesRes,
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
            is_active,
            created_at,
            updated_at,
            plan_days (
              id,
              day_number,
              name,
              notes,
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
      customExercisesRes.error;

    if (firstQueryError) {
      throw new Error(firstQueryError.message || "Supabase hydration failed");
    }

    // --- 1. HYDRATE PREFERENCES STORE ---
    if (prefsRes.data) {
      const pr = prefsRes.data as Record<string, unknown>;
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
      };
      usePreferencesStore.getState().setPreferences(parsedPrefs);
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
              exercises: exercisesList,
            };
          });

        return {
          id: String(p.id),
          userId,
          name: String(p.name),
          description: (p.description as string) || "",
          phaseId: (p.phase_id as string) || null,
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
