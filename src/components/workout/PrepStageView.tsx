"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  SkipForward,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Square,
  SlidersHorizontal,
  ArrowRight,
  AlertTriangle,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useRoutineStore } from "@/stores/useRoutineStore";
import { useWorkoutStore } from "@/stores/useWorkoutStore";
import { computePrepSetTimerSeconds } from "@/lib/workout/lifecycle";
import { RoutineManagerModal } from "@/components/workout/RoutineManagerModal";
import { CustomPrepExerciseModal } from "@/components/workout/CustomPrepExerciseModal";
import type {
  PrepExerciseItem,
  WorkoutSessionSection,
} from "@/types/workoutLifecycle";

interface PrepStageViewProps {
  section: WorkoutSessionSection;
  sectionElapsedSeconds: number;
  weightUnit: string;
}

function formatDurationClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function PrepStageView({
  section,
  sectionElapsedSeconds,
  weightUnit,
}: PrepStageViewProps) {
  const isWarmup = section.sectionType === "warmup";
  const { prepExercises, routines } = useRoutineStore();
  const {
    elapsedSeconds: _tickSignal,
    completeWarmupStage,
    skipWarmupStage,
    completeMobilityStage,
    skipMobilityStage,
    assignSectionRoutine,
    addPrepExerciseToSection,
    removePrepExerciseFromSection,
    reorderPrepExerciseInSection,
    toggleSkipSectionExercise,
    addPrepSetToExercise,
    deletePrepSetFromExercise,
    updatePrepSet,
    togglePrepSetCompleted,
    togglePrepSetTimer,
  } = useWorkoutStore();

  void _tickSignal; // Subscribes to live 1s UI timer ticks without extra setInterval

  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [routineModalOpen, setRoutineModalOpen] = useState(false);
  const [customPrepOpen, setCustomPrepOpen] = useState(false);
  const [confirmSkipSection, setConfirmSkipSection] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const sectionType = section.sectionType === "mobility" ? "mobility" : "warmup";
  const typedRoutines = useMemo(
    () => routines.filter((r) => r.routineType === sectionType),
    [routines, sectionType]
  );
  const currentRoutine = typedRoutines.find((r) => r.id === section.routineId);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return prepExercises.filter((ex) => {
      if (ex.sectionType !== sectionType) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.bodyRegion.toLowerCase().includes(q) ||
        (ex.warmupCategory || "").toLowerCase().includes(q)
      );
    });
  }, [prepExercises, sectionType, searchQuery]);

  const activeExercises = section.exercises.filter((ex) => !ex.isSkipped);
  const completedCount = activeExercises.filter((ex) => ex.isCompleted).length;
  const estMinutes = currentRoutine?.estimatedDurationMinutes ?? Math.max(3, Math.ceil(section.exercises.length * 1.2));

  const now = Date.now();

  const handleToggleSet = (exId: string, setId: string) => {
    setErrorBanner(null);
    const res = togglePrepSetCompleted(sectionType, exId, setId);
    if (!res.ok && res.error) {
      setErrorBanner(res.error);
    }
  };

  const handleConfirmSkipEntireSection = () => {
    setConfirmSkipSection(false);
    if (isWarmup) {
      skipWarmupStage("Skipped by user confirmation");
    } else {
      skipMobilityStage("Skipped by user confirmation");
    }
  };

  return (
    <div className="space-y-4">
      {/* Stage Hero Header Card */}
      <div
        className={cn(
          "rounded-[24px] p-5 border shadow-sm",
          isWarmup
            ? "bg-gradient-to-br from-[#F2FA91]/55 via-white to-[#E9FF91]/35 border-[#142746]/12"
            : "bg-gradient-to-br from-[#BDF7B6]/45 via-white to-[#EBCBF7]/35 border-[#142746]/12"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#142746] text-[#E9FF91] text-[10px] font-black uppercase tracking-wider">
              {isWarmup ? "Stage 01 • Warm-up" : "Stage 03 • Mobility / Cool-down"}
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#142746]">
              {section.routineName || (isWarmup ? "Warm-up Routine" : "Mobility Routine")}
            </h2>
            <p className="text-xs font-semibold text-[#8993A5]">
              {completedCount}/{activeExercises.length} exercises complete &bull; Est. {estMinutes} min &bull; Elapsed{" "}
              <span className="font-mono font-bold text-[#142746]">
                {formatDurationClock(sectionElapsedSeconds)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={section.routineId || ""}
              onChange={(e) => {
                if (e.target.value) assignSectionRoutine(sectionType, e.target.value);
              }}
              aria-label={`Select ${sectionType} routine`}
              className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#142746] max-w-[210px]"
            >
              {typedRoutines.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setRoutineModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#142746] hover:bg-gray-50 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Manage Routines
            </button>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
          {errorBanner}
        </div>
      )}

      {/* Exercises List */}
      <div className="space-y-3">
        {section.exercises.map((ex, idx) => {
          const isDuration = ex.trackingType === "duration";
          const isWeighted =
            ex.trackingType === "weighted_reps" ||
            ex.loadingType === "weighted" ||
            ex.loadingType === "weighted_bodyweight";

          return (
            <div
              key={ex.id}
              className={cn(
                "rounded-[22px] bg-white border p-4 sm:p-5 transition-all shadow-sm",
                ex.isSkipped
                  ? "border-dashed border-gray-300 opacity-65"
                  : ex.isCompleted
                    ? "border-[#BDF7B6] bg-[#BDF7B6]/10"
                    : "border-[#142746]/10"
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-[#8993A5]">#{idx + 1}</span>
                    <h3 className="text-base font-extrabold text-[#142746]">{ex.exerciseName}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#F4F6FA] text-[#142746] text-[10px] font-bold capitalize">
                      {ex.bodyRegion.replace("_", " ")}
                    </span>
                    {ex.isUnilateral && (
                      <span className="px-2 py-0.5 rounded-full bg-[#EBCBF7]/60 text-[#142746] text-[10px] font-black uppercase">
                        Left &amp; Right
                      </span>
                    )}
                    {ex.isSkipped && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F2FA91] text-[#142746] text-[10px] font-black uppercase">
                        Skipped
                      </span>
                    )}
                  </div>
                  {ex.notes && (
                    <p className="text-xs text-[#8993A5] mt-1">{ex.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => reorderPrepExerciseInSection(sectionType, idx, idx - 1)}
                    className="p-2 rounded-lg bg-[#F8FAFC] border border-gray-200 text-[#142746] disabled:opacity-35 cursor-pointer"
                    title="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === section.exercises.length - 1}
                    onClick={() => reorderPrepExerciseInSection(sectionType, idx, idx + 1)}
                    className="p-2 rounded-lg bg-[#F8FAFC] border border-gray-200 text-[#142746] disabled:opacity-35 cursor-pointer"
                    title="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSkipSectionExercise(sectionType, ex.id)}
                    className={cn(
                      "px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer",
                      ex.isSkipped
                        ? "bg-[#142746] text-[#E9FF91] border-[#142746]"
                        : "bg-[#F8FAFC] text-[#8993A5] border-gray-200 hover:text-[#142746]"
                    )}
                  >
                    {ex.isSkipped ? (
                      <>
                        <RotateCcw className="h-3 w-3" /> Restore
                      </>
                    ) : (
                      <>
                        <SkipForward className="h-3 w-3" /> Skip
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => removePrepExerciseFromSection(sectionType, ex.id)}
                    className="p-2 rounded-lg bg-[#F8FAFC] border border-gray-200 text-red-500 hover:bg-red-50 cursor-pointer"
                    title="Remove exercise"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!ex.isSkipped && (
                <div className="space-y-2">
                  {ex.sets.map((s) => {
                    const liveHoldSec = computePrepSetTimerSeconds(s, now);
                    const displayedSec =
                      s.isTimerRunning || (s.accumulatedDurationMs ?? 0) > 0
                        ? liveHoldSec
                        : s.durationSeconds ?? s.targetDurationSeconds ?? 30;

                    return (
                      <div
                        key={s.id}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-xl border",
                          s.isCompleted
                            ? "bg-[#BDF7B6]/35 border-[#BDF7B6]"
                            : "bg-[#F8FAFC] border-gray-100"
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-[85px]">
                          <span className="h-7 px-2 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-xs font-extrabold text-[#142746]">
                            Set {s.setNumber}
                            {s.side !== "none" ? ` • ${s.side === "left" ? "L" : "R"}` : ""}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 flex-1">
                          {isDuration ? (
                            <>
                              <button
                                type="button"
                                onClick={() => togglePrepSetTimer(sectionType, ex.id, s.id)}
                                className={cn(
                                  "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors",
                                  s.isTimerRunning
                                    ? "bg-red-500 text-white"
                                    : "bg-[#142746] text-[#E9FF91]"
                                )}
                              >
                                {s.isTimerRunning ? (
                                  <>
                                    <Square className="h-3 w-3 fill-current" />
                                    Stop ({formatDurationClock(liveHoldSec)})
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3 w-3 fill-current" />
                                    Start Hold
                                  </>
                                )}
                              </button>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={1}
                                  value={displayedSec}
                                  onChange={(e) => {
                                    const secs = Math.max(0, Number(e.target.value) || 0);
                                    updatePrepSet(sectionType, ex.id, s.id, {
                                      durationSeconds: secs,
                                      accumulatedDurationMs: secs * 1000,
                                      isTimerRunning: false,
                                      timerStartedAt: null,
                                    });
                                  }}
                                  className="w-20 px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-sm font-bold text-center text-[#142746]"
                                  aria-label="Duration seconds"
                                />
                                <span className="text-xs font-bold text-[#8993A5]">sec</span>
                              </div>
                            </>
                          ) : (
                            <>
                              {isWeighted && (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.5}
                                    value={s.weight ?? 0}
                                    onChange={(e) =>
                                      updatePrepSet(sectionType, ex.id, s.id, {
                                        weight: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="w-20 px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-sm font-bold text-center text-[#142746]"
                                    aria-label={`Weight (${weightUnit})`}
                                  />
                                  <span className="text-xs font-bold text-[#8993A5]">
                                    {weightUnit}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={1}
                                  value={s.reps ?? 0}
                                  onChange={(e) =>
                                    updatePrepSet(sectionType, ex.id, s.id, {
                                      reps: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-20 px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-sm font-bold text-center text-[#142746]"
                                  aria-label="Reps"
                                />
                                <span className="text-xs font-bold text-[#8993A5]">
                                  reps{!isWeighted ? " (Bodyweight)" : ""}
                                </span>
                              </div>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {ex.sets.length > 1 && (
                            <button
                              type="button"
                              onClick={() => deletePrepSetFromExercise(sectionType, ex.id, s.id)}
                              className="p-2 rounded-xl bg-white border border-gray-200 text-[#8993A5] hover:text-red-500 cursor-pointer"
                              title="Delete set"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleSet(ex.id, s.id)}
                            className={cn(
                              "h-9 min-w-[42px] px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 cursor-pointer transition-all",
                              s.isCompleted
                                ? "bg-[#142746] text-[#BDF7B6]"
                                : "bg-white border border-gray-300 text-[#142746] hover:border-[#142746]"
                            )}
                          >
                            <Check className="h-4 w-4" />
                            {s.isCompleted ? "Done" : "Log"}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => addPrepSetToExercise(sectionType, ex.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#142746]/80 hover:text-[#142746] pt-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Set
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Exercise Panel */}
      <div className="rounded-[22px] bg-white border border-[#142746]/10 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setAddExerciseOpen((v) => !v)}
            className="flex items-center gap-2 text-sm font-extrabold text-[#142746] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {addExerciseOpen
              ? "Hide Exercise Picker"
              : `Add ${isWarmup ? "Warm-up" : "Mobility"} Exercise`}
          </button>

          <button
            type="button"
            onClick={() => setCustomPrepOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBCBF7]/50 text-[#142746] text-xs font-bold hover:bg-[#EBCBF7] cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            New Custom Exercise
          </button>
        </div>

        {addExerciseOpen && (
          <div className="space-y-3 pt-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${sectionType} drills by name or region...`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold text-[#142746]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
              {filteredCatalog.map((prep: PrepExerciseItem) => (
                <button
                  key={prep.id}
                  type="button"
                  onClick={() => addPrepExerciseToSection(sectionType, prep)}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-gray-100 hover:border-[#142746] text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#142746] truncate">
                      {prep.name}
                    </div>
                    <div className="text-[10px] text-[#8993A5] capitalize">
                      {prep.bodyRegion.replace("_", " ")} &bull;{" "}
                      {prep.trackingType === "duration"
                        ? `${prep.defaultDurationSeconds || 30}s`
                        : `${prep.defaultSets}×${prep.defaultReps || 10}`}
                      {prep.isUnilateral ? " • L/R" : ""}
                    </div>
                  </div>
                  <Plus className="h-4 w-4 text-[#142746] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Stage Footer Controls */}
      <div className="rounded-[22px] bg-white border border-[#142746]/12 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <button
          type="button"
          onClick={() => setConfirmSkipSection(true)}
          className="px-4 py-3 rounded-xl bg-[#F8FAFC] border border-gray-200 text-xs font-extrabold text-[#8993A5] hover:text-[#142746] hover:bg-gray-100 cursor-pointer"
        >
          {isWarmup ? "Skip Warm-up" : "Skip Mobility"}
        </button>

        <button
          type="button"
          onClick={isWarmup ? completeWarmupStage : completeMobilityStage}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#142746] text-[#E9FF91] text-sm font-extrabold hover:bg-[#1e3a66] cursor-pointer shadow-sm"
        >
          {isWarmup ? "Complete Warm-up & Start Workout" : "Finish Workout"}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Explicit Skip Confirmation Modal */}
      {confirmSkipSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white rounded-[24px] p-6 border border-[#142746]/15 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-[#F2FA91] flex items-center justify-center text-[#142746]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#142746]">
                  Skip {isWarmup ? "Warm-up" : "Mobility / Cool-down"}?
                </h3>
                <p className="text-xs text-[#8993A5]">
                  This will explicitly mark this section as skipped.
                </p>
              </div>
            </div>

            <p className="text-xs font-medium text-[#142746]/80 leading-relaxed">
              Skipped sections are recorded separately in your workout history and do not count as completed. Any logged sets remain safely saved if you revisit this stage later.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmSkipSection(false)}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-[#142746] hover:bg-gray-50 cursor-pointer"
              >
                Keep Working
              </button>
              <button
                type="button"
                onClick={handleConfirmSkipEntireSection}
                className="px-4 py-2.5 rounded-xl bg-[#142746] text-[#F2FA91] text-xs font-extrabold cursor-pointer"
              >
                Yes, Skip {isWarmup ? "Warm-up" : "Mobility"}
              </button>
            </div>
          </div>
        </div>
      )}

      <RoutineManagerModal
        open={routineModalOpen}
        initialType={sectionType}
        onClose={() => setRoutineModalOpen(false)}
        onSelectRoutine={(routine) => {
          if (routine.routineType === sectionType) {
            assignSectionRoutine(sectionType, routine.id);
          }
        }}
      />

      <CustomPrepExerciseModal
        open={customPrepOpen}
        defaultSectionType={sectionType}
        onClose={() => setCustomPrepOpen(false)}
        onCreated={(created) => {
          if (created.sectionType === sectionType) {
            addPrepExerciseToSection(sectionType, created);
          }
        }}
      />
    </div>
  );
}
