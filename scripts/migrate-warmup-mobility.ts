import postgres from "postgres";
import * as dotenv from "dotenv";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  DEFAULT_SYSTEM_PREP_EXERCISES,
  DEFAULT_SYSTEM_ROUTINES,
} from "../src/lib/constants/defaultRoutines";

dotenv.config({ path: ".env.local" });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set in .env.local");
  process.exit(1);
}

const sql = postgres(connectionString, { prepare: false });

async function migrateWarmupMobility() {
  try {
    console.log("Applying Warm-up & Mobility lifecycle schema and RLS policies...");
    const migrationSql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/20261202000001_warmup_mobility_lifecycle.sql"
      ),
      "utf-8"
    );

    await sql.unsafe(migrationSql);

    let prepCount = 0;
    for (const ex of DEFAULT_SYSTEM_PREP_EXERCISES) {
      await sql`
        INSERT INTO prep_exercises (
          id,
          user_id,
          name,
          section_type,
          warmup_category,
          body_region,
          tracking_type,
          loading_type,
          default_duration_seconds,
          default_sets,
          default_reps,
          is_unilateral,
          notes,
          is_system
        ) VALUES (
          ${ex.id},
          NULL,
          ${ex.name},
          ${ex.sectionType},
          ${ex.warmupCategory ?? null},
          ${ex.bodyRegion},
          ${ex.trackingType},
          ${ex.loadingType},
          ${ex.defaultDurationSeconds ?? null},
          ${ex.defaultSets},
          ${ex.defaultReps ?? null},
          ${ex.isUnilateral},
          ${ex.notes ?? null},
          true
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          section_type = EXCLUDED.section_type,
          warmup_category = EXCLUDED.warmup_category,
          body_region = EXCLUDED.body_region,
          tracking_type = EXCLUDED.tracking_type,
          loading_type = EXCLUDED.loading_type,
          default_duration_seconds = EXCLUDED.default_duration_seconds,
          default_sets = EXCLUDED.default_sets,
          default_reps = EXCLUDED.default_reps,
          is_unilateral = EXCLUDED.is_unilateral,
          notes = EXCLUDED.notes,
          is_system = true,
          updated_at = NOW();
      `;
      prepCount++;
    }

    let routineCount = 0;
    let routineExCount = 0;
    for (const routine of DEFAULT_SYSTEM_ROUTINES) {
      await sql`
        INSERT INTO workout_routines (
          id,
          user_id,
          name,
          routine_type,
          description,
          body_region,
          estimated_duration_minutes,
          is_default,
          is_system
        ) VALUES (
          ${routine.id},
          NULL,
          ${routine.name},
          ${routine.routineType},
          ${routine.description ?? null},
          ${routine.bodyRegion},
          ${routine.estimatedDurationMinutes},
          ${routine.isDefault},
          true
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          routine_type = EXCLUDED.routine_type,
          description = EXCLUDED.description,
          body_region = EXCLUDED.body_region,
          estimated_duration_minutes = EXCLUDED.estimated_duration_minutes,
          is_default = EXCLUDED.is_default,
          is_system = true,
          updated_at = NOW();
      `;
      routineCount++;

      for (const rex of routine.exercises) {
        await sql`
          INSERT INTO workout_routine_exercises (
            id,
            routine_id,
            prep_exercise_id,
            exercise_name,
            section_type,
            warmup_category,
            body_region,
            tracking_type,
            loading_type,
            order_index,
            target_sets,
            target_reps,
            target_duration_seconds,
            target_weight,
            is_unilateral,
            notes
          ) VALUES (
            ${rex.id},
            ${routine.id},
            ${rex.prepExerciseId ?? null},
            ${rex.exerciseName},
            ${rex.sectionType},
            ${rex.warmupCategory ?? null},
            ${rex.bodyRegion},
            ${rex.trackingType},
            ${rex.loadingType},
            ${rex.orderIndex},
            ${rex.targetSets},
            ${rex.targetReps ?? null},
            ${rex.targetDurationSeconds ?? null},
            ${rex.targetWeight ?? null},
            ${rex.isUnilateral},
            ${rex.notes ?? null}
          )
          ON CONFLICT (id) DO UPDATE SET
            prep_exercise_id = EXCLUDED.prep_exercise_id,
            exercise_name = EXCLUDED.exercise_name,
            section_type = EXCLUDED.section_type,
            warmup_category = EXCLUDED.warmup_category,
            body_region = EXCLUDED.body_region,
            tracking_type = EXCLUDED.tracking_type,
            loading_type = EXCLUDED.loading_type,
            order_index = EXCLUDED.order_index,
            target_sets = EXCLUDED.target_sets,
            target_reps = EXCLUDED.target_reps,
            target_duration_seconds = EXCLUDED.target_duration_seconds,
            target_weight = EXCLUDED.target_weight,
            is_unilateral = EXCLUDED.is_unilateral,
            notes = EXCLUDED.notes;
        `;
        routineExCount++;
      }
    }

    console.log(
      `Migration complete: ${prepCount} prep exercises, ${routineCount} system routines, ${routineExCount} routine exercises verified.`
    );
  } catch (err) {
    console.error("Failed to migrate warmup/mobility lifecycle:", err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

migrateWarmupMobility();
