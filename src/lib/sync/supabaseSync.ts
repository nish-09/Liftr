import { createClient } from "@/lib/supabase/client";
import {
  getPendingSyncOperations,
  queueSyncOperation,
  removeSyncOperation,
} from "@/lib/offline/db";
import { flushNutritionOfflineOperation } from "@/lib/sync/nutritionSync";
import { flushRoutineOfflineOperation } from "@/lib/sync/routineSync";
import { isValidUuid, validateOfflineOperationPayload } from "@/lib/validation/schemas";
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
        warmup_routine_id: plan.warmupRoutineId ? ensureUUID(plan.warmupRoutineId) : null,
        mobility_routine_id: plan.mobilityRoutineId ? ensureUUID(plan.mobilityRoutineId) : null,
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
          warmup_routine_id: day.warmupRoutineId ? ensureUUID(day.warmupRoutineId) : null,
          mobility_routine_id: day.mobilityRoutineId ? ensureUUID(day.mobilityRoutineId) : null,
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
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const id = ensureUUID(planId);
  await supabase.from("workout_plans").delete().eq("id", id).eq("user_id", user.id);
}

export async function deletePlanDayFromSupabase(dayId: string): Promise<void> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const id = ensureUUID(dayId);
  await supabase.from("plan_days").delete().eq("id", id);
}

export async function deletePlanExerciseFromSupabase(peId: string): Promise<void> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const id = ensureUUID(peId);
  await supabase.from("plan_exercises").delete().eq("id", id);
}

/**
 * 2. WORKOUT SESSIONS & SET LOGS SYNC (Active, Paused, and Completed)
 */
export async function syncWorkoutSessionToSupabase(session: WorkoutSessionItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const sessionId = ensureUUID(session.id);
  const isPaused = session.status === "paused" || Boolean(session.isPaused);
  const dbStatus = session.status === "paused" ? "active" : session.status || "active";

  // If offline, queue workout sync immediately
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await queueSyncOperation({
      userId: user.id,
      action: "update",
      entityType: "workout",
      payload: session,
      idempotencyKey: session.idempotencyKey || `sess_${sessionId}`,
    });
    return false;
  }

  // 1. Upsert workout_session (idempotent by primary key `id`)
  const updatedIso = session.updatedAt
    ? new Date(session.updatedAt).toISOString()
    : new Date().toISOString();

  const { error: sessError } = await supabase.from("workout_sessions").upsert(
    {
      id: sessionId,
      user_id: user.id,
      name: session.name,
      plan_id: session.planId ? ensureUUID(session.planId) : null,
      plan_day_id: session.planDayId ? ensureUUID(session.planDayId) : null,
      phase_id: session.phaseId ? ensureUUID(session.phaseId) : null,
      started_at: session.startedAt,
      completed_at: session.completedAt || null,
      duration_seconds: session.durationSeconds || 0,
      is_paused: isPaused,
      accumulated_elapsed_ms: Math.max(0, Math.round(session.accumulatedElapsedMs ?? 0)),
      current_segment_started_at: session.currentSegmentStartedAt ?? null,
      paused_at: session.pausedAt ?? null,
      status: dbStatus,
      current_stage: session.currentStage || "warmup",
      warmup_routine_id: session.warmupRoutineId ? ensureUUID(session.warmupRoutineId) : null,
      mobility_routine_id: session.mobilityRoutineId ? ensureUUID(session.mobilityRoutineId) : null,
      notes: session.notes || null,
      total_volume: session.totalVolume || 0,
      idempotency_key: session.idempotencyKey || `sess_${sessionId}`,
      updated_at: updatedIso,
    },
    { onConflict: "id" }
  );

  if (sessError) {
    console.error("Failed to sync workout_session:", sessError);
    await queueSyncOperation({
      userId: user.id,
      action: "update",
      entityType: "workout",
      payload: session,
      idempotencyKey: session.idempotencyKey || `sess_${sessionId}`,
    });
    return false;
  }

  // 2. Upsert session_exercises & set_logs
  for (const sessEx of session.exercises) {
    const sessionExerciseId = ensureUUID(sessEx.id);
    const exerciseId = ensureUUID(sessEx.exerciseId);

    const { error: seError } = await supabase.from("session_exercises").upsert(
      {
        id: sessionExerciseId,
        session_id: sessionId,
        exercise_id: exerciseId,
        order_in_session: sessEx.orderInSession,
        min_reps: sessEx.minReps ?? null,
        max_reps: sessEx.maxReps ?? null,
        rest_duration: sessEx.restDuration ?? null,
        progression_increment: sessEx.progressionIncrement ?? null,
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
          previous_weight: setLog.previousWeight ?? null,
          previous_reps: setLog.previousReps ?? null,
          target_weight: setLog.targetWeight ?? null,
          target_reps: setLog.targetReps ?? null,
          notes: setLog.notes || null,
        },
        { onConflict: "id" }
      );
    }
  }

  // 3. Upsert workout_session_sections, workout_section_exercises & workout_section_set_logs
  if (session.sections && session.sections.length > 0) {
    for (const section of session.sections) {
      const sectionId = ensureUUID(section.id);
      const { error: secErr } = await supabase.from("workout_session_sections").upsert(
        {
          id: sectionId,
          session_id: sessionId,
          section_type: section.sectionType,
          routine_id: section.routineId ? ensureUUID(section.routineId) : null,
          routine_name: section.routineName || null,
          status: section.status,
          started_at: section.startedAt || null,
          completed_at: section.completedAt || null,
          skipped_at: section.skippedAt || null,
          skip_reason: section.skipReason || null,
          accumulated_elapsed_ms: Math.max(0, Math.round(section.accumulatedElapsedMs ?? 0)),
          current_segment_started_at:
            section.currentSegmentStartedAt !== null &&
            section.currentSegmentStartedAt !== undefined
              ? String(section.currentSegmentStartedAt)
              : null,
          duration_seconds: Math.max(0, Math.round(section.durationSeconds ?? 0)),
          updated_at: updatedIso,
        },
        { onConflict: "session_id,section_type" }
      );

      if (secErr) {
        console.error("Failed to sync workout_session_section:", secErr);
        continue;
      }

      if (section.sectionType === "main") continue;

      const { data: existingSecEx } = await supabase
        .from("workout_section_exercises")
        .select("id")
        .eq("section_id", sectionId);
      const keepSecExIds = new Set(section.exercises.map((ex) => ensureUUID(ex.id)));
      const staleSecExIds = (existingSecEx || [])
        .map((r) => String(r.id))
        .filter((id) => !keepSecExIds.has(id));
      if (staleSecExIds.length > 0) {
        await supabase.from("workout_section_exercises").delete().in("id", staleSecExIds);
      }

      for (let i = 0; i < section.exercises.length; i++) {
        const secEx = section.exercises[i];
        const secExId = ensureUUID(secEx.id);
        const { error: exErr } = await supabase.from("workout_section_exercises").upsert(
          {
            id: secExId,
            section_id: sectionId,
            session_id: sessionId,
            prep_exercise_id: secEx.prepExerciseId ? ensureUUID(secEx.prepExerciseId) : null,
            exercise_name: secEx.exerciseName,
            section_type: secEx.sectionType,
            warmup_category: secEx.warmupCategory ?? null,
            body_region: secEx.bodyRegion || "full_body",
            tracking_type: secEx.trackingType || "reps",
            loading_type: secEx.loadingType || "bodyweight",
            is_unilateral: Boolean(secEx.isUnilateral),
            order_index: i,
            is_skipped: Boolean(secEx.isSkipped),
            is_completed: Boolean(secEx.isCompleted),
            notes: secEx.notes || null,
          },
          { onConflict: "id" }
        );

        if (exErr) {
          console.error("Failed to sync workout_section_exercise:", exErr);
          continue;
        }

        for (const sLog of secEx.sets) {
          const sLogId = ensureUUID(sLog.id);
          await supabase.from("workout_section_set_logs").upsert(
            {
              id: sLogId,
              section_exercise_id: secExId,
              session_id: sessionId,
              user_id: user.id,
              set_number: sLog.setNumber,
              side: sLog.side || "none",
              weight: sLog.weight ?? null,
              reps: sLog.reps ?? null,
              duration_seconds: sLog.durationSeconds ?? null,
              target_reps: sLog.targetReps ?? null,
              target_duration_seconds: sLog.targetDurationSeconds ?? null,
              target_weight: sLog.targetWeight ?? null,
              is_completed: Boolean(sLog.isCompleted),
              is_skipped: Boolean(sLog.isSkipped),
              completed_at: sLog.completedAt || null,
              timer_started_at:
                sLog.timerStartedAt !== null && sLog.timerStartedAt !== undefined
                  ? String(sLog.timerStartedAt)
                  : null,
              accumulated_duration_ms: Math.max(0, Math.round(sLog.accumulatedDurationMs ?? 0)),
              is_timer_running: Boolean(sLog.isTimerRunning),
            },
            { onConflict: "id" }
          );
        }
      }
    }
  }

  return true;
}

export const syncCompletedSessionToSupabase = syncWorkoutSessionToSupabase;

/**
 * Backup-restore variant of syncWorkoutPlanToSupabase.
 *
 * Differences from the normal sync:
 * - phase_id is always set to null (the backup plan's phaseId is a plain string
 *   like "Bulking", not a UUID pointing to a row in training_phases, so passing
 *   it via ensureUUID() generates a random UUID that causes an FK violation).
 * - warmup_routine_id / mobility_routine_id are always null (routine rows from
 *   the source account do not exist in the destination account).
 * - plan_exercises are only inserted when the referenced exercise_id actually
 *   exists in the exercises table; orphaned references are skipped rather than
 *   failing the whole batch.
 */
export async function syncWorkoutPlanFromBackup(plan: WorkoutPlanItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const planId = ensureUUID(plan.id);

  // Upsert plan — strip all cross-account FK columns
  const { error: planError } = await supabase
    .from("workout_plans")
    .upsert(
      {
        id: planId,
        user_id: user.id,
        name: plan.name,
        description: plan.description || "",
        phase_id: null,              // stripped — phaseId is a label, not a UUID FK
        warmup_routine_id: null,     // stripped — routine doesn't exist cross-account
        mobility_routine_id: null,   // stripped
        is_active: plan.isActive,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

  if (planError) {
    console.error("[BackupRestore] Failed to sync workout_plan:", planError);
    return false;
  }

  // Collect exercise IDs that actually exist in this account's exercises table
  const allExerciseIds = plan.days.flatMap((d) => d.exercises.map((pe) => pe.exerciseId));
  const uniqueExIds = [...new Set(allExerciseIds)].map(ensureUUID);

  let validExerciseIds = new Set<string>(uniqueExIds);
  if (uniqueExIds.length > 0) {
    const { data: existingExRows } = await supabase
      .from("exercises")
      .select("id")
      .in("id", uniqueExIds);
    validExerciseIds = new Set((existingExRows ?? []).map((r: { id: string }) => r.id));
  }

  // Sync plan_days → plan_exercises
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
          warmup_routine_id: null,   // stripped
          mobility_routine_id: null, // stripped
        },
        { onConflict: "id" }
      );

    if (dayError) {
      console.error("[BackupRestore] Failed to sync plan_day:", dayError);
      continue;
    }

    for (const pe of day.exercises) {
      const exId = ensureUUID(pe.exerciseId);

      // Skip plan exercise if the exercise doesn't exist in this account
      if (!validExerciseIds.has(exId)) {
        console.warn(`[BackupRestore] Skipping plan_exercise — exercise ${exId} not found in this account.`);
        continue;
      }

      await supabase
        .from("plan_exercises")
        .upsert(
          {
            id: ensureUUID(pe.id),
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

/**
 * Backup-restore variant of syncWorkoutSessionToSupabase.
 *
 * Strips cross-account FK columns (phase_id, plan_id, plan_day_id,
 * warmup_routine_id, mobility_routine_id) so an FK violation never
 * prevents the core session + set log data from being saved.
 */
export async function syncWorkoutSessionFromBackup(session: WorkoutSessionItem): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const sessionId = ensureUUID(session.id);
  const dbStatus = session.status === "paused" ? "active" : (session.status || "completed");

  // Upsert workout_session — strip all potentially-stale cross-account FKs
  const { error: sessError } = await supabase
    .from("workout_sessions")
    .upsert(
      {
        id: sessionId,
        user_id: user.id,
        plan_id: null,               // stripped — may not exist in this account
        plan_day_id: null,           // stripped
        phase_id: null,              // stripped — phaseId is a label, not a FK UUID
        name: session.name,
        started_at: session.startedAt,
        completed_at: session.completedAt || null,
        duration_seconds: session.durationSeconds || 0,
        is_paused: false,
        accumulated_elapsed_ms: Math.max(0, Math.round(session.accumulatedElapsedMs ?? 0)),
        current_segment_started_at: null,
        paused_at: null,
        status: dbStatus,
        current_stage: session.currentStage || "main",
        warmup_routine_id: null,     // stripped
        mobility_routine_id: null,   // stripped
        notes: session.notes || null,
        total_volume: session.totalVolume || 0,
        idempotency_key: session.idempotencyKey || `sess_${sessionId}`,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

  if (sessError) {
    console.error("[BackupRestore] Failed to sync workout_session:", sessError);
    return false;
  }

  // Collect & validate exercise IDs
  const allExerciseIds = session.exercises.map((e) => ensureUUID(e.exerciseId));
  const uniqueExIds = [...new Set(allExerciseIds)];
  let validExerciseIds = new Set<string>(uniqueExIds);
  if (uniqueExIds.length > 0) {
    const { data: existingExRows } = await supabase
      .from("exercises")
      .select("id")
      .in("id", uniqueExIds);
    validExerciseIds = new Set((existingExRows ?? []).map((r: { id: string }) => r.id));
  }

  // Upsert session_exercises & set_logs
  for (const sessEx of session.exercises) {
    const sessionExerciseId = ensureUUID(sessEx.id);
    const exerciseId = ensureUUID(sessEx.exerciseId);

    if (!validExerciseIds.has(exerciseId)) {
      console.warn(`[BackupRestore] Skipping session_exercise — exercise ${exerciseId} not found.`);
      continue;
    }

    const { error: seError } = await supabase.from("session_exercises").upsert(
      {
        id: sessionExerciseId,
        session_id: sessionId,
        exercise_id: exerciseId,
        order_in_session: sessEx.orderInSession,
        min_reps: sessEx.minReps ?? null,
        max_reps: sessEx.maxReps ?? null,
        rest_duration: sessEx.restDuration ?? null,
        progression_increment: sessEx.progressionIncrement ?? null,
        notes: sessEx.notes || null,
        is_completed: sessEx.isCompleted || false,
        superset_group: sessEx.supersetGroup || null,
      },
      { onConflict: "id" }
    );

    if (seError) {
      console.error("[BackupRestore] Failed to sync session_exercise:", seError);
      continue;
    }

    for (const setLog of sessEx.sets) {
      await supabase.from("set_logs").upsert(
        {
          id: ensureUUID(setLog.id),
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
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const id = ensureUUID(sessionId);
  await supabase.from("workout_sessions").delete().eq("id", id).eq("user_id", user.id);
}

/**
 * Marks an active workout session as `discarded` in Supabase so stale offline caches
 * on other devices recognize the cancellation instead of resurrecting it.
 */
export async function discardActiveSessionInSupabase(sessionId: string): Promise<void> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const id = ensureUUID(sessionId);
  await supabase
    .from("workout_sessions")
    .update({
      status: "discarded",
      is_paused: false,
      current_segment_started_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user.id);
}

export async function deleteSessionExerciseFromSupabase(sessionExerciseId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(sessionExerciseId);
  await supabase.from("session_exercises").delete().eq("id", id);
}

export async function deleteSetLogFromSupabase(setId: string): Promise<void> {
  const supabase = createClient();
  const id = ensureUUID(setId);
  await supabase.from("set_logs").delete().eq("id", id);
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
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const id = ensureUUID(logId);
  await supabase.from("weight_logs").delete().eq("id", id).eq("user_id", user.id);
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
      keep_screen_awake: prefs.keepScreenAwake ?? false,
      default_step_target: prefs.defaultStepTarget ?? 10000,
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
      loading_type: ex.loadingType || null,
      weight_unit: ex.weightUnit || "kg",
      default_rest_duration: ex.defaultRestDuration ?? null,
      progression_increment: ex.progressionIncrement ?? null,
      default_min_reps: ex.defaultMinReps ?? null,
      default_max_reps: ex.defaultMaxReps ?? null,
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
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const id = ensureUUID(exId);
  await supabase
    .from("exercises")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_system", false);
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

/**
 * 8. OFFLINE QUEUE FLUSH
 * Replays pending IndexedDB operations safely in FIFO order using idempotent upserts.
 */
export async function flushOfflineSyncQueue(expectedUserId: string): Promise<number> {
  if (!isValidUuid(expectedUserId)) return 0;
  if (typeof navigator !== "undefined" && !navigator.onLine) return 0;

  // Revalidate active authenticated session server-side via Supabase before replaying any queue items
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id !== expectedUserId) return 0;

  const pending = await getPendingSyncOperations(expectedUserId);
  if (pending.length === 0) return 0;

  let syncedCount = 0;
  for (const op of pending) {
    // Reject and purge any tampered or cross-user IndexedDB payload before touching Supabase
    if (op.userId !== user.id) {
      await removeSyncOperation(op.id);
      continue;
    }

    const validation = validateOfflineOperationPayload(op.entityType, user.id, op.payload);
    if (!validation.valid) {
      console.warn(`Rejected tampered/invalid offline sync op (${op.entityType}):`, validation.reason);
      await removeSyncOperation(op.id);
      continue;
    }

    try {
      let ok = false;
      if (op.entityType === "workout") {
        ok = await syncWorkoutSessionToSupabase(op.payload as WorkoutSessionItem);
      } else if (op.entityType === "weight") {
        ok = await syncWeightLogToSupabase(op.payload as WeightLogItem);
      } else if (op.entityType === "measurement") {
        ok = await syncMeasurementToSupabase(op.payload as BodyMeasurementItem);
      } else if (
        op.entityType === "prep_exercise" ||
        op.entityType === "prep_exercise_delete" ||
        op.entityType === "workout_routine" ||
        op.entityType === "workout_routine_delete"
      ) {
        ok = await flushRoutineOfflineOperation(op);
      } else {
        ok = await flushNutritionOfflineOperation(op);
      }

      if (ok) {
        await removeSyncOperation(op.id);
        syncedCount++;
      }
    } catch {
      // Keep failed transient network operation in queue for next retry
    }
  }

  return syncedCount;
}
