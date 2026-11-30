import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const sql = postgres(process.env.DATABASE_URL!, { prepare: false });

async function migrateColumns() {
  try {
    console.log("Adding optional technique/superset columns to plan_exercises and session_exercises...");

    await sql.unsafe(`
      ALTER TABLE plan_exercises ADD COLUMN IF NOT EXISTS set_type text DEFAULT 'normal';
      ALTER TABLE plan_exercises ADD COLUMN IF NOT EXISTS warmup_sets integer DEFAULT 0;
      ALTER TABLE plan_exercises ADD COLUMN IF NOT EXISTS drop_sets integer DEFAULT 0;
      ALTER TABLE plan_exercises ADD COLUMN IF NOT EXISTS superset_group text;

      ALTER TABLE session_exercises ADD COLUMN IF NOT EXISTS superset_group text;
    `);

    console.log("Columns successfully ensured!");
    await sql.end();
  } catch (err) {
    console.error("Migration error:", err);
    await sql.end();
    process.exit(1);
  }
}

migrateColumns();
