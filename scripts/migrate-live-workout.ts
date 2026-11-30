import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const sql = postgres(process.env.DATABASE_URL!, { prepare: false });

async function migrateLiveWorkoutColumns() {
  try {
    console.log("Applying live workout timer, preferences, and exercise override columns...");

    await sql.unsafe(`
      -- 1. User Preferences: optional Screen Wake Lock preference
      ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS keep_screen_awake boolean DEFAULT false NOT NULL;

      -- 2. Exercises: optional per-exercise rep ranges & nullable overrides
      ALTER TABLE exercises ADD COLUMN IF NOT EXISTS default_min_reps integer;
      ALTER TABLE exercises ADD COLUMN IF NOT EXISTS default_max_reps integer;
      ALTER TABLE exercises ALTER COLUMN default_rest_duration DROP NOT NULL;
      ALTER TABLE exercises ALTER COLUMN progression_increment DROP NOT NULL;

      -- 3. Workout Sessions: timestamp-based timer & pause recovery fields
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS is_paused boolean DEFAULT false NOT NULL;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS accumulated_elapsed_ms integer DEFAULT 0 NOT NULL;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS current_segment_started_at bigint;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS paused_at bigint;

      -- 4. Session Exercises: persist resolved min/max reps & increment per session exercise
      ALTER TABLE session_exercises ADD COLUMN IF NOT EXISTS min_reps integer;
      ALTER TABLE session_exercises ADD COLUMN IF NOT EXISTS max_reps integer;
      ALTER TABLE session_exercises ADD COLUMN IF NOT EXISTS rest_duration integer;
      ALTER TABLE session_exercises ADD COLUMN IF NOT EXISTS progression_increment numeric(5,2);
    `);

    console.log("Live workout columns migrated successfully!");
    await sql.end();
  } catch (err) {
    console.error("Migration error:", err);
    await sql.end();
    process.exit(1);
  }
}

migrateLiveWorkoutColumns();
