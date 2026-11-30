"use client";

import { useState, useMemo, useEffect } from "react";
import {
  Search,
  X,
  Star,
  Plus,
  Minus,
  CheckCircle2,
  Bookmark,
  ChevronLeft,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { NeoButton, PastelBadge } from "@/components/ui/DesignSystem";
import { FOOD_CATEGORIES } from "@/lib/constants/defaultFoods";
import {
  computeNutritionForQuantity,
  getAllowedServingUnits,
  searchFoods,
  SERVING_UNIT_LABELS,
} from "@/lib/nutrition/units";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { FoodCategory, FoodItem, MealType, ServingUnit } from "@/types";
import CustomFoodModal from "./CustomFoodModal";

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  mid_morning_snack: "Mid-Morning Snack",
  lunch: "Lunch",
  evening_snack: "Evening Snack",
  dinner: "Dinner",
  other: "Other",
};

interface FoodLogModalProps {
  logDate: string;
  initialMealType: MealType;
  onClose: () => void;
}

export default function FoodLogModal({
  logDate,
  initialMealType,
  onClose,
}: FoodLogModalProps) {
  const {
    foods,
    savedMeals,
    recentFoodIds,
    getFrequentFoodIds,
    toggleFavoriteFood,
    addFoodToMeal,
    applySavedMeal,
  } = useNutritionStore();

  const [tab, setTab] = useState<"foods" | "saved_meals">("foods");
  const [rawQuery, setRawQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [category, setCategory] = useState<FoodCategory | "all">("all");
  const [quickFilter, setQuickFilter] = useState<
    "all" | "favorites" | "recent" | "frequent" | "custom"
  >("all");
  const [visibleCount, setVisibleCount] = useState(25);

  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState<ServingUnit>("serving");
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [showCustomFoodModal, setShowCustomFoodModal] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(rawQuery);
      setVisibleCount(25);
    }, 150);
    return () => clearTimeout(timer);
  }, [rawQuery]);

  const frequentIds = useMemo(() => getFrequentFoodIds(), [getFrequentFoodIds]);

  const filteredFoods = useMemo(() => {
    let base = searchFoods(foods, debouncedQuery, {
      category,
      onlyFavorites: quickFilter === "favorites",
      onlyCustom: quickFilter === "custom",
      recentFoodIds,
      frequentFoodIds: frequentIds,
    });

    if (quickFilter === "recent") {
      const recentSet = new Set(recentFoodIds);
      base = base
        .filter((f) => recentSet.has(f.id))
        .sort((a, b) => recentFoodIds.indexOf(a.id) - recentFoodIds.indexOf(b.id));
    } else if (quickFilter === "frequent") {
      const freqSet = new Set(frequentIds);
      base = base
        .filter((f) => freqSet.has(f.id))
        .sort((a, b) => frequentIds.indexOf(a.id) - frequentIds.indexOf(b.id));
    }

    return base;
  }, [foods, debouncedQuery, category, quickFilter, recentFoodIds, frequentIds]);

  const visibleFoods = filteredFoods.slice(0, visibleCount);

  function openFoodDetail(food: FoodItem) {
    setSelectedFood(food);
    setQuantity(String(food.servingSize));
    setUnit(food.servingUnit);
  }

  const allowedUnits = useMemo(
    () => (selectedFood ? getAllowedServingUnits(selectedFood) : []),
    [selectedFood]
  );

  const computedPreview = useMemo(() => {
    if (!selectedFood) return null;
    return computeNutritionForQuantity(selectedFood, Number(quantity) || 0, unit);
  }, [selectedFood, quantity, unit]);

  function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFood) return;
    const numQty = Number(quantity);
    if (!Number.isFinite(numQty) || numQty <= 0) return;

    addFoodToMeal({
      logDate,
      mealType,
      food: selectedFood,
      quantity: numQty,
      unit,
    });
    onClose();
  }

  function stepQuantity(delta: number) {
    const cur = Number(quantity) || 0;
    const step =
      unit === "g" || unit === "ml" ? 25 : unit === "kg" || unit === "l" ? 0.25 : 0.5;
    const next = Math.max(step, Math.round((cur + delta * step) * 100) / 100);
    setQuantity(String(next));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#142746]/55 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-2xl h-[90vh] sm:h-auto sm:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border-[2px] border-[#142746] shadow-neo-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#EBCBF7]/55 border-b-[1.5px] border-[#142746]">
          <div className="flex items-center gap-2 min-w-0">
            {selectedFood && (
              <button
                type="button"
                onClick={() => setSelectedFood(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-white border border-[#142746] flex items-center justify-center cursor-pointer"
                aria-label="Back to search results"
              >
                <ChevronLeft className="w-4 h-4 text-[#142746]" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="font-heading font-extrabold text-base sm:text-lg text-[#142746] truncate">
                {selectedFood ? selectedFood.name : "Add Food to Diary"}
              </h2>
              <p className="text-[11px] font-semibold text-[#142746]/70">
                {logDate} · {MEAL_TYPE_LABELS[mealType]}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white border border-[#142746] flex items-center justify-center text-[#142746] cursor-pointer"
            aria-label="Close food modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Detail View vs Search View */}
        {selectedFood && computedPreview ? (
          <form onSubmit={handleSaveEntry} className="p-5 overflow-y-auto space-y-5 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                {selectedFood.isVerified ? (
                  <PastelBadge tone="green">
                    <ShieldCheck className="w-3 h-3" /> Verified DB
                  </PastelBadge>
                ) : (
                  <PastelBadge tone="yellow">
                    <Sparkles className="w-3 h-3" /> Custom Food
                  </PastelBadge>
                )}
                <PastelBadge tone="white">{selectedFood.category}</PastelBadge>
                {selectedFood.brand && (
                  <PastelBadge tone="lavender">{selectedFood.brand}</PastelBadge>
                )}
              </div>

              <button
                type="button"
                onClick={() => toggleFavoriteFood(selectedFood.id)}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#142746] px-2.5 py-1.5 rounded-lg border border-[#142746] bg-[#FAF9FD] cursor-pointer"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    selectedFood.isFavorite ? "fill-[#F2FA91] text-[#142746]" : ""
                  }`}
                />
                {selectedFood.isFavorite ? "Favourited" : "Favourite"}
              </button>
            </div>

            <p className="text-[11px] text-[#8993A5]">
              Source: {selectedFood.source} (Base: {selectedFood.servingSize}{" "}
              {selectedFood.servingUnit})
            </p>

            {/* Meal Category & Quantity Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1">
                  Meal Category
                </label>
                <select
                  value={mealType}
                  onChange={(e) => setMealType(e.target.value as MealType)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-bold text-[#142746]"
                >
                  {(Object.keys(MEAL_TYPE_LABELS) as MealType[]).map((mt) => (
                    <option key={mt} value={mt}>
                      {MEAL_TYPE_LABELS[mt]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1">
                  Serving Unit
                </label>
                <select
                  value={unit}
                  onChange={(e) => {
                    const nextU = e.target.value as ServingUnit;
                    setUnit(nextU);
                    if (nextU === selectedFood.servingUnit) {
                      setQuantity(String(selectedFood.servingSize));
                    } else if (nextU === "g") {
                      setQuantity("100");
                    } else if (nextU === "ml") {
                      setQuantity("250");
                    } else {
                      setQuantity("1");
                    }
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-bold text-[#142746]"
                >
                  {allowedUnits.map((u) => (
                    <option key={u} value={u}>
                      {SERVING_UNIT_LABELS[u]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1">
                  Quantity
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepQuantity(-1)}
                    className="min-w-[42px] min-h-[44px] rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] flex items-center justify-center cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4 text-[#142746]" />
                  </button>
                  <input
                    type="number"
                    step="any"
                    min={0.05}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full min-h-[44px] px-2 text-center rounded-xl bg-white border-[1.5px] border-[#142746] text-sm font-mono font-bold text-[#142746]"
                  />
                  <button
                    type="button"
                    onClick={() => stepQuantity(1)}
                    className="min-w-[42px] min-h-[44px] rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] flex items-center justify-center cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4 text-[#142746]" />
                  </button>
                </div>
              </div>
            </div>

            {/* Live Recalculated Nutritional Preview */}
            <div className="rounded-2xl bg-[#E9FF91]/45 border-[1.5px] border-[#142746] p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-bold text-[#142746]">
                  Calculated Nutrition
                </span>
                <span className="font-heading font-extrabold text-2xl text-[#142746] stat-number">
                  {Math.round(computedPreview.calories)} kcal
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-white border border-[#142746] p-2">
                  <div className="text-[10px] font-bold text-[#8993A5]">Protein</div>
                  <div className="text-sm font-mono font-extrabold text-[#142746]">
                    {computedPreview.protein}g
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-[#142746] p-2">
                  <div className="text-[10px] font-bold text-[#8993A5]">Carbs</div>
                  <div className="text-sm font-mono font-extrabold text-[#142746]">
                    {computedPreview.carbohydrates}g
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-[#142746] p-2">
                  <div className="text-[10px] font-bold text-[#8993A5]">Fat</div>
                  <div className="text-sm font-mono font-extrabold text-[#142746]">
                    {computedPreview.fat}g
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-[#142746] p-2">
                  <div className="text-[10px] font-bold text-[#8993A5]">Fibre</div>
                  <div className="text-sm font-mono font-extrabold text-[#142746]">
                    {computedPreview.fibre}g
                  </div>
                </div>
              </div>

              {(computedPreview.sugar != null ||
                computedPreview.saturatedFat != null ||
                computedPreview.sodium != null) && (
                <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-[#142746]/80 pt-1">
                  {computedPreview.sugar != null && (
                    <span>Sugar: {computedPreview.sugar}g</span>
                  )}
                  {computedPreview.saturatedFat != null && (
                    <span>Sat. Fat: {computedPreview.saturatedFat}g</span>
                  )}
                  {computedPreview.sodium != null && (
                    <span>Sodium: {computedPreview.sodium}mg</span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <NeoButton
                type="button"
                variant="secondary"
                onClick={() => setSelectedFood(null)}
              >
                Choose Another
              </NeoButton>
              <NeoButton type="submit" variant="primary">
                <CheckCircle2 className="w-4 h-4" /> Add to {MEAL_TYPE_LABELS[mealType]}
              </NeoButton>
            </div>
          </form>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Sub-tabs: Food Database vs Saved Meals */}
            <div className="px-5 pt-3 pb-2 border-b border-[#142746]/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab("foods")}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-heading font-bold border-[1.5px] cursor-pointer ${
                    tab === "foods"
                      ? "bg-[#E9FF91] border-[#142746] text-[#142746]"
                      : "bg-[#FAF9FD] border-transparent text-[#8993A5]"
                  }`}
                >
                  Food Catalog ({foods.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("saved_meals")}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-heading font-bold border-[1.5px] cursor-pointer ${
                    tab === "saved_meals"
                      ? "bg-[#E9FF91] border-[#142746] text-[#142746]"
                      : "bg-[#FAF9FD] border-transparent text-[#8993A5]"
                  }`}
                >
                  Saved Meals ({savedMeals.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowCustomFoodModal(true)}
                className="min-h-[36px] px-3 rounded-xl bg-[#BDF7B6] border-[1.5px] border-[#142746] text-xs font-heading font-bold text-[#142746] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Custom Food
              </button>
            </div>

            {tab === "saved_meals" ? (
              <div className="p-5 overflow-y-auto flex-1 space-y-3">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold text-[#142746]">Log into:</span>
                  <select
                    value={mealType}
                    onChange={(e) => setMealType(e.target.value as MealType)}
                    className="min-h-[36px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-bold text-[#142746]"
                  >
                    {(Object.keys(MEAL_TYPE_LABELS) as MealType[]).map((mt) => (
                      <option key={mt} value={mt}>
                        {MEAL_TYPE_LABELS[mt]}
                      </option>
                    ))}
                  </select>
                </div>

                {savedMeals.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-[#FAF9FD] border border-dashed border-[#142746]/30 text-center space-y-1">
                    <Bookmark className="w-6 h-6 mx-auto text-[#8993A5]" />
                    <p className="text-xs font-bold text-[#142746]">No saved meals yet</p>
                    <p className="text-[11px] text-[#8993A5]">
                      Save any logged meal from your Food Diary to reuse it in one tap.
                    </p>
                  </div>
                ) : (
                  savedMeals.map((sm) => {
                    const totalKcal = sm.items.reduce(
                      (s, i) => s + i.caloriesSnapshot,
                      0
                    );
                    const totalP = sm.items.reduce((s, i) => s + i.proteinSnapshot, 0);
                    return (
                      <div
                        key={sm.id}
                        className="rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-heading font-bold text-sm text-[#142746] truncate">
                            {sm.name}
                          </div>
                          <div className="text-[11px] text-[#8993A5]">
                            {sm.items.length} items · {Math.round(totalKcal)} kcal ·{" "}
                            {Math.round(totalP)}g P
                          </div>
                        </div>
                        <NeoButton
                          type="button"
                          size="sm"
                          variant="lime"
                          onClick={() => {
                            applySavedMeal(sm.id, logDate, mealType);
                            onClose();
                          }}
                        >
                          Add Meal
                        </NeoButton>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <>
                {/* Search + Filters */}
                <div className="px-5 py-3 space-y-2.5 border-b border-[#142746]/10 bg-[#FAF9FD]">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#8993A5] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus
                        value={rawQuery}
                        onChange={(e) => setRawQuery(e.target.value)}
                        placeholder="Search roti, paneer, poha, dal, whey, chicken..."
                        className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-semibold text-[#142746] placeholder:text-[#8993A5]"
                      />
                    </div>

                    <select
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as FoodCategory | "all")
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-bold text-[#142746]"
                    >
                      <option value="all">All Categories</option>
                      {FOOD_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "recent", label: "Recent" },
                        { id: "frequent", label: "Frequent" },
                        { id: "favorites", label: "Favourites" },
                        { id: "custom", label: "My Custom Foods" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setQuickFilter(f.id)}
                        className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          quickFilter === f.id
                            ? "bg-[#142746] text-white border-[#142746]"
                            : "bg-white text-[#142746] border-[#142746]/30"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Results List */}
                <div className="p-4 overflow-y-auto flex-1 space-y-2">
                  {visibleFoods.length === 0 ? (
                    <div className="p-6 text-center rounded-2xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 space-y-2">
                      <p className="text-xs font-bold text-[#142746]">
                        No matching foods found
                      </p>
                      <p className="text-[11px] text-[#8993A5]">
                        Try another keyword or create a custom entry with nutrition label values.
                      </p>
                      <NeoButton
                        type="button"
                        size="sm"
                        variant="lime"
                        onClick={() => setShowCustomFoodModal(true)}
                      >
                        Create Custom Food
                      </NeoButton>
                    </div>
                  ) : (
                    <>
                      {visibleFoods.map((food) => (
                        <div
                          key={food.id}
                          className="rounded-xl bg-white hover:bg-[#E9FF91]/35 border-[1.5px] border-[#142746]/25 hover:border-[#142746] p-3 flex items-center justify-between gap-2 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => openFoodDetail(food)}
                            className="flex-1 text-left min-w-0 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-heading font-bold text-xs sm:text-sm text-[#142746] truncate">
                                {food.name}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                  food.isVerified
                                    ? "bg-[#BDF7B6] border-[#142746]/40 text-[#142746]"
                                    : "bg-[#F2FA91] border-[#142746]/40 text-[#142746]"
                                }`}
                              >
                                {food.isVerified ? "Verified" : "Custom"}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#8993A5] mt-0.5">
                              {food.servingSize} {food.servingUnit} ·{" "}
                              <span className="font-bold text-[#142746]">
                                {food.calories} kcal
                              </span>{" "}
                              · P {food.protein}g · C {food.carbohydrates}g · F {food.fat}g
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleFavoriteFood(food.id)}
                              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-white cursor-pointer"
                              aria-label="Toggle favourite food"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  food.isFavorite
                                    ? "fill-[#F2FA91] text-[#142746]"
                                    : "text-[#8993A5]"
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => openFoodDetail(food)}
                              className="min-w-[38px] min-h-[38px] rounded-xl bg-[#142746] text-white flex items-center justify-center cursor-pointer"
                              aria-label={`Select ${food.name}`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {filteredFoods.length > visibleCount && (
                        <button
                          type="button"
                          onClick={() => setVisibleCount((c) => c + 25)}
                          className="w-full py-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-bold text-[#142746] cursor-pointer"
                        >
                          Show More ({filteredFoods.length - visibleCount} remaining)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {showCustomFoodModal && (
        <CustomFoodModal
          onClose={() => setShowCustomFoodModal(false)}
          onCreated={(created) => openFoodDetail(created)}
        />
      )}
    </div>
  );
}
