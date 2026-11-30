import { Exercise, PlanExerciseItem, SessionExerciseItem, UserPreferences } from "@/types";

export const APP_FALLBACK_CONFIG = {
  restDuration: 90,
  progressionIncrement: 2.5,
  minReps: 8,
  maxReps: 12,
} as const;

export interface ResolvedExerciseConfig {
  restDuration: number;
  progressionIncrement: number;
  minReps: number;
  maxReps: number;
  sources: {
    restDuration: "plan" | "exercise" | "global" | "fallback";
    progressionIncrement: "plan" | "exercise" | "global" | "fallback";
    minReps: "plan" | "exercise" | "global" | "fallback";
    maxReps: "plan" | "exercise" | "global" | "fallback";
  };
}

function isPositiveNumber(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val > 0;
}

function isNonNegativeNumber(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= 0;
}

/**
 * Centralized Exercise Configuration Resolver
 *
 * Strict Precedence (applied independently to each property):
 * 1. Plan/Session-specific override (when explicitly present)
 * 2. Exercise-specific setting
 * 3. Global user preference default
 * 4. Application fallback (90s rest, 2.5kg increment, 8-12 reps)
 */
export function resolveExerciseConfig(params: {
  exercise?: Partial<Exercise> | null;
  planExercise?: Partial<PlanExerciseItem> | null;
  sessionExercise?: Partial<SessionExerciseItem> | null;
  preferences?: Partial<UserPreferences> | null;
}): ResolvedExerciseConfig {
  const { exercise, planExercise, sessionExercise, preferences } = params;

  // 1. Rest Duration
  let restDuration: number = APP_FALLBACK_CONFIG.restDuration;
  let restSource: ResolvedExerciseConfig["sources"]["restDuration"] = "fallback";
  if (isPositiveNumber(planExercise?.restDuration)) {
    restDuration = planExercise.restDuration;
    restSource = "plan";
  } else if (isPositiveNumber(sessionExercise?.restDuration)) {
    restDuration = sessionExercise.restDuration;
    restSource = "plan";
  } else if (isPositiveNumber(exercise?.defaultRestDuration)) {
    restDuration = exercise.defaultRestDuration;
    restSource = "exercise";
  } else if (isPositiveNumber(preferences?.defaultRestDuration)) {
    restDuration = preferences.defaultRestDuration;
    restSource = "global";
  }

  // 2. Weight Progression Increment (0 is valid for bodyweight exercises)
  let progressionIncrement: number = APP_FALLBACK_CONFIG.progressionIncrement;
  let incSource: ResolvedExerciseConfig["sources"]["progressionIncrement"] = "fallback";
  if (isNonNegativeNumber(planExercise?.progressionIncrement)) {
    progressionIncrement = planExercise.progressionIncrement;
    incSource = "plan";
  } else if (isNonNegativeNumber(sessionExercise?.progressionIncrement)) {
    progressionIncrement = sessionExercise.progressionIncrement;
    incSource = "plan";
  } else if (isNonNegativeNumber(exercise?.progressionIncrement)) {
    progressionIncrement = exercise.progressionIncrement;
    incSource = "exercise";
  } else if (isNonNegativeNumber(preferences?.defaultProgressionIncrement)) {
    progressionIncrement = preferences.defaultProgressionIncrement;
    incSource = "global";
  }

  // 3. Minimum Rep Target
  let minReps: number = APP_FALLBACK_CONFIG.minReps;
  let minSource: ResolvedExerciseConfig["sources"]["minReps"] = "fallback";
  if (isPositiveNumber(planExercise?.minReps)) {
    minReps = planExercise.minReps;
    minSource = "plan";
  } else if (isPositiveNumber(sessionExercise?.minReps)) {
    minReps = sessionExercise.minReps;
    minSource = "plan";
  } else if (isPositiveNumber(exercise?.defaultMinReps)) {
    minReps = exercise.defaultMinReps;
    minSource = "exercise";
  } else if (isPositiveNumber(preferences?.defaultRepRangeMin)) {
    minReps = preferences.defaultRepRangeMin;
    minSource = "global";
  }

  // 4. Maximum Rep Target
  let maxReps: number = APP_FALLBACK_CONFIG.maxReps;
  let maxSource: ResolvedExerciseConfig["sources"]["maxReps"] = "fallback";
  if (isPositiveNumber(planExercise?.maxReps)) {
    maxReps = planExercise.maxReps;
    maxSource = "plan";
  } else if (isPositiveNumber(sessionExercise?.maxReps)) {
    maxReps = sessionExercise.maxReps;
    maxSource = "plan";
  } else if (isPositiveNumber(exercise?.defaultMaxReps)) {
    maxReps = exercise.defaultMaxReps;
    maxSource = "exercise";
  } else if (isPositiveNumber(preferences?.defaultRepRangeMax)) {
    maxReps = preferences.defaultRepRangeMax;
    maxSource = "global";
  }

  // Ensure valid bracket ordering
  if (maxReps < minReps) {
    maxReps = minReps;
  }

  return {
    restDuration,
    progressionIncrement,
    minReps,
    maxReps,
    sources: {
      restDuration: restSource,
      progressionIncrement: incSource,
      minReps: minSource,
      maxReps: maxSource,
    },
  };
}
