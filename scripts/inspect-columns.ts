import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const sql = postgres(process.env.DATABASE_URL!, { prepare: false });

async function check() {
  const planExCols = await sql`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'plan_exercises'
    ORDER BY ordinal_position
  `;
  console.log("plan_exercises cols:", planExCols.map(r => `${r.column_name} (${r.data_type})`));

  const sessExCols = await sql`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'session_exercises'
    ORDER BY ordinal_position
  `;
  console.log("session_exercises cols:", sessExCols.map(r => `${r.column_name} (${r.data_type})`));

  const setLogCols = await sql`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'set_logs'
    ORDER BY ordinal_position
  `;
  console.log("set_logs cols:", setLogCols.map(r => `${r.column_name} (${r.data_type})`));

  await sql.end();
}

check();
