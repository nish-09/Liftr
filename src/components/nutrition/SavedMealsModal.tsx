"use client";

import { useState } from "react";
import { X, Bookmark, Trash2, Plus } from "lucide-react";
import { NeoButton } from "@/components/ui/DesignSystem";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { MealType } from "@/types";
import { MEAL_TYPE_LABELS } from "./FoodLogModal";

interface SavedMealsModalProps {
  logDate: string;
  onClose: () => void;
}

export default function SavedMealsModal({ logDate, onClose }: SavedMealsModalProps) {
  const { savedMeals, applySavedMeal, deleteSavedMeal } = useNutritionStore();
  const [targetMealType, setTargetMealType] = useState<MealType>("breakfast");

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#142746]/55 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border-[2px] border-[#142746] shadow-neo-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#142746]/15 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#BDF7B6] border-[1.5px] border-[#142746] flex items-center justify-center">
              <Bookmark className="w-4 h-4 text-[#142746]" />
            </div>
            <div>
              <h2 className="font-heading font-extrabold text-base text-[#142746]">
                Saved Meals
              </h2>
              <p className="text-[11px] text-[#8993A5]">
                Log reusable meals directly into {logDate}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[38px] min-h-[38px] rounded-xl border border-[#142746]/30 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 text-[#142746]" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#142746]">Target Meal Slot:</span>
          <select
            value={targetMealType}
            onChange={(e) => setTargetMealType(e.target.value as MealType)}
            className="min-h-[38px] px-3 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-bold text-[#142746]"
          >
            {(Object.keys(MEAL_TYPE_LABELS) as MealType[]).map((mt) => (
              <option key={mt} value={mt}>
                {MEAL_TYPE_LABELS[mt]}
              </option>
            ))}
          </select>
        </div>

        {savedMeals.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-[#FAF9FD] border border-dashed border-[#142746]/30 text-xs text-[#8993A5]">
            No saved meals yet. Use &quot;Save Meal&quot; on any meal card in your Food Diary.
          </div>
        ) : (
          <div className="space-y-3">
            {savedMeals.map((sm) => {
              const kcal = sm.items.reduce((s, i) => s + i.caloriesSnapshot, 0);
              const protein = sm.items.reduce((s, i) => s + i.proteinSnapshot, 0);
              return (
                <div
                  key={sm.id}
                  className="rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-heading font-bold text-sm text-[#142746] truncate">
                        {sm.name}
                      </h3>
                      <p className="text-[11px] text-[#8993A5]">
                        {Math.round(kcal)} kcal · {Math.round(protein)}g Protein ·{" "}
                        {sm.items.length} foods
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => deleteSavedMeal(sm.id)}
                        className="min-w-[34px] min-h-[34px] rounded-lg bg-[#F8C3B5] border border-[#142746] flex items-center justify-center cursor-pointer"
                        aria-label={`Delete ${sm.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#142746]" />
                      </button>
                      <NeoButton
                        type="button"
                        size="sm"
                        variant="lime"
                        onClick={() => {
                          applySavedMeal(sm.id, logDate, targetMealType);
                          onClose();
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </NeoButton>
                    </div>
                  </div>

                  <div className="text-[11px] text-[#142746]/80 space-y-0.5 border-t border-[#142746]/10 pt-2">
                    {sm.items.map((it) => (
                      <div key={it.id} className="flex justify-between gap-2">
                        <span className="truncate">
                          {it.quantity} {it.servingUnit} {it.foodNameSnapshot}
                        </span>
                        <span className="font-mono shrink-0">
                          {Math.round(it.caloriesSnapshot)} kcal
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
