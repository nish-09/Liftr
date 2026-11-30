import postgres from "postgres";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";

dotenv.config({ path: ".env.local" });

const sql = postgres(process.env.DATABASE_URL!, { prepare: false });

async function applyRLS() {
  try {
    console.log("Applying complete RLS security policies...");
    const rlsSql = fs.readFileSync(path.join(process.cwd(), "src/lib/db/rls.sql"), "utf-8");
    await sql.unsafe(rlsSql);
    console.log("RLS policies applied successfully!");

    // Query pg_policies to list active policies
    const policies = await sql`
      SELECT tablename, policyname, cmd 
      FROM pg_policies 
      WHERE schemaname = 'public' 
      ORDER BY tablename, policyname;
    `;
    console.log(`\nActive RLS Policies count: ${policies.length}`);
    for (const p of policies) {
      console.log(`- [${p.tablename}] ${p.cmd}: ${p.policyname}`);
    }

    await sql.end();
  } catch (err) {
    console.error("Error applying RLS:", err);
    await sql.end();
    process.exit(1);
  }
}

applyRLS();
