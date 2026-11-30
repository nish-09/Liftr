import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const dbUrl = process.env.DATABASE_URL!;

const sql = postgres(dbUrl, { prepare: false });

async function runEndToEndVerification() {
  console.log("=== STARTING TWO-ACCOUNT PERSISTENCE & ISOLATION VERIFICATION ===");

  const timestamp = Date.now();
  const userAEmail = `athlete.a.${timestamp}@test.liftr.app`;
  const userBEmail = `athlete.b.${timestamp}@test.liftr.app`;
  const testPassword = "StrongPassword#2026!";

  // Create isolated clients for User A and User B
  const clientA = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const clientB = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Use Supabase Admin (service_role) to create test users without triggering email rate limits
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // 1. CREATE USER A (Admin API avoids rate limit)
    console.log(`\n[STEP 1] Creating User A (${userAEmail}) via Admin API...`);
    const { data: authA, error: errA } = await adminClient.auth.admin.createUser({
      email: userAEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { display_name: "Athlete Alpha" },
    });
    if (errA || !authA.user) throw new Error(`User A creation failed: ${errA?.message}`);
    const userAId = authA.user.id;
    console.log(`User A registered with ID: ${userAId}`);

    // Verify User A profile auto-created by PostgreSQL trigger
    const profileA = await sql`SELECT * FROM public.profiles WHERE id = ${userAId}`;
    if (profileA.length === 0) throw new Error("CRITICAL: User A profile was not created by trigger!");
    console.log(`PASS: User A profile auto-created: ${profileA[0].email} (${profileA[0].display_name})`);

    // 2. CREATE USER B
    console.log(`\n[STEP 2] Creating User B (${userBEmail}) via Admin API...`);
    const { data: authB, error: errB } = await adminClient.auth.admin.createUser({
      email: userBEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { display_name: "Athlete Beta" },
    });
    if (errB || !authB.user) throw new Error(`User B creation failed: ${errB?.message}`);
    const userBId = authB.user.id;
    console.log(`User B registered with ID: ${userBId}`);

    const profileB = await sql`SELECT * FROM public.profiles WHERE id = ${userBId}`;
    if (profileB.length === 0) throw new Error("CRITICAL: User B profile was not created by trigger!");
    console.log(`PASS: User B profile auto-created: ${profileB[0].email} (${profileB[0].display_name})`);

    // Login User A session
    console.log("\n[STEP 3] Signing in User A to get authenticated session...");
    const { data: sessionA, error: loginErrA } = await clientA.auth.signInWithPassword({
      email: userAEmail,
      password: testPassword,
    });
    if (loginErrA || !sessionA.session) throw new Error(`Login A failed: ${loginErrA?.message}`);

    // Login User B session
    console.log("[STEP 4] Signing in User B to get authenticated session...");
    const { data: sessionB, error: loginErrB } = await clientB.auth.signInWithPassword({
      email: userBEmail,
      password: testPassword,
    });
    if (loginErrB || !sessionB.session) throw new Error(`Login B failed: ${loginErrB?.message}`);

    // 3. USER A: CREATE WORKOUT PLAN, PLAN DAY, PLAN EXERCISE
    console.log("\n[STEP 5] User A: Creating Workout Plan & Exercises in Supabase...");
    const planAId = crypto.randomUUID();
    const dayAId = crypto.randomUUID();
    const planExerciseAId = crypto.randomUUID();
    const exerciseId = "00000000-0000-0000-0000-000000000101"; // Barbell Bench Press (System)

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
    console.log("PASS: User A workout plan created in Supabase PostgreSQL!");

    // 4. USER A: LOG COMPLETED WORKOUT SESSION & SET LOGS
    console.log("\n[STEP 6] User A: Logging Workout Session & Sets in Supabase...");
    const sessionRecordAId = crypto.randomUUID();
    const sessionExerciseRecordAId = crypto.randomUUID();
    const setLogRecordAId = crypto.randomUUID();

    const { error: insSessErr } = await clientA.from("workout_sessions").insert({
      id: sessionRecordAId,
      user_id: userAId,
      name: "Alpha Session 1",
      plan_id: planAId,
      plan_day_id: dayAId,
      duration_seconds: 3600,
      status: "completed",
      total_volume: 3840,
    });
    if (insSessErr) throw new Error(`User A insert session failed: ${insSessErr.message}`);

    const { error: insSessExErr } = await clientA.from("session_exercises").insert({
      id: sessionExerciseRecordAId,
      session_id: sessionRecordAId,
      exercise_id: exerciseId,
      order_in_session: 1,
      is_completed: true,
    });
    if (insSessExErr) throw new Error(`User A insert session_exercise failed: ${insSessExErr.message}`);

    const { error: insSetErr } = await clientA.from("set_logs").insert({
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
    if (insSetErr) throw new Error(`User A insert set_log failed: ${insSetErr.message}`);
    console.log("PASS: User A workout session and sets persisted in Supabase!");

    // 5. USER A: LOG WEIGHT & MEASUREMENT
    console.log("\n[STEP 7] User A: Logging Weight & Body Measurement...");
    const weightLogAId = crypto.randomUUID();
    const { error: insWeightErr } = await clientA.from("weight_logs").insert({
      id: weightLogAId,
      user_id: userAId,
      weight: 78.5,
      unit: "kg",
      recorded_at: "2026-11-30",
    });
    if (insWeightErr) throw new Error(`User A insert weight failed: ${insWeightErr.message}`);
    console.log("PASS: User A weight log persisted!");

    // 6. CROSS-USER ISOLATION TESTS: USER B CANNOT ACCESS USER A DATA
    console.log("\n[STEP 8] Security Test: User B attempting to access User A's data...");

    // Test 6.1: User B cannot select User A's profile
    const { data: readProfileA } = await clientB.from("profiles").select("*").eq("id", userAId);
    if (readProfileA && readProfileA.length > 0) {
      throw new Error("SECURITY BREACH: User B read User A's profile!");
    }
    console.log("PASS: User B cannot read User A's profile (RLS blocked).");

    // Test 6.2: User B cannot select User A's workout plans
    const { data: readPlanA } = await clientB.from("workout_plans").select("*").eq("id", planAId);
    if (readPlanA && readPlanA.length > 0) {
      throw new Error("SECURITY BREACH: User B read User A's workout plan!");
    }
    console.log("PASS: User B cannot read User A's workout plans.");

    // Test 6.3: User B cannot select User A's sessions
    const { data: readSessA } = await clientB.from("workout_sessions").select("*").eq("id", sessionRecordAId);
    if (readSessA && readSessA.length > 0) {
      throw new Error("SECURITY BREACH: User B read User A's workout session!");
    }
    console.log("PASS: User B cannot read User A's workout sessions.");

    // Test 6.4: User B cannot select User A's set logs
    const { data: readSetA } = await clientB.from("set_logs").select("*").eq("id", setLogRecordAId);
    if (readSetA && readSetA.length > 0) {
      throw new Error("SECURITY BREACH: User B read User A's set logs!");
    }
    console.log("PASS: User B cannot read User A's set logs.");

    // Test 6.5: User B cannot select User A's weight logs
    const { data: readWeightA } = await clientB.from("weight_logs").select("*").eq("id", weightLogAId);
    if (readWeightA && readWeightA.length > 0) {
      throw new Error("SECURITY BREACH: User B read User A's weight logs!");
    }
    console.log("PASS: User B cannot read User A's weight logs.");

    // Test 6.6: User B cannot modify User A's plan
    const { data: updatePlanRes, error: updatePlanErr } = await clientB
      .from("workout_plans")
      .update({ name: "Hacked by B" })
      .eq("id", planAId)
      .select();
    if (updatePlanRes && updatePlanRes.length > 0) {
      throw new Error("SECURITY BREACH: User B modified User A's plan!");
    }
    console.log("PASS: User B cannot update User A's plan.");

    // Test 6.7: User B cannot insert with User A's user_id
    const { error: spoofErr } = await clientB.from("workout_plans").insert({
      id: crypto.randomUUID(),
      user_id: userAId, // Spoofed User A ID
      name: "Spoofed Plan",
    });
    if (!spoofErr) {
      throw new Error("SECURITY BREACH: User B inserted record with User A's user_id!");
    }
    console.log("PASS: User B cannot insert records with User A's user_id (RLS check rejected).");

    // 7. USER B: CAN CREATE AND READ THEIR OWN INDEPENDENT DATA
    console.log("\n[STEP 9] User B: Creating their own independent data...");
    const planBId = crypto.randomUUID();
    const { error: insPlanBErr } = await clientB.from("workout_plans").insert({
      id: planBId,
      user_id: userBId,
      name: "Beta 3-Day Full Body",
    });
    if (insPlanBErr) throw new Error(`User B insert plan failed: ${insPlanBErr.message}`);

    const { data: readPlanB } = await clientB.from("workout_plans").select("*").eq("id", planBId);
    if (!readPlanB || readPlanB.length === 0) throw new Error("User B could not read own plan!");
    console.log("PASS: User B successfully reads their own plan.");

    // 8. DATA RETRIEVAL AFTER SIMULATED RE-LOGIN FOR USER A
    console.log("\n[STEP 10] Simulating User A log-out and re-login data hydration...");
    const { data: rehydratedPlansA } = await clientA
      .from("workout_plans")
      .select("*, plan_days(*, plan_exercises(*))")
      .eq("user_id", userAId);
    if (!rehydratedPlansA || rehydratedPlansA.length === 0) {
      throw new Error("User A failed to retrieve plans on re-login!");
    }
    console.log(`PASS: User A rehydrated ${rehydratedPlansA.length} plan with ${rehydratedPlansA[0].plan_days.length} days!`);

    const { data: rehydratedSessionsA } = await clientA
      .from("workout_sessions")
      .select("*, session_exercises(*, set_logs(*))")
      .eq("user_id", userAId);
    if (!rehydratedSessionsA || rehydratedSessionsA.length === 0) {
      throw new Error("User A failed to retrieve sessions on re-login!");
    }
    console.log(`PASS: User A rehydrated ${rehydratedSessionsA.length} session with ${rehydratedSessionsA[0].session_exercises[0].set_logs.length} sets!`);

    console.log("\n=== ALL PERSISTENCE, RLS, AND ISOLATION VERIFICATIONS PASSED ===");

  } finally {
    await sql.end();
  }
}

runEndToEndVerification().catch((err) => {
  console.error("\nTEST SUITE FAILED:", err);
  process.exit(1);
});
