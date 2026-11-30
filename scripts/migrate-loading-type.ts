import postgres from "postgres";
import * as dotenv from "dotenv";
import * as fs from "node:fs";
import * as path from "node:path";
import { DEFAULT_SYSTEM_EXERCISES } from "../src/lib/constants/defaultExercises";
import { resolveExerciseLoadingType } from "../src/lib/config/exerciseConfig";

dotenv.config({ path: ".env.local" });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set in .env.local");
  process.exit(1);
}

const sql = postgres(connectionString, { prepare: false });

async function migrateLoadingType() {
  try {
    console.log("Applying additive exercises.loading_type column & backfill...");
    const migrationSql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/20261201000002_exercise_loading_type.sql"
      ),
      "utf-8"
    );

    await sql.unsafe(migrationSql);

    let seeded = 0;
    for (const ex of DEFAULT_SYSTEM_EXERCISES) {
      const resolvedLoading = resolveExerciseLoadingType(ex);
      await sql`
        INSERT INTO exercises (
          id,
          user_id,
          name,
          primary_muscle_group,
          target_muscle_part,
          secondary_muscle_groups,
          equipment,
          loading_type,
          weight_unit,
          default_rest_duration,
          progression_increment,
          default_min_reps,
          default_max_reps,
          description,
          is_system,
          is_favorite,
          is_archived
        ) VALUES (
          ${ex.id},
          NULL,
          ${ex.name},
          ${ex.primaryMuscleGroup},
          ${ex.targetMusclePart || null},
          ${sql.json(ex.secondaryMuscleGroups)},
          ${ex.equipment},
          ${resolvedLoading},
          ${ex.weightUnit},
          ${ex.defaultRestDuration ?? null},
          ${ex.progressionIncrement ?? null},
          ${ex.defaultMinReps ?? null},
          ${ex.defaultMaxReps ?? null},
          ${ex.description || null},
          true,
          ${ex.isFavorite},
          false
        )
        ON CONFLICT (id) DO UPDATE SET
          loading_type = COALESCE(exercises.loading_type, EXCLUDED.loading_type),
          default_min_reps = COALESCE(exercises.default_min_reps, EXCLUDED.default_min_reps),
          default_max_reps = COALESCE(exercises.default_max_reps, EXCLUDED.default_max_reps),
          updated_at = NOW();
      `;
      seeded++;
    }

    console.log(`Updated/verified ${seeded} system exercises with loading_type.`);
  } catch (err) {
    console.error("Failed to migrate loading_type:", err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

migrateLoadingType();
