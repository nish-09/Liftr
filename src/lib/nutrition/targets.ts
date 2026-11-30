import { ActivityLevel, NutritionGoalType } from "@/types";

export type BiologicalSexOption = "male" | "female" | "unspecified";

export interface TargetEstimationInput {
  age: number;
  heightCm: number;
  weightKg: number;
  sex: BiologicalSexOption;
  activityLevel: ActivityLevel;
  goalType: NutritionGoalType;
}

export interface EstimatedNutritionTargets {
  bmr: number;
  tdee: number;
  dailyCalories: number;
  proteinTarget: number;
  carbsTarget: number;
  fatTarget: number;
  fibreTarget: number;
  formulaName: string;
  assumptions: string[];
  disclaimer: string;
}

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, { factor: number; label: string; description: string }> = {
  sedentary: {
    factor: 1.2,
    label: "Sedentary",
    description: "Desk job, minimal structured movement",
  },
  light: {
    factor: 1.375,
    label: "Lightly Active",
    description: "Light exercise or walking 1–3 days/week",
  },
  moderate: {
    factor: 1.55,
    label: "Moderately Active",
    description: "Training 3–5 days/week or active daily routine",
  },
  active: {
    factor: 1.725,
    label: "Very Active",
    description: "Hard training 6–7 days/week",
  },
  very_active: {
    factor: 1.9,
    label: "Athlete / Physical Job",
    description: "Twice-daily training or heavy physical labor",
  },
};

export const NUTRITION_GOAL_META: Record<
  NutritionGoalType,
  { label: string; calorieDelta: number; proteinPerKg: number; fatShare: number }
> = {
  muscle_gain: {
    label: "Muscle Gain",
    calorieDelta: 250,
    proteinPerKg: 1.9,
    fatShare: 0.25,
  },
  fat_loss: {
    label: "Fat Loss",
    calorieDelta: -400,
    proteinPerKg: 2.0,
    fatShare: 0.27,
  },
  maintenance: {
    label: "Maintenance",
    calorieDelta: 0,
    proteinPerKg: 1.7,
    fatShare: 0.28,
  },
  general_fitness: {
    label: "General Fitness",
    calorieDelta: 0,
    proteinPerKg: 1.6,
    fatShare: 0.28,
  },
};

/**
 * Computes suggested daily calorie & macro targets using the Mifflin-St Jeor (1990) BMR equation
 * multiplied by standard activity factors. Results are strictly advisory and editable.
 */
export function estimateNutritionTargets(
  input: TargetEstimationInput
): EstimatedNutritionTargets {
  const age = Math.min(100, Math.max(14, Number(input.age) || 25));
  const heightCm = Math.min(250, Math.max(100, Number(input.heightCm) || 170));
  const weightKg = Math.min(300, Math.max(30, Number(input.weightKg) || 70));

  const sexOffset =
    input.sex === "male" ? 5 : input.sex === "female" ? -161 : -78;

  const rawBmr = 10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset;
  const bmr = Math.round(rawBmr);

  const actMeta = ACTIVITY_MULTIPLIERS[input.activityLevel] || ACTIVITY_MULTIPLIERS.moderate;
  const tdee = Math.round(bmr * actMeta.factor);

  const goalMeta = NUTRITION_GOAL_META[input.goalType] || NUTRITION_GOAL_META.maintenance;
  const minSafeCalories = Math.max(1200, Math.round(bmr));
  const dailyCalories = Math.max(minSafeCalories, Math.round(tdee + goalMeta.calorieDelta));

  // Protein from bodyweight, clamped cleanly so calories remain balanced for carbs & fats
  const rawProtein = Math.round(weightKg * goalMeta.proteinPerKg);
  const maxProteinFromCalories = Math.round((dailyCalories * 0.4) / 4);
  const proteinTarget = Math.min(rawProtein, maxProteinFromCalories);

  const fatTarget = Math.max(35, Math.round((dailyCalories * goalMeta.fatShare) / 9));
  const remainingCaloriesForCarbs = Math.max(
    100,
    dailyCalories - proteinTarget * 4 - fatTarget * 9
  );
  const carbsTarget = Math.round(remainingCaloriesForCarbs / 4);
  const fibreTarget = Math.max(25, Math.round((dailyCalories / 1000) * 14));

  return {
    bmr,
    tdee,
    dailyCalories,
    proteinTarget,
    carbsTarget,
    fatTarget,
    fibreTarget,
    formulaName: "Mifflin-St Jeor Equation (1990) × Activity Multiplier",
    assumptions: [
      `BMR: (10 × ${weightKg}kg) + (6.25 × ${heightCm}cm) − (5 × ${age}y) ${sexOffset >= 0 ? `+ ${sexOffset}` : `− ${Math.abs(sexOffset)}`} = ${bmr} kcal/day`,
      `TDEE: ${bmr} × ${actMeta.factor} (${actMeta.label}) = ${tdee} kcal/day`,
      `Goal adjustment (${goalMeta.label}): ${goalMeta.calorieDelta >= 0 ? `+${goalMeta.calorieDelta}` : goalMeta.calorieDelta} kcal/day`,
      `Protein ~${goalMeta.proteinPerKg} g/kg, Fat ~${Math.round(goalMeta.fatShare * 100)}% kcal, Carbs fill remainder, Fibre ~14g/1000 kcal`,
    ],
    disclaimer:
      "Suggested values are general nutritional estimates for informational use only — not medical advice. Adjust freely or consult a registered dietitian for clinical guidance.",
  };
}
