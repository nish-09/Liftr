export type FoodCategory =
  | "Indian Food"
  | "Breakfast"
  | "Fruits"
  | "Vegetables"
  | "Dairy"
  | "Grains"
  | "Pulses and Legumes"
  | "Snacks"
  | "Beverages"
  | "Fast Food"
  | "International Food"
  | "Protein Sources";

export type ServingUnit =
  | "g"
  | "kg"
  | "ml"
  | "l"
  | "piece"
  | "cup"
  | "tbsp"
  | "tsp"
  | "serving";

export type MealType =
  | "breakfast"
  | "mid_morning_snack"
  | "lunch"
  | "evening_snack"
  | "dinner"
  | "other";

export type ActivityType =
  | "walking"
  | "brisk_walking"
  | "running"
  | "cycling"
  | "other";

export type NutritionGoalType =
  | "muscle_gain"
  | "fat_loss"
  | "maintenance"
  | "general_fitness";

export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very_active";

export interface FoodItem {
  id: string;
  userId?: string | null;
  name: string;
  brand?: string | null;
  category: FoodCategory;
  aliases: string[];
  servingSize: number;
  servingUnit: ServingUnit;
  /** Exact weight in grams for 1 base serving (`servingSize` * `servingUnit`), or null if non-weight-convertible. */
  gramsPerServing?: number | null;
  /** Explicit per-unit weights in grams for weight-based units (e.g., { g: 1, kg: 1000, piece: 35 }). */
  unitWeightsGrams?: Partial<Record<ServingUnit, number>>;
  /** Explicit per-unit volumes in ml for volume-measured liquids/items (e.g., { ml: 1, l: 1000, cup: 240 }). */
  unitVolumesMl?: Partial<Record<ServingUnit, number>>;
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fibre: number;
  sugar?: number | null;
  saturatedFat?: number | null;
  sodium?: number | null;
  source: string;
  isVerified: boolean;
  isFavorite: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface MealLogItem {
  id: string;
  mealLogId: string;
  userId: string;
  foodItemId?: string | null;
  foodNameSnapshot: string;
  brandSnapshot?: string | null;
  quantity: number;
  servingUnit: ServingUnit;
  caloriesSnapshot: number;
  proteinSnapshot: number;
  carbohydratesSnapshot: number;
  fatSnapshot: number;
  fibreSnapshot: number;
  sugarSnapshot?: number | null;
  saturatedFatSnapshot?: number | null;
  sodiumSnapshot?: number | null;
  loggedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MealLog {
  id: string;
  userId: string;
  logDate: string; // YYYY-MM-DD in user's local timezone
  mealType: MealType;
  notes?: string | null;
  items: MealLogItem[];
  createdAt?: string;
  updatedAt?: string;
}

export interface NutritionTargets {
  id: string;
  userId: string;
  dailyCalories: number;
  proteinTarget: number;
  carbsTarget: number;
  fatTarget: number;
  fibreTarget: number;
  goalType?: NutritionGoalType;
  activityLevel?: ActivityLevel;
  isEstimated?: boolean;
  updatedAt?: string;
}

export interface WaterLogItem {
  id: string;
  userId: string;
  logDate: string;
  amountMl: number;
  loggedAt: string;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface WaterTarget {
  id: string;
  userId: string;
  dailyTargetMl: number;
  updatedAt?: string;
}

export type StepSource = "manual" | "health_connect" | "apple_health";

export interface DailyStepLog {
  id: string;
  userId: string;
  logDate: string;
  totalSteps: number;
  stepTarget: number;
  source: StepSource;
  createdAt?: string;
  updatedAt?: string;
}

export interface ActivityLogItem {
  id: string;
  userId: string;
  activityType: ActivityType;
  activityDate: string;
  startTime?: string | null;
  durationMinutes: number;
  distanceKm?: number | null;
  steps?: number | null;
  includesInDailySteps: boolean;
  estimatedCaloriesBurned: number;
  bodyWeightUsedKg?: number | null;
  calorieEstimateSource: string;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SavedMealItem {
  id: string;
  savedMealId: string;
  userId: string;
  foodItemId?: string | null;
  foodNameSnapshot: string;
  brandSnapshot?: string | null;
  quantity: number;
  servingUnit: ServingUnit;
  caloriesSnapshot: number;
  proteinSnapshot: number;
  carbohydratesSnapshot: number;
  fatSnapshot: number;
  fibreSnapshot: number;
  sugarSnapshot?: number | null;
  saturatedFatSnapshot?: number | null;
  sodiumSnapshot?: number | null;
}

export interface SavedMeal {
  id: string;
  userId: string;
  name: string;
  description?: string | null;
  defaultMealType: MealType;
  items: SavedMealItem[];
  createdAt?: string;
  updatedAt?: string;
}
