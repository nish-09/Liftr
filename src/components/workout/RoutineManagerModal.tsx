"use client";

import React, { useMemo, useState } from "react";
import {
  X,
  Plus,
  Copy,
  Trash2,
  Star,
  ArrowUp,
  ArrowDown,
  Edit2,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useRoutineStore } from "@/stores/useRoutineStore";
import { CustomPrepExerciseModal } from "@/components/workout/CustomPrepExerciseModal";
import type {
  BodyRegion,
  PrepExerciseItem,
  RoutineType,
  WorkoutRoutine,
  WorkoutRoutineExercise,
} from "@/types/workoutLifecycle";

interface RoutineManagerModalProps {
  open: boolean;
  initialType?: RoutineType;
  onClose: () => void;
  onSelectRoutine?: (routine: WorkoutRoutine) => void;
}

export function RoutineManagerModal({
  open,
  initialType = "warmup",
  onClose,
  onSelectRoutine,
}: RoutineManagerModalProps) {
  const {
    routines,
    prepExercises,
    defaultWarmupRoutineId,
    defaultMobilityRoutineId,
    createRoutine,
    updateRoutine,
    duplicateRoutine,
    deleteRoutine,
    setDefaultRoutine,
  } = useRoutineStore();

  const [activeTab, setActiveTab] = useState<RoutineType>(initialType);
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [bodyRegion, setBodyRegion] = useState<BodyRegion>("full_body");
  const [estimatedMinutes, setEstimatedMinutes] = useState(7);
  const [draftExercises, setDraftExercises] = useState<WorkoutRoutineExercise[]>([]);

  const filteredRoutines = useMemo(
    () => routines.filter((r) => r.routineType === activeTab),
    [routines, activeTab]
  );

  const availablePrepExercises = useMemo(
    () => prepExercises.filter((p) => p.sectionType === activeTab),
    [prepExercises, activeTab]
  );

  if (!open) return null;

  const activeDefaultId =
    activeTab === "warmup" ? defaultWarmupRoutineId : defaultMobilityRoutineId;

  const resetBuilder = () => {
    setEditingRoutineId(null);
    setIsCreating(false);
    setName("");
    setDescription("");
    setBodyRegion("full_body");
    setEstimatedMinutes(7);
    setDraftExercises([]);
  };

  const startCreate = () => {
    resetBuilder();
    setIsCreating(true);
    setName(activeTab === "warmup" ? "Custom Warm-up" : "Custom Mobility");
  };

  const startEdit = (routine: WorkoutRoutine) => {
    if (routine.isSystem) {
      const copy = duplicateRoutine(routine.id);
      if (copy) {
        setEditingRoutineId(copy.id);
        setIsCreating(true);
        setName(copy.name);
        setDescription(copy.description || "");
        setBodyRegion(copy.bodyRegion);
        setEstimatedMinutes(copy.estimatedDurationMinutes);
        setDraftExercises(copy.exercises);
      }
      return;
    }
    setEditingRoutineId(routine.id);
    setIsCreating(true);
    setName(routine.name);
    setDescription(routine.description || "");
    setBodyRegion(routine.bodyRegion);
    setEstimatedMinutes(routine.estimatedDurationMinutes);
    setDraftExercises(routine.exercises);
  };

  const handleAddPrepToDraft = (prep: PrepExerciseItem) => {
    const newItem: WorkoutRoutineExercise = {
      id: crypto.randomUUID(),
      routineId: editingRoutineId || "draft",
      prepExerciseId: prep.id,
      exerciseName: prep.name,
      sectionType: prep.sectionType,
      warmupCategory: prep.warmupCategory ?? null,
      bodyRegion: prep.bodyRegion,
      trackingType: prep.trackingType,
      loadingType: prep.loadingType,
      orderIndex: draftExercises.length,
      targetSets: prep.defaultSets || 1,
      targetReps: prep.defaultReps ?? null,
      targetDurationSeconds: prep.defaultDurationSeconds ?? null,
      targetWeight: null,
      isUnilateral: prep.isUnilateral,
      notes: prep.notes ?? null,
    };
    setDraftExercises((prev) => [...prev, newItem]);
  };

  const handleSaveRoutine = () => {
    const trimmed = name.trim();
    if (!trimmed || draftExercises.length === 0) return;

    if (editingRoutineId) {
      updateRoutine(editingRoutineId, {
        name: trimmed,
        description: description.trim() || null,
        bodyRegion,
        estimatedDurationMinutes: Math.max(1, estimatedMinutes || 5),
        exercises: draftExercises,
      });
    } else {
      createRoutine({
        name: trimmed,
        routineType: activeTab,
        description: description.trim() || null,
        bodyRegion,
        estimatedDurationMinutes: Math.max(1, estimatedMinutes || 5),
        isDefault: false,
        exercises: draftExercises,
      });
    }
    resetBuilder();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
        <div className="w-full max-w-3xl bg-white rounded-[24px] border border-[#142746]/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-[#F8FAFC]">
            <div>
              <h2 className="text-lg font-extrabold text-[#142746]">
                Warm-up &amp; Mobility Routines
              </h2>
              <p className="text-xs text-[#8993A5]">
                Create, duplicate, customize, or set your default Warm-up &amp; Cool-down routines.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-[#142746] hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("warmup");
                  resetBuilder();
                }}
                className={cn(
                  "px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer",
                  activeTab === "warmup"
                    ? "bg-[#142746] text-[#E9FF91]"
                    : "bg-[#F4F6FA] text-[#8993A5] hover:text-[#142746]"
                )}
              >
                Warm-up Routines
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("mobility");
                  resetBuilder();
                }}
                className={cn(
                  "px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer",
                  activeTab === "mobility"
                    ? "bg-[#142746] text-[#BDF7B6]"
                    : "bg-[#F4F6FA] text-[#8993A5] hover:text-[#142746]"
                )}
              >
                Mobility / Cool-down
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCustomModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EBCBF7]/55 text-[#142746] text-xs font-bold hover:bg-[#EBCBF7] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Custom Exercises
              </button>
              {!isCreating && (
                <button
                  type="button"
                  onClick={startCreate}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#142746] text-[#E9FF91] text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Routine
                </button>
              )}
            </div>
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            {isCreating ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                      Routine Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-bold text-[#142746]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                      Est. Minutes
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={estimatedMinutes}
                      onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-bold text-[#142746]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                      Description
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Focus area or training context..."
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-[#142746]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                      Body Region
                    </label>
                    <select
                      value={bodyRegion}
                      onChange={(e) => setBodyRegion(e.target.value as BodyRegion)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-[#142746] bg-white"
                    >
                      <option value="full_body">Full Body</option>
                      <option value="upper_body">Upper Body</option>
                      <option value="lower_body">Lower Body</option>
                      <option value="shoulders">Shoulders</option>
                      <option value="hips">Hips</option>
                      <option value="core">Core</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-[#8993A5]">
                    Routine Exercises ({draftExercises.length})
                  </div>
                  {draftExercises.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#F8FAFC] border border-dashed border-gray-200 text-xs text-[#8993A5] text-center">
                      Select exercises below to build this routine.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {draftExercises.map((ex, idx) => (
                        <div
                          key={ex.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-gray-100"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-[#142746] truncate">
                              {idx + 1}. {ex.exerciseName}
                            </div>
                            <div className="text-[11px] text-[#8993A5]">
                              {ex.trackingType === "duration"
                                ? `${ex.targetDurationSeconds || 30}s hold${ex.isUnilateral ? " / side" : ""}`
                                : `${ex.targetSets} x ${ex.targetReps || 10} reps${ex.isUnilateral ? " / side" : ""}`}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {ex.trackingType === "duration" ? (
                              <input
                                type="number"
                                min={5}
                                value={ex.targetDurationSeconds || 30}
                                onChange={(e) => {
                                  const v = Number(e.target.value) || 30;
                                  setDraftExercises((prev) =>
                                    prev.map((item) =>
                                      item.id === ex.id
                                        ? { ...item, targetDurationSeconds: v }
                                        : item
                                    )
                                  );
                                }}
                                className="w-16 px-2 py-1 rounded-lg border border-gray-200 text-xs font-bold text-[#142746] bg-white"
                                title="Seconds"
                              />
                            ) : (
                              <>
                                <input
                                  type="number"
                                  min={1}
                                  value={ex.targetSets}
                                  onChange={(e) => {
                                    const v = Number(e.target.value) || 1;
                                    setDraftExercises((prev) =>
                                      prev.map((item) =>
                                        item.id === ex.id ? { ...item, targetSets: v } : item
                                      )
                                    );
                                  }}
                                  className="w-12 px-2 py-1 rounded-lg border border-gray-200 text-xs font-bold text-[#142746] bg-white"
                                  title="Sets"
                                />
                                <span className="text-xs text-[#8993A5]">×</span>
                                <input
                                  type="number"
                                  min={1}
                                  value={ex.targetReps || 10}
                                  onChange={(e) => {
                                    const v = Number(e.target.value) || 10;
                                    setDraftExercises((prev) =>
                                      prev.map((item) =>
                                        item.id === ex.id ? { ...item, targetReps: v } : item
                                      )
                                    );
                                  }}
                                  className="w-14 px-2 py-1 rounded-lg border border-gray-200 text-xs font-bold text-[#142746] bg-white"
                                  title="Reps"
                                />
                              </>
                            )}
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                if (idx === 0) return;
                                setDraftExercises((prev) => {
                                  const next = [...prev];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  return next;
                                });
                              }}
                              className="p-1.5 rounded-lg bg-white border border-gray-200 disabled:opacity-40"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draftExercises.length - 1}
                              onClick={() => {
                                if (idx >= draftExercises.length - 1) return;
                                setDraftExercises((prev) => {
                                  const next = [...prev];
                                  [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                  return next;
                                });
                              }}
                              className="p-1.5 rounded-lg bg-white border border-gray-200 disabled:opacity-40"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftExercises((prev) =>
                                  prev.filter((item) => item.id !== ex.id)
                                )
                              }
                              className="p-1.5 rounded-lg bg-white border border-gray-200 text-red-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-[#8993A5]">
                    Add Exercises from Library
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {availablePrepExercises.map((prep) => (
                      <button
                        key={prep.id}
                        type="button"
                        onClick={() => handleAddPrepToDraft(prep)}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-gray-200 hover:border-[#142746] text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#142746] truncate">
                            {prep.name}
                          </div>
                          <div className="text-[10px] text-[#8993A5] capitalize">
                            {prep.bodyRegion.replace("_", " ")} &bull;{" "}
                            {prep.trackingType === "duration"
                              ? `${prep.defaultDurationSeconds || 30}s`
                              : `${prep.defaultSets}×${prep.defaultReps || 10}`}
                          </div>
                        </div>
                        <Plus className="h-3.5 w-3.5 text-[#142746] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={resetBuilder}
                    className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-[#8993A5]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!name.trim() || draftExercises.length === 0}
                    onClick={handleSaveRoutine}
                    className="px-5 py-2.5 rounded-xl bg-[#142746] text-[#E9FF91] text-xs font-extrabold disabled:opacity-40 cursor-pointer"
                  >
                    Save Routine
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRoutines.map((routine) => {
                  const isGlobalDefault = activeDefaultId === routine.id;
                  return (
                    <div
                      key={routine.id}
                      className={cn(
                        "p-4 rounded-2xl border transition-all",
                        isGlobalDefault
                          ? "bg-[#E9FF91]/25 border-[#142746]"
                          : "bg-[#F8FAFC] border-gray-100"
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-extrabold text-[#142746]">
                              {routine.name}
                            </h3>
                            {routine.isSystem && (
                              <span className="px-2 py-0.5 rounded-full bg-white text-[#8993A5] border border-gray-200 text-[10px] font-black uppercase">
                                System
                              </span>
                            )}
                            {isGlobalDefault && (
                              <span className="px-2 py-0.5 rounded-full bg-[#142746] text-[#E9FF91] text-[10px] font-black uppercase">
                                Default
                              </span>
                            )}
                          </div>
                          {routine.description && (
                            <p className="text-xs text-[#8993A5] mt-1">{routine.description}</p>
                          )}
                          <div className="text-[11px] font-bold text-[#142746]/75 mt-1.5">
                            {routine.exercises.length} exercises &bull; ~
                            {routine.estimatedDurationMinutes} min &bull;{" "}
                            {routine.bodyRegion.replace("_", " ")}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {onSelectRoutine && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectRoutine(routine);
                                onClose();
                              }}
                              className="px-3 py-1.5 rounded-xl bg-[#142746] text-[#E9FF91] text-xs font-extrabold cursor-pointer"
                            >
                              Use Routine
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDefaultRoutine(routine.routineType, routine.id)}
                            className={cn(
                              "flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer",
                              isGlobalDefault
                                ? "bg-[#142746] text-[#E9FF91] border-[#142746]"
                                : "bg-white text-[#142746] border-gray-200 hover:bg-gray-50"
                            )}
                            title="Set as default routine"
                          >
                            <Star className="h-3.5 w-3.5" />
                            {isGlobalDefault ? "Default" : "Set Default"}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(routine)}
                            className="p-2 rounded-xl bg-white border border-gray-200 text-[#142746] hover:bg-gray-50 cursor-pointer"
                            title={routine.isSystem ? "Clone & Customize" : "Edit Routine"}
                          >
                            {routine.isSystem ? (
                              <Copy className="h-3.5 w-3.5" />
                            ) : (
                              <Edit2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {!routine.isSystem && (
                            <button
                              type="button"
                              onClick={() => deleteRoutine(routine.id)}
                              className="p-2 rounded-xl bg-white border border-gray-200 text-red-500 hover:bg-red-50 cursor-pointer"
                              title="Delete Routine"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <CustomPrepExerciseModal
        open={customModalOpen}
        defaultSectionType={activeTab}
        onClose={() => setCustomModalOpen(false)}
      />
    </>
  );
}
