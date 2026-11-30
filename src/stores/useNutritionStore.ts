import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { getActiveClientUserId } from "@/lib/offline/db";
import { DEFAULT_VERIFIED_FOODS } from "@/lib/constants/defaultFoods";
import { computeNutritionForQuantity } from "@/lib/nutrition/units";
import { getLocalDateString } from "@/lib/nutrition/dates";
import {
  FoodCategory,
  FoodItem,
  MealLog,
  MealLogItem,
  MealType,
  NutritionGoalType,
  NutritionTargets,
  SavedMeal,
  SavedMealItem,
  ServingUnit,
} from "@/types";
import {
  deleteCustomFoodFromSupabase,
  deleteMealLogFromSupabase,
  deleteMealLogItemFromSupabase,
  deleteSavedMealFromSupabase,
  syncCustomFoodToSupabase,
  syncMealLogToSupabase,
  syncNutritionTargetsToSupabase,
  syncSavedMealToSupabase,
} from "@/lib/sync/nutritionSync";

export const DEFAULT_NUTRITION_TARGETS: NutritionTargets = {
  id: "nutrition-target-default",
  userId: "",
  dailyCalories: 2200,
  proteinTarget: 140,
  carbsTarget: 250,
  fatTarget: 70,
  fibreTarget: 30,
  goalType: "maintenance",
  activityLevel: "moderate",
  isEstimated: false,
};

export interface CustomFoodInput {
  name: string;
  brand?: string | null;
  category: FoodCategory;
  aliases?: string[];
  servingSize: number;
  servingUnit: ServingUnit;
  gramsPerServing?: number | null;
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fibre: number;
  sugar?: number | null;
  saturatedFat?: number | null;
  sodium?: number | null;
}

interface NutritionStore {
  foods: FoodItem[];
  mealLogs: MealLog[];
  savedMeals: SavedMeal[];
  targets: NutritionTargets;
  selectedDate: string;
  favoriteFoodIds: string[];
  recentFoodIds: string[];
  nutritionSyncStatus: "synced" | "pending" | "error";

  setSelectedDate: (dateStr: string) => void;

  // Custom foods & favorites
  addCustomFood: (input: CustomFoodInput) => FoodItem;
  updateCustomFood: (id: string, updates: Partial<CustomFoodInput>) => boolean;
  deleteCustomFood: (id: string) => boolean;
  toggleFavoriteFood: (foodId: string) => void;

  // Meal diary & items
  addFoodToMeal: (params: {
    logDate: string;
    mealType: MealType;
    food: FoodItem;
    quantity: number;
    unit: ServingUnit;
    notes?: string | null;
  }) => MealLogItem;
  updateMealLogItem: (
    mealLogId: string,
    itemId: string,
    updates: {
      quantity?: number;
      servingUnit?: ServingUnit;
      targetMealType?: MealType;
    }
  ) => void;
  deleteMealLogItem: (mealLogId: string, itemId: string) => void;
  duplicateMealLogItem: (mealLogId: string, itemId: string) => void;
  copyMealToDate: (params: {
    sourceDate: string;
    sourceMealType: MealType;
    targetDate: string;
    targetMealType?: MealType;
  }) => number;

  // Saved meals
  saveMealAsTemplate: (params: {
    name: string;
    description?: string | null;
    defaultMealType: MealType;
    items: MealLogItem[];
  }) => SavedMeal;
  applySavedMeal: (
    savedMealId: string,
    logDate: string,
    overrideMealType?: MealType
  ) => number;
  deleteSavedMeal: (savedMealId: string) => void;

  // Targets (never silently altered by body weight updates)
  updateNutritionTargets: (updates: Partial<NutritionTargets>) => void;

  // Queries
  getMealsForDate: (logDate: string) => MealLog[];
  getFrequentFoodIds: () => string[];
}

export const useNutritionStore = create<NutritionStore>()(
  persist(
    (set, get) => ({
      foods: DEFAULT_VERIFIED_FOODS,
      mealLogs: [],
      savedMeals: [],
      targets: DEFAULT_NUTRITION_TARGETS,
      selectedDate: getLocalDateString(),
      favoriteFoodIds: [],
      recentFoodIds: [],
      nutritionSyncStatus: "synced",

      setSelectedDate: (dateStr) => {
        set({ selectedDate: dateStr });
      },

      addCustomFood: (input) => {
        const userId = getActiveClientUserId();
        const unitWeightsGrams: Partial<Record<ServingUnit, number>> = {};
        if (input.gramsPerServing && input.gramsPerServing > 0) {
          unitWeightsGrams.g = 1;
          unitWeightsGrams.kg = 1000;
          unitWeightsGrams[input.servingUnit] =
            input.gramsPerServing / (input.servingSize || 1);
          unitWeightsGrams.serving = input.gramsPerServing;
        }
        const unitVolumesMl: Partial<Record<ServingUnit, number>> = {};
        if (input.servingUnit === "ml" || input.servingUnit === "l") {
          unitVolumesMl.ml = 1;
          unitVolumesMl.l = 1000;
          unitVolumesMl.serving =
            input.servingUnit === "l" ? input.servingSize * 1000 : input.servingSize;
        }

        const newFood: FoodItem = {
          id: crypto.randomUUID(),
          userId,
          name: input.name.trim(),
          brand: input.brand?.trim() || null,
          category: input.category,
          aliases: input.aliases || [],
          servingSize: input.servingSize > 0 ? input.servingSize : 1,
          servingUnit: input.servingUnit,
          gramsPerServing: input.gramsPerServing ?? null,
          unitWeightsGrams,
          unitVolumesMl,
          calories: Math.max(0, input.calories),
          protein: Math.max(0, input.protein),
          carbohydrates: Math.max(0, input.carbohydrates),
          fat: Math.max(0, input.fat),
          fibre: Math.max(0, input.fibre ?? 0),
          sugar: input.sugar ?? null,
          saturatedFat: input.saturatedFat ?? null,
          sodium: input.sodium ?? null,
          source: "User Custom",
          isVerified: false,
          isFavorite: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        set((state) => ({
          foods: [newFood, ...state.foods],
        }));

        void syncCustomFoodToSupabase(newFood);
        return newFood;
      },

      updateCustomFood: (id, updates) => {
        const target = get().foods.find((f) => f.id === id);
        if (!target || target.isVerified) return false;

        const updated: FoodItem = {
          ...target,
          ...updates,
          updatedAt: new Date().toISOString(),
        };

        set((state) => ({
          foods: state.foods.map((f) => (f.id === id ? updated : f)),
        }));
        void syncCustomFoodToSupabase(updated);
        return true;
      },

      deleteCustomFood: (id) => {
        const target = get().foods.find((f) => f.id === id);
        if (!target || target.isVerified) return false;

        const userId = getActiveClientUserId();
        set((state) => ({
          foods: state.foods.filter((f) => f.id !== id),
          favoriteFoodIds: state.favoriteFoodIds.filter((fid) => fid !== id),
        }));
        void deleteCustomFoodFromSupabase(id, userId);
        return true;
      },

      toggleFavoriteFood: (foodId) => {
        const { favoriteFoodIds, foods } = get();
        const exists = favoriteFoodIds.includes(foodId);
        const nextFavs = exists
          ? favoriteFoodIds.filter((id) => id !== foodId)
          : [foodId, ...favoriteFoodIds];

        const food = foods.find((f) => f.id === foodId);
        const updatedFoods = foods.map((f) =>
          f.id === foodId ? { ...f, isFavorite: !exists } : f
        );

        set({
          favoriteFoodIds: nextFavs,
          foods: updatedFoods,
        });

        // Verified global foods cannot be written in DB directly; only sync custom food favorite flag
        if (food && !food.isVerified) {
          void syncCustomFoodToSupabase({ ...food, isFavorite: !exists });
        }
      },

      addFoodToMeal: ({ logDate, mealType, food, quantity, unit, notes }) => {
        const userId = getActiveClientUserId();
        const computed = computeNutritionForQuantity(food, quantity, unit);
        const nowIso = new Date().toISOString();

        const existingMeal = get().mealLogs.find(
          (m) => m.logDate === logDate && m.mealType === mealType
        );
        const mealLogId = existingMeal?.id || crypto.randomUUID();

        const newItem: MealLogItem = {
          id: crypto.randomUUID(),
          mealLogId,
          userId,
          foodItemId: food.id,
          foodNameSnapshot: food.name,
          brandSnapshot: food.brand || null,
          quantity,
          servingUnit: unit,
          caloriesSnapshot: computed.calories,
          proteinSnapshot: computed.protein,
          carbohydratesSnapshot: computed.carbohydrates,
          fatSnapshot: computed.fat,
          fibreSnapshot: computed.fibre,
          sugarSnapshot: computed.sugar,
          saturatedFatSnapshot: computed.saturatedFat,
          sodiumSnapshot: computed.sodium,
          loggedAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        let nextMeal: MealLog;
        if (existingMeal) {
          nextMeal = {
            ...existingMeal,
            notes: notes !== undefined ? notes : existingMeal.notes,
            items: [...existingMeal.items, newItem],
            updatedAt: nowIso,
          };
          set((state) => ({
            mealLogs: state.mealLogs.map((m) => (m.id === existingMeal.id ? nextMeal : m)),
            recentFoodIds: [
              food.id,
              ...state.recentFoodIds.filter((fid) => fid !== food.id),
            ].slice(0, 20),
          }));
        } else {
          nextMeal = {
            id: mealLogId,
            userId,
            logDate,
            mealType,
            notes: notes || null,
            items: [newItem],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          set((state) => ({
            mealLogs: [nextMeal, ...state.mealLogs],
            recentFoodIds: [
              food.id,
              ...state.recentFoodIds.filter((fid) => fid !== food.id),
            ].slice(0, 20),
          }));
        }

        void syncMealLogToSupabase(nextMeal);
        return newItem;
      },

      updateMealLogItem: (mealLogId, itemId, updates) => {
        const userId = getActiveClientUserId();
        const { mealLogs, foods } = get();
        const sourceMeal = mealLogs.find((m) => m.id === mealLogId);
        if (!sourceMeal) return;
        const targetItem = sourceMeal.items.find((it) => it.id === itemId);
        if (!targetItem) return;

        const nextQty = updates.quantity ?? targetItem.quantity;
        const nextUnit = updates.servingUnit ?? targetItem.servingUnit;
        const sourceFood = targetItem.foodItemId
          ? foods.find((f) => f.id === targetItem.foodItemId)
          : undefined;

        let nextItem: MealLogItem;
        if (sourceFood) {
          const calc = computeNutritionForQuantity(sourceFood, nextQty, nextUnit);
          nextItem = {
            ...targetItem,
            quantity: nextQty,
            servingUnit: nextUnit,
            caloriesSnapshot: calc.calories,
            proteinSnapshot: calc.protein,
            carbohydratesSnapshot: calc.carbohydrates,
            fatSnapshot: calc.fat,
            fibreSnapshot: calc.fibre,
            sugarSnapshot: calc.sugar,
            saturatedFatSnapshot: calc.saturatedFat,
            sodiumSnapshot: calc.sodium,
            updatedAt: new Date().toISOString(),
          };
        } else {
          const ratio = targetItem.quantity > 0 ? nextQty / targetItem.quantity : 1;
          nextItem = {
            ...targetItem,
            quantity: nextQty,
            servingUnit: nextUnit,
            caloriesSnapshot: Math.round(targetItem.caloriesSnapshot * ratio * 100) / 100,
            proteinSnapshot: Math.round(targetItem.proteinSnapshot * ratio * 100) / 100,
            carbohydratesSnapshot:
              Math.round(targetItem.carbohydratesSnapshot * ratio * 100) / 100,
            fatSnapshot: Math.round(targetItem.fatSnapshot * ratio * 100) / 100,
            fibreSnapshot: Math.round(targetItem.fibreSnapshot * ratio * 100) / 100,
            updatedAt: new Date().toISOString(),
          };
        }

        // Moving to a different meal category on the same date
        if (updates.targetMealType && updates.targetMealType !== sourceMeal.mealType) {
          const remainingSourceItems = sourceMeal.items.filter((it) => it.id !== itemId);
          const existingDestMeal = mealLogs.find(
            (m) => m.logDate === sourceMeal.logDate && m.mealType === updates.targetMealType
          );
          const destMealId = existingDestMeal?.id || crypto.randomUUID();
          const movedItem: MealLogItem = { ...nextItem, mealLogId: destMealId };

          let nextMealLogs = mealLogs
            .map((m) =>
              m.id === sourceMeal.id ? { ...m, items: remainingSourceItems } : m
            )
            .filter((m) => m.items.length > 0);

          let destMeal: MealLog;
          if (existingDestMeal) {
            destMeal = {
              ...existingDestMeal,
              items: [...existingDestMeal.items, movedItem],
              updatedAt: new Date().toISOString(),
            };
            nextMealLogs = nextMealLogs.map((m) =>
              m.id === existingDestMeal.id ? destMeal : m
            );
          } else {
            destMeal = {
              id: destMealId,
              userId,
              logDate: sourceMeal.logDate,
              mealType: updates.targetMealType,
              notes: null,
              items: [movedItem],
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            nextMealLogs = [destMeal, ...nextMealLogs];
          }

          set({ mealLogs: nextMealLogs });
          if (remainingSourceItems.length === 0) {
            void deleteMealLogFromSupabase(sourceMeal.id, userId);
          }
          void syncMealLogToSupabase(destMeal);
          return;
        }

        const updatedMeal: MealLog = {
          ...sourceMeal,
          items: sourceMeal.items.map((it) => (it.id === itemId ? nextItem : it)),
          updatedAt: new Date().toISOString(),
        };

        set({
          mealLogs: mealLogs.map((m) => (m.id === mealLogId ? updatedMeal : m)),
        });
        void syncMealLogToSupabase(updatedMeal);
      },

      deleteMealLogItem: (mealLogId, itemId) => {
        const userId = getActiveClientUserId();
        const sourceMeal = get().mealLogs.find((m) => m.id === mealLogId);
        if (!sourceMeal) return;

        const remaining = sourceMeal.items.filter((it) => it.id !== itemId);
        if (remaining.length === 0) {
          set((state) => ({
            mealLogs: state.mealLogs.filter((m) => m.id !== mealLogId),
          }));
          void deleteMealLogFromSupabase(mealLogId, userId);
        } else {
          set((state) => ({
            mealLogs: state.mealLogs.map((m) =>
              m.id === mealLogId ? { ...m, items: remaining } : m
            ),
          }));
          void deleteMealLogItemFromSupabase(itemId, userId);
        }
      },

      duplicateMealLogItem: (mealLogId, itemId) => {
        const sourceMeal = get().mealLogs.find((m) => m.id === mealLogId);
        const item = sourceMeal?.items.find((it) => it.id === itemId);
        if (!sourceMeal || !item) return;

        const nowIso = new Date().toISOString();
        const copy: MealLogItem = {
          ...item,
          id: crypto.randomUUID(),
          loggedAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const updatedMeal: MealLog = {
          ...sourceMeal,
          items: [...sourceMeal.items, copy],
          updatedAt: nowIso,
        };
        set((state) => ({
          mealLogs: state.mealLogs.map((m) => (m.id === mealLogId ? updatedMeal : m)),
        }));
        void syncMealLogToSupabase(updatedMeal);
      },

      copyMealToDate: ({ sourceDate, sourceMealType, targetDate, targetMealType }) => {
        const userId = getActiveClientUserId();
        const sourceMeal = get().mealLogs.find(
          (m) => m.logDate === sourceDate && m.mealType === sourceMealType
        );
        if (!sourceMeal || sourceMeal.items.length === 0) return 0;

        const destType = targetMealType || sourceMealType;
        const existingDest = get().mealLogs.find(
          (m) => m.logDate === targetDate && m.mealType === destType
        );
        const destMealId = existingDest?.id || crypto.randomUUID();
        const nowIso = new Date().toISOString();

        const clonedItems: MealLogItem[] = sourceMeal.items.map((it) => ({
          ...it,
          id: crypto.randomUUID(),
          mealLogId: destMealId,
          userId,
          loggedAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        }));

        const destMeal: MealLog = existingDest
          ? {
              ...existingDest,
              items: [...existingDest.items, ...clonedItems],
              updatedAt: nowIso,
            }
          : {
              id: destMealId,
              userId,
              logDate: targetDate,
              mealType: destType,
              notes: sourceMeal.notes || null,
              items: clonedItems,
              createdAt: nowIso,
              updatedAt: nowIso,
            };

        set((state) => ({
          mealLogs: existingDest
            ? state.mealLogs.map((m) => (m.id === destMealId ? destMeal : m))
            : [destMeal, ...state.mealLogs],
        }));

        void syncMealLogToSupabase(destMeal);
        return clonedItems.length;
      },

      saveMealAsTemplate: ({ name, description, defaultMealType, items }) => {
        const userId = getActiveClientUserId();
        const savedMealId = crypto.randomUUID();
        const nowIso = new Date().toISOString();

        const templateItems: SavedMealItem[] = items.map((it) => ({
          id: crypto.randomUUID(),
          savedMealId,
          userId,
          foodItemId: it.foodItemId || null,
          foodNameSnapshot: it.foodNameSnapshot,
          brandSnapshot: it.brandSnapshot || null,
          quantity: it.quantity,
          servingUnit: it.servingUnit,
          caloriesSnapshot: it.caloriesSnapshot,
          proteinSnapshot: it.proteinSnapshot,
          carbohydratesSnapshot: it.carbohydratesSnapshot,
          fatSnapshot: it.fatSnapshot,
          fibreSnapshot: it.fibreSnapshot,
          sugarSnapshot: it.sugarSnapshot ?? null,
          saturatedFatSnapshot: it.saturatedFatSnapshot ?? null,
          sodiumSnapshot: it.sodiumSnapshot ?? null,
        }));

        const saved: SavedMeal = {
          id: savedMealId,
          userId,
          name: name.trim(),
          description: description?.trim() || null,
          defaultMealType,
          items: templateItems,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        set((state) => ({
          savedMeals: [saved, ...state.savedMeals],
        }));

        void syncSavedMealToSupabase(saved);
        return saved;
      },

      applySavedMeal: (savedMealId, logDate, overrideMealType) => {
        const userId = getActiveClientUserId();
        const saved = get().savedMeals.find((sm) => sm.id === savedMealId);
        if (!saved || saved.items.length === 0) return 0;

        const targetType = overrideMealType || saved.defaultMealType || "breakfast";
        const existingDest = get().mealLogs.find(
          (m) => m.logDate === logDate && m.mealType === targetType
        );
        const destMealId = existingDest?.id || crypto.randomUUID();
        const nowIso = new Date().toISOString();

        const addedItems: MealLogItem[] = saved.items.map((it) => ({
          id: crypto.randomUUID(),
          mealLogId: destMealId,
          userId,
          foodItemId: it.foodItemId || null,
          foodNameSnapshot: it.foodNameSnapshot,
          brandSnapshot: it.brandSnapshot || null,
          quantity: it.quantity,
          servingUnit: it.servingUnit,
          caloriesSnapshot: it.caloriesSnapshot,
          proteinSnapshot: it.proteinSnapshot,
          carbohydratesSnapshot: it.carbohydratesSnapshot,
          fatSnapshot: it.fatSnapshot,
          fibreSnapshot: it.fibreSnapshot,
          sugarSnapshot: it.sugarSnapshot ?? null,
          saturatedFatSnapshot: it.saturatedFatSnapshot ?? null,
          sodiumSnapshot: it.sodiumSnapshot ?? null,
          loggedAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        }));

        const nextMeal: MealLog = existingDest
          ? {
              ...existingDest,
              items: [...existingDest.items, ...addedItems],
              updatedAt: nowIso,
            }
          : {
              id: destMealId,
              userId,
              logDate,
              mealType: targetType,
              notes: `From saved meal: ${saved.name}`,
              items: addedItems,
              createdAt: nowIso,
              updatedAt: nowIso,
            };

        set((state) => ({
          mealLogs: existingDest
            ? state.mealLogs.map((m) => (m.id === destMealId ? nextMeal : m))
            : [nextMeal, ...state.mealLogs],
        }));

        void syncMealLogToSupabase(nextMeal);
        return addedItems.length;
      },

      deleteSavedMeal: (savedMealId) => {
        const userId = getActiveClientUserId();
        set((state) => ({
          savedMeals: state.savedMeals.filter((sm) => sm.id !== savedMealId),
        }));
        void deleteSavedMealFromSupabase(savedMealId, userId);
      },

      updateNutritionTargets: (updates) => {
        const userId = getActiveClientUserId();
        const nextTargets: NutritionTargets = {
          ...get().targets,
          ...updates,
          userId: userId || get().targets.userId,
          updatedAt: new Date().toISOString(),
        };
        set({ targets: nextTargets });
        void syncNutritionTargetsToSupabase(nextTargets);
      },

      getMealsForDate: (logDate) => {
        return get().mealLogs.filter((m) => m.logDate === logDate);
      },

      getFrequentFoodIds: () => {
        const counts = new Map<string, number>();
        for (const meal of get().mealLogs) {
          for (const item of meal.items) {
            if (item.foodItemId) {
              counts.set(item.foodItemId, (counts.get(item.foodItemId) || 0) + 1);
            }
          }
        }
        return Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id)
          .slice(0, 15);
      },
    }),
    {
      name: "liftr-nutrition-storage",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        foods: state.foods,
        mealLogs: state.mealLogs,
        savedMeals: state.savedMeals,
        targets: state.targets,
        favoriteFoodIds: state.favoriteFoodIds,
        recentFoodIds: state.recentFoodIds,
      }),
    }
  )
);

export type { NutritionGoalType };
