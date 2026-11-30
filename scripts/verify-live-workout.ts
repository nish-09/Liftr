import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { loadAndAssertLocalTestEnv, assertSafeLocalTestEmail } from "./lib/testEnvGuard";
import { computeSessionElapsedMs, computeRestRemainingMs, RestTimerState } from "../src/stores/useWorkoutStore";
import { resolveActiveWorkoutRecovery } from "../src/lib/sync/workoutRecovery";
import {
  resolveExerciseConfig,
  resolveExerciseLoadingType,
  validateSetCompletion,
  formatLoadWithReps,
  doesLoadingTypeUseWeightInput,
} from "../src/lib/config/exerciseConfig";
import { formatSheetWeight } from "../src/lib/export/dataHandler";
import { useHistoryStore } from "../src/stores/useHistoryStore";
import { useExerciseStore } from "../src/stores/useExerciseStore";
import {
  buildInitialExerciseSets,
  getLatestCompletedWorkingSets,
} from "../src/lib/progression/engine";
import {
  DEFAULT_SYSTEM_PREP_EXERCISES,
  DEFAULT_SYSTEM_ROUTINES,
  SYSTEM_ROUTINE_IDS,
} from "../src/lib/constants/defaultRoutines";
import {
  canFinishWorkoutSession,
  computeMainWorkingVolume,
  computeStageDurations,
  createSessionSections,
  flushRunningSectionTimers,
  resolveRoutineForStart,
  resumeActiveSectionTimers,
  summarizeSessionStages,
  transitionWorkoutStage,
  validatePrepSetCompletion,
} from "../src/lib/workout/lifecycle";
import { Exercise, PlanDayItem, UserPreferences, WorkoutPlanItem, WorkoutSessionItem } from "../src/types";

const UNIT_ONLY = process.argv.includes("--unit-only");

async function runTests() {
  console.log("=== 1. TIMESTAMP-BASED WORKOUT & REST TIMER TESTS ===");

  const t0 = 1_700_000_000_000;
  const activeSess: WorkoutSessionItem = {
    id: crypto.randomUUID(),
    userId: "user-1",
    name: "Test Session",
    startedAt: new Date(t0).toISOString(),
    durationSeconds: 0,
    accumulatedElapsedMs: 0,
    currentSegmentStartedAt: t0,
    pausedAt: null,
    isPaused: false,
    status: "active",
    totalVolume: 0,
    exercises: [],
  };

  // Run 60s -> ~60s
  assert.equal(Math.floor(computeSessionElapsedMs(activeSess, t0 + 60_000) / 1000), 60);
  // Run 5 mins -> 300s
  assert.equal(Math.floor(computeSessionElapsedMs(activeSess, t0 + 300_000) / 1000), 300);
  // Minimize / Tab switch / Refresh / Screen lock catch-up: 2 mins, 3 mins, 5 mins
  assert.equal(Math.floor(computeSessionElapsedMs(activeSess, t0 + 120_000) / 1000), 120);
  assert.equal(Math.floor(computeSessionElapsedMs(activeSess, t0 + 180_000) / 1000), 180);

  // Pause at +120s for 2 minutes (until +240s) -> must stay 120s!
  const pausedSess: WorkoutSessionItem = {
    ...activeSess,
    status: "paused",
    isPaused: true,
    accumulatedElapsedMs: 120_000,
    currentSegmentStartedAt: null,
    pausedAt: t0 + 120_000,
  };
  assert.equal(Math.floor(computeSessionElapsedMs(pausedSess, t0 + 240_000) / 1000), 120);

  // Resume at +240s and check at +300s -> 120 + 60 = 180s
  const resumedSess: WorkoutSessionItem = {
    ...pausedSess,
    status: "active",
    isPaused: false,
    currentSegmentStartedAt: t0 + 240_000,
    pausedAt: null,
  };
  assert.equal(Math.floor(computeSessionElapsedMs(resumedSess, t0 + 300_000) / 1000), 180);

  // Rest timer timestamp accuracy
  const rest: RestTimerState = {
    remainingSeconds: 150,
    totalSeconds: 150,
    isRunning: true,
    endsAt: t0 + 150_000,
    remainingMsWhenPaused: null,
    notifiedForEndsAt: null,
  };
  assert.equal(Math.ceil(computeRestRemainingMs(rest, t0 + 90_000) / 1000), 60);
  assert.equal(Math.ceil(computeRestRemainingMs(rest, t0 + 160_000) / 1000), 0);
  console.log("PASS: Timestamp-based workout & rest timer tests passed!");

  console.log("\n=== 2. EXERCISE CONFIGURATION PRECEDENCE TESTS ===");
  const globalPrefs: UserPreferences = {
    id: "p1",
    userId: "u1",
    weightUnit: "kg",
    dateFormat: "YYYY-MM-DD",
    timeZone: "UTC",
    defaultRestDuration: 90,
    defaultRepRangeMin: 8,
    defaultRepRangeMax: 12,
    defaultProgressionIncrement: 2.5,
    progressionSuggestionsEnabled: true,
    timerSoundEnabled: true,
    timerVibrateEnabled: true,
    browserNotificationsEnabled: false,
    keepScreenAwake: false,
  };

  const exerciseWithOverrides: Exercise = {
    id: "ex-override",
    name: "Incline Press",
    primaryMuscleGroup: "chest",
    secondaryMuscleGroups: [],
    equipment: "barbell",
    weightUnit: "kg",
    defaultRestDuration: 150,
    progressionIncrement: 5,
    defaultMinReps: 6,
    defaultMaxReps: 10,
    isSystem: false,
    isFavorite: false,
    isArchived: false,
  };

  const resolvedOverride = resolveExerciseConfig({
    exercise: exerciseWithOverrides,
    preferences: globalPrefs,
  });
  assert.equal(resolvedOverride.restDuration, 150);
  assert.equal(resolvedOverride.progressionIncrement, 5);
  assert.equal(resolvedOverride.minReps, 6);
  assert.equal(resolvedOverride.maxReps, 10);

  // Exercise without overrides inherits global defaults
  const exerciseNoOverrides: Exercise = {
    id: "ex-default",
    name: "Lateral Raise",
    primaryMuscleGroup: "shoulders",
    secondaryMuscleGroups: [],
    equipment: "dumbbell",
    weightUnit: "kg",
    defaultRestDuration: null,
    progressionIncrement: null,
    defaultMinReps: null,
    defaultMaxReps: null,
    isSystem: false,
    isFavorite: false,
    isArchived: false,
  };

  const resolvedGlobal = resolveExerciseConfig({
    exercise: exerciseNoOverrides,
    preferences: globalPrefs,
  });
  assert.equal(resolvedGlobal.restDuration, 90);
  assert.equal(resolvedGlobal.progressionIncrement, 2.5);
  assert.equal(resolvedGlobal.minReps, 8);
  assert.equal(resolvedGlobal.maxReps, 12);

  // Change global defaults -> overridden exercise unchanged, non-overridden updates
  const updatedGlobal: UserPreferences = {
    ...globalPrefs,
    defaultRestDuration: 120,
    defaultProgressionIncrement: 1.25,
    defaultRepRangeMin: 10,
    defaultRepRangeMax: 15,
  };
  const afterChangeOverride = resolveExerciseConfig({
    exercise: exerciseWithOverrides,
    preferences: updatedGlobal,
  });
  assert.equal(afterChangeOverride.restDuration, 150);
  assert.equal(afterChangeOverride.progressionIncrement, 5);
  assert.equal(afterChangeOverride.minReps, 6);
  assert.equal(afterChangeOverride.maxReps, 10);

  const afterChangeGlobal = resolveExerciseConfig({
    exercise: exerciseNoOverrides,
    preferences: updatedGlobal,
  });
  assert.equal(afterChangeGlobal.restDuration, 120);
  assert.equal(afterChangeGlobal.progressionIncrement, 1.25);
  assert.equal(afterChangeGlobal.minReps, 10);
  assert.equal(afterChangeGlobal.maxReps, 15);
  console.log("PASS: Centralized exercise configuration precedence tests passed!");

  console.log("\n=== 3. PROGRESSIVE OVERLOAD DESCENDING REPS & BOUNDARIES TESTS ===");

  // 3A. First time, 3 sets (8, 6, 4)
  const firstTimeSets = buildInitialExerciseSets({
    sessionExerciseId: "se1",
    sessionId: "s1",
    exerciseId: "ex1",
    workingSetCount: 3,
    minReps: 8,
    maxReps: 12,
    increment: 2.5,
    previousWorkingSets: [],
  });
  assert.deepEqual(
    firstTimeSets.map((s) => s.targetReps),
    [8, 6, 4]
  );

  // 3B. First time, 5 sets (8, 6, 4, 2, 1)
  const fiveSets = buildInitialExerciseSets({
    sessionExerciseId: "se1",
    sessionId: "s1",
    exerciseId: "ex1",
    workingSetCount: 5,
    minReps: 8,
    maxReps: 12,
    increment: 2.5,
    previousWorkingSets: [],
  });
  assert.deepEqual(
    fiveSets.map((s) => s.targetReps),
    [8, 6, 4, 2, 1]
  );

  // 3C. Previous [8, 6, 4] -> [10, 8, 6]
  const nextWeek1 = buildInitialExerciseSets({
    sessionExerciseId: "se2",
    sessionId: "s2",
    exerciseId: "ex1",
    workingSetCount: 3,
    minReps: 8,
    maxReps: 12,
    increment: 2.5,
    previousWorkingSets: [
      { weight: 20, reps: 8 },
      { weight: 20, reps: 6 },
      { weight: 20, reps: 4 },
    ],
  });
  assert.deepEqual(
    nextWeek1.map((s) => s.targetReps),
    [10, 8, 6]
  );
  assert.deepEqual(
    nextWeek1.map((s) => s.previousReps),
    [8, 6, 4]
  );

  // 3D. Previous [10, 8, 6] -> [12, 10, 8]
  const nextWeek2 = buildInitialExerciseSets({
    sessionExerciseId: "se3",
    sessionId: "s3",
    exerciseId: "ex1",
    workingSetCount: 3,
    minReps: 8,
    maxReps: 12,
    increment: 2.5,
    previousWorkingSets: [
      { weight: 20, reps: 10 },
      { weight: 20, reps: 8 },
      { weight: 20, reps: 6 },
    ],
  });
  assert.deepEqual(
    nextWeek2.map((s) => s.targetReps),
    [12, 10, 8]
  );

  // 3E. Previous [12, 10, 8] with range 6-15 -> [14, 12, 10]
  const nextWeekWideRange = buildInitialExerciseSets({
    sessionExerciseId: "se4",
    sessionId: "s4",
    exerciseId: "ex1",
    workingSetCount: 3,
    minReps: 6,
    maxReps: 15,
    increment: 2.5,
    previousWorkingSets: [
      { weight: 20, reps: 12 },
      { weight: 20, reps: 10 },
      { weight: 20, reps: 8 },
    ],
  });
  assert.deepEqual(
    nextWeekWideRange.map((s) => s.targetReps),
    [14, 12, 10]
  );

  // 3F. Previous [12, 10, 8] with strict range 8-12 -> Set 1 triggers +5kg step up & resets to 8; Set 2 -> 12; Set 3 -> 10
  const nextWeekBoundary = buildInitialExerciseSets({
    sessionExerciseId: "se5",
    sessionId: "s5",
    exerciseId: "ex1",
    workingSetCount: 3,
    minReps: 8,
    maxReps: 12,
    increment: 5,
    previousWorkingSets: [
      { weight: 20, reps: 12 },
      { weight: 20, reps: 10 },
      { weight: 20, reps: 8 },
    ],
  });
  assert.deepEqual(
    nextWeekBoundary.map((s) => ({ w: s.targetWeight, r: s.targetReps })),
    [
      { w: 25, r: 8 },
      { w: 20, r: 12 },
      { w: 20, r: 10 },
    ]
  );

  // 3G. Warmups, drop sets, incomplete workouts excluded; different plan matched by exerciseId
  const historyWithMixedSets: WorkoutSessionItem[] = [
    {
      id: "incomplete-sess",
      userId: "u1",
      name: "Incomplete",
      startedAt: new Date(t0 + 500_000).toISOString(),
      durationSeconds: 100,
      status: "active", // Must be ignored!
      totalVolume: 0,
      exercises: [
        {
          id: "se-inc",
          sessionId: "incomplete-sess",
          exerciseId: "ex1",
          orderInSession: 1,
          isCompleted: false,
          sets: [
            {
              id: "sl-inc",
              sessionExerciseId: "se-inc",
              sessionId: "incomplete-sess",
              exerciseId: "ex1",
              setNumber: 1,
              setType: "normal",
              weight: 999,
              reps: 99,
              isCompleted: true,
            },
          ],
        },
      ],
    },
    {
      id: "plan-b-completed",
      userId: "u1",
      planId: "plan-B",
      name: "Plan B Session",
      startedAt: new Date(t0).toISOString(),
      completedAt: new Date(t0 + 3600_000).toISOString(),
      durationSeconds: 3600,
      status: "completed",
      totalVolume: 500,
      exercises: [
        {
          id: "se-b",
          sessionId: "plan-b-completed",
          exerciseId: "ex1",
          orderInSession: 1,
          isCompleted: true,
          sets: [
            { id: "w1", sessionExerciseId: "se-b", sessionId: "plan-b-completed", exerciseId: "ex1", setNumber: 1, setType: "warmup", weight: 10, reps: 15, isCompleted: true },
            { id: "n1", sessionExerciseId: "se-b", sessionId: "plan-b-completed", exerciseId: "ex1", setNumber: 2, setType: "normal", weight: 40, reps: 8, isCompleted: true },
            { id: "n2", sessionExerciseId: "se-b", sessionId: "plan-b-completed", exerciseId: "ex1", setNumber: 3, setType: "normal", weight: 40, reps: 6, isCompleted: true },
            { id: "n3", sessionExerciseId: "se-b", sessionId: "plan-b-completed", exerciseId: "ex1", setNumber: 4, setType: "normal", weight: 40, reps: 4, isCompleted: true },
            { id: "d1", sessionExerciseId: "se-b", sessionId: "plan-b-completed", exerciseId: "ex1", setNumber: 5, setType: "drop", weight: 25, reps: 14, isCompleted: true },
          ],
        },
      ],
    },
  ];
  const matchedPrev = getLatestCompletedWorkingSets(historyWithMixedSets, "ex1");
  assert.deepEqual(
    matchedPrev.map((s) => ({ w: s.weight, r: s.reps })),
    [
      { w: 40, r: 8 },
      { w: 40, r: 6 },
      { w: 40, r: 4 },
    ]
  );

  // 3H. Missing set fallback (previous 2 sets [10, 8], today 3 sets -> [12, 10, 8])
  const missingSetFallback = buildInitialExerciseSets({
    sessionExerciseId: "se6",
    sessionId: "s6",
    exerciseId: "ex1",
    workingSetCount: 3,
    minReps: 8,
    maxReps: 12,
    increment: 2.5,
    previousWorkingSets: [
      { weight: 30, reps: 10 },
      { weight: 30, reps: 8 },
    ],
  });
  assert.deepEqual(
    missingSetFallback.map((s) => s.targetReps),
    [12, 10, 8]
  );
  console.log("PASS: Descending rep progression, exclusions, & cross-plan matching tests passed!");

  console.log("\n=== 3.5. MULTI-SOURCE RECOVERY & CLOCK SKEW TESTS ===");
  // Clock skew backward: `now < currentSegmentStartedAt` must never return negative elapsed time
  assert.equal(Math.floor(computeSessionElapsedMs(activeSess, t0 - 60_000) / 1000), 0);

  const recSessBase: WorkoutSessionItem = {
    id: "sess-rec-1",
    userId: "user-A",
    name: "Recovery Workout",
    startedAt: new Date(t0).toISOString(),
    durationSeconds: 0,
    accumulatedElapsedMs: 60_000,
    currentSegmentStartedAt: t0 + 60_000,
    updatedAt: t0 + 100_000,
    lastSyncedAt: t0 + 80_000,
    status: "active",
    totalVolume: 0,
    exercises: [],
  };

  // Foreign user session must be rejected
  const foreignRes = resolveActiveWorkoutRecovery({
    authenticatedUserId: "user-B",
    localIndexedDbSession: recSessBase,
    zustandSession: null,
    cloudActiveSession: null,
    cloudCompletedIds: new Set(),
    cloudDiscardedIds: new Set(),
  });
  assert.equal(foreignRes.session, null);
  assert.equal(foreignRes.shouldClearLocal, true);

  // Completed on another device -> do not resurrect
  const completedElsewhere = resolveActiveWorkoutRecovery({
    authenticatedUserId: "user-A",
    localIndexedDbSession: recSessBase,
    zustandSession: null,
    cloudActiveSession: null,
    cloudCompletedIds: new Set(["sess-rec-1"]),
    cloudDiscardedIds: new Set(),
  });
  assert.equal(completedElsewhere.session, null);
  assert.equal(completedElsewhere.shouldClearLocal, true);

  // Discarded on another device -> do not resurrect
  const discardedElsewhere = resolveActiveWorkoutRecovery({
    authenticatedUserId: "user-A",
    localIndexedDbSession: recSessBase,
    zustandSession: null,
    cloudActiveSession: null,
    cloudCompletedIds: new Set(),
    cloudDiscardedIds: new Set(["sess-rec-1"]),
  });
  assert.equal(discardedElsewhere.session, null);
  assert.equal(discardedElsewhere.shouldClearLocal, true);

  // Local has newer unsynchronized edits -> local wins & flags cloud sync
  const cloudOlder: WorkoutSessionItem = { ...recSessBase, updatedAt: t0 + 80_000 };
  const localNewerRes = resolveActiveWorkoutRecovery({
    authenticatedUserId: "user-A",
    localIndexedDbSession: recSessBase, // updatedAt t0 + 100_000 > lastSyncedAt t0 + 80_000
    zustandSession: null,
    cloudActiveSession: cloudOlder,
    cloudCompletedIds: new Set(),
    cloudDiscardedIds: new Set(),
  });
  assert.equal(localNewerRes.source, "local");
  assert.equal(localNewerRes.shouldSyncToCloud, true);

  // Cloud is newer (continued on another device) -> cloud wins
  const cloudNewer: WorkoutSessionItem = { ...recSessBase, updatedAt: t0 + 200_000, status: "paused", isPaused: true };
  const cloudNewerRes = resolveActiveWorkoutRecovery({
    authenticatedUserId: "user-A",
    localIndexedDbSession: recSessBase,
    zustandSession: null,
    cloudActiveSession: cloudNewer,
    cloudCompletedIds: new Set(),
    cloudDiscardedIds: new Set(),
  });
  assert.equal(cloudNewerRes.source, "cloud");
  assert.equal(cloudNewerRes.session?.status, "paused");
  assert.equal(cloudNewerRes.shouldSyncToCloud, false);

  // Offline only (local exists, cloud null) -> recovers local & queues sync
  const offlineOnlyRes = resolveActiveWorkoutRecovery({
    authenticatedUserId: "user-A",
    localIndexedDbSession: recSessBase,
    zustandSession: null,
    cloudActiveSession: null,
    cloudCompletedIds: new Set(),
    cloudDiscardedIds: new Set(),
  });
  assert.equal(offlineOnlyRes.source, "local");
  assert.equal(offlineOnlyRes.session?.id, "sess-rec-1");
  assert.equal(offlineOnlyRes.shouldSyncToCloud, true);
  console.log("PASS: Multi-source recovery, ownership isolation, and clock-skew tests passed!");

  console.log("\n=== 3.6. BODYWEIGHT, WEIGHTED BODYWEIGHT & ASSISTED LOADING TESTS ===");

  // 1. Metadata-first classification & override support
  const pushUpEx: Exercise = {
    id: "00000000-0000-0000-0000-000000000104",
    name: "Push-Up",
    primaryMuscleGroup: "chest",
    secondaryMuscleGroups: [],
    equipment: "bodyweight",
    weightUnit: "kg",
    isSystem: true,
    isFavorite: false,
    isArchived: false,
  };
  assert.equal(resolveExerciseLoadingType(pushUpEx), "bodyweight");
  assert.equal(doesLoadingTypeUseWeightInput("bodyweight"), false);

  const weightedPullUpEx: Exercise = {
    ...pushUpEx,
    id: "ex-wbw",
    name: "Weighted Pull-Up",
    loadingType: "weighted_bodyweight",
  };
  assert.equal(resolveExerciseLoadingType(weightedPullUpEx), "weighted_bodyweight");
  assert.equal(doesLoadingTypeUseWeightInput("weighted_bodyweight"), true);

  const assistedDipEx: Exercise = {
    ...pushUpEx,
    id: "ex-ast",
    name: "Assisted Dips",
    equipment: "machine",
    loadingType: "assisted",
  };
  assert.equal(resolveExerciseLoadingType(assistedDipEx), "assisted");
  assert.equal(doesLoadingTypeUseWeightInput("assisted"), true);

  // Explicit override on equipment=bodyweight works cleanly
  const overriddenPushUp: Exercise = { ...pushUpEx, loadingType: "weighted_bodyweight" };
  assert.equal(resolveExerciseLoadingType(overriddenPushUp), "weighted_bodyweight");

  // 2. Set completion validation rules
  assert.equal(validateSetCompletion({ weight: 0, reps: 12 }, "bodyweight").valid, true);
  assert.equal(validateSetCompletion({ weight: 0, reps: 0 }, "bodyweight").valid, false);
  assert.equal(validateSetCompletion({ weight: 0, reps: 8 }, "weighted").valid, false);
  assert.equal(validateSetCompletion({ weight: 40, reps: 8 }, "weighted").valid, true);
  assert.equal(validateSetCompletion({ weight: 10, reps: 8 }, "weighted_bodyweight").valid, true);
  assert.equal(validateSetCompletion({ weight: 0, reps: 10 }, "weighted_bodyweight").valid, true);
  assert.equal(validateSetCompletion({ weight: 30, reps: 8 }, "assisted").valid, true);

  // 3. Previous performance & sheet formatting exclude 0 kg for ordinary bodyweight
  assert.equal(formatLoadWithReps("bodyweight", 0, 12), "12 reps");
  assert.equal(formatLoadWithReps("weighted", 20, 8), "20 kg × 8 reps");
  assert.equal(formatLoadWithReps("weighted_bodyweight", 10, 8), "10 kg added × 8 reps");
  assert.equal(formatLoadWithReps("assisted", 30, 8), "30 kg assistance × 8 reps");
  assert.equal(
    formatSheetWeight(
      [
        {
          id: "s-bw-1",
          sessionExerciseId: "se-bw",
          sessionId: "sess-bw",
          exerciseId: pushUpEx.id,
          setNumber: 1,
          setType: "normal",
          weight: 0,
          reps: 15,
          isCompleted: true,
        },
      ],
      "bodyweight"
    ),
    "BW"
  );

  // 4. Bodyweight rep progression [12, 10, 8] -> [14, 12, 10] without increasing weight
  const bwNext = buildInitialExerciseSets({
    sessionExerciseId: "se-bw-next",
    sessionId: "sess-bw-next",
    exerciseId: pushUpEx.id,
    loadingType: "bodyweight",
    workingSetCount: 3,
    minReps: 8,
    maxReps: 20,
    increment: 0,
    previousWorkingSets: [
      { weight: 0, reps: 12 },
      { weight: 0, reps: 10 },
      { weight: 0, reps: 8 },
    ],
  });
  assert.deepEqual(
    bwNext.map((s) => ({ w: s.targetWeight, pw: s.previousWeight, tr: s.targetReps, pr: s.previousReps })),
    [
      { w: 0, pw: null, tr: 14, pr: 12 },
      { w: 0, pw: null, tr: 12, pr: 10 },
      { w: 0, pw: null, tr: 10, pr: 8 },
    ]
  );

  // 5. Weighted bodyweight steps up added load from 0 -> +2.5 kg at ceiling
  const wbwNext = buildInitialExerciseSets({
    sessionExerciseId: "se-wbw",
    sessionId: "sess-wbw",
    exerciseId: weightedPullUpEx.id,
    loadingType: "weighted_bodyweight",
    workingSetCount: 2,
    minReps: 8,
    maxReps: 12,
    increment: 2.5,
    previousWorkingSets: [
      { weight: 0, reps: 12 },
      { weight: 0, reps: 8 },
    ],
  });
  assert.deepEqual(
    wbwNext.map((s) => ({ w: s.targetWeight, r: s.targetReps, reason: s.progressionReason })),
    [
      { w: 2.5, r: 8, reason: "WEIGHT_INCREASE" },
      { w: 0, r: 10, reason: "REP_PROGRESSION" },
    ]
  );

  // 6. Assisted progression increases reps first, then REDUCES assistance weight
  const astRepStep = buildInitialExerciseSets({
    sessionExerciseId: "se-ast-1",
    sessionId: "sess-ast-1",
    exerciseId: assistedDipEx.id,
    loadingType: "assisted",
    workingSetCount: 1,
    minReps: 8,
    maxReps: 12,
    increment: 5,
    previousWorkingSets: [{ weight: 30, reps: 8 }],
  });
  assert.equal(astRepStep[0].targetWeight, 30);
  assert.equal(astRepStep[0].targetReps, 10);
  assert.equal(astRepStep[0].progressionReason, "REP_PROGRESSION");

  const astLoadStep = buildInitialExerciseSets({
    sessionExerciseId: "se-ast-2",
    sessionId: "sess-ast-2",
    exerciseId: assistedDipEx.id,
    loadingType: "assisted",
    workingSetCount: 1,
    minReps: 8,
    maxReps: 12,
    increment: 5,
    previousWorkingSets: [{ weight: 30, reps: 12 }],
  });
  assert.equal(astLoadStep[0].targetWeight, 25);
  assert.equal(astLoadStep[0].targetReps, 8);
  assert.equal(astLoadStep[0].progressionReason, "ASSISTANCE_REDUCED");

  // 7. PR detection records max_reps for bodyweight without bogus 0 kg max_weight PR
  useExerciseStore.setState({ exercises: [pushUpEx] });
  useHistoryStore.setState({ sessions: [], personalRecords: [] });
  const { newPRs: bwPRs } = useHistoryStore.getState().addCompletedSession({
    id: "sess-bw-pr",
    userId: "user-bw",
    name: "Bodyweight Day",
    startedAt: new Date(t0).toISOString(),
    completedAt: new Date(t0 + 600_000).toISOString(),
    durationSeconds: 600,
    status: "completed",
    totalVolume: 0,
    exercises: [
      {
        id: "se-bw-pr",
        sessionId: "sess-bw-pr",
        exerciseId: pushUpEx.id,
        orderInSession: 1,
        isCompleted: true,
        exercise: pushUpEx,
        sets: [
          {
            id: "set-bw-pr-1",
            sessionExerciseId: "se-bw-pr",
            sessionId: "sess-bw-pr",
            exerciseId: pushUpEx.id,
            setNumber: 1,
            setType: "normal",
            weight: 0,
            reps: 18,
            isCompleted: true,
          },
        ],
      },
    ],
  });
  assert.equal(bwPRs.length, 1);
  assert.equal(bwPRs[0].prType, "max_reps");
  assert.equal(bwPRs[0].value, 18);

  console.log("PASS: Bodyweight, weighted bodyweight & assisted loading tests passed!");

  console.log("\n=== 4. WARM-UP, MAIN WORKOUT & MOBILITY LIFECYCLE TESTS ===");
  // Verify exact seeded counts (20 warm-up + 22 mobility = 42, 6 sample routines)
  const warmupPreps = DEFAULT_SYSTEM_PREP_EXERCISES.filter((e) => e.sectionType === "warmup");
  const mobilityPreps = DEFAULT_SYSTEM_PREP_EXERCISES.filter((e) => e.sectionType === "mobility");
  assert.equal(warmupPreps.length, 20);
  assert.equal(mobilityPreps.length, 22);
  assert.equal(DEFAULT_SYSTEM_ROUTINES.length, 6);

  // Plan/Day routine override priority (planDay > plan > userDefault > systemDefault)
  const mockPlan: WorkoutPlanItem = {
    id: "p1",
    userId: "u1",
    name: "PPL",
    isActive: true,
    warmupRoutineId: SYSTEM_ROUTINE_IDS.FULL_BODY_WARMUP,
    mobilityRoutineId: SYSTEM_ROUTINE_IDS.FULL_BODY_COOLDOWN,
    createdAt: new Date(t0).toISOString(),
    updatedAt: new Date(t0).toISOString(),
    days: [],
  };
  const mockDay: PlanDayItem = {
    id: "d1",
    planId: "p1",
    dayNumber: 1,
    name: "Upper Push",
    warmupRoutineId: SYSTEM_ROUTINE_IDS.UPPER_WARMUP,
    mobilityRoutineId: SYSTEM_ROUTINE_IDS.UPPER_MOBILITY,
    exercises: [],
  };
  const resolvedDayWarmup = resolveRoutineForStart({
    routineType: "warmup",
    planDay: mockDay,
    plan: mockPlan,
    routines: DEFAULT_SYSTEM_ROUTINES,
  });
  assert.equal(resolvedDayWarmup?.id, SYSTEM_ROUTINE_IDS.UPPER_WARMUP);

  // Create 3-stage session starting in warmup
  const warmupRoutine = DEFAULT_SYSTEM_ROUTINES.find((r) => r.id === SYSTEM_ROUTINE_IDS.UPPER_WARMUP)!;
  const mobilityRoutine = DEFAULT_SYSTEM_ROUTINES.find((r) => r.id === SYSTEM_ROUTINE_IDS.UPPER_MOBILITY)!;
  const stageSessId = "sess-3stage-1";
  let stageSess: WorkoutSessionItem = {
    id: stageSessId,
    userId: "u1",
    name: "Upper Push 3-Stage",
    startedAt: new Date(t0).toISOString(),
    durationSeconds: 0,
    accumulatedElapsedMs: 0,
    currentSegmentStartedAt: t0,
    isPaused: false,
    status: "active",
    currentStage: "warmup",
    warmupRoutineId: warmupRoutine.id,
    mobilityRoutineId: mobilityRoutine.id,
    totalVolume: 0,
    sections: createSessionSections({
      sessionId: stageSessId,
      now: t0,
      initialStage: "warmup",
      warmupRoutine,
      mobilityRoutine,
      prepExercises: DEFAULT_SYSTEM_PREP_EXERCISES,
    }),
    exercises: [
      {
        id: "se-main-1",
        sessionId: stageSessId,
        exerciseId: "00000000-0000-0000-0000-000000000101",
        orderInSession: 1,
        isCompleted: true,
        sets: [
          {
            id: "main-set-1",
            sessionExerciseId: "se-main-1",
            sessionId: stageSessId,
            exerciseId: "00000000-0000-0000-0000-000000000101",
            setNumber: 1,
            setType: "normal",
            weight: 80,
            reps: 8,
            isCompleted: true,
          },
        ],
      },
    ],
  };

  // Unilateral Left & Right sets created automatically for Thoracic Rotations & Doorway Chest Stretch
  const warmupSec0 = stageSess.sections!.find((s) => s.sectionType === "warmup")!;
  const thoracicEx = warmupSec0.exercises.find((e) => e.exerciseName === "Thoracic Rotations")!;
  assert.deepEqual(
    thoracicEx.sets.map((s) => s.side),
    ["left", "right"]
  );
  // Bodyweight warm-up passes validation with reps alone (weight is null)
  assert.equal(validatePrepSetCompletion(thoracicEx, thoracicEx.sets[0]).valid, true);
  assert.equal(thoracicEx.sets[0].weight, null);

  // Cannot finish before resolving all 3 stages
  assert.equal(canFinishWorkoutSession(stageSess), false);

  // Spend 120s in warm-up -> complete_warmup -> moves to main
  stageSess = transitionWorkoutStage(stageSess, { type: "complete_warmup" }, t0 + 120_000);
  assert.equal(stageSess.currentStage, "main");
  assert.equal(stageSess.sections!.find((s) => s.sectionType === "warmup")!.status, "completed");
  assert.equal(stageSess.sections!.find((s) => s.sectionType === "main")!.status, "active");
  assert.equal(canFinishWorkoutSession(stageSess), false);

  // Spend 300s in main, pause for 60s, resume, spend 60s more -> complete_main -> moves to mobility
  stageSess = {
    ...stageSess,
    status: "paused",
    isPaused: true,
    accumulatedElapsedMs: 420_000,
    currentSegmentStartedAt: null,
    sections: flushRunningSectionTimers(stageSess.sections, stageSess, t0 + 420_000),
  };
  stageSess = {
    ...stageSess,
    status: "active",
    isPaused: false,
    currentSegmentStartedAt: t0 + 480_000,
    sections: resumeActiveSectionTimers(stageSess.sections, "main", t0 + 480_000),
  };
  stageSess = transitionWorkoutStage(stageSess, { type: "complete_main" }, t0 + 540_000);
  assert.equal(stageSess.currentStage, "mobility");

  // Backward revisit to warmup does NOT lose main or warmup sets or alter skip status
  stageSess = transitionWorkoutStage(stageSess, { type: "revisit_stage", stage: "warmup" }, t0 + 545_000);
  assert.equal(stageSess.currentStage, "warmup");
  assert.equal(stageSess.exercises[0].sets[0].isCompleted, true);
  assert.equal(canFinishWorkoutSession(stageSess), false);

  // Return to mobility & explicitly skip mobility -> moves to ready_to_finish & records skipped (NOT completed)
  stageSess = transitionWorkoutStage(stageSess, { type: "skip_mobility", reason: "Time constraint" }, t0 + 550_000);
  assert.equal(stageSess.currentStage, "ready_to_finish");
  assert.equal(stageSess.sections!.find((s) => s.sectionType === "mobility")!.status, "skipped");
  assert.equal(canFinishWorkoutSession(stageSess), true);

  // Validate per-stage durations and isolated main working volume
  const durs = computeStageDurations(stageSess, t0 + 550_000);
  assert.equal(durs.warmupSeconds, 125); // 120s initial + 5s during revisit
  assert.equal(durs.mainSeconds, 360); // 300s + 60s (excluding 60s pause)
  assert.equal(durs.mobilitySeconds, 5); // 5s before revisit to warmup
  assert.equal(computeMainWorkingVolume(stageSess.exercises), 640); // 80 * 8 ONLY

  const summary = summarizeSessionStages(stageSess, t0 + 550_000);
  assert.equal(summary.warmupStatus, "completed");
  assert.equal(summary.mobilityStatus, "skipped");
  assert.equal(summary.mainWorkingVolume, 640);
  console.log("PASS: Warm-up, Main Workout & Mobility lifecycle unit tests passed!");

  if (UNIT_ONLY) {
    console.log("\n=== LIVE WORKOUT UNIT TESTS PASSED (--unit-only; DB tests skipped) ===");
    return;
  }

  console.log("\n=== 4. LOCAL SUPABASE LIVE WORKOUT PERSISTENCE & TWO-ACCOUNT ISOLATION TESTS ===");
  const { supabaseUrl, anonKey, serviceRoleKey, databaseUrl } = loadAndAssertLocalTestEnv();
  const sql = postgres(databaseUrl, { prepare: false });
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const clientA = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const clientB = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });

  const pw = "LiveAudit#2026!";
  const emailA = "live.a@test.liftr.local";
  const emailB = "live.b@test.liftr.local";
  assertSafeLocalTestEmail(emailA);
  assertSafeLocalTestEmail(emailB);

  const { data: existingList } = await admin.auth.admin.listUsers();
  for (const u of existingList?.users || []) {
    if (u.email === emailA || u.email === emailB) {
      await admin.auth.admin.deleteUser(u.id);
    }
  }

  const { data: uA } = await admin.auth.admin.createUser({ email: emailA, password: pw, email_confirm: true });
  const { data: uB } = await admin.auth.admin.createUser({ email: emailB, password: pw, email_confirm: true });
  assert.ok(uA.user && uB.user);

  const benchId = "00000000-0000-0000-0000-000000000101";
  await sql`
    INSERT INTO public.exercises (id, name, primary_muscle_group, equipment, is_system)
    VALUES (${benchId}, 'Barbell Bench Press', 'chest', 'barbell', true)
    ON CONFLICT (id) DO NOTHING
  `;
  await sql.end();

  await clientA.auth.signInWithPassword({ email: emailA, password: pw });
  await clientB.auth.signInWithPassword({ email: emailB, password: pw });

  // Account A starts active workout & pauses it
  const sessId = crypto.randomUUID();
  const seId = crypto.randomUUID();
  const setId = crypto.randomUUID();

  const { error: e1 } = await clientA.from("workout_sessions").upsert({
    id: sessId,
    user_id: uA.user.id,
    name: "Live Pause/Resume Persistence Test",
    status: "active",
    is_paused: true,
    accumulated_elapsed_ms: 120_000,
    duration_seconds: 120,
    paused_at: Date.now(),
    idempotency_key: `sess_${sessId}`,
  });
  assert.ifError(e1);

  const { error: e2 } = await clientA.from("session_exercises").upsert({
    id: seId,
    session_id: sessId,
    exercise_id: benchId,
    order_in_session: 1,
    min_reps: 6,
    max_reps: 10,
    rest_duration: 150,
    progression_increment: 5,
  });
  assert.ifError(e2);

  const { error: e3 } = await clientA.from("set_logs").upsert({
    id: setId,
    session_exercise_id: seId,
    session_id: sessId,
    exercise_id: benchId,
    user_id: uA.user.id,
    set_number: 1,
    set_type: "normal",
    weight: 60,
    reps: 10,
    previous_weight: 60,
    previous_reps: 8,
    target_weight: 60,
    target_reps: 10,
    is_completed: true,
  });
  assert.ifError(e3);

  // Account A resumes & upserts same session -> no duplicate session created
  const { error: e4 } = await clientA.from("workout_sessions").upsert({
    id: sessId,
    user_id: uA.user.id,
    name: "Live Pause/Resume Persistence Test",
    status: "active",
    is_paused: false,
    accumulated_elapsed_ms: 120_000,
    current_segment_started_at: Date.now(),
    paused_at: null,
  });
  assert.ifError(e4);

  const { data: sessRows } = await clientA.from("workout_sessions").select("*").eq("id", sessId);
  assert.equal(sessRows?.length, 1);
  assert.equal(sessRows?.[0].accumulated_elapsed_ms, 120_000);

  // Account B cannot access Account A's active workout or set targets
  const { data: leakSess } = await clientB.from("workout_sessions").select("*").eq("id", sessId);
  assert.equal(leakSess?.length, 0);
  const { data: leakSets } = await clientB.from("set_logs").select("*").eq("id", setId);
  assert.equal(leakSets?.length, 0);

  // Cleanup test accounts
  await admin.auth.admin.deleteUser(uA.user.id);
  await admin.auth.admin.deleteUser(uB.user.id);

  console.log("PASS: Active/paused workout persistence, no duplicates, and RLS isolation passed!");
  console.log("\n=== ALL LIVE WORKOUT AUDIT TESTS PASSED ===");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
