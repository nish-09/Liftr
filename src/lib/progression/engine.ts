import { ExerciseLoadingType, SetLogItem, SetType, WorkoutSessionItem } from "@/types";

export interface ProgressionInput {
  exerciseId: string;
  setNumber: number; // 1-based working set order/index
  minReps: number;
  maxReps: number;
  increment: number;
  loadingType?: ExerciseLoadingType;
  previousWeight?: number | null;
  previousReps?: number | null;
  fallbackTargetReps?: number | null;
  allPreviousSetsHitMax?: boolean;
  progressionEnabled?: boolean;
}

export interface ProgressionSuggestion {
  targetWeight: number;
  targetReps: number;
  explanation: string;
  reasonType:
    | "FIRST_TIME"
    | "REP_PROGRESSION"
    | "WEIGHT_INCREASE"
    | "ASSISTANCE_REDUCED"
    | "REPEAT_TARGET"
    | "DISABLED";
}

export function isWorkingSetType(setType?: SetType | string | null): boolean {
  return setType !== "warmup" && setType !== "drop";
}

/**
 * Extracts completed working sets from the most recent completed session
 * for a given exerciseId across ALL plans.
 * Warmup and drop sets are excluded.
 */
export function getLatestCompletedWorkingSets(
  sessions: WorkoutSessionItem[],
  exerciseId: string
): { weight: number; reps: number; setNumber: number; setType: SetType }[] {
  const completedSessions = [...sessions]
    .filter((s) => s.status === "completed")
    .sort(
      (a, b) =>
        new Date(b.completedAt || b.startedAt).getTime() -
        new Date(a.completedAt || a.startedAt).getTime()
    );

  for (const session of completedSessions) {
    const matchedEx = session.exercises.find((e) => e.exerciseId === exerciseId);
    if (!matchedEx) continue;

    const workingSets = matchedEx.sets.filter(
      (s) => s.isCompleted && isWorkingSetType(s.setType) && s.reps > 0
    );

    if (workingSets.length > 0) {
      return workingSets.map((s) => ({
        weight: Number(s.weight) || 0,
        reps: Number(s.reps) || 0,
        setNumber: s.setNumber,
        setType: s.setType,
      }));
    }
  }

  return [];
}

/**
 * Computes baseline descending-by-2 rep target for a 0-based working set index.
 * Example (minReps = 8, 3 sets): Set 1 -> 8, Set 2 -> 6, Set 3 -> 4.
 */
export function getBaselineDescendingReps(minReps: number, workingSetIndex: number): number {
  return Math.max(1, minReps - workingSetIndex * 2);
}

/**
 * Deterministic Set-Specific Descending Rep & Double Progression Engine
 *
 * Rules:
 * 1. Matches working sets independently by working-set index against the previous completed workout.
 * 2. Increases previous corresponding set's completed reps by +2.
 * 3. Respects exercise-specific [minReps, maxReps] bounds:
 *    - If prevReps + 2 <= maxReps -> same weight, target = prevReps + 2.
 *    - If prevReps + 2 > maxReps -> double progression boundary hit:
 *      increase weight by +increment, reset target using baseline descending rule from minReps.
 * 4. First time / missing previous set -> uses baseline descending-by-2 rule (8, 6, 4...).
 */
export function calculateProgression(input: ProgressionInput): ProgressionSuggestion {
  const {
    setNumber,
    minReps = 8,
    maxReps = 12,
    increment = 2.5,
    loadingType = "weighted",
    previousWeight,
    previousReps,
    fallbackTargetReps,
    progressionEnabled = true,
  } = input;

  const isBodyweightOnly = loadingType === "bodyweight";
  const isWeightedBodyweight = loadingType === "weighted_bodyweight";
  const isAssisted = loadingType === "assisted";

  const workingIndex = Math.max(0, setNumber - 1);
  const baselineTarget = fallbackTargetReps
    ? Math.max(1, fallbackTargetReps)
    : getBaselineDescendingReps(minReps, workingIndex);

  const prevW = isBodyweightOnly ? 0 : (previousWeight ?? 0);

  if (!progressionEnabled) {
    return {
      targetWeight: prevW,
      targetReps: previousReps || baselineTarget,
      explanation: "Progression suggestions disabled in preferences.",
      reasonType: "DISABLED",
    };
  }

  // First time or missing previous set performance
  if (
    previousReps === undefined ||
    previousReps === null ||
    previousReps <= 0
  ) {
    return {
      targetWeight: isBodyweightOnly ? 0 : prevW > 0 ? prevW : 0,
      targetReps: baselineTarget,
      explanation: `Baseline descending target: aim for ${baselineTarget} reps.`,
      reasonType: "FIRST_TIME",
    };
  }

  const candidateReps = previousReps + 2;

  // Check upper rep ceiling
  if (candidateReps > maxReps) {
    if (isBodyweightOnly) {
      return {
        targetWeight: 0,
        targetReps: maxReps,
        explanation: `Max ceiling of ${maxReps} reps reached. Maintain ${maxReps} solid bodyweight reps.`,
        reasonType: "REPEAT_TARGET",
      };
    }

    if (isAssisted) {
      if (prevW > 0 && increment > 0) {
        const nextAssistance = Math.max(0, Number((prevW - increment).toFixed(2)));
        const resetTarget = getBaselineDescendingReps(minReps, workingIndex);
        return {
          targetWeight: nextAssistance,
          targetReps: resetTarget,
          explanation: `Ceiling of ${maxReps} reps exceeded (${candidateReps}). Reduce assistance by -${increment} kg to ${nextAssistance} kg assistance and target ${resetTarget} reps.`,
          reasonType: "ASSISTANCE_REDUCED",
        };
      }
      return {
        targetWeight: 0,
        targetReps: maxReps,
        explanation: `Full unassisted ${maxReps} reps reached. Maintain ${maxReps} reps or graduate to bodyweight.`,
        reasonType: "REPEAT_TARGET",
      };
    }

    if (isWeightedBodyweight) {
      if (increment > 0) {
        const nextAddedWeight = Number((prevW + increment).toFixed(2));
        const resetTarget = getBaselineDescendingReps(minReps, workingIndex);
        return {
          targetWeight: nextAddedWeight,
          targetReps: resetTarget,
          explanation: `Ceiling of ${maxReps} reps exceeded (${candidateReps}). Step up +${increment} kg added load to ${nextAddedWeight} kg and target ${resetTarget} reps.`,
          reasonType: "WEIGHT_INCREASE",
        };
      }
      return {
        targetWeight: prevW,
        targetReps: maxReps,
        explanation: `Max ceiling of ${maxReps} reps reached. Maintain ${maxReps} reps.`,
        reasonType: "REPEAT_TARGET",
      };
    }

    if (prevW > 0 && increment > 0) {
      const nextWeight = Number((prevW + increment).toFixed(2));
      const resetTarget = getBaselineDescendingReps(minReps, workingIndex);
      return {
        targetWeight: nextWeight,
        targetReps: resetTarget,
        explanation: `Ceiling of ${maxReps} reps exceeded (${candidateReps}). Step up +${increment} kg to ${nextWeight} kg and target ${resetTarget} reps.`,
        reasonType: "WEIGHT_INCREASE",
      };
    }

    return {
      targetWeight: prevW,
      targetReps: maxReps,
      explanation: `Max ceiling of ${maxReps} reps reached. Maintain ${maxReps} solid reps.`,
      reasonType: "REPEAT_TARGET",
    };
  }

  return {
    targetWeight: prevW,
    targetReps: candidateReps,
    explanation: `Previous: ${previousReps} reps → Target: ${candidateReps} reps (+2 reps).`,
    reasonType: "REP_PROGRESSION",
  };
}

/**
 * Generates initial SetLogItem[] for an exercise when a workout is initialized
 * (either from a Plan Day or added directly in Live Workout).
 * Snapshot targets are calculated ONCE at initialization so refreshes never alter targets.
 */
export function buildInitialExerciseSets(params: {
  sessionExerciseId: string;
  sessionId: string;
  exerciseId: string;
  loadingType?: ExerciseLoadingType;
  workingSetCount: number;
  workingSetType?: SetType;
  warmupCount?: number;
  dropCount?: number;
  defaultWeight?: number;
  minReps: number;
  maxReps: number;
  increment: number;
  progressionEnabled?: boolean;
  previousWorkingSets: { weight: number; reps: number }[];
}): SetLogItem[] {
  const {
    sessionExerciseId,
    sessionId,
    exerciseId,
    loadingType = "weighted",
    workingSetCount,
    workingSetType = "normal",
    warmupCount = 0,
    dropCount = 0,
    defaultWeight = 0,
    minReps,
    maxReps,
    increment,
    progressionEnabled = true,
    previousWorkingSets,
  } = params;

  const isBodyweightOnly = loadingType === "bodyweight";
  const sets: SetLogItem[] = [];
  let setCounter = 1;

  // Reference working weight from previous workout or plan default
  const referenceWeight = isBodyweightOnly
    ? 0
    : previousWorkingSets[0]?.weight || defaultWeight || 0;

  // 1. Warmup prep sets (never affect working-set progression)
  for (let w = 0; w < warmupCount; w++) {
    const warmupWeight =
      !isBodyweightOnly && referenceWeight > 0
        ? Math.round((referenceWeight * 0.6) / 2.5) * 2.5
        : 0;
    sets.push({
      id: crypto.randomUUID(),
      sessionExerciseId,
      sessionId,
      exerciseId,
      setNumber: setCounter++,
      setType: "warmup",
      weight: warmupWeight,
      reps: Math.min(minReps, 10),
      targetWeight: warmupWeight,
      targetReps: Math.min(minReps, 10),
      previousWeight: null,
      previousReps: null,
      isCompleted: false,
    });
  }

  // 2. Working sets (calculated independently per working set index)
  let lastTargetReps: number | null = null;
  let lastWeight: number = referenceWeight;

  for (let idx = 0; idx < workingSetCount; idx++) {
    const isWorking = isWorkingSetType(workingSetType);
    const prevSet = isWorking ? previousWorkingSets[idx] : undefined;

    const currentLastTarget: number | null = lastTargetReps;
    const fallbackTarget: number =
      currentLastTarget !== null
        ? Math.max(1, currentLastTarget - 2)
        : getBaselineDescendingReps(minReps, idx);

    const suggestion: ProgressionSuggestion = isWorking
      ? calculateProgression({
          exerciseId,
          setNumber: idx + 1,
          minReps,
          maxReps,
          increment,
          loadingType,
          previousWeight: isBodyweightOnly
            ? 0
            : prevSet?.weight ?? (idx === 0 ? defaultWeight : lastWeight),
          previousReps: prevSet?.reps ?? null,
          fallbackTargetReps: fallbackTarget,
          progressionEnabled,
        })
      : {
          targetWeight: isBodyweightOnly ? 0 : defaultWeight,
          targetReps: minReps,
          explanation: "",
          reasonType: "FIRST_TIME",
        };

    const resolvedWeight = isBodyweightOnly
      ? 0
      : suggestion.targetWeight > 0 || loadingType === "assisted"
        ? suggestion.targetWeight
        : prevSet?.weight ?? defaultWeight ?? 0;

    lastTargetReps = suggestion.targetReps;
    lastWeight = resolvedWeight;

    sets.push({
      id: crypto.randomUUID(),
      sessionExerciseId,
      sessionId,
      exerciseId,
      setNumber: setCounter++,
      setType: workingSetType,
      weight: resolvedWeight,
      reps: 0, // User logs actual completed reps during workout
      previousWeight: isBodyweightOnly ? null : (prevSet?.weight ?? null),
      previousReps: prevSet?.reps ?? null,
      targetWeight: resolvedWeight,
      targetReps: suggestion.targetReps,
      progressionReason: suggestion.reasonType,
      isCompleted: false,
    });
  }

  // 3. Drop sets at end (never affect working-set progression)
  for (let d = 0; d < dropCount; d++) {
    const dropWeight =
      !isBodyweightOnly && referenceWeight > 0
        ? Math.max(0, Math.round((referenceWeight * 0.75) / 2.5) * 2.5)
        : 0;
    sets.push({
      id: crypto.randomUUID(),
      sessionExerciseId,
      sessionId,
      exerciseId,
      setNumber: setCounter++,
      setType: "drop",
      weight: dropWeight,
      reps: 0,
      targetWeight: dropWeight,
      targetReps: maxReps,
      previousWeight: null,
      previousReps: null,
      isCompleted: false,
    });
  }

  return sets;
}
