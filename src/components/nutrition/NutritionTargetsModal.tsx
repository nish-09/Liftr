"use client";

import { useState, useMemo } from "react";
import { X, Calculator, Target, Info } from "lucide-react";
import { NeoButton, PastelCard } from "@/components/ui/DesignSystem";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { useBodyStore } from "@/stores/useBodyStore";
import {
  ACTIVITY_MULTIPLIERS,
  BiologicalSexOption,
  estimateNutritionTargets,
  NUTRITION_GOAL_META,
} from "@/lib/nutrition/targets";
import { ActivityLevel, NutritionGoalType } from "@/types";

interface NutritionTargetsModalProps {
  onClose: () => void;
}

export default function NutritionTargetsModal({ onClose }: NutritionTargetsModalProps) {
  const { targets, updateNutritionTargets } = useNutritionStore();
  const { userBodyProfile, weightLogs } = useBodyStore();

  const latestWeightKg = useMemo(() => {
    if (weightLogs.length > 0) {
      const w = weightLogs[0];
      return w.unit === "lb" ? Math.round((w.weight / 2.20462) * 10) / 10 : w.weight;
    }
    return userBodyProfile.startingWeight || 70;
  }, [weightLogs, userBodyProfile.startingWeight]);

  const [calories, setCalories] = useState(String(targets.dailyCalories));
  const [protein, setProtein] = useState(String(targets.proteinTarget));
  const [carbs, setCarbs] = useState(String(targets.carbsTarget));
  const [fat, setFat] = useState(String(targets.fatTarget));
  const [fibre, setFibre] = useState(String(targets.fibreTarget));
  const [isEstimated, setIsEstimated] = useState(Boolean(targets.isEstimated));

  // Optional calculator panel
  const [showEstimator, setShowEstimator] = useState(false);
  const [age, setAge] = useState("26");
  const [heightCm, setHeightCm] = useState(
    userBodyProfile.height ? String(userBodyProfile.height) : "172"
  );
  const [weightKg, setWeightKg] = useState(String(latestWeightKg));
  const [sex, setSex] = useState<BiologicalSexOption>("male");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    targets.activityLevel || "moderate"
  );
  const [goalType, setGoalType] = useState<NutritionGoalType>(
    targets.goalType || "maintenance"
  );

  const previewEstimate = useMemo(() => {
    return estimateNutritionTargets({
      age: Number(age) || 25,
      heightCm: Number(heightCm) || 170,
      weightKg: Number(weightKg) || 70,
      sex,
      activityLevel,
      goalType,
    });
  }, [age, heightCm, weightKg, sex, activityLevel, goalType]);

  function applyEstimateToFields() {
    setCalories(String(previewEstimate.dailyCalories));
    setProtein(String(previewEstimate.proteinTarget));
    setCarbs(String(previewEstimate.carbsTarget));
    setFat(String(previewEstimate.fatTarget));
    setFibre(String(previewEstimate.fibreTarget));
    setIsEstimated(true);
    setShowEstimator(false);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    updateNutritionTargets({
      dailyCalories: Math.max(800, Number(calories) || 2200),
      proteinTarget: Math.max(20, Number(protein) || 140),
      carbsTarget: Math.max(0, Number(carbs) || 250),
      fatTarget: Math.max(10, Number(fat) || 70),
      fibreTarget: Math.max(0, Number(fibre) || 30),
      goalType,
      activityLevel,
      isEstimated,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#142746]/55 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border-[2px] border-[#142746] shadow-neo-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-[#142746]/15 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#E9FF91] border-[1.5px] border-[#142746] flex items-center justify-center">
              <Target className="w-4 h-4 text-[#142746]" />
            </div>
            <div>
              <h2 className="font-heading font-extrabold text-base sm:text-lg text-[#142746]">
                Daily Nutrition Targets
              </h2>
              <p className="text-[11px] text-[#8993A5]">
                Manual entry or optional Mifflin-St Jeor estimate
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl border border-[#142746]/30 flex items-center justify-center text-[#142746] hover:bg-[#FAF9FD] cursor-pointer"
            aria-label="Close targets modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowEstimator((v) => !v)}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#BDF7B6] border-[1.5px] border-[#142746] text-xs font-heading font-bold text-[#142746] flex items-center justify-between cursor-pointer hover:bg-[#aeeea7] transition-colors"
        >
          <span className="flex items-center gap-2">
            <Calculator className="w-4 h-4" />
            {showEstimator ? "Hide Calorie & Macro Estimator" : "Calculate Suggested Targets (Optional)"}
          </span>
          <span className="text-[11px] underline">
            {showEstimator ? "Close" : "Open"}
          </span>
        </button>

        {showEstimator && (
          <PastelCard tone="yellow" className="p-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Age
                </label>
                <input
                  type="number"
                  min={14}
                  max={100}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg bg-white border border-[#142746] text-xs font-bold text-[#142746]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Height (cm)
                </label>
                <input
                  type="number"
                  min={100}
                  max={250}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg bg-white border border-[#142746] text-xs font-bold text-[#142746]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Weight (kg)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={30}
                  max={300}
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg bg-white border border-[#142746] text-xs font-bold text-[#142746]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Sex (BMR)
                </label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as BiologicalSexOption)}
                  className="w-full min-h-[40px] px-2 rounded-lg bg-white border border-[#142746] text-xs font-bold text-[#142746]"
                >
                  <option value="male">Male (+5)</option>
                  <option value="female">Female (-161)</option>
                  <option value="unspecified">Neutral (-78)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Activity Level
                </label>
                <select
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg bg-white border border-[#142746] text-xs font-bold text-[#142746]"
                >
                  {(Object.keys(ACTIVITY_MULTIPLIERS) as ActivityLevel[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {ACTIVITY_MULTIPLIERS[lvl].label} (×{ACTIVITY_MULTIPLIERS[lvl].factor})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Fitness Goal
                </label>
                <select
                  value={goalType}
                  onChange={(e) => setGoalType(e.target.value as NutritionGoalType)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg bg-white border border-[#142746] text-xs font-bold text-[#142746]"
                >
                  {(Object.keys(NUTRITION_GOAL_META) as NutritionGoalType[]).map((g) => (
                    <option key={g} value={g}>
                      {NUTRITION_GOAL_META[g].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-[#142746] p-3 space-y-2 text-xs text-[#142746]">
              <div className="font-bold flex items-center justify-between flex-wrap gap-2">
                <span>Suggested Estimate: {previewEstimate.dailyCalories} kcal</span>
                <span className="font-mono text-[11px] bg-[#E9FF91] px-2 py-0.5 rounded border border-[#142746]">
                  P {previewEstimate.proteinTarget}g · C {previewEstimate.carbsTarget}g · F{" "}
                  {previewEstimate.fatTarget}g
                </span>
              </div>
              <ul className="space-y-0.5 text-[11px] text-[#142746]/80 list-disc pl-4">
                {previewEstimate.assumptions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              <p className="text-[11px] text-[#8993A5] flex items-start gap-1.5 pt-1">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#142746]" />
                <span>{previewEstimate.disclaimer}</span>
              </p>
            </div>

            <NeoButton
              type="button"
              variant="primary"
              size="sm"
              className="w-full"
              onClick={applyEstimateToFields}
            >
              Fill Form With Suggested Estimate (Editable)
            </NeoButton>
          </PastelCard>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Calories (kcal)
              </label>
              <input
                type="number"
                required
                min={800}
                max={10000}
                value={calories}
                onChange={(e) => {
                  setCalories(e.target.value);
                  setIsEstimated(false);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-sm font-mono font-bold text-[#142746]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Protein (g)
              </label>
              <input
                type="number"
                required
                min={10}
                max={500}
                value={protein}
                onChange={(e) => {
                  setProtein(e.target.value);
                  setIsEstimated(false);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-sm font-mono font-bold text-[#142746]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Carbs (g)
              </label>
              <input
                type="number"
                required
                min={0}
                max={1200}
                value={carbs}
                onChange={(e) => {
                  setCarbs(e.target.value);
                  setIsEstimated(false);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-sm font-mono font-bold text-[#142746]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Fat (g)
              </label>
              <input
                type="number"
                required
                min={10}
                max={400}
                value={fat}
                onChange={(e) => {
                  setFat(e.target.value);
                  setIsEstimated(false);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-sm font-mono font-bold text-[#142746]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Fibre (g)
              </label>
              <input
                type="number"
                required
                min={0}
                max={150}
                value={fibre}
                onChange={(e) => {
                  setFibre(e.target.value);
                  setIsEstimated(false);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-sm font-mono font-bold text-[#142746]"
              />
            </div>
          </div>

          <p className="text-[11px] text-[#8993A5]">
            Targets stay fixed until you edit them here — changing body weight never alters targets automatically.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <NeoButton type="button" variant="secondary" onClick={onClose}>
              Cancel
            </NeoButton>
            <NeoButton type="submit" variant="primary">
              Save Targets
            </NeoButton>
          </div>
        </form>
      </div>
    </div>
  );
}
