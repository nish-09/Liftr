import type {
  SessionExerciseItem,
  WorkoutPlanItem,
  PlanDayItem,
  WorkoutSessionItem,
} from "@/types";
import type {
  ActiveSide,
  PrepExerciseItem,
  RoutineType,
  SectionStatus,
  SectionType,
  SessionLifecycleSummary,
  StageDurationsSummary,
  WorkoutRoutine,
  WorkoutRoutineExercise,
  WorkoutSectionExercise,
  WorkoutSectionSetLog,
  WorkoutSessionSection,
  WorkoutStage,
} from "@/types/workoutLifecycle";

export const WORKOUT_STAGES: WorkoutStage[] = [
  "warmup",
  "main",
  "mobility",
  "ready_to_finish",
  "completed",
];

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function resolveRoutineForStart(params: {
  routineType: RoutineType;
  explicitRoutineId?: string | null;
  planDay?: PlanDayItem | null;
  plan?: WorkoutPlanItem | null;
  routines: WorkoutRoutine[];
}): WorkoutRoutine | null {
  const { routineType, explicitRoutineId, planDay, plan, routines } = params;
  const typed = routines.filter((r) => r.routineType === routineType);
  if (typed.length === 0) return null;

  const dayRoutineId =
    routineType === "warmup" ? planDay?.warmupRoutineId : planDay?.mobilityRoutineId;
  const planRoutineId =
    routineType === "warmup" ? plan?.warmupRoutineId : plan?.mobilityRoutineId;

  const candidateIds = [explicitRoutineId, dayRoutineId, planRoutineId].filter(
    (id): id is string => Boolean(id)
  );

  for (const id of candidateIds) {
    const match = typed.find((r) => r.id === id);
    if (match) return match;
  }

  // Prefer user's custom default first, then system default, then first available
  const userDefault = typed.find((r) => !r.isSystem && r.isDefault);
  if (userDefault) return userDefault;

  const systemDefault = typed.find((r) => r.isSystem && r.isDefault);
  if (systemDefault) return systemDefault;

  return typed[0] ?? null;
}

export function buildPrepSetLogs(params: {
  sectionExerciseId: string;
  targetSets: number;
  trackingType: WorkoutRoutineExercise["trackingType"];
  loadingType: WorkoutRoutineExercise["loadingType"];
  isUnilateral: boolean;
  targetReps?: number | null;
  targetDurationSeconds?: number | null;
  targetWeight?: number | null;
}): WorkoutSectionSetLog[] {
  const {
    sectionExerciseId,
    targetSets,
    trackingType,
    loadingType,
    isUnilateral,
    targetReps,
    targetDurationSeconds,
    targetWeight,
  } = params;

  const setsCount = Math.max(1, targetSets || 1);
  const sides: ActiveSide[] = isUnilateral ? ["left", "right"] : ["none"];
  const logs: WorkoutSectionSetLog[] = [];

  for (let setNum = 1; setNum <= setsCount; setNum++) {
    for (const side of sides) {
      const needsWeight =
        trackingType === "weighted_reps" ||
        loadingType === "weighted" ||
        loadingType === "weighted_bodyweight";

      logs.push({
        id: createUuid(),
        sectionExerciseId,
        setNumber: setNum,
        side,
        weight: needsWeight ? (targetWeight ?? 0) : null,
        reps: trackingType === "duration" ? null : (targetReps ?? 10),
        durationSeconds:
          trackingType === "duration" ? (targetDurationSeconds ?? 30) : null,
        targetReps: trackingType === "duration" ? null : (targetReps ?? 10),
        targetDurationSeconds:
          trackingType === "duration" ? (targetDurationSeconds ?? 30) : null,
        targetWeight: needsWeight ? (targetWeight ?? 0) : null,
        isCompleted: false,
        isSkipped: false,
        completedAt: null,
        timerStartedAt: null,
        accumulatedDurationMs: 0,
        isTimerRunning: false,
      });
    }
  }

  return logs;
}

export function buildSectionExercisesFromRoutine(
  sectionId: string,
  routine: WorkoutRoutine | null | undefined,
  fallbackPrepExercises: PrepExerciseItem[] = []
): WorkoutSectionExercise[] {
  if (!routine) return [];

  const sorted = [...routine.exercises].sort((a, b) => a.orderIndex - b.orderIndex);
  return sorted.map((rex, idx) => {
    const matchedPrep = rex.prepExerciseId
      ? fallbackPrepExercises.find((p) => p.id === rex.prepExerciseId)
      : undefined;
    const sectionExerciseId = createUuid();
    const isUnilateral = rex.isUnilateral ?? matchedPrep?.isUnilateral ?? false;
    const trackingType = rex.trackingType ?? matchedPrep?.trackingType ?? "reps";
    const loadingType = rex.loadingType ?? matchedPrep?.loadingType ?? "bodyweight";

    return {
      id: sectionExerciseId,
      sectionId,
      prepExerciseId: rex.prepExerciseId ?? matchedPrep?.id ?? null,
      exerciseName: rex.exerciseName,
      sectionType: routine.routineType,
      warmupCategory: rex.warmupCategory ?? matchedPrep?.warmupCategory ?? null,
      bodyRegion: rex.bodyRegion ?? matchedPrep?.bodyRegion ?? "full_body",
      trackingType,
      loadingType,
      isUnilateral,
      orderIndex: idx,
      isSkipped: false,
      isCompleted: false,
      notes: rex.notes ?? matchedPrep?.notes ?? null,
      sets: buildPrepSetLogs({
        sectionExerciseId,
        targetSets: rex.targetSets || matchedPrep?.defaultSets || 1,
        trackingType,
        loadingType,
        isUnilateral,
        targetReps: rex.targetReps ?? matchedPrep?.defaultReps ?? null,
        targetDurationSeconds:
          rex.targetDurationSeconds ?? matchedPrep?.defaultDurationSeconds ?? null,
        targetWeight: rex.targetWeight ?? null,
      }),
    };
  });
}

export function createSectionExerciseFromPrep(
  sectionId: string,
  prep: PrepExerciseItem,
  orderIndex: number
): WorkoutSectionExercise {
  const sectionExerciseId = createUuid();
  return {
    id: sectionExerciseId,
    sectionId,
    prepExerciseId: prep.id,
    exerciseName: prep.name,
    sectionType: prep.sectionType,
    warmupCategory: prep.warmupCategory ?? null,
    bodyRegion: prep.bodyRegion,
    trackingType: prep.trackingType,
    loadingType: prep.loadingType,
    isUnilateral: prep.isUnilateral,
    orderIndex,
    isSkipped: false,
    isCompleted: false,
    notes: prep.notes ?? null,
    sets: buildPrepSetLogs({
      sectionExerciseId,
      targetSets: prep.defaultSets || 1,
      trackingType: prep.trackingType,
      loadingType: prep.loadingType,
      isUnilateral: prep.isUnilateral,
      targetReps: prep.defaultReps ?? null,
      targetDurationSeconds: prep.defaultDurationSeconds ?? null,
      targetWeight: null,
    }),
  };
}

export function createSessionSections(params: {
  sessionId: string;
  now: number;
  initialStage?: WorkoutStage;
  warmupRoutine?: WorkoutRoutine | null;
  mobilityRoutine?: WorkoutRoutine | null;
  prepExercises?: PrepExerciseItem[];
}): WorkoutSessionSection[] {
  const {
    sessionId,
    now,
    initialStage = "warmup",
    warmupRoutine,
    mobilityRoutine,
    prepExercises = [],
  } = params;

  const isoNow = new Date(now).toISOString();
  const warmupSectionId = createUuid();
  const mainSectionId = createUuid();
  const mobilitySectionId = createUuid();

  const warmupActive = initialStage === "warmup";
  const mainActive = initialStage === "main";
  const mobilityActive = initialStage === "mobility";

  const warmupSection: WorkoutSessionSection = {
    id: warmupSectionId,
    sessionId,
    sectionType: "warmup",
    routineId: warmupRoutine?.id ?? null,
    routineName: warmupRoutine?.name ?? "Warm-up Routine",
    status: warmupActive ? "active" : initialStage === "main" ? "skipped" : "pending",
    startedAt: warmupActive ? isoNow : null,
    completedAt: null,
    skippedAt: initialStage === "main" ? isoNow : null,
    skipReason: null,
    accumulatedElapsedMs: 0,
    currentSegmentStartedAt: warmupActive ? now : null,
    durationSeconds: 0,
    exercises: buildSectionExercisesFromRoutine(
      warmupSectionId,
      warmupRoutine,
      prepExercises
    ),
  };

  const mainSection: WorkoutSessionSection = {
    id: mainSectionId,
    sessionId,
    sectionType: "main",
    routineId: null,
    routineName: "Main Workout",
    status: mainActive ? "active" : "pending",
    startedAt: mainActive ? isoNow : null,
    completedAt: null,
    skippedAt: null,
    skipReason: null,
    accumulatedElapsedMs: 0,
    currentSegmentStartedAt: mainActive ? now : null,
    durationSeconds: 0,
    exercises: [],
  };

  const mobilitySection: WorkoutSessionSection = {
    id: mobilitySectionId,
    sessionId,
    sectionType: "mobility",
    routineId: mobilityRoutine?.id ?? null,
    routineName: mobilityRoutine?.name ?? "Mobility & Cool-down",
    status: mobilityActive ? "active" : "pending",
    startedAt: mobilityActive ? isoNow : null,
    completedAt: null,
    skippedAt: null,
    skipReason: null,
    accumulatedElapsedMs: 0,
    currentSegmentStartedAt: mobilityActive ? now : null,
    durationSeconds: 0,
    exercises: buildSectionExercisesFromRoutine(
      mobilitySectionId,
      mobilityRoutine,
      prepExercises
    ),
  };

  return [warmupSection, mainSection, mobilitySection];
}

export function computeSectionElapsedMs(
  section: WorkoutSessionSection,
  session: Pick<WorkoutSessionItem, "status" | "isPaused">,
  now: number = Date.now()
): number {
  const base = section.accumulatedElapsedMs ?? 0;
  if (
    session.status === "active" &&
    !session.isPaused &&
    typeof section.currentSegmentStartedAt === "number"
  ) {
    return base + Math.max(0, now - section.currentSegmentStartedAt);
  }
  return base;
}

export function computeStageDurations(
  session: Pick<
    WorkoutSessionItem,
    | "status"
    | "isPaused"
    | "accumulatedElapsedMs"
    | "currentSegmentStartedAt"
    | "durationSeconds"
    | "sections"
  >,
  now: number = Date.now()
): StageDurationsSummary {
  let totalMs = session.accumulatedElapsedMs ?? 0;
  if (
    session.status === "active" &&
    !session.isPaused &&
    typeof session.currentSegmentStartedAt === "number"
  ) {
    totalMs += Math.max(0, now - session.currentSegmentStartedAt);
  }
  const totalSeconds =
    totalMs > 0 || session.status === "active"
      ? Math.floor(totalMs / 1000)
      : session.durationSeconds || 0;

  const sections = session.sections ?? [];
  const warmup = sections.find((s) => s.sectionType === "warmup");
  const main = sections.find((s) => s.sectionType === "main");
  const mobility = sections.find((s) => s.sectionType === "mobility");

  const warmupSeconds = warmup
    ? Math.floor(computeSectionElapsedMs(warmup, session, now) / 1000)
    : 0;
  const mainSeconds = main
    ? Math.floor(computeSectionElapsedMs(main, session, now) / 1000)
    : sections.length === 0
      ? totalSeconds
      : 0;
  const mobilitySeconds = mobility
    ? Math.floor(computeSectionElapsedMs(mobility, session, now) / 1000)
    : 0;

  return {
    totalSeconds,
    warmupSeconds,
    mainSeconds,
    mobilitySeconds,
  };
}

export function flushRunningSectionTimers(
  sections: WorkoutSessionSection[] | undefined,
  session: Pick<WorkoutSessionItem, "status" | "isPaused">,
  now: number
): WorkoutSessionSection[] {
  if (!sections) return [];
  return sections.map((sec) => {
    const runningSetFlushedExercises = sec.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map((s) => {
        if (s.isTimerRunning && typeof s.timerStartedAt === "number") {
          const added = Math.max(0, now - s.timerStartedAt);
          const nextAcc = (s.accumulatedDurationMs ?? 0) + added;
          return {
            ...s,
            accumulatedDurationMs: nextAcc,
            durationSeconds: Math.round(nextAcc / 1000),
            timerStartedAt: null,
            isTimerRunning: false,
          };
        }
        return s;
      }),
    }));

    if (
      session.status === "active" &&
      !session.isPaused &&
      typeof sec.currentSegmentStartedAt === "number"
    ) {
      const nextAcc =
        (sec.accumulatedElapsedMs ?? 0) + Math.max(0, now - sec.currentSegmentStartedAt);
      return {
        ...sec,
        accumulatedElapsedMs: nextAcc,
        currentSegmentStartedAt: null,
        durationSeconds: Math.floor(nextAcc / 1000),
        exercises: runningSetFlushedExercises,
      };
    }

    return {
      ...sec,
      currentSegmentStartedAt: null,
      exercises: runningSetFlushedExercises,
    };
  });
}

export function resumeActiveSectionTimers(
  sections: WorkoutSessionSection[] | undefined,
  currentStage: WorkoutStage,
  now: number
): WorkoutSessionSection[] {
  if (!sections) return [];
  return sections.map((sec) => {
    if (sec.sectionType === currentStage) {
      return {
        ...sec,
        currentSegmentStartedAt: now,
      };
    }
    return {
      ...sec,
      currentSegmentStartedAt: null,
    };
  });
}

export type StageTransitionAction =
  | { type: "complete_warmup" }
  | { type: "skip_warmup"; reason?: string }
  | { type: "complete_main" }
  | { type: "complete_mobility" }
  | { type: "skip_mobility"; reason?: string }
  | { type: "revisit_stage"; stage: "warmup" | "main" | "mobility" }
  | { type: "proceed_to_ready" };

export function transitionWorkoutStage(
  session: WorkoutSessionItem,
  action: StageTransitionAction,
  now: number = Date.now()
): WorkoutSessionItem {
  const isoNow = new Date(now).toISOString();
  const existingSections =
    session.sections && session.sections.length > 0
      ? session.sections
      : createSessionSections({
          sessionId: session.id,
          now,
          initialStage: session.currentStage ?? "warmup",
        });

  const flushedSections = flushRunningSectionTimers(existingSections, session, now);
  const startTimerForStage = !session.isPaused && session.status === "active";

  const updateSection = (
    list: WorkoutSessionSection[],
    target: SectionType,
    updater: (sec: WorkoutSessionSection) => WorkoutSessionSection
  ) => list.map((sec) => (sec.sectionType === target ? updater(sec) : sec));

  let nextStage: WorkoutStage = session.currentStage ?? "warmup";
  let nextSections = flushedSections;

  switch (action.type) {
    case "complete_warmup": {
      nextSections = updateSection(nextSections, "warmup", (sec) => ({
        ...sec,
        status: "completed",
        completedAt: sec.completedAt ?? isoNow,
        skippedAt: null,
        currentSegmentStartedAt: null,
      }));
      const mobSec = nextSections.find((s) => s.sectionType === "mobility");
      const mainSec = nextSections.find((s) => s.sectionType === "main");
      if (mainSec?.status === "completed" && (mobSec?.status === "completed" || mobSec?.status === "skipped")) {
        nextStage = "ready_to_finish";
      } else {
        nextStage = "main";
        nextSections = updateSection(nextSections, "main", (sec) => ({
          ...sec,
          status: sec.status === "completed" ? "completed" : "active",
          startedAt: sec.startedAt ?? isoNow,
          currentSegmentStartedAt:
            startTimerForStage && sec.status !== "completed" ? now : null,
        }));
      }
      break;
    }

    case "skip_warmup": {
      nextSections = updateSection(nextSections, "warmup", (sec) => ({
        ...sec,
        status: "skipped",
        skippedAt: isoNow,
        skipReason: action.reason ?? "Skipped by user",
        completedAt: null,
        currentSegmentStartedAt: null,
      }));
      nextStage = "main";
      nextSections = updateSection(nextSections, "main", (sec) => ({
        ...sec,
        status: sec.status === "completed" ? "completed" : "active",
        startedAt: sec.startedAt ?? isoNow,
        currentSegmentStartedAt:
          startTimerForStage && sec.status !== "completed" ? now : null,
      }));
      break;
    }

    case "complete_main": {
      nextSections = updateSection(nextSections, "main", (sec) => ({
        ...sec,
        status: "completed",
        completedAt: isoNow,
        currentSegmentStartedAt: null,
      }));
      const mobSec = nextSections.find((s) => s.sectionType === "mobility");
      if (mobSec?.status === "completed" || mobSec?.status === "skipped") {
        nextStage = "ready_to_finish";
      } else {
        nextStage = "mobility";
        nextSections = updateSection(nextSections, "mobility", (sec) => ({
          ...sec,
          status: "active",
          startedAt: sec.startedAt ?? isoNow,
          currentSegmentStartedAt: startTimerForStage ? now : null,
        }));
      }
      break;
    }

    case "complete_mobility": {
      nextSections = updateSection(nextSections, "mobility", (sec) => ({
        ...sec,
        status: "completed",
        completedAt: isoNow,
        skippedAt: null,
        currentSegmentStartedAt: null,
      }));
      nextStage = "ready_to_finish";
      break;
    }

    case "skip_mobility": {
      nextSections = updateSection(nextSections, "mobility", (sec) => ({
        ...sec,
        status: "skipped",
        skippedAt: isoNow,
        skipReason: action.reason ?? "Skipped by user",
        completedAt: null,
        currentSegmentStartedAt: null,
      }));
      nextStage = "ready_to_finish";
      break;
    }

    case "revisit_stage": {
      nextStage = action.stage;
      nextSections = updateSection(nextSections, action.stage, (sec) => ({
        ...sec,
        // Keep completed/skipped status intact unless user actively resumes work in it,
        // or mark active if it was pending so time accumulates properly without erasing logs.
        status: sec.status === "pending" ? "active" : sec.status,
        startedAt: sec.startedAt ?? isoNow,
        currentSegmentStartedAt: startTimerForStage ? now : null,
      }));
      break;
    }

    case "proceed_to_ready": {
      if (canFinishWorkoutSession({ ...session, sections: nextSections })) {
        nextStage = "ready_to_finish";
      }
      break;
    }
  }

  return {
    ...session,
    currentStage: nextStage,
    sections: nextSections,
    updatedAt: now,
    lastPersistedAt: now,
  };
}

export function isSectionResolved(status: SectionStatus): boolean {
  return status === "completed" || status === "skipped";
}

export function canFinishWorkoutSession(
  session: Pick<WorkoutSessionItem, "sections" | "currentStage">
): boolean {
  const sections = session.sections ?? [];
  // Backward compatibility: legacy sessions created before 3-stage lifecycle
  if (sections.length === 0) return true;

  const warmup = sections.find((s) => s.sectionType === "warmup");
  const main = sections.find((s) => s.sectionType === "main");
  const mobility = sections.find((s) => s.sectionType === "mobility");

  const warmupOk = !warmup || isSectionResolved(warmup.status);
  const mainOk = !main || isSectionResolved(main.status);
  const mobilityOk = !mobility || isSectionResolved(mobility.status);

  return warmupOk && mainOk && mobilityOk;
}

export function computeMainWorkingVolume(exercises: SessionExerciseItem[]): number {
  let volume = 0;
  for (const ex of exercises) {
    for (const s of ex.sets) {
      if (s.isCompleted && s.setType !== "warmup" && s.weight > 0 && s.reps > 0) {
        volume += s.weight * s.reps;
      }
    }
  }
  return Math.round(volume);
}

export function computePrepSetTimerSeconds(
  set: Pick<
    WorkoutSectionSetLog,
    "accumulatedDurationMs" | "isTimerRunning" | "timerStartedAt" | "durationSeconds"
  >,
  now: number = Date.now()
): number {
  const baseMs = set.accumulatedDurationMs ?? 0;
  if (set.isTimerRunning && typeof set.timerStartedAt === "number") {
    return Math.floor((baseMs + Math.max(0, now - set.timerStartedAt)) / 1000);
  }
  if (baseMs > 0) {
    return Math.floor(baseMs / 1000);
  }
  return set.durationSeconds ?? 0;
}

export function validatePrepSetCompletion(
  exercise: Pick<WorkoutSectionExercise, "trackingType" | "loadingType">,
  set: Pick<WorkoutSectionSetLog, "reps" | "weight" | "durationSeconds">,
  effectiveDurationSeconds?: number
): { valid: boolean; reason?: string } {
  if (exercise.trackingType === "duration") {
    const secs = effectiveDurationSeconds ?? set.durationSeconds ?? 0;
    if (!Number.isFinite(secs) || secs <= 0) {
      return { valid: false, reason: "Log or run a duration greater than 0s" };
    }
    return { valid: true };
  }

  const reps = set.reps ?? 0;
  if (!Number.isFinite(reps) || reps <= 0) {
    return { valid: false, reason: "Enter reps greater than 0" };
  }

  const requiresWeight =
    exercise.trackingType === "weighted_reps" ||
    exercise.loadingType === "weighted" ||
    exercise.loadingType === "weighted_bodyweight";

  if (requiresWeight) {
    const w = set.weight ?? NaN;
    if (!Number.isFinite(w) || w < 0) {
      return { valid: false, reason: "Enter a valid non-negative weight" };
    }
  }

  return { valid: true };
}

export function summarizeSessionStages(
  session: WorkoutSessionItem,
  now: number = Date.now()
): SessionLifecycleSummary {
  const durations = computeStageDurations(session, now);
  const sections = session.sections ?? [];
  const warmup = sections.find((s) => s.sectionType === "warmup");
  const main = sections.find((s) => s.sectionType === "main");
  const mobility = sections.find((s) => s.sectionType === "mobility");

  const countSectionStats = (sec?: WorkoutSessionSection) => {
    if (!sec) {
      return { completedExercises: 0, totalExercises: 0, completedSets: 0 };
    }
    let completedExercises = 0;
    let totalExercises = 0;
    let completedSets = 0;
    for (const ex of sec.exercises) {
      if (ex.isSkipped) continue;
      totalExercises++;
      const activeSets = ex.sets.filter((s) => !s.isSkipped);
      const doneSets = activeSets.filter((s) => s.isCompleted).length;
      completedSets += doneSets;
      if (ex.isCompleted || (activeSets.length > 0 && doneSets === activeSets.length)) {
        completedExercises++;
      }
    }
    return { completedExercises, totalExercises, completedSets };
  };

  const warmupStats = countSectionStats(warmup);
  const mobilityStats = countSectionStats(mobility);

  const mainCompletedSets = session.exercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.isCompleted).length,
    0
  );
  const mainTotalSets = session.exercises.reduce(
    (acc, ex) => acc + ex.sets.length,
    0
  );

  return {
    sessionId: session.id,
    durations,
    warmupStatus: warmup?.status ?? "skipped",
    mainStatus: main?.status ?? (session.status === "completed" ? "completed" : "active"),
    mobilityStatus: mobility?.status ?? "skipped",
    warmupCompletedExercises: warmupStats.completedExercises,
    warmupTotalExercises: warmupStats.totalExercises,
    warmupCompletedSets: warmupStats.completedSets,
    mainCompletedSets,
    mainTotalSets,
    mainWorkingVolume: computeMainWorkingVolume(session.exercises),
    mobilityCompletedExercises: mobilityStats.completedExercises,
    mobilityTotalExercises: mobilityStats.totalExercises,
    mobilityCompletedSets: mobilityStats.completedSets,
    canFinish: canFinishWorkoutSession(session),
  };
}
