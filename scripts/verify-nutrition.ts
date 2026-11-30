import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { loadAndAssertLocalTestEnv, assertSafeLocalTestEmail } from "./lib/testEnvGuard";
import { DEFAULT_VERIFIED_FOODS, FOOD_CATEGORIES } from "../src/lib/constants/defaultFoods";
import {
  computeNutritionForQuantity,
  getAllowedServingUnits,
  searchFoods,
  sumMealItemsNutrition,
} from "../src/lib/nutrition/units";
import { estimateNutritionTargets } from "../src/lib/nutrition/targets";
import {
  estimateActivityCaloriesBurned,
  estimateDailyStepMetrics,
  summarizeDailyEnergy,
} from "../src/lib/nutrition/activity";
import { getDateRangeDays, getLocalDateString, shiftLocalDate } from "../src/lib/nutrition/dates";
import { useNutritionStore } from "../src/stores/useNutritionStore";
import { useWaterStore } from "../src/stores/useWaterStore";
import { useActivityStore } from "../src/stores/useActivityStore";
import { useBodyStore } from "../src/stores/useBodyStore";

const UNIT_ONLY = process.argv.includes("--unit-only");

function runUnitTests() {
  console.log("=== 1. FOOD DATABASE, SEARCH & SERVING UNIT CONVERSION TESTS ===");

  // Verify curated DB coverage & attribution
  assert.ok(DEFAULT_VERIFIED_FOODS.length >= 40, "Should include comprehensive curated foods");
  const categoriesCovered = new Set(DEFAULT_VERIFIED_FOODS.map((f) => f.category));
  for (const cat of FOOD_CATEGORIES) {
    assert.ok(categoriesCovered.has(cat), `Category ${cat} should have verified foods`);
  }
  for (const food of DEFAULT_VERIFIED_FOODS) {
    assert.equal(food.isVerified, true);
    assert.ok(food.source.length > 5, `Food ${food.name} must cite composition source`);
  }

  // Alias & brand search
  const phulkaResults = searchFoods(DEFAULT_VERIFIED_FOODS, "phulka");
  assert.ok(phulkaResults.some((f) => f.name.includes("Roti")), "Alias search for phulka should find Roti");

  const andaResults = searchFoods(DEFAULT_VERIFIED_FOODS, "anda");
  assert.ok(andaResults.some((f) => f.name.includes("Egg")), "Alias search for anda should find Egg");

  const indianFoods = searchFoods(DEFAULT_VERIFIED_FOODS, "", { category: "Indian Food" });
  assert.ok(indianFoods.length >= 5);

  // Unit conversions & strict prevention of naive 1 ml = 1 g assumption
  const roti = DEFAULT_VERIFIED_FOODS.find((f) => f.name.includes("Roti"))!;
  const rotiAllowedUnits = getAllowedServingUnits(roti);
  assert.ok(rotiAllowedUnits.includes("piece"));
  assert.ok(rotiAllowedUnits.includes("g"));
  assert.equal(rotiAllowedUnits.includes("ml"), false, "Solid Roti must NOT assume 1 ml = 1 g");

  const twoRotis = computeNutritionForQuantity(roti, 2, "piece");
  assert.equal(twoRotis.calories, 208);
  assert.equal(twoRotis.protein, 6.8);

  const seventyGramsRoti = computeNutritionForQuantity(roti, 70, "g");
  assert.equal(seventyGramsRoti.calories, 208, "70g Roti must match 2x 35g piece");

  const milk = DEFAULT_VERIFIED_FOODS.find((f) => f.name.includes("Milk"))!;
  const milkAllowed = getAllowedServingUnits(milk);
  assert.ok(milkAllowed.includes("cup") && milkAllowed.includes("ml"));
  assert.equal(milkAllowed.includes("g"), false, "Liquid milk must not assume 1 g = 1 ml");
  const oneCupMilk = computeNutritionForQuantity(milk, 1, "cup"); // 240 / 250 = 0.96x
  assert.equal(oneCupMilk.calories, Math.round(152 * 0.96 * 100) / 100);

  console.log("PASS: Food DB, alias search, and strict serving unit tests passed!");

  console.log("\n=== 2. MEAL LOGGING, CUSTOM FOODS, SNAPSHOTS & SAVED MEALS TESTS ===");
  const d1 = "2026-11-30";
  const d2 = "2026-12-01";
  const nutStore = useNutritionStore.getState();

  // Create custom food -> log -> edit/delete custom food -> verify diary snapshot stays unchanged
  const customSnack = nutStore.addCustomFood({
    name: "Homemade Protein Laddu",
    brand: "Home Kitchen",
    category: "Snacks",
    servingSize: 1,
    servingUnit: "piece",
    gramsPerServing: 30,
    calories: 140,
    protein: 8,
    carbohydrates: 12,
    fat: 6,
    fibre: 2,
  });
  assert.equal(customSnack.isVerified, false);
  assert.equal(customSnack.source, "User Custom");

  const loggedCustom = nutStore.addFoodToMeal({
    logDate: d1,
    mealType: "evening_snack",
    food: customSnack,
    quantity: 2,
    unit: "piece",
  });
  assert.equal(loggedCustom.caloriesSnapshot, 280);
  assert.equal(loggedCustom.proteinSnapshot, 16);

  // Modify & then delete the underlying custom food
  nutStore.updateCustomFood(customSnack.id, { calories: 999 });
  nutStore.deleteCustomFood(customSnack.id);

  const eveningAfterCustomDel = useNutritionStore
    .getState()
    .getMealsForDate(d1)
    .find((m) => m.mealType === "evening_snack")!;
  assert.equal(
    eveningAfterCustomDel.items[0].caloriesSnapshot,
    280,
    "Deleting/updating original custom food must NEVER alter historical snapshot"
  );

  // Add Paneer Breakfast -> update quantity -> duplicate -> save meal -> apply to next day
  const paneer = DEFAULT_VERIFIED_FOODS.find((f) => f.name.includes("Paneer"))!;
  nutStore.addFoodToMeal({ logDate: d1, mealType: "breakfast", food: roti, quantity: 2, unit: "piece" });
  const paneerEntry = nutStore.addFoodToMeal({
    logDate: d1,
    mealType: "breakfast",
    food: paneer,
    quantity: 100,
    unit: "g",
  });

  const breakfastLog = useNutritionStore
    .getState()
    .getMealsForDate(d1)
    .find((m) => m.mealType === "breakfast")!;
  nutStore.updateMealLogItem(breakfastLog.id, paneerEntry.id, { quantity: 150, servingUnit: "g" });

  const updatedBreakfast = useNutritionStore
    .getState()
    .getMealsForDate(d1)
    .find((m) => m.mealType === "breakfast")!;
  const updatedPaneerItem = updatedBreakfast.items.find((i) => i.id === paneerEntry.id)!;
  assert.equal(updatedPaneerItem.caloriesSnapshot, 397.5);
  assert.equal(updatedPaneerItem.proteinSnapshot, 27.45);

  // Move one duplicated item to lunch
  nutStore.duplicateMealLogItem(updatedBreakfast.id, updatedPaneerItem.id);
  const afterDup = useNutritionStore
    .getState()
    .getMealsForDate(d1)
    .find((m) => m.mealType === "breakfast")!;
  assert.equal(afterDup.items.length, 3);
  const dupItem = afterDup.items[2];
  nutStore.updateMealLogItem(afterDup.id, dupItem.id, { targetMealType: "lunch" });
  assert.equal(
    useNutritionStore.getState().getMealsForDate(d1).find((m) => m.mealType === "lunch")?.items.length,
    1
  );

  // Save meal template & apply on d2
  const saved = nutStore.saveMealAsTemplate({
    name: "My Paneer Breakfast",
    defaultMealType: "breakfast",
    items: useNutritionStore.getState().getMealsForDate(d1).find((m) => m.mealType === "breakfast")!.items,
  });
  const appliedCount = nutStore.applySavedMeal(saved.id, d2, "breakfast");
  assert.equal(appliedCount, 2);
  const d2Breakfast = useNutritionStore.getState().getMealsForDate(d2);
  const d2Totals = sumMealItemsNutrition(d2Breakfast);
  assert.equal(d2Totals.calories, 605.5); // 208 (2 rotis) + 397.5 (150g paneer)

  // Copy meal test
  const copiedCount = nutStore.copyMealToDate({
    sourceDate: d1,
    sourceMealType: "lunch",
    targetDate: d2,
    targetMealType: "dinner",
  });
  assert.equal(copiedCount, 1);

  console.log("PASS: Meal diary CRUD, snapshots, moving, copying & saved meals passed!");

  console.log("\n=== 3. NUTRITION TARGET CALCULATOR & TARGET INVARIANCE TESTS ===");
  const est = estimateNutritionTargets({
    age: 26,
    heightCm: 175,
    weightKg: 75,
    sex: "male",
    activityLevel: "moderate",
    goalType: "muscle_gain",
  });
  // BMR = 10*75 + 6.25*175 - 5*26 + 5 = 750 + 1093.75 - 130 + 5 = 1718.75 -> 1719
  // TDEE = 1719 * 1.55 = 2664.45 -> 2664; Muscle gain +250 = 2914
  assert.equal(est.bmr, 1719);
  assert.equal(est.tdee, 2664);
  assert.equal(est.dailyCalories, 2914);

  nutStore.updateNutritionTargets({
    dailyCalories: 2450,
    proteinTarget: 150,
    carbsTarget: 280,
    fatTarget: 75,
    fibreTarget: 30,
  });
  // Logging body weight must NEVER silently overwrite nutrition targets
  useBodyStore.getState().logWeight(82, "kg", d1, "Weight check");
  assert.equal(useNutritionStore.getState().targets.dailyCalories, 2450);

  console.log("PASS: Mifflin-St Jeor target calculator & target invariance passed!");

  console.log("\n=== 4. WATER TRACKING TESTS ===");
  const waterStore = useWaterStore.getState();
  waterStore.setDailyWaterTarget(3000);
  const w1 = waterStore.addWaterLog(250, d1);
  const w2 = waterStore.addWaterLog(500, d1);
  waterStore.addWaterLog(1000, d1);
  assert.equal(waterStore.getTotalWaterMlForDate(d1), 1750);
  waterStore.updateWaterLog(w1.id, { amountMl: 350 });
  assert.equal(waterStore.getTotalWaterMlForDate(d1), 1850);
  waterStore.deleteWaterLog(w2.id);
  assert.equal(waterStore.getTotalWaterMlForDate(d1), 1350);

  console.log("PASS: Water tracking tests passed!");

  console.log("\n=== 5. STEPS, ACTIVITIES & DOUBLE-COUNTING PREVENTION TESTS ===");
  const actStore = useActivityStore.getState();

  // First daily steps log = 6,000
  const s1 = actStore.upsertDailySteps({ logDate: d1, totalSteps: 6000 });
  assert.equal(s1.success, true);

  // Accidental overwrite check -> blocked without confirmOverwrite!
  const accidental = actStore.upsertDailySteps({ logDate: d1, totalSteps: 10000 });
  assert.equal(accidental.success, false);
  assert.equal(accidental.requiresConfirmation, true);
  assert.equal(accidental.existingSteps, 6000);
  assert.equal(useActivityStore.getState().getStepLogForDate(d1)?.totalSteps, 6000);

  // Confirmed replace updates authoritative row without duplicates
  const confirmed = actStore.upsertDailySteps({
    logDate: d1,
    totalSteps: 10000,
    confirmOverwrite: true,
  });
  assert.equal(confirmed.success, true);
  assert.equal(useActivityStore.getState().stepLogs.filter((s) => s.logDate === d1).length, 1);

  // Log 30-min walk containing 3,000 steps at 70 kg body weight
  const walk = actStore.addActivityLog({
    activityType: "walking",
    activityDate: d1,
    durationMinutes: 30,
    distanceKm: 2.5,
    steps: 3000,
    includesInDailySteps: true,
    bodyWeightKg: 70,
  });
  // Speed = 5 km/h -> MET 3.5 -> 3.5 * 70 * 0.5 = 122.5 -> 123 kcal
  assert.equal(walk.estimatedCaloriesBurned, 123);

  // Fallback weight check when weight unavailable
  const runFallback = estimateActivityCaloriesBurned({
    activityType: "running",
    durationMinutes: 20,
    distanceKm: 3.0,
    bodyWeightKg: null,
  });
  assert.equal(runFallback.usedFallbackWeight, true);
  assert.equal(runFallback.weightUsedKg, 70);

  // CRITICAL DOUBLE-COUNTING TEST:
  // Daily steps = 10,000 + Walk = 3,000 steps -> authoritative total MUST be 10,000, NOT 13,000!
  // Also dailyCalorieTarget MUST stay 2450 (NOT 2450 + 123)!
  const summary = summarizeDailyEnergy({
    logDate: d1,
    mealsForDate: useNutritionStore.getState().getMealsForDate(d1),
    stepLogForDate: useActivityStore.getState().getStepLogForDate(d1),
    defaultStepTarget: 10000,
    activitiesForDate: useActivityStore.getState().getActivitiesForDate(d1),
    completedWorkoutsForDate: [],
    nutritionTarget: useNutritionStore.getState().targets,
    bodyWeightKg: 70,
  });

  assert.equal(summary.authoritativeDailySteps, 10000, "Must NEVER add activity steps onto daily total (10,000 != 13,000)");
  assert.equal(summary.activitySessionSteps, 3000);
  assert.equal(summary.estimatedActivityCalories, 123, "Must count walking activity calories ONCE");
  assert.equal(summary.dailyCalorieTarget, 2450, "Target must NEVER auto-increase from activity calories");

  const stepEst = estimateDailyStepMetrics(10000, 70);
  assert.equal(stepEst.estimatedDistanceKm, 7.5);
  assert.equal(stepEst.estimatedCaloriesBurned, 400);

  // Local date helpers sanity
  assert.equal(shiftLocalDate("2026-12-01", -1), "2026-11-30");
  assert.equal(getDateRangeDays("2026-11-30", 3).length, 3);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(getLocalDateString()));

  console.log("PASS: Steps, MET activities, and double-counting prevention passed!");
}

async function runLocalDbIntegrationTests() {
  console.log("\n=== 6. LOCAL SUPABASE RLS, MULTI-USER ISOLATION & PERSISTENCE TESTS ===");
  const env = loadAndAssertLocalTestEnv();
  const sql = postgres(env.databaseUrl, { prepare: false });
  const admin = createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const ts = Date.now();
  const emailA = `nutrition.a.${ts}@test.liftr.local`;
  const emailB = `nutrition.b.${ts}@test.liftr.local`;
  const password = "LiftrTestPassword#2026";
  assertSafeLocalTestEmail(emailA);
  assertSafeLocalTestEmail(emailB);

  const createdIds: string[] = [];

  try {
    const { data: userAData, error: errA } = await admin.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
    });
    assert.ifError(errA);
    const uidA = userAData.user.id;
    createdIds.push(uidA);

    const { data: userBData, error: errB } = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
    });
    assert.ifError(errB);
    const uidB = userBData.user.id;
    createdIds.push(uidB);

    const clientA = createClient(env.supabaseUrl, env.anonKey, { auth: { persistSession: false } });
    const clientB = createClient(env.supabaseUrl, env.anonKey, { auth: { persistSession: false } });

    await clientA.auth.signInWithPassword({ email: emailA, password });
    await clientB.auth.signInWithPassword({ email: emailB, password });

    // User A inserts custom food, meal log, water log, step log, activity log, nutrition target
    const customFoodId = crypto.randomUUID();
    const { error: foodErr } = await clientA.from("food_items").insert({
      id: customFoodId,
      user_id: uidA,
      name: "Account A Custom Dal",
      category: "Indian Food",
      serving_size: 100,
      serving_unit: "g",
      calories: 120,
      protein: 7,
      carbohydrates: 20,
      fat: 1,
      fibre: 4,
      source: "User Custom",
      is_verified: false,
    });
    assert.ifError(foodErr);

    const mealId = crypto.randomUUID();
    const { error: mealErr } = await clientA.from("meal_logs").insert({
      id: mealId,
      user_id: uidA,
      log_date: "2026-11-30",
      meal_type: "lunch",
    });
    assert.ifError(mealErr);

    const { error: waterErr } = await clientA.from("water_logs").insert({
      id: crypto.randomUUID(),
      user_id: uidA,
      log_date: "2026-11-30",
      amount_ml: 500,
    });
    assert.ifError(waterErr);

    const { error: stepErr } = await clientA.from("daily_step_logs").upsert(
      {
        user_id: uidA,
        log_date: "2026-11-30",
        total_steps: 9000,
        step_target: 10000,
      },
      { onConflict: "user_id,log_date" }
    );
    assert.ifError(stepErr);

    const { error: actErr } = await clientA.from("activity_logs").insert({
      id: crypto.randomUUID(),
      user_id: uidA,
      activity_type: "walking",
      activity_date: "2026-11-30",
      duration_minutes: 30,
      distance_km: 2.4,
      steps: 3000,
      estimated_calories_burned: 123,
    });
    assert.ifError(actErr);

    // User B MUST NOT read any of Account A's records
    const { data: bFoods } = await clientB.from("food_items").select("*").eq("id", customFoodId);
    assert.equal(bFoods?.length || 0, 0, "RLS must hide User A custom foods from User B");

    const { data: bMeals } = await clientB.from("meal_logs").select("*").eq("user_id", uidA);
    assert.equal(bMeals?.length || 0, 0, "RLS must hide User A meals from User B");

    const { data: bWater } = await clientB.from("water_logs").select("*").eq("user_id", uidA);
    assert.equal(bWater?.length || 0, 0, "RLS must hide User A water logs from User B");

    const { data: bSteps } = await clientB.from("daily_step_logs").select("*").eq("user_id", uidA);
    assert.equal(bSteps?.length || 0, 0, "RLS must hide User A step logs from User B");

    const { data: bActs } = await clientB.from("activity_logs").select("*").eq("user_id", uidA);
    assert.equal(bActs?.length || 0, 0, "RLS must hide User A activities from User B");

    // User B MUST NOT modify verified global food_items
    const { data: verifiedUpdate } = await clientB
      .from("food_items")
      .update({ calories: 9999 })
      .eq("is_verified", true)
      .select();
    assert.equal(verifiedUpdate?.length || 0, 0, "Verified global foods must be immutable");

    console.log("PASS: Local multi-user RLS isolation and persistence verified!");
  } finally {
    for (const id of createdIds) {
      await admin.auth.admin.deleteUser(id);
    }
    await sql.end();
  }
}

async function main() {
  runUnitTests();
  if (UNIT_ONLY) {
    console.log("\n=== NUTRITION UNIT TESTS PASSED (--unit-only; DB tests skipped) ===");
    return;
  }
  await runLocalDbIntegrationTests();
  console.log("\n=== ALL NUTRITION UNIT + LOCAL DB TESTS PASSED ===");
}

main().catch((err) => {
  console.error("VERIFICATION FAILED:", err);
  process.exit(1);
});
