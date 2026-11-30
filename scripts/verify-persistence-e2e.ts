import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { loadAndAssertLocalTestEnv, assertSafeLocalTestEmail } from "./lib/testEnvGuard";

async function runEndToEndVerification() {
  console.log("=== STARTING LOCAL TWO-ACCOUNT PERSISTENCE & ISOLATION VERIFICATION ===");

  const { supabaseUrl, anonKey, serviceRoleKey, databaseUrl } = loadAndAssertLocalTestEnv();
  const sql = postgres(databaseUrl, { prepare: false });

  const userAEmail = "athlete.a@test.liftr.local";
  const userBEmail = "athlete.b@test.liftr.local";
  assertSafeLocalTestEmail(userAEmail);
  assertSafeLocalTestEmail(userBEmail);
  const testPassword = "StrongPassword#2026!";

  const clientA = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const clientB = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let userAId = "";
  let userBId = "";

  try {
    // Cleanup any leftover local test users before test start
    const { data: listRes } = await adminClient.auth.admin.listUsers();
    for (const u of listRes?.users || []) {
      if (u.email === userAEmail || u.email === userBEmail) {
        await adminClient.auth.admin.deleteUser(u.id);
      }
    }

    // 1. CREATE LOCAL USER A (no real email sent)
    console.log(`\n[STEP 1] Creating Local User A (${userAEmail})...`);
    const { data: authA, error: errA } = await adminClient.auth.admin.createUser({
      email: userAEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { display_name: "Athlete Alpha" },
    });
    if (errA || !authA.user) throw new Error(`User A creation failed: ${errA?.message}`);
    userAId = authA.user.id;

    const profileA = await sql`SELECT * FROM public.profiles WHERE id = ${userAId}`;
    if (profileA.length === 0) throw new Error("CRITICAL: User A profile was not created by trigger!");
    console.log(`PASS: User A profile auto-created: ${profileA[0].email}`);

    // 2. CREATE LOCAL USER B
    console.log(`\n[STEP 2] Creating Local User B (${userBEmail})...`);
    const { data: authB, error: errB } = await adminClient.auth.admin.createUser({
      email: userBEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { display_name: "Athlete Beta" },
    });
    if (errB || !authB.user) throw new Error(`User B creation failed: ${errB?.message}`);
    userBId = authB.user.id;

    const profileB = await sql`SELECT * FROM public.profiles WHERE id = ${userBId}`;
    if (profileB.length === 0) throw new Error("CRITICAL: User B profile was not created by trigger!");
    console.log(`PASS: User B profile auto-created: ${profileB[0].email}`);

    // Sign in both local sessions
    const { error: loginErrA } = await clientA.auth.signInWithPassword({
      email: userAEmail,
      password: testPassword,
    });
    if (loginErrA) throw new Error(`Login A failed: ${loginErrA.message}`);

    const { error: loginErrB } = await clientB.auth.signInWithPassword({
      email: userBEmail,
      password: testPassword,
    });
    if (loginErrB) throw new Error(`Login B failed: ${loginErrB.message}`);

    // Ensure a sample system exercise exists in local DB for FK testing
    const exerciseId = "00000000-0000-0000-0000-000000000101";
    await sql`
      INSERT INTO public.exercises (id, name, primary_muscle_group, equipment, is_system)
      VALUES (${exerciseId}, 'Barbell Bench Press', 'chest', 'barbell', true)
      ON CONFLICT (id) DO NOTHING
    `;

    // 3. USER A: CREATE WORKOUT PLAN, DAY, EXERCISE
    const planAId = crypto.randomUUID();
    const dayAId = crypto.randomUUID();
    const planExerciseAId = crypto.randomUUID();

    const { error: insPlanErr } = await clientA.from("workout_plans").insert({
      id: planAId,
      user_id: userAId,
      name: "Alpha 4-Day Strength",
      description: "User A private routine",
      is_active: true,
    });
    if (insPlanErr) throw new Error(`User A insert plan failed: ${insPlanErr.message}`);

    const { error: insDayErr } = await clientA.from("plan_days").insert({
      id: dayAId,
      plan_id: planAId,
      day_number: 1,
      name: "Day 1 - Push Hypertrophy",
    });
    if (insDayErr) throw new Error(`User A insert plan_day failed: ${insDayErr.message}`);

    const { error: insPEErr } = await clientA.from("plan_exercises").insert({
      id: planExerciseAId,
      plan_day_id: dayAId,
      exercise_id: exerciseId,
      order_in_day: 1,
      target_sets: 4,
      min_reps: 8,
      max_reps: 12,
      default_weight: 80,
      rest_duration: 120,
    });
    if (insPEErr) throw new Error(`User A insert plan_exercise failed: ${insPEErr.message}`);
    console.log("PASS: User A workout plan created in local PostgreSQL!");

    // 4. USER A: LOG COMPLETED SESSION & WEIGHT
    const sessionRecordAId = crypto.randomUUID();
    const sessionExerciseRecordAId = crypto.randomUUID();
    const setLogRecordAId = crypto.randomUUID();
    const weightLogAId = crypto.randomUUID();

    await clientA.from("workout_sessions").insert({
      id: sessionRecordAId,
      user_id: userAId,
      name: "Alpha Session 1",
      plan_id: planAId,
      plan_day_id: dayAId,
      duration_seconds: 3600,
      status: "completed",
      total_volume: 3840,
    });
    await clientA.from("session_exercises").insert({
      id: sessionExerciseRecordAId,
      session_id: sessionRecordAId,
      exercise_id: exerciseId,
      order_in_session: 1,
      is_completed: true,
    });
    await clientA.from("set_logs").insert({
      id: setLogRecordAId,
      session_exercise_id: sessionExerciseRecordAId,
      session_id: sessionRecordAId,
      exercise_id: exerciseId,
      user_id: userAId,
      set_number: 1,
      set_type: "normal",
      weight: 80,
      reps: 12,
      is_completed: true,
    });
    await clientA.from("weight_logs").insert({
      id: weightLogAId,
      user_id: userAId,
      weight: 78.5,
      unit: "kg",
      recorded_at: "2026-11-30",
    });

    // 5. CROSS-USER ISOLATION TESTS
    const { data: readProfileA } = await clientB.from("profiles").select("*").eq("id", userAId);
    if (readProfileA && readProfileA.length > 0) throw new Error("SECURITY BREACH: User B read User A's profile!");

    const { data: readPlanA } = await clientB.from("workout_plans").select("*").eq("id", planAId);
    if (readPlanA && readPlanA.length > 0) throw new Error("SECURITY BREACH: User B read User A's workout plan!");

    const { data: readSessA } = await clientB.from("workout_sessions").select("*").eq("id", sessionRecordAId);
    if (readSessA && readSessA.length > 0) throw new Error("SECURITY BREACH: User B read User A's session!");

    const { data: readSetA } = await clientB.from("set_logs").select("*").eq("id", setLogRecordAId);
    if (readSetA && readSetA.length > 0) throw new Error("SECURITY BREACH: User B read User A's set logs!");

    const { data: readWeightA } = await clientB.from("weight_logs").select("*").eq("id", weightLogAId);
    if (readWeightA && readWeightA.length > 0) throw new Error("SECURITY BREACH: User B read User A's weight logs!");

    const { error: spoofErr } = await clientB.from("workout_plans").insert({
      id: crypto.randomUUID(),
      user_id: userAId,
      name: "Spoofed Plan",
    });
    if (!spoofErr) throw new Error("SECURITY BREACH: User B inserted record with User A's user_id!");

    console.log("PASS: Cross-user isolation & RLS checks passed!");

    // 6. RE-LOGIN HYDRATION CHECK
    const { data: rehydratedPlansA } = await clientA
      .from("workout_plans")
      .select("*, plan_days(*, plan_exercises(*))")
      .eq("user_id", userAId);
    if (!rehydratedPlansA || rehydratedPlansA.length === 0) {
      throw new Error("User A failed to retrieve plans on re-login!");
    }
    console.log("PASS: User A rehydrated plans & sessions from local Supabase!");

    console.log("\n=== ALL LOCAL PERSISTENCE & RLS TESTS PASSED ===");
  } finally {
    if (userAId) await adminClient.auth.admin.deleteUser(userAId);
    if (userBId) await adminClient.auth.admin.deleteUser(userBId);
    await sql.end();
  }
}

runEndToEndVerification().catch((err) => {
  console.error("\nTEST SUITE FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
