"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { useWorkoutStore } from "@/stores/useWorkoutStore";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { useExerciseStore } from "@/stores/useExerciseStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useRoutineStore } from "@/stores/useRoutineStore";
import {
  canFinishWorkoutSession,
  computeStageDurations,
  summarizeSessionStages,
} from "@/lib/workout/lifecycle";
import { StageIndicator } from "@/components/workout/StageIndicator";
import { PrepStageView } from "@/components/workout/PrepStageView";
import { ReadyToFinishView } from "@/components/workout/WorkoutSummaryModal";
import { RoutineManagerModal } from "@/components/workout/RoutineManagerModal";
import {
  resolveExerciseConfig,
  doesLoadingTypeUseWeightInput,
  getWeightColumnLabel,
  getLoadingTypeLabel,
  formatLoadWithReps,
} from "@/lib/config/exerciseConfig";
import {
  calculateProgression,
  getLatestCompletedWorkingSets,
  isWorkingSetType,
  ProgressionSuggestion,
} from "@/lib/progression/engine";
import { calculateVolume } from "@/lib/calculations/strength";
import { formatDuration, cn } from "@/lib/utils";
import { SetType, SetLogItem, SessionExerciseItem, PersonalRecordItem, MuscleGroup } from "@/types";
import { PastelCard, PastelBadge, PageHeader } from "@/components/ui/DesignSystem";
import { WorkoutsSkeleton } from "@/components/skeletons/DashboardSkeletons";
import {
  Play,
  Check,
  Plus,
  Trash2,
  Timer,
  Award,
  ChevronRight,
  X,
  RefreshCw,
  Dumbbell,
  Flame,
  Pause,
  Sun,
} from "lucide-react";

interface CompletionSummary {
  durationSeconds: number;
  warmupSeconds: number;
  mainSeconds: number;
  mobilitySeconds: number;
  warmupStatus: string;
  mobilityStatus: string;
  warmupCompletedExercises: number;
  warmupTotalExercises: number;
  mobilityCompletedExercises: number;
  mobilityTotalExercises: number;
  totalVolume: number;
  exercisesCount: number;
  completedSetsCount: number;
  totalSetsCount: number;
  newPRs: PersonalRecordItem[];
}

export default function WorkoutsPage() {
  const {
    activeSession,
    startWorkout,
    pauseWorkout,
    resumeWorkout,
    updateSessionMeta,
    finishWorkout,
    discardWorkout,
    elapsedSeconds,
    restTimer,
    pauseRestTimer,
    resumeRestTimer,
    addRestSeconds,
    addExerciseToWorkout,
    removeExerciseFromWorkout,
    addSetToExercise,
    deleteSetFromExercise,
    updateSet,
    toggleSetCompleted,
    completeMainStage,
    navigateToStage,
    syncStatus,
  } = useWorkoutStore();

  const { routines, defaultWarmupRoutineId, defaultMobilityRoutineId } = useRoutineStore();
  const { exercises } = useExerciseStore();
  const { sessions, addCompletedSession } = useHistoryStore();
  const { preferences, updatePreferences } = usePreferencesStore();
  const wakeLockSupported =
    typeof navigator !== "undefined" &&
    "wakeLock" in navigator &&
    typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock
      ?.request === "function";

  const [mounted, setMounted] = useState(false);
  const [isAddExerciseOpen, setIsAddExerciseOpen] = useState(false);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>("");
  const [addExerciseMuscle, setAddExerciseMuscle] = useState<MuscleGroup | "all">("all");
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [completionSummary, setCompletionSummary] = useState<CompletionSummary | null>(null);
  const [sessionNotes, setSessionNotes] = useState("");
  const [focusedExerciseId, setFocusedExerciseId] = useState<string | null>(null);
  const [selectedLauncherWarmupId, setSelectedLauncherWarmupId] = useState<string>("");
  const [selectedLauncherMobilityId, setSelectedLauncherMobilityId] = useState<string>("");
  const [routineManagerOpen, setRoutineManagerOpen] = useState(false);
  const [stageNotice, setStageNotice] = useState<string | null>(null);
  const [setValidationError, setSetValidationError] = useState<{
    sessionExId: string;
    setId: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return <WorkoutsSkeleton />;

  let completedSetsCount = 0;
  let totalSetsCount = 0;
  let currentVolume = 0;

  if (activeSession) {
    activeSession.exercises.forEach((ex) => {
      totalSetsCount += ex.sets.length;
      completedSetsCount += ex.sets.filter((s) => s.isCompleted).length;
      currentVolume += calculateVolume(ex.sets);
    });
  }

  // Highlight user-selected exercise, or automatically highlight first incomplete movement
  const activeExerciseId =
    focusedExerciseId ||
    activeSession?.exercises.find((ex) => ex.sets.some((s) => !s.isCompleted))?.id ||
    activeSession?.exercises[0]?.id ||
    null;

  function handleStartEmptySession() {
    startWorkout({
      name: "Full Body Functional Session",
      warmupRoutineId: selectedLauncherWarmupId || defaultWarmupRoutineId,
      mobilityRoutineId: selectedLauncherMobilityId || defaultMobilityRoutineId,
    });
  }

  function handleAddExercise(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExerciseId) return;
    const exMeta = exercises.find((ex) => ex.id === selectedExerciseId);
    addExerciseToWorkout(selectedExerciseId, exMeta?.name, 3);
    setIsAddExerciseOpen(false);
  }

  function handleFinishSession() {
    if (!activeSession) return;
    setStageNotice(null);

    if (!canFinishWorkoutSession(activeSession)) {
      if (activeSession.currentStage === "warmup") {
        setStageNotice("Complete or explicitly skip Warm-up before continuing.");
        return;
      }
      if (activeSession.currentStage === "main") {
        completeMainStage();
        setStageNotice("Moved to Stage 03: complete or skip Mobility before finishing.");
        return;
      }
      setStageNotice("Complete or explicitly skip Mobility before finishing workout.");
      return;
    }

    const finished = finishWorkout();
    if (!finished) return;

    const stageStats = summarizeSessionStages(finished);
    const { newPRs } = addCompletedSession({
      ...finished,
      notes: sessionNotes || finished.notes,
    });

    setCompletionSummary({
      durationSeconds: finished.durationSeconds,
      warmupSeconds: stageStats.durations.warmupSeconds,
      mainSeconds: stageStats.durations.mainSeconds,
      mobilitySeconds: stageStats.durations.mobilitySeconds,
      warmupStatus: stageStats.warmupStatus,
      mobilityStatus: stageStats.mobilityStatus,
      warmupCompletedExercises: stageStats.warmupCompletedExercises,
      warmupTotalExercises: stageStats.warmupTotalExercises,
      mobilityCompletedExercises: stageStats.mobilityCompletedExercises,
      mobilityTotalExercises: stageStats.mobilityTotalExercises,
      totalVolume: finished.totalVolume,
      exercisesCount: finished.exercises.length,
      completedSetsCount,
      totalSetsCount,
      newPRs,
    });

    setShowCompletionModal(true);

    try {
      confetti({
        particleCount: 90,
        spread: 80,
        origin: { y: 0.6 },
        colors: ["#BDF7B6", "#E9FF91", "#EBCBF7", "#F8C3B5", "#142746"],
      });
    } catch {
      // Confetti fallback
    }
  }

  // Empty / Launcher View
  if (!activeSession) {
    const warmupRoutines = routines.filter((r) => r.routineType === "warmup");
    const mobilityRoutines = routines.filter((r) => r.routineType === "mobility");

    return (
      <div className="space-y-6">
        <PageHeader
          title="Live Workout"
          actions={
            <button
              type="button"
              onClick={() => setRoutineManagerOpen(true)}
              className="neo-btn px-4 py-2 rounded-xl bg-white text-[#142746] text-xs font-bold cursor-pointer"
            >
              Manage Warm-up &amp; Mobility
            </button>
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <PastelCard tone="white" className="p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#EBCBF7] border-[1.5px] border-[#142746] flex items-center justify-center">
                <Flame className="w-5 h-5 text-[#142746]" />
              </div>
              <div>
                <h2 className="text-xl font-heading font-extrabold text-[#142746]">
                  Empty Workout
                </h2>
                <p className="text-xs sm:text-sm text-[#142746]/75 mt-1 leading-relaxed">
                  Starts with Warm-up, flows into your Main Workout, and closes with Mobility.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] font-black uppercase text-[#8993A5] mb-1">
                    Warm-up Routine
                  </label>
                  <select
                    value={selectedLauncherWarmupId || defaultWarmupRoutineId || ""}
                    onChange={(e) => setSelectedLauncherWarmupId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF9FD] border border-[#142746]/25 text-xs font-bold text-[#142746]"
                  >
                    {warmupRoutines.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-[#8993A5] mb-1">
                    Mobility Routine
                  </label>
                  <select
                    value={selectedLauncherMobilityId || defaultMobilityRoutineId || ""}
                    onChange={(e) => setSelectedLauncherMobilityId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF9FD] border border-[#142746]/25 text-xs font-bold text-[#142746]"
                  >
                    {mobilityRoutines.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartEmptySession}
              className="neo-btn w-full py-3.5 px-5 rounded-xl bg-[#142746] hover:bg-[#1e3863] text-white font-heading font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-[#E9FF91] text-[#E9FF91]" />
              <span>Start Structured Session</span>
            </button>
          </PastelCard>

          <PastelCard tone="white" className="p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#BDF7B6] border-[1.5px] border-[#142746] flex items-center justify-center">
                <Dumbbell className="w-5 h-5 text-[#142746]" />
              </div>
              <div>
                <h2 className="text-xl font-heading font-extrabold text-[#142746]">
                  From a Plan
                </h2>
                <p className="text-xs sm:text-sm text-[#142746]/75 mt-1 leading-relaxed">
                  Load exercises, target rep ranges, and rest durations from a routine.
                </p>
              </div>
            </div>

            <Link
              href="/plans"
              className="neo-btn w-full py-3.5 px-5 rounded-xl bg-[#E9FF91] hover:bg-[#dff67c] text-[#142746] font-heading font-bold text-sm flex items-center justify-center gap-2"
            >
              <span>Browse Plans</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </PastelCard>
        </div>

        <RoutineManagerModal
          open={routineManagerOpen}
          onClose={() => setRoutineManagerOpen(false)}
        />
      </div>
    );
  }

  const stageSummary = summarizeSessionStages(activeSession);
  const stageDurations = computeStageDurations(activeSession);
  const currentStage = activeSession.currentStage || (activeSession.sections?.length ? "warmup" : "main");
  const warmupSection = activeSession.sections?.find((s) => s.sectionType === "warmup");
  const mobilitySection = activeSession.sections?.find((s) => s.sectionType === "mobility");
  const stageReadyToFinish = canFinishWorkoutSession(activeSession);

  const restMins = Math.floor(restTimer.remainingSeconds / 60);
  const restSecs = restTimer.remainingSeconds % 60;
  const formattedRest = `${restMins}:${restSecs < 10 ? "0" : ""}${restSecs}`;

  return (
    <div className="space-y-5 pb-10">
      {/* Sticky Active Session Header on desktop */}
      <PastelCard
        tone="lime"
        className="p-4 sm:p-5 lg:sticky lg:top-[65px] z-20 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="min-w-0 flex-1">
          <input
            type="text"
            value={activeSession.name}
            onChange={(e) => updateSessionMeta({ name: e.target.value })}
            aria-label="Workout Name"
            className="w-full min-h-[40px] text-lg sm:text-xl font-heading font-extrabold text-[#142746] bg-transparent border-b border-transparent hover:border-[#142746]/40 focus:border-[#142746] focus:outline-none transition-colors"
          />
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#142746]/65 capitalize">
              <RefreshCw className="w-3 h-3" />
              {syncStatus}
            </span>
            {activeSession.status === "paused" && (
              <span className="px-2 py-0.5 rounded-full bg-[#F8C3B5] border border-[#142746] text-[10px] font-extrabold text-[#142746] uppercase">
                Paused
              </span>
            )}
          </div>
        </div>

        {/* Live Metrics & Controls */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
          <div className="flex items-center justify-between sm:justify-start gap-2.5 sm:gap-3 px-3 sm:px-3.5 py-2 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs w-full sm:w-auto">
            <div>
              <span className="text-[10px] text-[#8993A5] block font-semibold">Time</span>
              <span className="font-extrabold stat-number text-[#142746]">
                {formatDuration(elapsedSeconds)}
              </span>
            </div>
            <div className="h-6 w-px bg-[#142746]/15" />
            <div>
              <span className="text-[10px] text-[#8993A5] block font-semibold">Volume</span>
              <span className="font-extrabold stat-number text-[#142746]">
                {currentVolume.toLocaleString()} kg
              </span>
            </div>
            <div className="h-6 w-px bg-[#142746]/15" />
            <div>
              <span className="text-[10px] text-[#8993A5] block font-semibold">Sets</span>
              <span className="font-extrabold stat-number text-[#142746]">
                {completedSetsCount}/{totalSetsCount}
              </span>
            </div>
          </div>

          {activeSession.status === "paused" ? (
            <button
              type="button"
              onClick={resumeWorkout}
              className="neo-btn min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#BDF7B6] hover:bg-[#a9f0a1] text-[#142746] font-heading text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              title="Resume Workout Timer"
            >
              <Play className="w-3.5 h-3.5 fill-[#142746]" />
              <span>Resume</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={pauseWorkout}
              className="neo-btn min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#F2FA91] text-[#142746] font-heading text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              title="Pause Workout Timer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>
          )}

          {wakeLockSupported && (
            <button
              type="button"
              onClick={() =>
                updatePreferences({ keepScreenAwake: !preferences.keepScreenAwake })
              }
              className={cn(
                "neo-btn min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer",
                preferences.keepScreenAwake
                  ? "bg-[#BDF7B6] text-[#142746]"
                  : "bg-white text-[#142746]/70"
              )}
              title="Toggle Keep Screen Awake (Screen Wake Lock)"
            >
              <Sun className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">
                {preferences.keepScreenAwake ? "Awake On" : "Awake Off"}
              </span>
            </button>
          )}

          <button
            onClick={handleFinishSession}
            className={cn(
              "neo-btn min-h-[44px] px-4 py-2.5 rounded-xl font-heading text-xs font-bold flex items-center justify-center gap-1.5 flex-1 sm:flex-initial cursor-pointer",
              stageReadyToFinish
                ? "bg-[#142746] hover:bg-[#1e3863] text-white"
                : "bg-white text-[#142746] border border-[#142746]/25"
            )}
          >
            <Check className="w-4 h-4 text-[#BDF7B6] stroke-[2.5]" />
            <span>{stageReadyToFinish ? "Finish Workout" : "Review / Finish"}</span>
          </button>

          <button
            onClick={() => {
              if (confirm("Discard this active workout session?")) {
                discardWorkout();
              }
            }}
            className="neo-btn min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#F8C3B5] text-[#142746] cursor-pointer shrink-0"
            title="Discard Session"
            aria-label="Discard Session"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </PastelCard>

      {/* Structured 3-Stage Stepper */}
      {activeSession.sections && activeSession.sections.length > 0 && (
        <StageIndicator
          currentStage={currentStage}
          warmupStatus={stageSummary.warmupStatus}
          mainStatus={stageSummary.mainStatus}
          mobilityStatus={stageSummary.mobilityStatus}
          durations={stageDurations}
          onNavigateToStage={(stage) => {
            setStageNotice(null);
            navigateToStage(stage);
          }}
        />
      )}

      {stageNotice && (
        <div className="px-4 py-3 rounded-2xl bg-[#F2FA91]/60 border border-[#142746]/20 text-xs font-extrabold text-[#142746]">
          {stageNotice}
        </div>
      )}

      {/* Stage 01: Warm-up */}
      {currentStage === "warmup" && warmupSection && (
        <PrepStageView
          section={warmupSection}
          sectionElapsedSeconds={stageDurations.warmupSeconds}
          weightUnit={preferences.weightUnit}
        />
      )}

      {/* Stage 03: Mobility / Cool-down */}
      {currentStage === "mobility" && mobilitySection && (
        <PrepStageView
          section={mobilitySection}
          sectionElapsedSeconds={stageDurations.mobilitySeconds}
          weightUnit={preferences.weightUnit}
        />
      )}

      {/* Stage 04: Ready to Finish Review */}
      {currentStage === "ready_to_finish" && (
        <ReadyToFinishView
          session={activeSession}
          weightUnit={preferences.weightUnit}
          onReviewStage={(stage) => navigateToStage(stage)}
          onConfirmFinish={handleFinishSession}
        />
      )}

      {/* Stage 02: Main Workout */}
      {currentStage === "main" && (
        <>

      {/* Prominent Inline Rest Timer Banner when active */}
      {(restTimer.isRunning || restTimer.remainingSeconds > 0) && (
        <PastelCard
          tone="green"
          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white border-[1.5px] border-[#142746]">
              <Timer className="w-4 h-4 text-[#142746]" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-[#142746]/70 uppercase">
                Rest Timer {restTimer.setNumber ? `• Set ${restTimer.setNumber}` : ""}
              </div>
              <div className="text-xl font-extrabold stat-number text-[#142746]">
                {formattedRest}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => addRestSeconds(15)}
              className="neo-btn min-h-[42px] px-3 py-1.5 rounded-lg bg-white text-xs font-bold cursor-pointer"
            >
              +15s
            </button>
            <button
              type="button"
              onClick={() => addRestSeconds(30)}
              className="neo-btn min-h-[42px] px-3 py-1.5 rounded-lg bg-white text-xs font-bold cursor-pointer"
            >
              +30s
            </button>
            {restTimer.isRunning ? (
              <button
                type="button"
                onClick={pauseRestTimer}
                className="neo-btn min-h-[42px] px-3.5 py-1.5 rounded-lg bg-[#142746] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={resumeRestTimer}
                className="neo-btn min-h-[42px] px-3.5 py-1.5 rounded-lg bg-[#E9FF91] text-[#142746] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-[#142746]" />
                Resume
              </button>
            )}
          </div>
        </PastelCard>
      )}

      {/* Exercise Cards */}
      <div className="space-y-5">
        {activeSession.exercises.map((sessionEx, exIdx) => {
          const exMeta =
            exercises.find((ex) => ex.id === sessionEx.exerciseId) || sessionEx.exercise;
          const resolvedConfig = resolveExerciseConfig({
            exercise: exMeta,
            sessionExercise: sessionEx,
            preferences,
          });
          const loadingType = resolvedConfig.loadingType;
          const showWeightInput = doesLoadingTypeUseWeightInput(loadingType);
          const weightColumnLabel = getWeightColumnLabel(loadingType);
          const previousWorkingSets = getLatestCompletedWorkingSets(
            sessions,
            sessionEx.exerciseId
          );
          const isHighlighted = activeExerciseId === sessionEx.id;
          const completedInEx = sessionEx.sets.filter((s) => s.isCompleted).length;

          function getSetDisplayTargets(setLog: SetLogItem, workingSetIdx: number) {
            if (setLog.setType === "warmup") {
              return {
                prevLabel: null,
                targetLabel: "Warmup",
                targetRepsNum: setLog.targetReps ?? null,
                reasonType: null as ProgressionSuggestion["reasonType"] | null,
                explanation: "Warm-up set (excluded from working-set progression)",
              };
            }
            if (setLog.setType === "drop") {
              return {
                prevLabel: null,
                targetLabel: setLog.targetReps
                  ? formatLoadWithReps(loadingType, setLog.targetWeight, setLog.targetReps)
                  : "Drop Set",
                targetRepsNum: setLog.targetReps ?? null,
                reasonType: null as ProgressionSuggestion["reasonType"] | null,
                explanation: "Drop set (excluded from working-set progression)",
              };
            }

            // Use persisted snapshot if available (never drifts on refresh!)
            let prevWeight = setLog.previousWeight;
            let prevReps = setLog.previousReps;
            let targetWeight = setLog.targetWeight;
            let targetReps = setLog.targetReps;
            let reasonType = setLog.progressionReason ?? null;
            let explanation = "";

            if (targetReps === undefined || targetReps === null) {
              const fallbackPrev = previousWorkingSets[workingSetIdx];
              const calc = calculateProgression({
                exerciseId: sessionEx.exerciseId,
                setNumber: workingSetIdx + 1,
                minReps: resolvedConfig.minReps,
                maxReps: resolvedConfig.maxReps,
                increment: resolvedConfig.progressionIncrement,
                loadingType,
                previousWeight: loadingType === "bodyweight" ? 0 : (fallbackPrev?.weight ?? setLog.weight),
                previousReps: fallbackPrev?.reps ?? null,
                progressionEnabled: preferences.progressionSuggestionsEnabled,
              });
              prevWeight = loadingType === "bodyweight" ? null : (prevWeight ?? fallbackPrev?.weight ?? null);
              prevReps = prevReps ?? fallbackPrev?.reps ?? null;
              targetWeight = calc.targetWeight;
              targetReps = calc.targetReps;
              reasonType = calc.reasonType;
              explanation = calc.explanation;
            }

            const prevLabel =
              prevReps !== null && prevReps !== undefined && prevReps > 0
                ? formatLoadWithReps(loadingType, prevWeight, prevReps)
                : null;

            const targetLabel =
              targetReps !== null && targetReps !== undefined
                ? formatLoadWithReps(loadingType, targetWeight, targetReps)
                : "—";

            return {
              prevLabel,
              targetLabel,
              targetRepsNum: targetReps ?? null,
              reasonType,
              explanation,
            };
          }

          let workingCounterDesktop = 0;
          let workingCounterMobile = 0;

          return (
            <PastelCard
              key={sessionEx.id}
              tone="white"
              onClick={() => setFocusedExerciseId(sessionEx.id)}
              className={cn(
                "p-4 sm:p-5 space-y-4 transition-all",
                isHighlighted && "ring-2 ring-[#142746] bg-[#FAF9FD]"
              )}
            >
              {/* Exercise Header */}
              <div className="flex items-start justify-between gap-3 border-b border-[#142746]/15 pb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "w-9 h-9 rounded-xl border-[1.5px] border-[#142746] font-extrabold text-sm flex items-center justify-center shrink-0 shadow-neo-sm",
                      isHighlighted ? "bg-[#E9FF91]" : "bg-[#EBCBF7]"
                    )}
                  >
                    {exIdx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-heading font-extrabold text-[#142746] truncate">
                        {exMeta?.name || "Exercise"}
                      </h3>
                      {loadingType !== "weighted" && (
                        <PastelBadge
                          tone={loadingType === "bodyweight" ? "green" : loadingType === "assisted" ? "lavender" : "yellow"}
                          className="text-[10px]"
                        >
                          {getLoadingTypeLabel(loadingType)}
                        </PastelBadge>
                      )}
                      {sessionEx.supersetGroup && (
                        <PastelBadge tone="lime" className="text-[10px]">
                          Superset {sessionEx.supersetGroup}
                        </PastelBadge>
                      )}
                      {isHighlighted && (
                        <PastelBadge tone="lime" className="text-[10px]">
                          Active
                        </PastelBadge>
                      )}
                    </div>
                    {sessionEx.notes && (
                      <p className="text-[11px] font-medium text-[#142746]/75 mt-0.5">
                        Note: {sessionEx.notes}
                      </p>
                    )}
                    <div className="flex items-center gap-2 text-xs text-[#8993A5] mt-0.5 flex-wrap">
                      <span className="capitalize font-semibold text-[#142746]">
                        {exMeta?.primaryMuscleGroup?.replace("_", " ")}
                        {exMeta?.targetMusclePart ? ` (${exMeta.targetMusclePart})` : ""}
                      </span>
                      <span>•</span>
                      <span className="capitalize">{exMeta?.equipment?.replace("_", " ")}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Timer className="w-3.5 h-3.5 text-[#142746]" />
                        {resolvedConfig.restDuration}s rest
                      </span>
                      <span>•</span>
                      <span>
                        {loadingType === "bodyweight"
                          ? `Rep progression • ${resolvedConfig.minReps}–${resolvedConfig.maxReps} reps`
                          : loadingType === "assisted"
                          ? `-${resolvedConfig.progressionIncrement}kg assist • ${resolvedConfig.minReps}–${resolvedConfig.maxReps} reps`
                          : `+${resolvedConfig.progressionIncrement}kg step • ${resolvedConfig.minReps}–${resolvedConfig.maxReps} reps`}
                      </span>
                      <span>•</span>
                      <span className="font-bold text-[#142746]">
                        {completedInEx}/{sessionEx.sets.length} sets
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    removeExerciseFromWorkout(sessionEx.id);
                  }}
                  className="p-2 rounded-xl hover:bg-[#F8C3B5] border border-transparent hover:border-[#142746] text-[#8993A5] hover:text-[#142746] transition-colors cursor-pointer"
                  title="Remove Exercise"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {setValidationError?.sessionExId === sessionEx.id && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#F8C3B5] border border-[#142746] px-3 py-2 text-xs font-bold text-[#142746]"
                >
                  {setValidationError.message}
                </div>
              )}

              {/* Desktop Table Layout */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b-[1.5px] border-[#142746] text-[#8993A5] text-[11px] uppercase font-bold tracking-wider">
                      <th className="py-2 px-2 w-14 text-center">Set</th>
                      <th className="py-2 px-2 min-w-[120px]">Previous</th>
                      <th className="py-2 px-2 min-w-[160px]">Today&apos;s Target</th>
                      {showWeightInput && weightColumnLabel && (
                        <th className="py-2 px-2 min-w-[130px]">{weightColumnLabel}</th>
                      )}
                      <th className="py-2 px-2 min-w-[115px]">Reps</th>
                      <th className="py-2 px-2 w-16 text-center">Done</th>
                      <th className="py-2 px-1 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#142746]/10">
                    {sessionEx.sets.map((setLog) => {
                      const workingIdx = isWorkingSetType(setLog.setType)
                        ? workingCounterDesktop++
                        : -1;
                      const display = getSetDisplayTargets(setLog, Math.max(0, workingIdx));
                      const isCompleted = setLog.isCompleted;

                      return (
                        <tr
                          key={setLog.id}
                          className={cn(
                            "transition-colors",
                            isCompleted ? "bg-[#BDF7B6]/45" : "hover:bg-[#FAF9FD]"
                          )}
                        >
                          <td className="py-2.5 px-2 text-center">
                            <select
                              value={setLog.setType}
                              onChange={(e) =>
                                updateSet(sessionEx.id, setLog.id, {
                                  setType: e.target.value as SetType,
                                })
                              }
                              className={cn(
                                "text-xs font-bold rounded-lg px-2 py-1 border-[1.5px] border-[#142746] cursor-pointer",
                                setLog.setType === "warmup"
                                  ? "bg-[#EBCBF7]"
                                  : setLog.setType === "drop"
                                  ? "bg-[#F8C3B5]"
                                  : setLog.setType === "failure"
                                  ? "bg-[#F2FA91]"
                                  : "bg-white"
                              )}
                            >
                              <option value="normal">{setLog.setNumber}</option>
                              <option value="warmup">W</option>
                              <option value="drop">D</option>
                              <option value="failure">F</option>
                            </select>
                          </td>

                          <td className="py-2.5 px-2 text-[#8993A5] font-medium">
                            {display.prevLabel ? (
                              <span>{display.prevLabel}</span>
                            ) : (
                              <span>—</span>
                            )}
                          </td>

                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-extrabold text-[#142746]">
                                {display.targetLabel}
                              </span>
                              {display.reasonType === "WEIGHT_INCREASE" && (
                                <span
                                  className="text-[10px] px-2 py-0.5 rounded-full bg-[#E9FF91] border border-[#142746] font-bold"
                                  title={display.explanation}
                                >
                                  +Weight
                                </span>
                              )}
                              {display.reasonType === "ASSISTANCE_REDUCED" && (
                                <span
                                  className="text-[10px] px-2 py-0.5 rounded-full bg-[#EBCBF7] border border-[#142746] font-bold"
                                  title={display.explanation}
                                >
                                  -Assist
                                </span>
                              )}
                              {display.reasonType === "REP_PROGRESSION" && (
                                <span
                                  className="text-[10px] px-2 py-0.5 rounded-full bg-[#BDF7B6] border border-[#142746] font-bold"
                                  title={display.explanation}
                                >
                                  +2 Reps
                                </span>
                              )}
                            </div>
                          </td>

                          {showWeightInput && (
                            <td className="py-2.5 px-2">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSetValidationError(null);
                                    updateSet(sessionEx.id, setLog.id, {
                                      weight: Math.max(0, Number((setLog.weight - 2.5).toFixed(2))),
                                    });
                                  }}
                                  className="w-7 h-8 rounded-lg bg-white hover:bg-[#E9FF91] text-[#142746] font-bold border border-[#142746] cursor-pointer"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  step={0.5}
                                  min={0}
                                  value={setLog.weight === 0 ? "" : setLog.weight}
                                  onChange={(e) => {
                                    setSetValidationError(null);
                                    updateSet(sessionEx.id, setLog.id, {
                                      weight: Number(e.target.value) || 0,
                                    });
                                  }}
                                  placeholder="0"
                                  aria-label={weightColumnLabel || "Weight"}
                                  className="w-16 px-2 py-1.5 rounded-lg bg-white border-[1.5px] border-[#142746] text-[#142746] text-center font-bold text-xs focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSetValidationError(null);
                                    updateSet(sessionEx.id, setLog.id, {
                                      weight: Number((setLog.weight + 2.5).toFixed(2)),
                                    });
                                  }}
                                  className="w-7 h-8 rounded-lg bg-white hover:bg-[#E9FF91] text-[#142746] font-bold border border-[#142746] cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            </td>
                          )}

                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setSetValidationError(null);
                                  updateSet(sessionEx.id, setLog.id, {
                                    reps: Math.max(0, setLog.reps - 1),
                                  });
                                }}
                                className="w-7 h-8 rounded-lg bg-white hover:bg-[#E9FF91] text-[#142746] font-bold border border-[#142746] cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={setLog.reps === 0 ? "" : setLog.reps}
                                onChange={(e) => {
                                  setSetValidationError(null);
                                  updateSet(sessionEx.id, setLog.id, {
                                    reps: parseInt(e.target.value, 10) || 0,
                                  });
                                }}
                                placeholder="0"
                                aria-label="Reps"
                                className="w-14 px-2 py-1.5 rounded-lg bg-white border-[1.5px] border-[#142746] text-[#142746] text-center font-bold text-xs focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setSetValidationError(null);
                                  updateSet(sessionEx.id, setLog.id, { reps: setLog.reps + 1 });
                                }}
                                className="w-7 h-8 rounded-lg bg-white hover:bg-[#E9FF91] text-[#142746] font-bold border border-[#142746] cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </td>

                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                const res = toggleSetCompleted(sessionEx.id, setLog.id);
                                if (!res.ok && res.error) {
                                  setSetValidationError({
                                    sessionExId: sessionEx.id,
                                    setId: setLog.id,
                                    message: res.error,
                                  });
                                } else {
                                  setSetValidationError(null);
                                }
                              }}
                              className={cn(
                                "w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer mx-auto border-[1.5px] border-[#142746]",
                                isCompleted
                                  ? "bg-[#BDF7B6] text-[#142746] shadow-neo-sm"
                                  : "bg-white text-transparent hover:bg-[#E9FF91]/40"
                              )}
                            >
                              <Check className="w-4 h-4 stroke-[3]" />
                            </button>
                          </td>

                          <td className="py-2.5 px-1 text-center">
                            <button
                              type="button"
                              onClick={() => deleteSetFromExercise(sessionEx.id, setLog.id)}
                              className="p-1.5 rounded-lg text-[#8993A5] hover:text-[#142746] hover:bg-[#F8C3B5] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile & Tablet Card Set View (Touch-friendly) */}
              <div className="lg:hidden space-y-3">
                {sessionEx.sets.map((setLog) => {
                  const workingIdx = isWorkingSetType(setLog.setType)
                    ? workingCounterMobile++
                    : -1;
                  const display = getSetDisplayTargets(setLog, Math.max(0, workingIdx));
                  const isCompleted = setLog.isCompleted;

                  return (
                    <div
                      key={setLog.id}
                      className={cn(
                        "p-3.5 rounded-2xl border-[1.5px] border-[#142746] space-y-3 transition-colors",
                        isCompleted ? "bg-[#BDF7B6]/60" : "bg-white"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <select
                            value={setLog.setType}
                            onChange={(e) =>
                              updateSet(sessionEx.id, setLog.id, {
                                setType: e.target.value as SetType,
                              })
                            }
                            className={cn(
                              "min-h-[40px] text-xs font-bold rounded-lg px-2.5 py-1.5 border-[1.5px] border-[#142746]",
                              setLog.setType === "warmup"
                                ? "bg-[#EBCBF7]"
                                : setLog.setType === "drop"
                                ? "bg-[#F8C3B5]"
                                : setLog.setType === "failure"
                                ? "bg-[#F2FA91]"
                                : "bg-white"
                            )}
                          >
                            <option value="normal">Set {setLog.setNumber}</option>
                            <option value="warmup">Warmup</option>
                            <option value="drop">Drop</option>
                            <option value="failure">Failure</option>
                          </select>
                          <div className="text-xs text-[#8993A5] font-medium flex flex-wrap items-center gap-x-2">
                            {display.prevLabel && (
                              <span>
                                Prev: <span>{display.prevLabel}</span>
                              </span>
                            )}
                            <span>
                              {display.prevLabel ? "→ " : ""}
                              Target:{" "}
                              <strong className="text-[#142746]">
                                {display.targetLabel}
                              </strong>
                            </span>
                            {display.reasonType === "WEIGHT_INCREASE" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#E9FF91] border border-[#142746] text-[#142746] font-bold">
                                +Weight
                              </span>
                            )}
                            {display.reasonType === "ASSISTANCE_REDUCED" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#EBCBF7] border border-[#142746] text-[#142746] font-bold">
                                -Assist
                              </span>
                            )}
                            {display.reasonType === "REP_PROGRESSION" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#BDF7B6] border border-[#142746] text-[#142746] font-bold">
                                +2 Reps
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 ml-auto">
                          <button
                            type="button"
                            onClick={() => {
                              const res = toggleSetCompleted(sessionEx.id, setLog.id);
                              if (!res.ok && res.error) {
                                setSetValidationError({
                                  sessionExId: sessionEx.id,
                                  setId: setLog.id,
                                  message: res.error,
                                });
                              } else {
                                setSetValidationError(null);
                              }
                            }}
                            className={cn(
                              "min-h-[44px] px-3.5 py-2 rounded-xl border-[1.5px] border-[#142746] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer",
                              isCompleted ? "bg-[#142746] text-[#BDF7B6]" : "bg-[#E9FF91] text-[#142746]"
                            )}
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            {isCompleted ? "Done" : "Complete"}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSetFromExercise(sessionEx.id, setLog.id)}
                            aria-label="Delete Set"
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[#142746]/25 text-[#8993A5] hover:bg-[#F8C3B5] hover:text-[#142746]"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div
                        className={cn(
                          "grid gap-3",
                          showWeightInput ? "grid-cols-1 min-[380px]:grid-cols-2" : "grid-cols-1"
                        )}
                      >
                        {showWeightInput && (
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
                              {weightColumnLabel || "Weight (kg)"}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSetValidationError(null);
                                  updateSet(sessionEx.id, setLog.id, {
                                    weight: Math.max(0, Number((setLog.weight - 2.5).toFixed(2))),
                                  });
                                }}
                                className="w-11 h-11 shrink-0 rounded-xl bg-white border-[1.5px] border-[#142746] font-bold text-base cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                inputMode="decimal"
                                step={0.5}
                                min={0}
                                value={setLog.weight === 0 ? "" : setLog.weight}
                                onChange={(e) => {
                                  setSetValidationError(null);
                                  updateSet(sessionEx.id, setLog.id, {
                                    weight: Number(e.target.value) || 0,
                                  });
                                }}
                                placeholder="0"
                                className="w-full min-w-0 h-11 rounded-xl bg-white border-[1.5px] border-[#142746] text-center font-bold text-sm"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setSetValidationError(null);
                                  updateSet(sessionEx.id, setLog.id, {
                                    weight: Number((setLog.weight + 2.5).toFixed(2)),
                                  });
                                }}
                                className="w-11 h-11 shrink-0 rounded-xl bg-white border-[1.5px] border-[#142746] font-bold text-base cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        )}

                        <div>
                          <span className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
                            Reps
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSetValidationError(null);
                                updateSet(sessionEx.id, setLog.id, {
                                  reps: Math.max(0, setLog.reps - 1),
                                });
                              }}
                              className="w-11 h-11 shrink-0 rounded-xl bg-white border-[1.5px] border-[#142746] font-bold text-base cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={setLog.reps === 0 ? "" : setLog.reps}
                              onChange={(e) => {
                                setSetValidationError(null);
                                updateSet(sessionEx.id, setLog.id, {
                                  reps: parseInt(e.target.value, 10) || 0,
                                });
                              }}
                              placeholder="0"
                              className="w-full min-w-0 h-11 rounded-xl bg-white border-[1.5px] border-[#142746] text-center font-bold text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setSetValidationError(null);
                                updateSet(sessionEx.id, setLog.id, { reps: setLog.reps + 1 });
                              }}
                              className="w-11 h-11 shrink-0 rounded-xl bg-white border-[1.5px] border-[#142746] font-bold text-base cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Set Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#142746]/15">
                <button
                  type="button"
                  onClick={() => addSetToExercise(sessionEx.id, "normal")}
                  className="neo-btn px-3.5 py-2 rounded-xl bg-[#142746] text-white text-xs font-heading font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Set</span>
                </button>
                <button
                  type="button"
                  onClick={() => addSetToExercise(sessionEx.id, "warmup")}
                  className="neo-btn px-3 py-2 rounded-xl bg-[#EBCBF7] text-[#142746] text-xs font-bold cursor-pointer"
                >
                  + Warmup Set
                </button>
                <button
                  type="button"
                  onClick={() => addSetToExercise(sessionEx.id, "drop")}
                  className="neo-btn px-3 py-2 rounded-xl bg-[#F8C3B5] text-[#142746] text-xs font-bold cursor-pointer"
                >
                  + Drop Set
                </button>
                <button
                  type="button"
                  onClick={() => addSetToExercise(sessionEx.id, "failure")}
                  className="neo-btn px-3 py-2 rounded-xl bg-[#F2FA91] text-[#142746] text-xs font-bold cursor-pointer"
                >
                  + Failure Set
                </button>
              </div>
            </PastelCard>
          );
        })}

        {/* Prompt to proceed to Mobility once all Main Workout sets are completed */}
        {totalSetsCount > 0 && completedSetsCount === totalSetsCount && (
          <div className="p-4 rounded-2xl bg-[#BDF7B6]/45 border-[1.5px] border-[#142746] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-extrabold text-[#142746]">
                Main Workout Completed!
              </div>
              <p className="text-xs font-semibold text-[#142746]/75">
                All {totalSetsCount} working sets logged. Continue to Mobility / Cool-down to wrap up safely.
              </p>
            </div>
            <button
              type="button"
              onClick={completeMainStage}
              className="neo-btn px-5 py-2.5 rounded-xl bg-[#142746] text-[#E9FF91] text-xs font-extrabold cursor-pointer"
            >
              Continue to Mobility &rarr;
            </button>
          </div>
        )}

        {/* Add Exercise & Proceed to Mobility Footer */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => setIsAddExerciseOpen(true)}
            className="flex-1 min-h-[48px] py-3.5 px-4 rounded-2xl border-[1.5px] border-dashed border-[#142746] bg-[#FAF9FD] hover:bg-[#E9FF91] text-[#142746] font-heading font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Exercise</span>
          </button>

          {activeSession.sections && activeSession.sections.length > 0 ? (
            <button
              type="button"
              onClick={completeMainStage}
              className="neo-btn min-h-[48px] py-3.5 px-5 rounded-2xl bg-[#142746] text-[#E9FF91] font-heading font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Complete Main &amp; Continue to Mobility</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleFinishSession}
              className="neo-btn lg:hidden min-h-[48px] py-3.5 px-5 rounded-2xl bg-[#142746] text-white font-heading font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4 text-[#BDF7B6] stroke-[2.5]" />
              <span>Finish &amp; Save Workout</span>
            </button>
          )}
        </div>
      </div>
      </>
      )}

      {/* Add Movement Modal */}
      {isAddExerciseOpen && (
        <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center p-4 bg-[#142746]/50 backdrop-blur-sm overflow-y-auto w-full h-full min-h-[100dvh]">
          <PastelCard tone="white" className="p-5 sm:p-6 w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto my-auto space-y-4 shadow-neo-xl">
            <h3 className="text-lg font-heading font-extrabold text-[#142746]">
              Add Exercise to Live Session
            </h3>
            <form onSubmit={handleAddExercise} className="space-y-4">
              {exercises.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-center space-y-2">
                  <p className="text-xs text-[#8993A5]">
                    No exercises found in your library. Add custom exercises first.
                  </p>
                  <Link
                    href="/exercises"
                    className="neo-btn inline-block px-3 py-1.5 rounded-lg bg-[#E9FF91] text-[#142746] text-xs font-bold"
                  >
                    Go to Exercise Library →
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-[#142746]">
                      Filter by Muscle Group
                    </label>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                      {(
                        [
                          { label: "All", value: "all" },
                          { label: "Chest", value: "chest" },
                          { label: "Back", value: "back" },
                          { label: "Shoulders", value: "shoulders" },
                          { label: "Biceps", value: "biceps" },
                          { label: "Triceps", value: "triceps" },
                          { label: "Forearms", value: "forearms" },
                          { label: "Quads", value: "quadriceps" },
                          { label: "Hamstrings", value: "hamstrings" },
                          { label: "Glutes", value: "glutes" },
                          { label: "Calves", value: "calves" },
                          { label: "Abs", value: "abs" },
                          { label: "Full Body", value: "full_body" },
                        ] as const
                      ).map((mg) => {
                        const isSelected = addExerciseMuscle === mg.value;
                        const count =
                          mg.value === "all"
                            ? exercises.length
                            : exercises.filter((e) => e.primaryMuscleGroup === mg.value).length;
                        return (
                          <button
                            key={mg.value}
                            type="button"
                            onClick={() => setAddExerciseMuscle(mg.value)}
                            className={cn(
                              "px-2.5 py-1 rounded-lg text-xs whitespace-nowrap transition-all cursor-pointer border-[1.5px] font-bold shrink-0",
                              isSelected
                                ? "bg-[#E9FF91] text-[#142746] border-[#142746] shadow-neo-xs"
                                : "bg-[#FAF9FD] border-[#142746]/20 text-[#142746]/75 hover:border-[#142746]"
                            )}
                          >
                            {mg.label} {count > 0 ? `(${count})` : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#142746] mb-1.5">
                      Select Exercise *
                    </label>
                    <select
                      value={selectedExerciseId}
                      onChange={(e) => setSelectedExerciseId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-xs font-bold cursor-pointer focus:outline-none"
                    >
                      <option value="">-- Choose Exercise --</option>
                      {exercises
                        .filter(
                          (ex) =>
                            addExerciseMuscle === "all" ||
                            ex.primaryMuscleGroup === addExerciseMuscle
                        )
                        .map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.name} — {ex.primaryMuscleGroup.replace("_", " ")}
                            {ex.targetMusclePart ? ` (${ex.targetMusclePart})` : ""} • {ex.equipment}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddExerciseOpen(false)}
                  className="neo-btn px-4 py-2 rounded-xl bg-white text-xs font-bold text-[#142746] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedExerciseId}
                  className="neo-btn px-5 py-2 rounded-xl bg-[#142746] text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  Add Exercise
                </button>
              </div>
            </form>
          </PastelCard>
        </div>
      )}

      {/* Workout Completion Summary Modal */}
      {showCompletionModal && completionSummary && (
        <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center p-4 bg-[#142746]/55 backdrop-blur-sm overflow-y-auto w-full h-full min-h-[100dvh]">
          <PastelCard tone="green" className="p-5 sm:p-8 w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto my-auto space-y-6 shadow-neo-xl">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E9FF91] border-[1.5px] border-[#142746] flex items-center justify-center text-[#142746] shadow-neo-sm">
                <Award className="w-7 h-7 stroke-[2.2]" />
              </div>
              <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#142746]">
                Workout Completed
              </h2>
              <p className="text-xs text-[#142746]/75">
                Saved to your workout history.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-white border-[1.5px] border-[#142746]">
                <span className="text-[10px] font-bold uppercase text-[#8993A5] block">
                  Total Time
                </span>
                <span className="text-base font-extrabold stat-number text-[#142746]">
                  {formatDuration(completionSummary.durationSeconds)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white border-[1.5px] border-[#142746]">
                <span className="text-[10px] font-bold uppercase text-[#8993A5] block">
                  Main Volume
                </span>
                <span className="text-base font-extrabold stat-number text-[#142746]">
                  {completionSummary.totalVolume.toLocaleString()} {preferences.weightUnit}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white border-[1.5px] border-[#142746]">
                <span className="text-[10px] font-bold uppercase text-[#8993A5] block">
                  Main Sets
                </span>
                <span className="text-base font-extrabold stat-number text-[#142746]">
                  {completionSummary.completedSetsCount}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white border-[1.5px] border-[#142746]">
                <span className="text-[10px] font-bold uppercase text-[#8993A5] block">
                  Movements
                </span>
                <span className="text-base font-extrabold stat-number text-[#142746]">
                  {completionSummary.exercisesCount}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
              <div className="p-3 rounded-xl bg-white border border-[#142746]/25">
                <div className="text-[10px] font-black uppercase text-[#8993A5]">Warm-up</div>
                <div className="text-xs font-extrabold text-[#142746] mt-0.5">
                  {completionSummary.warmupStatus === "skipped"
                    ? "Skipped"
                    : `${completionSummary.warmupCompletedExercises}/${completionSummary.warmupTotalExercises} exercises`}
                </div>
                <div className="text-[11px] font-mono text-[#8993A5]">
                  {formatDuration(completionSummary.warmupSeconds)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white border border-[#142746]/25">
                <div className="text-[10px] font-black uppercase text-[#8993A5]">Main Workout</div>
                <div className="text-xs font-extrabold text-[#142746] mt-0.5">
                  {completionSummary.completedSetsCount} working sets
                </div>
                <div className="text-[11px] font-mono text-[#8993A5]">
                  {formatDuration(completionSummary.mainSeconds)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white border border-[#142746]/25">
                <div className="text-[10px] font-black uppercase text-[#8993A5]">Mobility</div>
                <div className="text-xs font-extrabold text-[#142746] mt-0.5">
                  {completionSummary.mobilityStatus === "skipped"
                    ? "Skipped"
                    : `${completionSummary.mobilityCompletedExercises}/${completionSummary.mobilityTotalExercises} stretches`}
                </div>
                <div className="text-[11px] font-mono text-[#8993A5]">
                  {formatDuration(completionSummary.mobilitySeconds)}
                </div>
              </div>
            </div>

            {completionSummary.newPRs.length > 0 && (
              <div className="p-4 rounded-xl bg-[#F8C3B5] border-[1.5px] border-[#142746] text-[#142746] space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase">
                  <Flame className="w-4 h-4" />
                  <span>Personal Records Broken!</span>
                </div>
                <div className="space-y-1">
                  {completionSummary.newPRs.map((pr) => (
                    <div key={pr.id} className="text-xs flex items-center justify-between">
                      <span className="capitalize font-medium">{pr.prType.replace("_", " ")}</span>
                      <span className="font-extrabold">{pr.value} kg</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={() => {
                setShowCompletionModal(false);
                setSessionNotes("");
              }}
              className="neo-btn w-full py-3.5 rounded-xl bg-[#142746] text-white font-heading text-sm font-bold cursor-pointer"
            >
              Continue to Dashboard
            </button>
          </PastelCard>
        </div>
      )}
    </div>
  );
}
