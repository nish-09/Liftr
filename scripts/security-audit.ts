import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { loadAndAssertLocalTestEnv, assertSafeLocalTestEmail } from "./lib/testEnvGuard";
import {
  sanitizeInternalRedirectPath,
  parseSafeHostFromUrl,
  normalizeAuthErrorMessage,
} from "../src/lib/security/redirects";
import {
  csvWorkoutRowSchema,
  isValidUuid,
  MAX_CSV_IMPORT_ROWS,
  validateOfflineOperationPayload,
} from "../src/lib/validation/schemas";
import { parseCSV } from "../src/lib/export/dataHandler";
import { resolveActiveWorkoutRecovery } from "../src/lib/sync/workoutRecovery";
import type { WorkoutSessionItem } from "../src/types";

const UNIT_ONLY = process.argv.includes("--unit-only");

async function runSecurityAudit() {
  console.log("=== 1. AUTHENTICATION, OPEN REDIRECT & ENUMERATION TESTS ===");

  assert.equal(sanitizeInternalRedirectPath("/overview"), "/overview");
  assert.equal(sanitizeInternalRedirectPath("/nutrition?tab=diary"), "/nutrition?tab=diary");
  assert.equal(sanitizeInternalRedirectPath("https://evil.com/phish"), "/overview");
  assert.equal(sanitizeInternalRedirectPath("//evil.com/steal"), "/overview");
  assert.equal(sanitizeInternalRedirectPath("/\\evil.com"), "/overview");
  assert.equal(sanitizeInternalRedirectPath("/overview\r\nSet-Cookie: a=b"), "/overview");
  assert.equal(sanitizeInternalRedirectPath("javascript:alert(1)"), "/overview");
  assert.equal(parseSafeHostFromUrl("https://liftr-workout.vercel.app"), "liftr-workout.vercel.app");
  assert.equal(parseSafeHostFromUrl("javascript:alert(1)"), null);
  assert.equal(parseSafeHostFromUrl("not a url"), null);

  // Ensure signup/signin never expose account existence phrases like "User already registered"
  const dupSignupMsg = normalizeAuthErrorMessage("signup", {
    message: "User already registered",
    status: 400,
  });
  assert.equal(dupSignupMsg.toLowerCase().includes("already registered"), false);
  const signinUnconfirmed = normalizeAuthErrorMessage("signin", {
    message: "Email not confirmed",
    status: 400,
  });
  assert.equal(signinUnconfirmed.toLowerCase().includes("not confirmed"), false);
  console.log("PASS: Redirect sanitization, host validation & enumeration normalization passed!");

  console.log("\n=== 2. INPUT VALIDATION, PROTOTYPE POLLUTION & CSV ABUSE TESTS ===");
  assert.equal(isValidUuid("11111111-1111-4111-8111-111111111111"), true);
  assert.equal(isValidUuid("11111111-1111-4111-8111-111111111111,user_id.neq.0"), false);
  assert.equal(isValidUuid("' OR '1'='1"), false);

  assert.equal(
    csvWorkoutRowSchema.safeParse({
      date: "2026-11-30",
      workoutName: "Upper Push",
      exerciseName: "Bench Press",
      weight: 80,
      reps: 8,
      setNumber: 1,
    }).success,
    true
  );

  // Reject SQLi/malformed dates & out-of-range metrics
  assert.equal(
    csvWorkoutRowSchema.safeParse({
      date: "not-a-date",
      workoutName: "Upper Push",
      exerciseName: "Bench Press",
      weight: 80,
      reps: 8,
      setNumber: 1,
    }).success,
    false
  );
  assert.equal(
    csvWorkoutRowSchema.safeParse({
      date: "2026-11-30",
      workoutName: "Upper Push",
      exerciseName: "Bench Press",
      weight: -50,
      reps: 8,
      setNumber: 1,
    }).success,
    false
  );

  // Prototype pollution & massive CSV row cap
  const maliciousCsv = [
    "Date,__proto__,constructor,Workout Name,Exercise Name,Weight (kg),Reps",
    ...Array.from({ length: MAX_CSV_IMPORT_ROWS + 25 }, () => "2026-11-30,bad1,bad2,Push,Bench,60,10"),
  ].join("\n");
  const parsedMalicious = parseCSV(maliciousCsv);
  assert.equal(parsedMalicious.rows.length, MAX_CSV_IMPORT_ROWS);
  assert.equal(parsedMalicious.headers.includes("__proto__"), false);
  assert.equal(parsedMalicious.headers.includes("constructor"), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  console.log("PASS: Zod boundaries, prototype guard & CSV import caps passed!");

  console.log("\n=== 3. OFFLINE INDEXEDDB TAMPERING & CROSS-USER ISOLATION TESTS ===");
  const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  const crossUserTampered = validateOfflineOperationPayload("workout", userA, {
    id: "11111111-1111-4111-8111-111111111111",
    userId: userB, // Tampered owner
    name: "Hijacked Workout",
    startedAt: "2026-11-30T10:00:00.000Z",
    durationSeconds: 120,
    status: "active",
    totalVolume: 0,
    exercises: [],
  });
  assert.equal(crossUserTampered.valid, false);

  const negativeVolumeTampered = validateOfflineOperationPayload("workout", userA, {
    id: "11111111-1111-4111-8111-111111111111",
    userId: userA,
    name: "Corrupt Workout",
    startedAt: "2026-11-30T10:00:00.000Z",
    durationSeconds: -10,
    status: "active",
    totalVolume: -500,
    exercises: [],
  });
  assert.equal(negativeVolumeTampered.valid, false);

  const validOfflineOp = validateOfflineOperationPayload("workout", userA, {
    id: "11111111-1111-4111-8111-111111111111",
    userId: userA,
    name: "Leg Day",
    startedAt: "2026-11-30T10:00:00.000Z",
    durationSeconds: 300,
    status: "active",
    totalVolume: 1200,
    exercises: [],
  });
  assert.equal(validOfflineOp.valid, true);

  // Cross-account IndexedDB session recovery isolation
  const sessionOwnedByA: WorkoutSessionItem = {
    id: "sess-iso-1",
    userId: userA,
    name: "Private A Session",
    startedAt: "2026-11-30T10:00:00.000Z",
    durationSeconds: 60,
    status: "active",
    totalVolume: 0,
    exercises: [],
  };
  const recoveryForB = resolveActiveWorkoutRecovery({
    authenticatedUserId: userB,
    localIndexedDbSession: sessionOwnedByA,
    zustandSession: null,
    cloudActiveSession: null,
    cloudCompletedIds: new Set(),
    cloudDiscardedIds: new Set(),
  });
  assert.equal(recoveryForB.session, null);
  assert.equal(recoveryForB.shouldClearLocal, true);
  console.log("PASS: Offline payload validation & cross-user recovery isolation passed!");

  console.log("\n=== 4. SECURITY HEADERS, BUNDLE & TEST ENV GUARD AUDIT ===");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nextCfg = require(path.resolve(process.cwd(), "next.config.js"));
  assert.equal(nextCfg.poweredByHeader, false);
  assert.equal(nextCfg.productionBrowserSourceMaps, false);
  const headersList = await nextCfg.headers();
  const rootHeaders = headersList[0].headers as Array<{ key: string; value: string }>;
  const cspHeader = rootHeaders.find((h) => h.key === "Content-Security-Policy")?.value || "";
  assert.ok(cspHeader.includes("frame-ancestors 'none'"));
  assert.ok(cspHeader.includes("object-src 'none'"));
  assert.ok(cspHeader.includes("form-action 'self'"));
  assert.ok(rootHeaders.some((h) => h.key === "X-Content-Type-Options" && h.value === "nosniff"));
  assert.ok(rootHeaders.some((h) => h.key === "X-Frame-Options" && h.value === "DENY"));
  assert.ok(rootHeaders.some((h) => h.key === "Cross-Origin-Opener-Policy" && h.value === "same-origin"));

  // Ensure dangerouslySetInnerHTML never exists in src/
  const walkSrc = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walkSrc(full);
      return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
    });
  for (const file of walkSrc(path.resolve(process.cwd(), "src"))) {
    const content = fs.readFileSync(file, "utf8");
    assert.equal(
      content.includes("dangerouslySetInnerHTML"),
      false,
      `Forbidden dangerouslySetInnerHTML found in ${file}`
    );
    assert.equal(
      content.includes("SUPABASE_SERVICE_ROLE_KEY"),
      false,
      `Service role key reference forbidden inside client/src code: ${file}`
    );
  }

  // TestEnvGuard checks
  assert.throws(() => assertSafeLocalTestEmail("attacker@gmail.com"));
  assert.throws(() => assertSafeLocalTestEmail("user@example.com"));
  assertSafeLocalTestEmail("sec.a@test.liftr.local");
  console.log("PASS: Headers, static XSS/secret absence & testEnvGuard checks passed!");

  if (UNIT_ONLY) {
    console.log("\n=== SECURITY AUDIT UNIT SUITE PASSED (--unit-only; Local DB penetration tests skipped) ===");
    return;
  }

  console.log("\n=== 5. ISOLATED LOCAL SUPABASE PENETRATION & RLS TESTS ===");
  const { supabaseUrl, anonKey, serviceRoleKey } = loadAndAssertLocalTestEnv();
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const anonClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const clientA = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const clientB = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });

  // 5A. Unauthenticated anon client must see 0 rows in all private user tables
  const privateTables = [
    "profiles",
    "user_preferences",
    "user_body_profiles",
    "weight_logs",
    "body_measurements",
    "workout_plans",
    "workout_sessions",
    "set_logs",
    "personal_records",
    "meal_logs",
    "water_logs",
    "daily_step_logs",
    "activity_logs",
    "workout_session_sections",
    "workout_section_set_logs",
  ];
  for (const table of privateTables) {
    const { data, error } = await anonClient.from(table).select("*").limit(5);
    assert.ok(
      error || !data || data.length === 0,
      `Anon access must fail or return 0 rows for private table ${table}`
    );
  }

  // 5B. Provision isolated User A & User B
  const pw = "SecAudit#2026!";
  const emailA = "sec.a@test.liftr.local";
  const emailB = "sec.b@test.liftr.local";
  assertSafeLocalTestEmail(emailA);
  assertSafeLocalTestEmail(emailB);

  const { data: usersList } = await admin.auth.admin.listUsers();
  for (const u of usersList?.users || []) {
    if (u.email === emailA || u.email === emailB) {
      await admin.auth.admin.deleteUser(u.id);
    }
  }
  const { data: uA } = await admin.auth.admin.createUser({ email: emailA, password: pw, email_confirm: true });
  const { data: uB } = await admin.auth.admin.createUser({ email: emailB, password: pw, email_confirm: true });
  assert.ok(uA.user && uB.user);

  await clientA.auth.signInWithPassword({ email: emailA, password: pw });
  await clientB.auth.signInWithPassword({ email: emailB, password: pw });

  // User A creates private workout session, custom routine & weight log
  const sessAId = crypto.randomUUID();
  const routineAId = crypto.randomUUID();
  const { error: insSessErr } = await clientA.from("workout_sessions").insert({
    id: sessAId,
    user_id: uA.user.id,
    name: "User A Confidential Session ' OR '1'='1",
    started_at: new Date().toISOString(),
    status: "completed",
    duration_seconds: 1200,
    total_volume: 1000,
  });
  assert.equal(insSessErr, null);

  const { error: insRoutineErr } = await clientA.from("workout_routines").insert({
    id: routineAId,
    user_id: uA.user.id,
    name: "Private A Routine",
    routine_type: "warmup",
    is_system: false,
  });
  assert.equal(insRoutineErr, null);

  // User B attempts IDOR reads, updates, deletes, and cross-tenant FK linking
  const { data: bReadsA } = await clientB.from("workout_sessions").select("*").eq("id", sessAId);
  assert.equal(bReadsA?.length ?? 0, 0);

  const { data: bUpdatesA } = await clientB
    .from("workout_sessions")
    .update({ name: "Pwned" })
    .eq("id", sessAId)
    .select();
  assert.equal(bUpdatesA?.length ?? 0, 0);

  const { data: bDeletesA } = await clientB
    .from("workout_sessions")
    .delete()
    .eq("id", sessAId)
    .select();
  assert.equal(bDeletesA?.length ?? 0, 0);

  // User B tries to link User A's private routine ID onto User B's workout_session
  const { error: crossFkErr } = await clientB.from("workout_sessions").insert({
    id: crypto.randomUUID(),
    user_id: uB.user.id,
    name: "Cross-tenant FK Attempt",
    started_at: new Date().toISOString(),
    warmup_routine_id: routineAId,
  });
  assert.ok(crossFkErr, "RLS WITH CHECK must block linking another user's private routine");

  // Clean up test accounts
  await admin.auth.admin.deleteUser(uA.user.id);
  await admin.auth.admin.deleteUser(uB.user.id);
  console.log("PASS: Isolated local Supabase RLS & IDOR penetration tests passed!");
}

runSecurityAudit().catch((err) => {
  console.error("SECURITY AUDIT FAILED:", err);
  process.exit(1);
});
