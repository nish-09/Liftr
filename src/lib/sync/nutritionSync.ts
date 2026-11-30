import { createClient } from "@/lib/supabase/client";
import { queueSyncOperation, SyncEntityType } from "@/lib/offline/db";
import { ensureUUID } from "@/lib/sync/supabaseSync";
import {
  ActivityLogItem,
  DailyStepLog,
  FoodItem,
  MealLog,
  NutritionTargets,
  SavedMeal,
  WaterLogItem,
  WaterTarget,
} from "@/types";

async function enqueueOffline(
  userId: string,
  entityType: SyncEntityType,
  action: "create" | "update" | "delete",
  payload: unknown,
  idempotencyKey: string
) {
  if (!userId) return;
  await queueSyncOperation({
    userId,
    action,
    entityType,
    payload,
    idempotencyKey,
  });
}

function isOfflineNow(): boolean {
  if (typeof window === "undefined") return true;
  return typeof navigator !== "undefined" && !navigator.onLine;
}

// ============================================================
// 1. CUSTOM FOODS
// ============================================================

export async function syncCustomFoodToSupabase(
  food: FoodItem,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  if (food.isVerified) return true; // Verified global foods are immutable

  const userId = food.userId || "";
  const id = ensureUUID(food.id);

  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "food_item", "update", food, `food-${id}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error } = await supabase.from("food_items").upsert(
      {
        id,
        user_id: user.id,
        name: food.name,
        brand: food.brand || null,
        category: food.category,
        aliases: food.aliases || [],
        serving_size: food.servingSize,
        serving_unit: food.servingUnit,
        grams_per_serving: food.gramsPerServing ?? null,
        unit_weights_grams: food.unitWeightsGrams || {},
        unit_volumes_ml: food.unitVolumesMl || {},
        calories: food.calories,
        protein: food.protein,
        carbohydrates: food.carbohydrates,
        fat: food.fat,
        fibre: food.fibre ?? 0,
        sugar: food.sugar ?? null,
        saturated_fat: food.saturatedFat ?? null,
        sodium: food.sodium ?? null,
        source: food.source || "User Custom",
        is_verified: false,
        is_favorite: Boolean(food.isFavorite),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to sync custom food:", err);
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "food_item", "update", food, `food-${id}`);
    }
    return false;
  }
}

export async function deleteCustomFoodFromSupabase(
  foodId: string,
  userId: string,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(foodId);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "food_item_delete", "delete", { id }, `food-del-${id}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase
      .from("food_items")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("is_verified", false);
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to delete custom food:", err);
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "food_item_delete", "delete", { id }, `food-del-${id}`);
    }
    return false;
  }
}

// ============================================================
// 2. MEAL LOGS & MEAL LOG ITEMS
// ============================================================

export async function syncMealLogToSupabase(
  meal: MealLog,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const mealId = ensureUUID(meal.id);

  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && meal.userId) {
      await enqueueOffline(meal.userId, "meal_log", "update", meal, `meal-${mealId}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error: mealErr } = await supabase.from("meal_logs").upsert(
      {
        id: mealId,
        user_id: user.id,
        log_date: meal.logDate,
        meal_type: meal.mealType,
        notes: meal.notes || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (mealErr) throw new Error(mealErr.message);

    if (meal.items.length > 0) {
      const itemRows = meal.items.map((item) => ({
        id: ensureUUID(item.id),
        meal_log_id: mealId,
        user_id: user.id,
        food_item_id: item.foodItemId ? ensureUUID(item.foodItemId) : null,
        food_name_snapshot: item.foodNameSnapshot,
        brand_snapshot: item.brandSnapshot || null,
        quantity: item.quantity,
        serving_unit: item.servingUnit,
        calories_snapshot: item.caloriesSnapshot,
        protein_snapshot: item.proteinSnapshot,
        carbohydrates_snapshot: item.carbohydratesSnapshot,
        fat_snapshot: item.fatSnapshot,
        fibre_snapshot: item.fibreSnapshot ?? 0,
        sugar_snapshot: item.sugarSnapshot ?? null,
        saturated_fat_snapshot: item.saturatedFatSnapshot ?? null,
        sodium_snapshot: item.sodiumSnapshot ?? null,
        logged_at: item.loggedAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }));

      const { error: itemsErr } = await supabase
        .from("meal_log_items")
        .upsert(itemRows, { onConflict: "id" });
      if (itemsErr) throw new Error(itemsErr.message);
    }

    return true;
  } catch (err) {
    console.error("Failed to sync meal_log:", err);
    if (options?.queueOnFailure !== false && meal.userId) {
      await enqueueOffline(meal.userId, "meal_log", "update", meal, `meal-${mealId}`);
    }
    return false;
  }
}

export async function deleteMealLogItemFromSupabase(
  itemId: string,
  userId: string,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(itemId);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "meal_item_delete", "delete", { id }, `meal-item-del-${id}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase
      .from("meal_log_items")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to delete meal_log_item:", err);
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "meal_item_delete", "delete", { id }, `meal-item-del-${id}`);
    }
    return false;
  }
}

export async function deleteMealLogFromSupabase(
  mealId: string,
  userId: string,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(mealId);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "meal_log_delete", "delete", { id }, `meal-del-${id}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase
      .from("meal_logs")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to delete meal_log:", err);
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "meal_log_delete", "delete", { id }, `meal-del-${id}`);
    }
    return false;
  }
}

// ============================================================
// 3. SAVED MEALS
// ============================================================

export async function syncSavedMealToSupabase(
  savedMeal: SavedMeal,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const smId = ensureUUID(savedMeal.id);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && savedMeal.userId) {
      await enqueueOffline(savedMeal.userId, "saved_meal", "create", savedMeal, `sm-${smId}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error: smErr } = await supabase.from("saved_meals").upsert(
      {
        id: smId,
        user_id: user.id,
        name: savedMeal.name,
        description: savedMeal.description || null,
        default_meal_type: savedMeal.defaultMealType || "breakfast",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (smErr) throw new Error(smErr.message);

    if (savedMeal.items.length > 0) {
      const rows = savedMeal.items.map((it) => ({
        id: ensureUUID(it.id),
        saved_meal_id: smId,
        user_id: user.id,
        food_item_id: it.foodItemId ? ensureUUID(it.foodItemId) : null,
        food_name_snapshot: it.foodNameSnapshot,
        brand_snapshot: it.brandSnapshot || null,
        quantity: it.quantity,
        serving_unit: it.servingUnit,
        calories_snapshot: it.caloriesSnapshot,
        protein_snapshot: it.proteinSnapshot,
        carbohydrates_snapshot: it.carbohydratesSnapshot,
        fat_snapshot: it.fatSnapshot,
        fibre_snapshot: it.fibreSnapshot ?? 0,
        sugar_snapshot: it.sugarSnapshot ?? null,
        saturated_fat_snapshot: it.saturatedFatSnapshot ?? null,
        sodium_snapshot: it.sodiumSnapshot ?? null,
      }));
      const { error: itemsErr } = await supabase
        .from("saved_meal_items")
        .upsert(rows, { onConflict: "id" });
      if (itemsErr) throw new Error(itemsErr.message);
    }

    return true;
  } catch (err) {
    console.error("Failed to sync saved_meal:", err);
    if (options?.queueOnFailure !== false && savedMeal.userId) {
      await enqueueOffline(savedMeal.userId, "saved_meal", "create", savedMeal, `sm-${smId}`);
    }
    return false;
  }
}

export async function deleteSavedMealFromSupabase(
  savedMealId: string,
  userId: string,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(savedMealId);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "saved_meal_delete", "delete", { id }, `sm-del-${id}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase
      .from("saved_meals")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to delete saved_meal:", err);
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "saved_meal_delete", "delete", { id }, `sm-del-${id}`);
    }
    return false;
  }
}

// ============================================================
// 4. NUTRITION TARGETS
// ============================================================

export async function syncNutritionTargetsToSupabase(
  targets: NutritionTargets,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && targets.userId) {
      await enqueueOffline(
        targets.userId,
        "nutrition_target",
        "update",
        targets,
        `nut-target-${targets.userId}`
      );
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error } = await supabase.from("nutrition_targets").upsert(
      {
        user_id: user.id,
        daily_calories: targets.dailyCalories,
        protein_target: targets.proteinTarget,
        carbs_target: targets.carbsTarget,
        fat_target: targets.fatTarget,
        fibre_target: targets.fibreTarget,
        goal_type: targets.goalType || "maintenance",
        activity_level: targets.activityLevel || "moderate",
        is_estimated: Boolean(targets.isEstimated),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to sync nutrition_targets:", err);
    if (options?.queueOnFailure !== false && targets.userId) {
      await enqueueOffline(
        targets.userId,
        "nutrition_target",
        "update",
        targets,
        `nut-target-${targets.userId}`
      );
    }
    return false;
  }
}

// ============================================================
// 5. WATER LOGS & TARGETS
// ============================================================

export async function syncWaterLogToSupabase(
  log: WaterLogItem,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(log.id);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && log.userId) {
      await enqueueOffline(log.userId, "water_log", "update", log, `water-${id}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error } = await supabase.from("water_logs").upsert(
      {
        id,
        user_id: user.id,
        log_date: log.logDate,
        amount_ml: Math.round(log.amountMl),
        logged_at: log.loggedAt || new Date().toISOString(),
        notes: log.notes || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to sync water_log:", err);
    if (options?.queueOnFailure !== false && log.userId) {
      await enqueueOffline(log.userId, "water_log", "update", log, `water-${id}`);
    }
    return false;
  }
}

export async function deleteWaterLogFromSupabase(
  logId: string,
  userId: string,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(logId);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "water_log_delete", "delete", { id }, `water-del-${id}`);
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase
      .from("water_logs")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to delete water_log:", err);
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(userId, "water_log_delete", "delete", { id }, `water-del-${id}`);
    }
    return false;
  }
}

export async function syncWaterTargetToSupabase(
  target: WaterTarget,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && target.userId) {
      await enqueueOffline(
        target.userId,
        "water_target",
        "update",
        target,
        `water-target-${target.userId}`
      );
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error } = await supabase.from("water_targets").upsert(
      {
        user_id: user.id,
        daily_target_ml: Math.round(target.dailyTargetMl),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to sync water_targets:", err);
    if (options?.queueOnFailure !== false && target.userId) {
      await enqueueOffline(
        target.userId,
        "water_target",
        "update",
        target,
        `water-target-${target.userId}`
      );
    }
    return false;
  }
}

// ============================================================
// 6. DAILY STEPS & ACTIVITY LOGS
// ============================================================

export async function syncDailyStepLogToSupabase(
  stepLog: DailyStepLog,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && stepLog.userId) {
      await enqueueOffline(
        stepLog.userId,
        "step_log",
        "update",
        stepLog,
        `steps-${stepLog.userId}-${stepLog.logDate}`
      );
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error } = await supabase.from("daily_step_logs").upsert(
      {
        id: ensureUUID(stepLog.id),
        user_id: user.id,
        log_date: stepLog.logDate,
        total_steps: Math.max(0, Math.round(stepLog.totalSteps)),
        step_target: Math.max(1, Math.round(stepLog.stepTarget)),
        source: stepLog.source || "manual",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,log_date" }
    );
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to sync daily_step_logs:", err);
    if (options?.queueOnFailure !== false && stepLog.userId) {
      await enqueueOffline(
        stepLog.userId,
        "step_log",
        "update",
        stepLog,
        `steps-${stepLog.userId}-${stepLog.logDate}`
      );
    }
    return false;
  }
}

export async function syncActivityLogToSupabase(
  activity: ActivityLogItem,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(activity.id);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && activity.userId) {
      await enqueueOffline(
        activity.userId,
        "activity_log",
        "update",
        activity,
        `activity-${id}`
      );
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { error } = await supabase.from("activity_logs").upsert(
      {
        id,
        user_id: user.id,
        activity_type: activity.activityType,
        activity_date: activity.activityDate,
        start_time: activity.startTime || null,
        duration_minutes: activity.durationMinutes,
        distance_km: activity.distanceKm ?? null,
        steps: activity.steps ?? null,
        includes_in_daily_steps: activity.includesInDailySteps !== false,
        estimated_calories_burned: activity.estimatedCaloriesBurned,
        body_weight_used_kg: activity.bodyWeightUsedKg ?? null,
        calorie_estimate_source: activity.calorieEstimateSource || "MET",
        notes: activity.notes || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to sync activity_log:", err);
    if (options?.queueOnFailure !== false && activity.userId) {
      await enqueueOffline(
        activity.userId,
        "activity_log",
        "update",
        activity,
        `activity-${id}`
      );
    }
    return false;
  }
}

export async function deleteActivityLogFromSupabase(
  activityId: string,
  userId: string,
  options?: { queueOnFailure?: boolean }
): Promise<boolean> {
  const id = ensureUUID(activityId);
  if (isOfflineNow()) {
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(
        userId,
        "activity_log_delete",
        "delete",
        { id },
        `activity-del-${id}`
      );
    }
    return false;
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase
      .from("activity_logs")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("Failed to delete activity_log:", err);
    if (options?.queueOnFailure !== false && userId) {
      await enqueueOffline(
        userId,
        "activity_log_delete",
        "delete",
        { id },
        `activity-del-${id}`
      );
    }
    return false;
  }
}

// ============================================================
// 7. OFFLINE QUEUE DISPATCHER FOR NUTRITION / HYDRATION / ACTIVITY
// ============================================================

export async function flushNutritionOfflineOperation(op: {
  userId: string;
  entityType: SyncEntityType;
  payload: unknown;
}): Promise<boolean> {
  const opts = { queueOnFailure: false };
  switch (op.entityType) {
    case "food_item":
      return syncCustomFoodToSupabase(op.payload as FoodItem, opts);
    case "food_item_delete":
      return deleteCustomFoodFromSupabase((op.payload as { id: string }).id, op.userId, opts);
    case "meal_log":
      return syncMealLogToSupabase(op.payload as MealLog, opts);
    case "meal_item_delete":
      return deleteMealLogItemFromSupabase((op.payload as { id: string }).id, op.userId, opts);
    case "meal_log_delete":
      return deleteMealLogFromSupabase((op.payload as { id: string }).id, op.userId, opts);
    case "nutrition_target":
      return syncNutritionTargetsToSupabase(op.payload as NutritionTargets, opts);
    case "water_log":
      return syncWaterLogToSupabase(op.payload as WaterLogItem, opts);
    case "water_log_delete":
      return deleteWaterLogFromSupabase((op.payload as { id: string }).id, op.userId, opts);
    case "water_target":
      return syncWaterTargetToSupabase(op.payload as WaterTarget, opts);
    case "step_log":
      return syncDailyStepLogToSupabase(op.payload as DailyStepLog, opts);
    case "activity_log":
      return syncActivityLogToSupabase(op.payload as ActivityLogItem, opts);
    case "activity_log_delete":
      return deleteActivityLogFromSupabase((op.payload as { id: string }).id, op.userId, opts);
    case "saved_meal":
      return syncSavedMealToSupabase(op.payload as SavedMeal, opts);
    case "saved_meal_delete":
      return deleteSavedMealFromSupabase((op.payload as { id: string }).id, op.userId, opts);
    default:
      return false;
  }
}
