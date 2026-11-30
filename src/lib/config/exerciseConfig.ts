import {
  Exercise,
  ExerciseLoadingType,
  PlanExerciseItem,
  SessionExerciseItem,
  SetLogItem,
  UserPreferences,
} from "@/types";

export const APP_FALLBACK_CONFIG = {
  restDuration: 90,
  progressionIncrement: 2.5,
  minReps: 8,
  maxReps: 12,
} as const;

const VALID_LOADING_TYPES = new Set<ExerciseLoadingType>([
  "weighted",
  "bodyweight",
  "weighted_bodyweight",
  "assisted",
]);

/**
 * Metadata-first exercise loading type resolver.
 * Priority:
 * 1. Explicit `exercise.loadingType` override on the exercise record.
 * 2. Structural `equipment` metadata combined with secondary cues for edge variants
 *    (e.g., `weighted_bodyweight` or `assisted` machine/band variations).
 */
export function resolveExerciseLoadingType(
  exercise?: Partial<Exercise> | null
): ExerciseLoadingType {
  if (exercise?.loadingType && VALID_LOADING_TYPES.has(exercise.loadingType)) {
    return exercise.loadingType;
  }

  const equipment = exercise?.equipment;
  const textCue = `${exercise?.name || ""} ${exercise?.description || ""}`.toLowerCase();

  if (/\bassisted\b|\bgravitron\b/.test(textCue)) {
    return "assisted";
  }

  if (equipment === "bodyweight") {
    if (/\bweighted\b|\badded weight\b|\bdip belt\b/.test(textCue)) {
      return "weighted_bodyweight";
    }
    return "bodyweight";
  }

  if (/\bweighted\s+(pull|chin|dip|push|muscle)/.test(textCue)) {
    return "weighted_bodyweight";
  }

  if (equipment === "other" && /\bbodyweight\b/.test(textCue)) {
    return "bodyweight";
  }

  return "weighted";
}

export function getLoadingTypeLabel(loadingType: ExerciseLoadingType): string {
  switch (loadingType) {
    case "bodyweight":
      return "Bodyweight";
    case "weighted_bodyweight":
      return "Weighted Bodyweight";
    case "assisted":
      return "Assisted";
    default:
      return "Weighted";
  }
}

export function doesLoadingTypeUseWeightInput(loadingType: ExerciseLoadingType): boolean {
  return loadingType !== "bodyweight";
}

export function getWeightColumnLabel(
  loadingType: ExerciseLoadingType,
  unit: string = "kg"
): string | null {
  switch (loadingType) {
    case "bodyweight":
      return null;
    case "weighted_bodyweight":
      return `Added Weight (${unit})`;
    case "assisted":
      return `Assistance (${unit})`;
    default:
      return `Weight (${unit})`;
  }
}

/**
 * Formats a weight + reps summary cleanly according to loading type.
 * Ordinary bodyweight exercises NEVER show "0 kg × 12 reps".
 */
export function formatLoadWithReps(
  loadingType: ExerciseLoadingType,
  weight: number | null | undefined,
  reps: number | null | undefined,
  unit: string = "kg"
): string {
  const safeReps = reps && reps > 0 ? reps : 0;
  const safeWeight = typeof weight === "number" && Number.isFinite(weight) ? weight : 0;

  if (loadingType === "bodyweight") {
    return `${safeReps} reps`;
  }
  if (loadingType === "weighted_bodyweight") {
    return safeWeight > 0 ? `${safeWeight} ${unit} added × ${safeReps} reps` : `BW × ${safeReps} reps`;
  }
  if (loadingType === "assisted") {
    return `${safeWeight} ${unit} assistance × ${safeReps} reps`;
  }
  return safeWeight > 0 ? `${safeWeight} ${unit} × ${safeReps} reps` : `${safeReps} reps`;
}

/**
 * Validates whether a set can be marked completed for its exercise loading type.
 * - `bodyweight`: valid repetitions (> 0) required; weight is NOT required.
 * - `weighted`: weight (> 0) AND repetitions (> 0) required.
 * - `weighted_bodyweight`: valid repetitions (> 0) required; additional weight (>= 0) optional.
 * - `assisted`: valid repetitions (> 0) required; assistance weight (>= 0) optional/recorded.
 */
export function validateSetCompletion(
  setLog: Pick<SetLogItem, "weight" | "reps">,
  loadingType: ExerciseLoadingType
): { valid: boolean; error?: string } {
  const reps = Number(setLog.reps) || 0;
  const weight = Number(setLog.weight) || 0;

  if (reps <= 0) {
    return {
      valid: false,
      error: "Enter repetitions greater than 0 before completing this set.",
    };
  }

  if (loadingType === "weighted" && weight <= 0) {
    return {
      valid: false,
      error: "Enter a weight greater than 0 kg for weighted sets.",
    };
  }

  if (weight < 0) {
    return {
      valid: false,
      error: "Weight cannot be negative.",
    };
  }

  return { valid: true };
}

export interface ResolvedExerciseConfig {
  loadingType: ExerciseLoadingType;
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
  const loadingType = resolveExerciseLoadingType(exercise);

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

  // 2. Weight Progression Increment
  // Ordinary bodyweight exercises do not progress by external weight.
  let progressionIncrement: number =
    loadingType === "bodyweight" ? 0 : APP_FALLBACK_CONFIG.progressionIncrement;
  let incSource: ResolvedExerciseConfig["sources"]["progressionIncrement"] =
    loadingType === "bodyweight" ? "exercise" : "fallback";

  if (loadingType !== "bodyweight") {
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
    loadingType,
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
