import { createClient } from "@/lib/supabase/client";
import { ensureUUID } from "@/lib/sync/supabaseSync";
import { queueSyncOperation } from "@/lib/offline/db";
import type { PrepExerciseItem, WorkoutRoutine } from "@/types/workoutLifecycle";

export async function syncPrepExerciseToSupabase(ex: PrepExerciseItem): Promise<boolean> {
  if (ex.isSystem) return true;
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const id = ensureUUID(ex.id);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await queueSyncOperation({
      userId: user.id,
      action: "update",
      entityType: "prep_exercise",
      payload: ex,
      idempotencyKey: `prep_ex_${id}`,
    });
    return false;
  }

  const { error } = await supabase.from("prep_exercises").upsert(
    {
      id,
      user_id: user.id,
      name: ex.name,
      section_type: ex.sectionType,
      warmup_category: ex.warmupCategory ?? null,
      body_region: ex.bodyRegion,
      tracking_type: ex.trackingType,
      loading_type: ex.loadingType,
      default_duration_seconds: ex.defaultDurationSeconds ?? null,
      default_sets: ex.defaultSets ?? 1,
      default_reps: ex.defaultReps ?? null,
      is_unilateral: Boolean(ex.isUnilateral),
      notes: ex.notes || null,
      is_system: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("Failed to sync prep_exercise:", error);
    await queueSyncOperation({
      userId: user.id,
      action: "update",
      entityType: "prep_exercise",
      payload: ex,
      idempotencyKey: `prep_ex_${id}`,
    });
    return false;
  }

  return true;
}

export async function deletePrepExerciseFromSupabase(exId: string): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const id = ensureUUID(exId);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await queueSyncOperation({
      userId: user.id,
      action: "delete",
      entityType: "prep_exercise_delete",
      payload: { id },
      idempotencyKey: `prep_ex_del_${id}`,
    });
    return false;
  }

  const { error } = await supabase
    .from("prep_exercises")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_system", false);

  if (error) {
    console.error("Failed to delete prep_exercise:", error);
    return false;
  }
  return true;
}

export async function syncWorkoutRoutineToSupabase(routine: WorkoutRoutine): Promise<boolean> {
  if (routine.isSystem) return true;
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const routineId = ensureUUID(routine.id);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await queueSyncOperation({
      userId: user.id,
      action: "update",
      entityType: "workout_routine",
      payload: routine,
      idempotencyKey: `routine_${routineId}`,
    });
    return false;
  }

  if (routine.isDefault) {
    await supabase
      .from("workout_routines")
      .update({ is_default: false })
      .eq("user_id", user.id)
      .eq("routine_type", routine.routineType)
      .eq("is_system", false)
      .neq("id", routineId);
  }

  const { error: routineErr } = await supabase.from("workout_routines").upsert(
    {
      id: routineId,
      user_id: user.id,
      name: routine.name,
      routine_type: routine.routineType,
      description: routine.description || null,
      body_region: routine.bodyRegion || "full_body",
      estimated_duration_minutes: Math.max(1, Math.round(routine.estimatedDurationMinutes || 5)),
      is_default: Boolean(routine.isDefault),
      is_system: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (routineErr) {
    console.error("Failed to sync workout_routine:", routineErr);
    await queueSyncOperation({
      userId: user.id,
      action: "update",
      entityType: "workout_routine",
      payload: routine,
      idempotencyKey: `routine_${routineId}`,
    });
    return false;
  }

  // Replace routine exercises cleanly so removed/reordered exercises sync accurately
  const keepIds = new Set(routine.exercises.map((e) => ensureUUID(e.id)));
  const { data: existingRows } = await supabase
    .from("workout_routine_exercises")
    .select("id")
    .eq("routine_id", routineId);

  const staleIds = (existingRows || [])
    .map((r) => String(r.id))
    .filter((id) => !keepIds.has(id));
  if (staleIds.length > 0) {
    await supabase.from("workout_routine_exercises").delete().in("id", staleIds);
  }

  for (let i = 0; i < routine.exercises.length; i++) {
    const rex = routine.exercises[i];
    const rexId = ensureUUID(rex.id);
    const { error: exErr } = await supabase.from("workout_routine_exercises").upsert(
      {
        id: rexId,
        routine_id: routineId,
        prep_exercise_id: rex.prepExerciseId ? ensureUUID(rex.prepExerciseId) : null,
        exercise_name: rex.exerciseName,
        section_type: rex.sectionType,
        warmup_category: rex.warmupCategory ?? null,
        body_region: rex.bodyRegion || "full_body",
        tracking_type: rex.trackingType || "reps",
        loading_type: rex.loadingType || "bodyweight",
        order_index: i,
        target_sets: Math.max(1, rex.targetSets || 1),
        target_reps: rex.targetReps ?? null,
        target_duration_seconds: rex.targetDurationSeconds ?? null,
        target_weight: rex.targetWeight ?? null,
        is_unilateral: Boolean(rex.isUnilateral),
        notes: rex.notes || null,
      },
      { onConflict: "id" }
    );
    if (exErr) {
      console.error("Failed to sync workout_routine_exercise:", exErr);
    }
  }

  return true;
}

export async function deleteWorkoutRoutineFromSupabase(routineId: string): Promise<boolean> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const id = ensureUUID(routineId);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await queueSyncOperation({
      userId: user.id,
      action: "delete",
      entityType: "workout_routine_delete",
      payload: { id },
      idempotencyKey: `routine_del_${id}`,
    });
    return false;
  }

  const { error } = await supabase
    .from("workout_routines")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_system", false);

  if (error) {
    console.error("Failed to delete workout_routine:", error);
    return false;
  }
  return true;
}

export async function flushRoutineOfflineOperation(op: {
  entityType: string;
  payload: unknown;
}): Promise<boolean> {
  if (op.entityType === "prep_exercise") {
    return syncPrepExerciseToSupabase(op.payload as PrepExerciseItem);
  }
  if (op.entityType === "prep_exercise_delete") {
    const p = op.payload as { id: string };
    return deletePrepExerciseFromSupabase(p.id);
  }
  if (op.entityType === "workout_routine") {
    return syncWorkoutRoutineToSupabase(op.payload as WorkoutRoutine);
  }
  if (op.entityType === "workout_routine_delete") {
    const p = op.payload as { id: string };
    return deleteWorkoutRoutineFromSupabase(p.id);
  }
  return false;
}
