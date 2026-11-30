import { createClient } from "@/lib/supabase/client";
import {
  WorkoutPlanItem,
  WorkoutSessionItem,
  WeightLogItem,
  BodyMeasurementItem,
  UserBodyProfile,
  UserPreferences,
  PersonalRecordItem,
  Exercise,
} from "@/types";

// Helper to sanitize UUID: if client generated 'plan-UUID' or non-UUID, produce valid UUID
export function ensureUUID(id?: string | null): string {
  if (!id) return crypto.randomUUID();
  // If format is like 'plan-uuid', extract uuid part
  const match = id.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (match) return match[1];
  // If not valid UUID at all, generate fresh UUID
  return crypto.randomUUID();
}

/**
 * 1. WORKOUT PLANS SYNC
 */
export async function syncWorkoutPlanToSupabase(plan: WorkoutPlanItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const planId = ensureUUID(plan.id);

  // Upsert plan
  const { error: planError } = await supabase
    .from("workout_plans")
    .upsert(
      {
        id: planId,
        user_id: user.id,
        name: plan.name,
        description: plan.description || "",
        phase_id: plan.phaseId ? ensureUUID(plan.phaseId) : null,
        is_active: plan.isActive,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

  if (planError) {
    console.error("Failed to sync workout_plan:", planError);
    return false;
  }

  // Sync days & plan_exercises
  for (const day of plan.days) {
    const dayId = ensureUUID(day.id);
    const { error: dayError } = await supabase
      .from("plan_days")
      .upsert(
        {
          id: dayId,
          plan_id: planId,
          day_number: day.dayNumber,
          name: day.name,
          notes: day.notes || null,
        },
        { onConflict: "id" }
      );

    if (dayError) {
      console.error("Failed to sync plan_day:", dayError);
      continue;
    }

    for (const pe of day.exercises) {
      const peId = ensureUUID(pe.id);
      const exId = ensureUUID(pe.exerciseId);

      await supabase
        .from("plan_exercises")
        .upsert(
          {
            id: peId,
            plan_day_id: dayId,
            exercise_id: exId,
            order_in_day: pe.orderInDay,
            target_sets: pe.targetSets || 3,
            min_reps: pe.minReps || 8,
            max_reps: pe.maxReps || 12,
            default_weight: pe.defaultWeight || 0,
            rest_duration: pe.restDuration || 90,
            progression_increment: pe.progressionIncrement || 2.5,
            progression_enabled: pe.progressionEnabled !== false,
            notes: pe.notes || null,
            set_type: pe.setType || "normal",
            warmup_sets: pe.warmupSets || 0,
            drop_sets: pe.dropSets || 0,
            superset_group: pe.supersetGroup || null,
          },
          { onConflict: "id" }
        );
    }
  }

  return true;
}

export async function deleteWorkoutPlanFromSupabase(planId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(planId);
  await supabase.from("workout_plans").delete().eq("id", id);
}

export async function deletePlanDayFromSupabase(dayId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(dayId);
  await supabase.from("plan_days").delete().eq("id", id);
}

export async function deletePlanExerciseFromSupabase(peId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(peId);
  await supabase.from("plan_exercises").delete().eq("id", id);
}

/**
 * 2. WORKOUT SESSIONS & SET LOGS SYNC
 */
export async function syncCompletedSessionToSupabase(session: WorkoutSessionItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const sessionId = ensureUUID(session.id);

  // 1. Upsert workout_session
  const { error: sessError } = await supabase.from("workout_sessions").upsert(
    {
      id: sessionId,
      user_id: user.id,
      name: session.name,
      plan_id: session.planId ? ensureUUID(session.planId) : null,
      plan_day_id: session.planDayId ? ensureUUID(session.planDayId) : null,
      phase_id: session.phaseId ? ensureUUID(session.phaseId) : null,
      started_at: session.startedAt,
      completed_at: session.completedAt || new Date().toISOString(),
      duration_seconds: session.durationSeconds || 0,
      status: session.status || "completed",
      notes: session.notes || null,
      total_volume: session.totalVolume || 0,
      idempotency_key: session.idempotencyKey || `sess_${sessionId}`,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (sessError) {
    console.error("Failed to sync workout_session:", sessError);
    return false;
  }

  // 2. Insert session_exercises & set_logs
  for (const sessEx of session.exercises) {
    const sessionExerciseId = ensureUUID(sessEx.id);
    const exerciseId = ensureUUID(sessEx.exerciseId);

    const { error: seError } = await supabase.from("session_exercises").upsert(
      {
        id: sessionExerciseId,
        session_id: sessionId,
        exercise_id: exerciseId,
        order_in_session: sessEx.orderInSession,
        notes: sessEx.notes || null,
        is_completed: sessEx.isCompleted || false,
        superset_group: sessEx.supersetGroup || null,
      },
      { onConflict: "id" }
    );

    if (seError) {
      console.error("Failed to sync session_exercise:", seError);
      continue;
    }

    for (const setLog of sessEx.sets) {
      const setId = ensureUUID(setLog.id);

      await supabase.from("set_logs").upsert(
        {
          id: setId,
          session_exercise_id: sessionExerciseId,
          session_id: sessionId,
          exercise_id: exerciseId,
          user_id: user.id,
          set_number: setLog.setNumber,
          set_type: setLog.setType || "normal",
          weight: setLog.weight || 0,
          reps: setLog.reps || 0,
          is_completed: setLog.isCompleted || false,
          rpe: setLog.rpe || null,
          previous_weight: setLog.previousWeight || null,
          previous_reps: setLog.previousReps || null,
          target_weight: setLog.targetWeight || null,
          target_reps: setLog.targetReps || null,
          notes: setLog.notes || null,
        },
        { onConflict: "id" }
      );
    }
  }

  return true;
}

export async function deleteWorkoutSessionFromSupabase(sessionId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(sessionId);
  await supabase.from("workout_sessions").delete().eq("id", id);
}

/**
 * 3. WEIGHT LOGS SYNC
 */
export async function syncWeightLogToSupabase(log: WeightLogItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const id = ensureUUID(log.id);
  const { error } = await supabase.from("weight_logs").upsert(
    {
      id,
      user_id: user.id,
      weight: log.weight,
      unit: log.unit || "kg",
      recorded_at: log.recordedAt,
      notes: log.notes || null,
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("Failed to sync weight_log:", error);
    return false;
  }
  return true;
}

export async function deleteWeightLogFromSupabase(logId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(logId);
  await supabase.from("weight_logs").delete().eq("id", id);
}

/**
 * 4. BODY MEASUREMENTS SYNC
 */
export async function syncMeasurementToSupabase(m: BodyMeasurementItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const id = ensureUUID(m.id);
  const { error } = await supabase.from("body_measurements").upsert(
    {
      id,
      user_id: user.id,
      measurement_type: m.measurementType,
      custom_name: m.customName || null,
      value: m.value,
      unit: m.unit || "cm",
      recorded_at: m.recordedAt,
      notes: m.notes || null,
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("Failed to sync body_measurement:", error);
    return false;
  }
  return true;
}

export async function deleteMeasurementFromSupabase(mId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(mId);
  await supabase.from("body_measurements").delete().eq("id", id);
}

/**
 * 5. USER BODY PROFILE & PREFERENCES SYNC
 */
export async function syncBodyProfileToSupabase(profile: UserBodyProfile): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { error } = await supabase.from("user_body_profiles").upsert(
    {
      user_id: user.id,
      height: profile.height || null,
      height_unit: profile.heightUnit || "cm",
      starting_weight: profile.startingWeight || null,
      target_weight: profile.targetWeight || null,
      target_date: profile.targetDate || null,
      goal_type: profile.goalType || "maintenance",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    console.error("Failed to sync user_body_profiles:", error);
    return false;
  }
  return true;
}

export async function syncPreferencesToSupabase(prefs: Partial<UserPreferences>): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { error } = await supabase.from("user_preferences").upsert(
    {
      user_id: user.id,
      weight_unit: prefs.weightUnit || "kg",
      date_format: prefs.dateFormat || "YYYY-MM-DD",
      time_zone: prefs.timeZone || "UTC",
      default_rest_duration: prefs.defaultRestDuration ?? 90,
      default_rep_range_min: prefs.defaultRepRangeMin ?? 8,
      default_rep_range_max: prefs.defaultRepRangeMax ?? 12,
      default_progression_increment: prefs.defaultProgressionIncrement ?? 2.5,
      progression_suggestions_enabled: prefs.progressionSuggestionsEnabled ?? true,
      timer_sound_enabled: prefs.timerSoundEnabled ?? true,
      timer_vibrate_enabled: prefs.timerVibrateEnabled ?? true,
      browser_notifications_enabled: prefs.browserNotificationsEnabled ?? false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    console.error("Failed to sync user_preferences:", error);
    return false;
  }
  return true;
}

/**
 * 6. CUSTOM EXERCISES SYNC
 */
export async function syncCustomExerciseToSupabase(ex: Exercise): Promise<boolean> {
  if (ex.isSystem) return true; // System exercises are immutable for users

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const id = ensureUUID(ex.id);
  const { error } = await supabase.from("exercises").upsert(
    {
      id,
      user_id: user.id,
      name: ex.name,
      primary_muscle_group: ex.primaryMuscleGroup,
      target_muscle_part: ex.targetMusclePart || null,
      secondary_muscle_groups: ex.secondaryMuscleGroups || [],
      equipment: ex.equipment,
      weight_unit: ex.weightUnit || "kg",
      default_rest_duration: ex.defaultRestDuration || 90,
      progression_increment: ex.progressionIncrement || 2.5,
      description: ex.description || null,
      is_system: false,
      is_favorite: ex.isFavorite || false,
      is_archived: ex.isArchived || false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("Failed to sync custom exercise:", error);
    return false;
  }
  return true;
}

export async function deleteCustomExerciseFromSupabase(exId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(exId);
  await supabase.from("exercises").delete().eq("id", id);
}

/**
 * 7. PERSONAL RECORDS SYNC
 */
export async function syncPersonalRecordToSupabase(pr: PersonalRecordItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const id = ensureUUID(pr.id);
  const exId = ensureUUID(pr.exerciseId);

  const { error } = await supabase.from("personal_records").upsert(
    {
      id,
      user_id: user.id,
      exercise_id: exId,
      pr_type: pr.prType,
      value: pr.value,
      weight: pr.weight,
      reps: pr.reps,
      achieved_at: pr.achievedAt || new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("Failed to sync personal_record:", error);
    return false;
  }
  return true;
}
