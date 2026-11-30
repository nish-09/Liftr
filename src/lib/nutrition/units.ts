import { FoodCategory, FoodItem, MealLog, ServingUnit } from "@/types";

export const SERVING_UNIT_LABELS: Record<ServingUnit, string> = {
  g: "g (grams)",
  kg: "kg",
  ml: "ml",
  l: "L",
  piece: "piece",
  cup: "cup",
  tbsp: "tbsp",
  tsp: "tsp",
  serving: "serving",
};

export function roundNutrition(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

/**
 * Returns only the serving units supported cleanly for the given food.
 * Never assumes 1 ml == 1 g unless explicitly defined in `unitWeightsGrams` / `unitVolumesMl`.
 */
export function getAllowedServingUnits(food: FoodItem): ServingUnit[] {
  const units = new Set<ServingUnit>([food.servingUnit]);

  if (food.unitWeightsGrams) {
    (Object.keys(food.unitWeightsGrams) as ServingUnit[]).forEach((u) => {
      if ((food.unitWeightsGrams?.[u] ?? 0) > 0) units.add(u);
    });
  }

  if (food.unitVolumesMl) {
    (Object.keys(food.unitVolumesMl) as ServingUnit[]).forEach((u) => {
      if ((food.unitVolumesMl?.[u] ?? 0) > 0) units.add(u);
    });
  }

  units.add("serving");
  return Array.from(units);
}

/**
 * Computes exact nutritional breakdown for `(quantity, unit)` of `food`,
 * preserving floating-point precision up to 2 decimal places (`roundNutrition`).
 */
export function computeNutritionForQuantity(
  food: FoodItem,
  quantity: number,
  unit: ServingUnit
): {
  scaleFactor: number;
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fibre: number;
  sugar: number | null;
  saturatedFat: number | null;
  sodium: number | null;
} {
  const safeQty = Math.max(0, Number.isFinite(quantity) ? quantity : 0);
  const safeBaseSize = food.servingSize > 0 ? food.servingSize : 1;

  let factor = 0;

  if (unit === food.servingUnit) {
    factor = safeQty / safeBaseSize;
  } else if (
    food.unitWeightsGrams &&
    typeof food.unitWeightsGrams[unit] === "number" &&
    food.unitWeightsGrams[unit]! > 0 &&
    food.gramsPerServing &&
    food.gramsPerServing > 0
  ) {
    const totalGrams = safeQty * food.unitWeightsGrams[unit]!;
    factor = totalGrams / food.gramsPerServing;
  } else if (
    food.unitVolumesMl &&
    typeof food.unitVolumesMl[unit] === "number" &&
    food.unitVolumesMl[unit]! > 0
  ) {
    const baseUnitMl =
      food.unitVolumesMl[food.servingUnit] && food.unitVolumesMl[food.servingUnit]! > 0
        ? safeBaseSize * food.unitVolumesMl[food.servingUnit]!
        : food.servingUnit === "ml"
          ? safeBaseSize
          : food.servingUnit === "l"
            ? safeBaseSize * 1000
            : food.unitVolumesMl["serving"] || 0;

    if (baseUnitMl > 0) {
      const totalMl = safeQty * food.unitVolumesMl[unit]!;
      factor = totalMl / baseUnitMl;
    } else {
      factor = safeQty;
    }
  } else if (unit === "serving") {
    factor = safeQty;
  } else if (
    (unit === "g" || unit === "kg") &&
    (food.servingUnit === "g" || food.servingUnit === "kg")
  ) {
    const qtyGrams = unit === "kg" ? safeQty * 1000 : safeQty;
    const baseGrams = food.servingUnit === "kg" ? safeBaseSize * 1000 : safeBaseSize;
    factor = qtyGrams / baseGrams;
  } else if (
    (unit === "ml" || unit === "l") &&
    (food.servingUnit === "ml" || food.servingUnit === "l")
  ) {
    const qtyMl = unit === "l" ? safeQty * 1000 : safeQty;
    const baseMl = food.servingUnit === "l" ? safeBaseSize * 1000 : safeBaseSize;
    factor = qtyMl / baseMl;
  } else {
    // Non-convertible fallback scales relative to 1 base serving
    factor = safeQty;
  }

  return {
    scaleFactor: roundNutrition(factor),
    calories: roundNutrition(food.calories * factor),
    protein: roundNutrition(food.protein * factor),
    carbohydrates: roundNutrition(food.carbohydrates * factor),
    fat: roundNutrition(food.fat * factor),
    fibre: roundNutrition(food.fibre * factor),
    sugar: food.sugar != null ? roundNutrition(food.sugar * factor) : null,
    saturatedFat:
      food.saturatedFat != null ? roundNutrition(food.saturatedFat * factor) : null,
    sodium: food.sodium != null ? roundNutrition(food.sodium * factor) : null,
  };
}

export interface SearchFoodsOptions {
  category?: FoodCategory | "all";
  onlyFavorites?: boolean;
  onlyCustom?: boolean;
  recentFoodIds?: string[];
  frequentFoodIds?: string[];
}

/**
 * Ranks and filters foods across name, brand, category, and common aliases.
 */
export function searchFoods(
  foods: FoodItem[],
  query: string,
  options?: SearchFoodsOptions
): FoodItem[] {
  const q = query.trim().toLowerCase();
  const category = options?.category ?? "all";
  const onlyFavorites = options?.onlyFavorites ?? false;
  const onlyCustom = options?.onlyCustom ?? false;
  const recentSet = new Set(options?.recentFoodIds || []);
  const freqOrder = new Map<string, number>();
  (options?.frequentFoodIds || []).forEach((id, idx) => freqOrder.set(id, idx));

  const scored = foods
    .filter((f) => {
      if (category !== "all" && f.category !== category) return false;
      if (onlyFavorites && !f.isFavorite) return false;
      if (onlyCustom && f.isVerified) return false;

      if (!q) return true;
      const inName = f.name.toLowerCase().includes(q);
      const inBrand = (f.brand || "").toLowerCase().includes(q);
      const inCat = f.category.toLowerCase().includes(q);
      const inAlias = (f.aliases || []).some((a) => a.toLowerCase().includes(q));
      return inName || inBrand || inCat || inAlias;
    })
    .map((f) => {
      let score = 0;
      const nameLower = f.name.toLowerCase();
      if (q) {
        if (nameLower === q) score += 100;
        else if (nameLower.startsWith(q)) score += 60;
        else if ((f.aliases || []).some((a) => a.toLowerCase() === q)) score += 55;
        else if ((f.aliases || []).some((a) => a.toLowerCase().startsWith(q))) score += 40;
        else if (nameLower.includes(q)) score += 25;
      }
      if (f.isFavorite) score += 15;
      if (recentSet.has(f.id)) score += 10;
      const freqRank = freqOrder.get(f.id);
      if (freqRank !== undefined) score += Math.max(1, 12 - freqRank);
      if (!f.isVerified) score += 4;
      return { food: f, score };
    });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.food.name.localeCompare(b.food.name);
  });

  return scored.map((entry) => entry.food);
}

export interface MacroTotals {
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fibre: number;
  sugar: number;
  saturatedFat: number;
  sodium: number;
}

export function sumMealItemsNutrition(
  meals: MealLog[]
): MacroTotals {
  let calories = 0;
  let protein = 0;
  let carbohydrates = 0;
  let fat = 0;
  let fibre = 0;
  let sugar = 0;
  let saturatedFat = 0;
  let sodium = 0;

  for (const meal of meals) {
    for (const item of meal.items) {
      calories += item.caloriesSnapshot;
      protein += item.proteinSnapshot;
      carbohydrates += item.carbohydratesSnapshot;
      fat += item.fatSnapshot;
      fibre += item.fibreSnapshot;
      sugar += item.sugarSnapshot || 0;
      saturatedFat += item.saturatedFatSnapshot || 0;
      sodium += item.sodiumSnapshot || 0;
    }
  }

  return {
    calories: roundNutrition(calories),
    protein: roundNutrition(protein),
    carbohydrates: roundNutrition(carbohydrates),
    fat: roundNutrition(fat),
    fibre: roundNutrition(fibre),
    sugar: roundNutrition(sugar),
    saturatedFat: roundNutrition(saturatedFat),
    sodium: roundNutrition(sodium),
  };
}
