"use client";

import { useState, useMemo } from "react";
import {
  Plus,
  Trash2,
  Copy,
  Bookmark,
  Edit2,
  Check,
  X,
  History,
  Utensils,
} from "lucide-react";
import { NeoButton, PastelCard, PastelBadge } from "@/components/ui/DesignSystem";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { shiftLocalDate } from "@/lib/nutrition/dates";
import { getAllowedServingUnits, SERVING_UNIT_LABELS } from "@/lib/nutrition/units";
import { MealLogItem, MealType, ServingUnit } from "@/types";
import FoodLogModal, { MEAL_TYPE_LABELS } from "./FoodLogModal";
import SavedMealsModal from "./SavedMealsModal";

const MEAL_ORDER: MealType[] = [
  "breakfast",
  "mid_morning_snack",
  "lunch",
  "evening_snack",
  "dinner",
  "other",
];

interface FoodDiaryTabProps {
  selectedDate: string;
}

export default function FoodDiaryTab({ selectedDate }: FoodDiaryTabProps) {
  const {
    foods,
    mealLogs,
    recentFoodIds,
    getFrequentFoodIds,
    addFoodToMeal,
    updateMealLogItem,
    deleteMealLogItem,
    duplicateMealLogItem,
    copyMealToDate,
    saveMealAsTemplate,
  } = useNutritionStore();

  const [addingForMeal, setAddingForMeal] = useState<MealType | null>(null);
  const [showSavedMealsModal, setShowSavedMealsModal] = useState(false);

  // Inline item editor state
  const [editingItem, setEditingItem] = useState<{
    mealLogId: string;
    item: MealLogItem;
    currentMealType: MealType;
  } | null>(null);
  const [editQty, setEditQty] = useState("");
  const [editUnit, setEditUnit] = useState<ServingUnit>("serving");
  const [editMealType, setEditMealType] = useState<MealType>("breakfast");

  // Save meal modal state
  const [savingMeal, setSavingMeal] = useState<{
    mealType: MealType;
    items: MealLogItem[];
  } | null>(null);
  const [saveMealName, setSaveMealName] = useState("");

  // Copy meal modal state
  const [copyingMeal, setCopyingMeal] = useState<{
    sourceMealType: MealType;
  } | null>(null);
  const [copyTargetDate, setCopyTargetDate] = useState(selectedDate);
  const [copyTargetMealType, setCopyTargetMealType] = useState<MealType>("lunch");
  const [feedback, setFeedback] = useState<string | null>(null);

  const yesterdayDate = useMemo(() => shiftLocalDate(selectedDate, -1), [selectedDate]);

  const mealsForDate = useMemo(
    () => mealLogs.filter((m) => m.logDate === selectedDate),
    [mealLogs, selectedDate]
  );

  const frequentFoods = useMemo(() => {
    const ids = getFrequentFoodIds();
    const combined = Array.from(new Set([...ids, ...recentFoodIds])).slice(0, 6);
    return combined
      .map((id) => foods.find((f) => f.id === id))
      .filter((f): f is NonNullable<typeof f> => Boolean(f));
  }, [foods, recentFoodIds, getFrequentFoodIds]);

  function notify(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3000);
  }

  function startEditItem(mealLogId: string, item: MealLogItem, currentMealType: MealType) {
    setEditingItem({ mealLogId, item, currentMealType });
    setEditQty(String(item.quantity));
    setEditUnit(item.servingUnit);
    setEditMealType(currentMealType);
  }

  function commitEditItem() {
    if (!editingItem) return;
    const qty = Number(editQty);
    if (!Number.isFinite(qty) || qty <= 0) return;
    updateMealLogItem(editingItem.mealLogId, editingItem.item.id, {
      quantity: qty,
      servingUnit: editUnit,
      targetMealType: editMealType,
    });
    setEditingItem(null);
  }

  function handleSaveMealSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!savingMeal || !saveMealName.trim()) return;
    saveMealAsTemplate({
      name: saveMealName.trim(),
      defaultMealType: savingMeal.mealType,
      items: savingMeal.items,
    });
    notify(`Saved "${saveMealName.trim()}" for quick future logging.`);
    setSaveMealName("");
    setSavingMeal(null);
  }

  function handleCopyMealSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!copyingMeal) return;
    const count = copyMealToDate({
      sourceDate: selectedDate,
      sourceMealType: copyingMeal.sourceMealType,
      targetDate: copyTargetDate,
      targetMealType: copyTargetMealType,
    });
    if (count > 0) {
      notify(
        `Copied ${count} item(s) to ${copyTargetDate} (${MEAL_TYPE_LABELS[copyTargetMealType]}).`
      );
    }
    setCopyingMeal(null);
  }

  return (
    <div className="space-y-5">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <NeoButton
            size="sm"
            variant="primary"
            onClick={() => setAddingForMeal("breakfast")}
          >
            <Plus className="w-3.5 h-3.5" /> Add Food
          </NeoButton>
          <NeoButton
            size="sm"
            variant="green"
            onClick={() => setShowSavedMealsModal(true)}
          >
            <Bookmark className="w-3.5 h-3.5" /> Saved Meals
          </NeoButton>
        </div>

        {feedback && <PastelBadge tone="lime">{feedback}</PastelBadge>}
      </div>

      {/* Quick-Add Frequently Consumed Strip */}
      {frequentFoods.length > 0 && (
        <PastelCard tone="white" className="p-4 space-y-2.5">
          <div className="text-xs font-heading font-extrabold text-[#142746] flex items-center gap-1.5">
            <Utensils className="w-3.5 h-3.5" /> Quick Add Frequent & Recent Foods
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {frequentFoods.map((food) => (
              <button
                key={food.id}
                type="button"
                onClick={() => {
                  addFoodToMeal({
                    logDate: selectedDate,
                    mealType: "breakfast",
                    food,
                    quantity: food.servingSize,
                    unit: food.servingUnit,
                  });
                  notify(`Added ${food.name} to Breakfast.`);
                }}
                className="shrink-0 px-3 py-2 rounded-xl bg-[#FAF9FD] hover:bg-[#E9FF91] border border-[#142746] text-left transition-colors cursor-pointer"
              >
                <div className="text-xs font-bold text-[#142746] truncate max-w-[160px]">
                  + {food.name}
                </div>
                <div className="text-[10px] text-[#8993A5]">
                  {food.servingSize} {food.servingUnit} · {food.calories} kcal
                </div>
              </button>
            ))}
          </div>
        </PastelCard>
      )}

      {/* Six Meal Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {MEAL_ORDER.map((mealType) => {
          const mealLog = mealsForDate.find((m) => m.mealType === mealType);
          const items = mealLog?.items || [];
          const hasYesterdayMeal = mealLogs.some(
            (m) => m.logDate === yesterdayDate && m.mealType === mealType && m.items.length > 0
          );

          const mealKcal = items.reduce((s, i) => s + i.caloriesSnapshot, 0);
          const mealP = items.reduce((s, i) => s + i.proteinSnapshot, 0);
          const mealC = items.reduce((s, i) => s + i.carbohydratesSnapshot, 0);
          const mealF = items.reduce((s, i) => s + i.fatSnapshot, 0);

          return (
            <PastelCard key={mealType} tone="white" className="p-4 sm:p-5 flex flex-col justify-between gap-3">
              {/* Meal Card Header */}
              <div className="flex items-start justify-between gap-2 border-b border-[#142746]/10 pb-2.5">
                <div>
                  <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
                    {MEAL_TYPE_LABELS[mealType]}
                  </h3>
                  <p className="text-[11px] font-semibold text-[#8993A5] mt-0.5">
                    {items.length === 0
                      ? "No foods logged yet"
                      : `${Math.round(mealKcal)} kcal · P ${Math.round(mealP)}g · C ${Math.round(mealC)}g · F ${Math.round(mealF)}g`}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  {items.length === 0 && hasYesterdayMeal && (
                    <button
                      type="button"
                      onClick={() => {
                        const n = copyMealToDate({
                          sourceDate: yesterdayDate,
                          sourceMealType: mealType,
                          targetDate: selectedDate,
                          targetMealType: mealType,
                        });
                        if (n > 0) notify(`Copied yesterday's ${MEAL_TYPE_LABELS[mealType]}.`);
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#F2FA91] border border-[#142746] text-[11px] font-bold text-[#142746] inline-flex items-center gap-1 cursor-pointer"
                      title="Copy yesterday's meal"
                    >
                      <History className="w-3 h-3" /> Copy Yesterday
                    </button>
                  )}

                  {items.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setCopyingMeal({ sourceMealType: mealType });
                          setCopyTargetDate(selectedDate);
                          setCopyTargetMealType(mealType);
                        }}
                        className="min-h-[34px] px-2 rounded-lg bg-[#FAF9FD] border border-[#142746]/40 text-[11px] font-bold text-[#142746] inline-flex items-center gap-1 cursor-pointer"
                        title="Copy this meal to another date or slot"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavingMeal({ mealType, items })}
                        className="min-h-[34px] px-2 rounded-lg bg-[#BDF7B6] border border-[#142746]/60 text-[11px] font-bold text-[#142746] inline-flex items-center gap-1 cursor-pointer"
                        title="Save as reusable meal"
                      >
                        <Bookmark className="w-3 h-3" /> Save
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setAddingForMeal(mealType)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#142746] text-white text-[11px] font-heading font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>

              {/* Food Items List */}
              {items.length > 0 && mealLog && (
                <div className="space-y-2">
                  {items.map((item) => {
                    const isEditingThis =
                      editingItem &&
                      editingItem.mealLogId === mealLog.id &&
                      editingItem.item.id === item.id;
                    const linkedFood = item.foodItemId
                      ? foods.find((f) => f.id === item.foodItemId)
                      : undefined;
                    const allowedUnits = linkedFood
                      ? getAllowedServingUnits(linkedFood)
                      : [item.servingUnit];

                    if (isEditingThis) {
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl bg-[#E9FF91]/35 border-[1.5px] border-[#142746] p-3 space-y-2.5"
                        >
                          <div className="text-xs font-bold text-[#142746]">
                            Edit: {item.foodNameSnapshot}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="number"
                              step="any"
                              min={0.05}
                              value={editQty}
                              onChange={(e) => setEditQty(e.target.value)}
                              className="min-h-[36px] px-2 rounded-lg bg-white border border-[#142746] text-xs font-mono font-bold"
                            />
                            <select
                              value={editUnit}
                              onChange={(e) => setEditUnit(e.target.value as ServingUnit)}
                              className="min-h-[36px] px-2 rounded-lg bg-white border border-[#142746] text-xs font-bold"
                            >
                              {allowedUnits.map((u) => (
                                <option key={u} value={u}>
                                  {SERVING_UNIT_LABELS[u]}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editMealType}
                              onChange={(e) => setEditMealType(e.target.value as MealType)}
                              className="min-h-[36px] px-2 rounded-lg bg-white border border-[#142746] text-xs font-bold"
                            >
                              {MEAL_ORDER.map((mt) => (
                                <option key={mt} value={mt}>
                                  {MEAL_TYPE_LABELS[mt]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingItem(null)}
                              className="px-2.5 py-1 rounded-lg bg-white border border-[#142746] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <X className="w-3 h-3" /> Cancel
                            </button>
                            <button
                              type="button"
                              onClick={commitEditItem}
                              className="px-2.5 py-1 rounded-lg bg-[#142746] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" /> Save
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl bg-[#FAF9FD] border border-[#142746]/20 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-[#142746] truncate">
                            {item.quantity} {item.servingUnit} · {item.foodNameSnapshot}
                          </div>
                          <div className="text-[11px] text-[#8993A5] font-mono">
                            {Math.round(item.caloriesSnapshot)} kcal · P{" "}
                            {item.proteinSnapshot}g · C {item.carbohydratesSnapshot}g · F{" "}
                            {item.fatSnapshot}g
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditItem(mealLog.id, item, mealType)}
                            className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-white border border-transparent hover:border-[#142746]/30 flex items-center justify-center cursor-pointer"
                            title="Edit quantity or meal"
                            aria-label={`Edit ${item.foodNameSnapshot}`}
                          >
                            <Edit2 className="w-3.5 h-3.5 text-[#142746]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateMealLogItem(mealLog.id, item.id)}
                            className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-white border border-transparent hover:border-[#142746]/30 flex items-center justify-center cursor-pointer"
                            title="Duplicate food entry"
                            aria-label={`Duplicate ${item.foodNameSnapshot}`}
                          >
                            <Copy className="w-3.5 h-3.5 text-[#142746]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMealLogItem(mealLog.id, item.id)}
                            className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-[#F8C3B5] border border-transparent hover:border-[#142746]/40 flex items-center justify-center cursor-pointer"
                            title="Delete food entry"
                            aria-label={`Delete ${item.foodNameSnapshot}`}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#142746]" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </PastelCard>
          );
        })}
      </div>

      {/* Add Food Modal */}
      {addingForMeal && (
        <FoodLogModal
          logDate={selectedDate}
          initialMealType={addingForMeal}
          onClose={() => setAddingForMeal(null)}
        />
      )}

      {/* Saved Meals Browser */}
      {showSavedMealsModal && (
        <SavedMealsModal
          logDate={selectedDate}
          onClose={() => setShowSavedMealsModal(false)}
        />
      )}

      {/* Save Meal Template Dialog */}
      {savingMeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#142746]/55 p-4">
          <form
            onSubmit={handleSaveMealSubmit}
            className="w-full max-w-md rounded-2xl bg-white border-[2px] border-[#142746] shadow-neo-xl p-5 space-y-4"
          >
            <h3 className="font-heading font-extrabold text-base text-[#142746]">
              Save Reusable Meal
            </h3>
            <p className="text-xs text-[#8993A5]">
              Save all {savingMeal.items.length} items from {MEAL_TYPE_LABELS[savingMeal.mealType]} as a 1-tap meal template.
            </p>
            <input
              type="text"
              required
              autoFocus
              placeholder='e.g., "My Paneer Breakfast"'
              value={saveMealName}
              onChange={(e) => setSaveMealName(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-bold text-[#142746]"
            />
            <div className="flex justify-end gap-2">
              <NeoButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSavingMeal(null)}
              >
                Cancel
              </NeoButton>
              <NeoButton type="submit" variant="primary" size="sm">
                Save Meal Template
              </NeoButton>
            </div>
          </form>
        </div>
      )}

      {/* Copy Meal Dialog */}
      {copyingMeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#142746]/55 p-4">
          <form
            onSubmit={handleCopyMealSubmit}
            className="w-full max-w-md rounded-2xl bg-white border-[2px] border-[#142746] shadow-neo-xl p-5 space-y-4"
          >
            <h3 className="font-heading font-extrabold text-base text-[#142746]">
              Copy {MEAL_TYPE_LABELS[copyingMeal.sourceMealType]}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Destination Date
                </label>
                <input
                  type="date"
                  required
                  value={copyTargetDate}
                  onChange={(e) => setCopyTargetDate(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Destination Slot
                </label>
                <select
                  value={copyTargetMealType}
                  onChange={(e) => setCopyTargetMealType(e.target.value as MealType)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-bold"
                >
                  {MEAL_ORDER.map((mt) => (
                    <option key={mt} value={mt}>
                      {MEAL_TYPE_LABELS[mt]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <NeoButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCopyingMeal(null)}
              >
                Cancel
              </NeoButton>
              <NeoButton type="submit" variant="primary" size="sm">
                Copy Items
              </NeoButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
