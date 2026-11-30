"use client";

import { useState } from "react";
import { X, PlusCircle } from "lucide-react";
import { NeoButton } from "@/components/ui/DesignSystem";
import { FOOD_CATEGORIES } from "@/lib/constants/defaultFoods";
import { SERVING_UNIT_LABELS } from "@/lib/nutrition/units";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { FoodCategory, FoodItem, ServingUnit } from "@/types";

interface CustomFoodModalProps {
  editingFood?: FoodItem | null;
  onClose: () => void;
  onCreated?: (food: FoodItem) => void;
}

const CUSTOM_SERVING_UNITS: ServingUnit[] = [
  "g",
  "ml",
  "piece",
  "cup",
  "tbsp",
  "tsp",
  "serving",
  "kg",
  "l",
];

export default function CustomFoodModal({
  editingFood,
  onClose,
  onCreated,
}: CustomFoodModalProps) {
  const { addCustomFood, updateCustomFood } = useNutritionStore();

  const [name, setName] = useState(editingFood?.name || "");
  const [brand, setBrand] = useState(editingFood?.brand || "");
  const [category, setCategory] = useState<FoodCategory>(
    editingFood?.category || "Indian Food"
  );
  const [servingSize, setServingSize] = useState(
    editingFood ? String(editingFood.servingSize) : "100"
  );
  const [servingUnit, setServingUnit] = useState<ServingUnit>(
    editingFood?.servingUnit || "g"
  );
  const [gramsPerServing, setGramsPerServing] = useState(
    editingFood?.gramsPerServing != null ? String(editingFood.gramsPerServing) : ""
  );
  const [calories, setCalories] = useState(
    editingFood ? String(editingFood.calories) : ""
  );
  const [protein, setProtein] = useState(
    editingFood ? String(editingFood.protein) : ""
  );
  const [carbohydrates, setCarbohydrates] = useState(
    editingFood ? String(editingFood.carbohydrates) : ""
  );
  const [fat, setFat] = useState(editingFood ? String(editingFood.fat) : "");
  const [fibre, setFibre] = useState(
    editingFood ? String(editingFood.fibre) : "0"
  );
  const [sugar, setSugar] = useState(
    editingFood?.sugar != null ? String(editingFood.sugar) : ""
  );
  const [saturatedFat, setSaturatedFat] = useState(
    editingFood?.saturatedFat != null ? String(editingFood.saturatedFat) : ""
  );
  const [sodium, setSodium] = useState(
    editingFood?.sodium != null ? String(editingFood.sodium) : ""
  );
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Food name is required.");
      return;
    }
    const sizeNum = Number(servingSize);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0) {
      setError("Serving size must be greater than 0.");
      return;
    }

    const parsedGrams =
      servingUnit === "g"
        ? sizeNum
        : servingUnit === "kg"
          ? sizeNum * 1000
          : gramsPerServing.trim()
            ? Number(gramsPerServing)
            : null;

    const payload = {
      name: name.trim(),
      brand: brand.trim() || null,
      category,
      servingSize: sizeNum,
      servingUnit,
      gramsPerServing: parsedGrams && parsedGrams > 0 ? parsedGrams : null,
      calories: Math.max(0, Number(calories) || 0),
      protein: Math.max(0, Number(protein) || 0),
      carbohydrates: Math.max(0, Number(carbohydrates) || 0),
      fat: Math.max(0, Number(fat) || 0),
      fibre: Math.max(0, Number(fibre) || 0),
      sugar: sugar.trim() ? Math.max(0, Number(sugar)) : null,
      saturatedFat: saturatedFat.trim() ? Math.max(0, Number(saturatedFat)) : null,
      sodium: sodium.trim() ? Math.max(0, Number(sodium)) : null,
    };

    if (editingFood) {
      updateCustomFood(editingFood.id, payload);
      onClose();
      return;
    }

    const created = addCustomFood(payload);
    onCreated?.(created);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#142746]/55 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border-[2px] border-[#142746] shadow-neo-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#142746]/15 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#F2FA91] border-[1.5px] border-[#142746] flex items-center justify-center">
              <PlusCircle className="w-4 h-4 text-[#142746]" />
            </div>
            <div>
              <h2 className="font-heading font-extrabold text-base sm:text-lg text-[#142746]">
                {editingFood ? "Edit Custom Food" : "Create Custom Food"}
              </h2>
              <p className="text-[11px] text-[#8993A5]">
                Saved privately to your personal food catalog
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl border border-[#142746]/30 flex items-center justify-center text-[#142746] hover:bg-[#FAF9FD] cursor-pointer"
            aria-label="Close custom food modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[#F8C3B5] border border-[#142746] px-3 py-2 text-xs font-bold text-[#142746]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Food Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Homemade Paneer Bhurji"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-semibold text-[#142746]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Brand (optional)
              </label>
              <input
                type="text"
                placeholder="e.g., Amul / Homemade"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-semibold text-[#142746]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FoodCategory)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-semibold text-[#142746]"
              >
                {FOOD_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1">
                  Serving Size *
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  min={0.1}
                  value={servingSize}
                  onChange={(e) => setServingSize(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-mono font-bold text-[#142746]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1">
                  Unit
                </label>
                <select
                  value={servingUnit}
                  onChange={(e) => setServingUnit(e.target.value as ServingUnit)}
                  className="w-full min-h-[42px] px-2 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-xs font-semibold text-[#142746]"
                >
                  {CUSTOM_SERVING_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {SERVING_UNIT_LABELS[u]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {servingUnit !== "g" && servingUnit !== "kg" && servingUnit !== "ml" && servingUnit !== "l" && (
            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Grams per {servingSize} {servingUnit} (optional — enables gram logging)
              </label>
              <input
                type="number"
                step="any"
                min={1}
                placeholder="e.g., 35"
                value={gramsPerServing}
                onChange={(e) => setGramsPerServing(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono text-[#142746]"
              />
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[11px] font-bold text-[#142746] mb-1">
                Calories *
              </label>
              <input
                type="number"
                step="any"
                required
                min={0}
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#E9FF91]/35 border-[1.5px] border-[#142746] text-xs font-mono font-bold text-[#142746]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#142746] mb-1">
                Protein (g) *
              </label>
              <input
                type="number"
                step="any"
                required
                min={0}
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono font-bold text-[#142746]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#142746] mb-1">
                Carbs (g) *
              </label>
              <input
                type="number"
                step="any"
                required
                min={0}
                value={carbohydrates}
                onChange={(e) => setCarbohydrates(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono font-bold text-[#142746]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#142746] mb-1">
                Fat (g) *
              </label>
              <input
                type="number"
                step="any"
                required
                min={0}
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono font-bold text-[#142746]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#142746] mb-1">
                Fibre (g)
              </label>
              <input
                type="number"
                step="any"
                min={0}
                value={fibre}
                onChange={(e) => setFibre(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono font-bold text-[#142746]"
              />
            </div>
          </div>

          <details className="rounded-xl bg-[#FAF9FD] border border-[#142746]/25 p-3">
            <summary className="text-xs font-bold text-[#142746] cursor-pointer">
              Optional Label Micronutrients (Sugar, Saturated Fat, Sodium)
            </summary>
            <div className="grid grid-cols-3 gap-2.5 mt-3">
              <div>
                <label className="block text-[11px] font-bold text-[#8993A5] mb-1">
                  Sugar (g)
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={sugar}
                  onChange={(e) => setSugar(e.target.value)}
                  className="w-full min-h-[38px] px-2 rounded-lg bg-white border border-[#142746]/40 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#8993A5] mb-1">
                  Sat. Fat (g)
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={saturatedFat}
                  onChange={(e) => setSaturatedFat(e.target.value)}
                  className="w-full min-h-[38px] px-2 rounded-lg bg-white border border-[#142746]/40 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#8993A5] mb-1">
                  Sodium (mg)
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={sodium}
                  onChange={(e) => setSodium(e.target.value)}
                  className="w-full min-h-[38px] px-2 rounded-lg bg-white border border-[#142746]/40 text-xs font-mono"
                />
              </div>
            </div>
          </details>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <NeoButton type="button" variant="secondary" onClick={onClose}>
              Cancel
            </NeoButton>
            <NeoButton type="submit" variant="primary">
              {editingFood ? "Update Food" : "Save Custom Food"}
            </NeoButton>
          </div>
        </form>
      </div>
    </div>
  );
}
