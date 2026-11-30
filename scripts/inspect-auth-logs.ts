import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
const sql = postgres(process.env.DATABASE_URL!, { prepare: false });

async function inspectAuth() {
  const users = await sql`
    SELECT id, email, created_at, email_confirmed_at, confirmation_sent_at, recovery_sent_at
    FROM auth.users
    ORDER BY created_at DESC
  `;
  console.log("=== auth.users ===");
  for (const u of users) {
    console.log({
      id: u.id,
      email: u.email,
      created_at: u.created_at,
      email_confirmed_at: u.email_confirmed_at,
      confirmation_sent_at: u.confirmation_sent_at,
      recovery_sent_at: u.recovery_sent_at,
    });
  }

  const logs = await sql`
    SELECT created_at, payload
    FROM auth.audit_log_entries
    ORDER BY created_at DESC
    LIMIT 40
  `;
  console.log("\n=== auth.audit_log_entries (latest 40) ===");
  for (const l of logs) {
    console.log(l.created_at, JSON.stringify(l.payload));
  }

  await sql.end();
}

inspectAuth().catch((e) => {
  console.error(e);
  process.exit(1);
});
