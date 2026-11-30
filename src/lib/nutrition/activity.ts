import {
  ActivityLogItem,
  ActivityType,
  DailyStepLog,
  MealLog,
  NutritionTargets,
  WorkoutSessionItem,
} from "@/types";
import { roundNutrition, sumMealItemsNutrition } from "./units";

export const DEFAULT_FALLBACK_WEIGHT_KG = 70;
export const DEFAULT_STRIDE_METERS = 0.75;

/**
 * Standard Compendium of Physical Activities (MET) values for supported activity types.
 * Single consistent estimation method:
 *   kcal = MET * bodyWeightKg * (durationMinutes / 60)
 */
export const ACTIVITY_MET_TABLE: Record<
  ActivityType,
  { label: string; met: number; defaultSpeedKmh: number }
> = {
  walking: { label: "Walking", met: 3.5, defaultSpeedKmh: 4.8 },
  brisk_walking: { label: "Brisk Walking", met: 4.3, defaultSpeedKmh: 6.0 },
  running: { label: "Running", met: 9.8, defaultSpeedKmh: 9.6 },
  cycling: { label: "Cycling", met: 7.5, defaultSpeedKmh: 16.0 },
  other: { label: "Other Cardio", met: 4.0, defaultSpeedKmh: 5.0 },
};

/**
 * Computes approximate activity calories burned using ONE consistent MET equation.
 * Adjusts running/walking MET modestly when both duration and distance are supplied.
 */
export function estimateActivityCaloriesBurned(input: {
  activityType: ActivityType;
  durationMinutes?: number | null;
  distanceKm?: number | null;
  bodyWeightKg?: number | null;
}): {
  estimatedCalories: number;
  effectiveDurationMinutes: number;
  weightUsedKg: number;
  usedFallbackWeight: boolean;
  metUsed: number;
  formulaSource: string;
} {
  const meta = ACTIVITY_MET_TABLE[input.activityType] || ACTIVITY_MET_TABLE.other;
  const usedFallbackWeight = !(input.bodyWeightKg && input.bodyWeightKg > 0);
  const weightUsedKg = usedFallbackWeight
    ? DEFAULT_FALLBACK_WEIGHT_KG
    : Number(input.bodyWeightKg);

  let effectiveDurationMinutes =
    input.durationMinutes && input.durationMinutes > 0
      ? Number(input.durationMinutes)
      : 0;

  if (effectiveDurationMinutes <= 0 && input.distanceKm && input.distanceKm > 0) {
    // Infer duration cleanly from default pace so one consistent MET equation applies
    effectiveDurationMinutes = (Number(input.distanceKm) / meta.defaultSpeedKmh) * 60;
  }

  let metUsed = meta.met;
  if (
    effectiveDurationMinutes > 0 &&
    input.distanceKm &&
    input.distanceKm > 0
  ) {
    const speedKmh = Number(input.distanceKm) / (effectiveDurationMinutes / 60);
    if (input.activityType === "running") {
      if (speedKmh < 7.5) metUsed = 7.0;
      else if (speedKmh < 9.5) metUsed = 8.8;
      else if (speedKmh < 11.5) metUsed = 10.5;
      else metUsed = 11.8;
    } else if (input.activityType === "walking" || input.activityType === "brisk_walking") {
      metUsed = speedKmh >= 5.6 ? 4.3 : speedKmh >= 4.0 ? 3.5 : 2.8;
    } else if (input.activityType === "cycling") {
      metUsed = speedKmh >= 20 ? 8.5 : speedKmh >= 14 ? 7.5 : 5.5;
    }
  }

  const kcal =
    effectiveDurationMinutes > 0
      ? metUsed * weightUsedKg * (effectiveDurationMinutes / 60)
      : 0;

  return {
    estimatedCalories: Math.round(kcal),
    effectiveDurationMinutes: roundNutrition(effectiveDurationMinutes),
    weightUsedKg: roundNutrition(weightUsedKg),
    usedFallbackWeight,
    metUsed,
    formulaSource: `MET (${metUsed}) × ${roundNutrition(weightUsedKg)}kg × ${(effectiveDurationMinutes / 60).toFixed(2)}h`,
  };
}

/**
 * Estimates distance (km) and approximate calories burned from a daily step count.
 * Clearly labeled as approximations (`~0.75m` average stride length, ~`0.04 kcal/step` at 70kg).
 */
export function estimateDailyStepMetrics(
  totalSteps: number,
  bodyWeightKg?: number | null
): {
  estimatedDistanceKm: number;
  estimatedCaloriesBurned: number;
  usedFallbackWeight: boolean;
} {
  const safeSteps = Math.max(0, Math.round(totalSteps || 0));
  const usedFallbackWeight = !(bodyWeightKg && bodyWeightKg > 0);
  const weightKg = usedFallbackWeight ? DEFAULT_FALLBACK_WEIGHT_KG : Number(bodyWeightKg);

  const estimatedDistanceKm = roundNutrition((safeSteps * DEFAULT_STRIDE_METERS) / 1000);
  const estimatedCaloriesBurned = Math.round(safeSteps * 0.04 * (weightKg / 70));

  return {
    estimatedDistanceKm,
    estimatedCaloriesBurned,
    usedFallbackWeight,
  };
}

export interface DailyEnergySummary {
  logDate: string;
  caloriesConsumed: number;
  dailyCalorieTarget: number;
  remainingCalories: number;
  /** Authoritative daily steps from `daily_step_logs` ONLY — never summed with `activity_logs.steps`. */
  authoritativeDailySteps: number;
  /** Steps recorded inside individual `activity_logs` on this date, tracked strictly separately. */
  activitySessionSteps: number;
  stepTarget: number;
  /** Sum of `estimatedCaloriesBurned` from `activity_logs` ONLY (never double-counted with step calories). */
  estimatedActivityCalories: number;
  /** Step-based calorie estimate kept separately; shown when no overlapping activity logs exist or strictly informational. */
  stepBasedEstimatedCalories: number;
  totalActivityDurationMinutes: number;
  walkingDistanceKm: number;
  runningDistanceKm: number;
  workoutDurationSeconds: number;
  workoutTotalVolumeKg: number;
  workoutCaloriesReliable: number | null;
}

/**
 * Aggregates daily food intake, steps, activities, and strength workouts WITHOUT double counting:
 * 1. `authoritativeDailySteps` comes exclusively from `daily_step_logs` (never adds `activity_logs.steps`).
 * 2. `estimatedActivityCalories` sums `activity_logs` ONLY (never adds step-estimated walking calories on top).
 * 3. `dailyCalorieTarget` is strictly fixed to `nutritionTargets.dailyCalories` (never auto-inflated by exercise).
 */
export function summarizeDailyEnergy(params: {
  logDate: string;
  mealsForDate: MealLog[];
  stepLogForDate?: DailyStepLog | null;
  defaultStepTarget: number;
  activitiesForDate: ActivityLogItem[];
  completedWorkoutsForDate: WorkoutSessionItem[];
  nutritionTarget: Pick<NutritionTargets, "dailyCalories">;
  bodyWeightKg?: number | null;
}): DailyEnergySummary {
  const nutritionTotals = sumMealItemsNutrition(params.mealsForDate);
  const dailyCalorieTarget = Math.max(0, Number(params.nutritionTarget.dailyCalories) || 2200);
  const remainingCalories = roundNutrition(dailyCalorieTarget - nutritionTotals.calories);

  const authoritativeDailySteps = Math.max(0, params.stepLogForDate?.totalSteps ?? 0);
  const stepTarget = Math.max(
    1,
    params.stepLogForDate?.stepTarget ?? params.defaultStepTarget ?? 10000
  );

  let activitySessionSteps = 0;
  let estimatedActivityCalories = 0;
  let totalActivityDurationMinutes = 0;
  let walkingDistanceKm = 0;
  let runningDistanceKm = 0;

  for (const act of params.activitiesForDate) {
    estimatedActivityCalories += Number(act.estimatedCaloriesBurned) || 0;
    totalActivityDurationMinutes += Number(act.durationMinutes) || 0;
    if (act.steps && act.steps > 0) {
      activitySessionSteps += act.steps;
    }
    if (act.activityType === "walking" || act.activityType === "brisk_walking") {
      walkingDistanceKm += Number(act.distanceKm) || 0;
    } else if (act.activityType === "running") {
      runningDistanceKm += Number(act.distanceKm) || 0;
    }
  }

  const stepMetrics = estimateDailyStepMetrics(authoritativeDailySteps, params.bodyWeightKg);

  let workoutDurationSeconds = 0;
  let workoutTotalVolumeKg = 0;
  for (const sess of params.completedWorkoutsForDate) {
    workoutDurationSeconds += Number(sess.durationSeconds) || 0;
    workoutTotalVolumeKg += Number(sess.totalVolume) || 0;
  }

  return {
    logDate: params.logDate,
    caloriesConsumed: nutritionTotals.calories,
    dailyCalorieTarget,
    remainingCalories,
    authoritativeDailySteps,
    activitySessionSteps,
    stepTarget,
    estimatedActivityCalories: Math.round(estimatedActivityCalories),
    stepBasedEstimatedCalories: stepMetrics.estimatedCaloriesBurned,
    totalActivityDurationMinutes: roundNutrition(totalActivityDurationMinutes),
    walkingDistanceKm: roundNutrition(walkingDistanceKm),
    runningDistanceKm: roundNutrition(runningDistanceKm),
    workoutDurationSeconds,
    workoutTotalVolumeKg: roundNutrition(workoutTotalVolumeKg),
    // Liftr does not collect heart-rate / wearable expenditure during strength sessions
    workoutCaloriesReliable: null,
  };
}
