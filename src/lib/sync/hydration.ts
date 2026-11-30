import { createClient } from "@/lib/supabase/client";
import { usePlanStore } from "@/stores/usePlanStore";
import { useWorkoutStore } from "@/stores/useWorkoutStore";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { useBodyStore } from "@/stores/useBodyStore";
import { useExerciseStore } from "@/stores/useExerciseStore";
import { DEFAULT_SYSTEM_EXERCISES } from "@/lib/constants/defaultExercises";
import {
  WorkoutPlanItem,
  WorkoutSessionItem,
  WeightLogItem,
  BodyMeasurementItem,
  UserBodyProfile,
  PersonalRecordItem,
  Exercise,
  SessionExerciseItem,
  SetLogItem,
  PlanDayItem,
  PlanExerciseItem,
} from "@/types";

interface HydrationResult {
  success: boolean;
  error?: string;
}

/**
 * Fetches all user data from Supabase PostgreSQL and hydrates the local Zustand stores.
 * This guarantees that when a user logs in or refreshes, their true cloud database records
 * become the authoritative state.
 */
export async function hydrateAllUserData(userId: string): Promise<HydrationResult> {
  if (!userId) return { success: false, error: "No userId provided" };

  try {
    const supabase = createClient();

    // 1. Fetch User Profile, Body Profile & Preferences in parallel
    const [
      bodyProfileRes,
      weightLogsRes,
      measurementsRes,
      plansRes,
      sessionsRes,
      prsRes,
      customExercisesRes,
    ] = await Promise.all([
      supabase.from("user_body_profiles").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("weight_logs").select("*").eq("user_id", userId).order("recorded_at", { ascending: false }),
      supabase.from("body_measurements").select("*").eq("user_id", userId).order("recorded_at", { ascending: false }),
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
        .select(`
          id,
          name,
          plan_id,
          plan_day_id,
          phase_id,
          started_at,
          completed_at,
          duration_seconds,
          status,
          notes,
          total_volume,
          idempotency_key,
          session_exercises (
            id,
            exercise_id,
            order_in_session,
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
        `)
        .eq("user_id", userId)
        .order("started_at", { ascending: false }),
      supabase.from("personal_records").select("*").eq("user_id", userId),
      supabase.from("exercises").select("*").eq("user_id", userId).eq("is_system", false),
    ]);

    // --- HYDRATE BODY STORE ---
    if (bodyProfileRes.data) {
      const bp = bodyProfileRes.data;
      const parsedBodyProfile: UserBodyProfile = {
        id: bp.id || `bp-${userId}`,
        userId: bp.user_id,
        height: bp.height ? Number(bp.height) : null,
        heightUnit: bp.height_unit || "cm",
        startingWeight: bp.starting_weight ? Number(bp.starting_weight) : null,
        targetWeight: bp.target_weight ? Number(bp.target_weight) : null,
        targetDate: bp.target_date || null,
        goalType: bp.goal_type || "maintenance",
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

    // --- HYDRATE EXERCISES STORE ---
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
        defaultRestDuration: Number(ex.default_rest_duration) || 90,
        progressionIncrement: Number(ex.progression_increment) || 2.5,
        description: (ex.description as string) || null,
        isSystem: false,
        isFavorite: Boolean(ex.is_favorite),
        isArchived: Boolean(ex.is_archived),
        createdAt: (ex.created_at as string) || undefined,
        updatedAt: (ex.updated_at as string) || undefined,
      }));

      // Combine with system defaults
      const systemIds = new Set(DEFAULT_SYSTEM_EXERCISES.map((s) => s.id));
      const filteredCustom = custom.filter((c) => !systemIds.has(c.id));
      useExerciseStore.setState((state) => ({
        ...state,
        exercises: [...DEFAULT_SYSTEM_EXERCISES, ...filteredCustom],
      }));
    }

    // --- HYDRATE WORKOUT PLANS STORE ---
    if (plansRes.data && plansRes.data.length > 0) {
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

    // --- HYDRATE SESSIONS & HISTORY STORE ---
    if (sessionsRes.data) {
      const parsedSessions: WorkoutSessionItem[] = sessionsRes.data.map((s: Record<string, unknown>) => {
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
                previousWeight: sl.previous_weight ? Number(sl.previous_weight) : null,
                previousReps: sl.previous_reps ? Number(sl.previous_reps) : null,
                targetWeight: sl.target_weight ? Number(sl.target_weight) : null,
                targetReps: sl.target_reps ? Number(sl.target_reps) : null,
                notes: (sl.notes as string) || null,
              }));

            return {
              id: String(se.id),
              sessionId: String(s.id),
              exerciseId: String(se.exercise_id),
              orderInSession: Number(se.order_in_session),
              notes: (se.notes as string) || null,
              isCompleted: Boolean(se.is_completed),
              supersetGroup: (se.superset_group as string) || null,
              sets,
            };
          });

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
          status: (s.status as WorkoutSessionItem["status"]) || "completed",
          notes: (s.notes as string) || null,
          totalVolume: Number(s.total_volume) || 0,
          idempotencyKey: (s.idempotency_key as string) || null,
          exercises: sessionExercises,
        };
      });

      useHistoryStore.setState((state) => ({ ...state, sessions: parsedSessions }));
    }

    // --- HYDRATE PERSONAL RECORDS STORE ---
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

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("Hydration from Supabase error:", msg);
    return { success: false, error: msg };
  }
}
