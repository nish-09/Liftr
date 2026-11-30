"use client";

import React, { useState } from "react";
import { X, Plus, Trash2, Edit2, Check } from "lucide-react";
import { useRoutineStore } from "@/stores/useRoutineStore";
import type {
  BodyRegion,
  PrepExerciseItem,
  PrepTrackingType,
  RoutineType,
  WarmupCategory,
} from "@/types/workoutLifecycle";

interface CustomPrepExerciseModalProps {
  open: boolean;
  defaultSectionType?: RoutineType;
  onClose: () => void;
  onCreated?: (item: PrepExerciseItem) => void;
}

const BODY_REGION_OPTIONS: Array<{ value: BodyRegion; label: string }> = [
  { value: "full_body", label: "Full Body" },
  { value: "upper_body", label: "Upper Body" },
  { value: "lower_body", label: "Lower Body" },
  { value: "shoulders", label: "Shoulders" },
  { value: "thoracic", label: "Thoracic / Spine" },
  { value: "hips", label: "Hips" },
  { value: "ankles", label: "Ankles" },
  { value: "core", label: "Core" },
];

export function CustomPrepExerciseModal({
  open,
  defaultSectionType = "warmup",
  onClose,
  onCreated,
}: CustomPrepExerciseModalProps) {
  const {
    prepExercises,
    addCustomPrepExercise,
    updateCustomPrepExercise,
    deleteCustomPrepExercise,
  } = useRoutineStore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [sectionType, setSectionType] = useState<RoutineType>(defaultSectionType);
  const [warmupCategory, setWarmupCategory] = useState<WarmupCategory>("dynamic_mobility");
  const [bodyRegion, setBodyRegion] = useState<BodyRegion>("full_body");
  const [trackingType, setTrackingType] = useState<PrepTrackingType>("reps");
  const [isUnilateral, setIsUnilateral] = useState(false);
  const [defaultSets, setDefaultSets] = useState(2);
  const [defaultReps, setDefaultReps] = useState(12);
  const [defaultDurationSeconds, setDefaultDurationSeconds] = useState(45);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const customExercises = prepExercises.filter((e) => !e.isSystem);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setSectionType(defaultSectionType);
    setWarmupCategory("dynamic_mobility");
    setBodyRegion("full_body");
    setTrackingType("reps");
    setIsUnilateral(false);
    setDefaultSets(2);
    setDefaultReps(12);
    setDefaultDurationSeconds(45);
    setNotes("");
    setError(null);
  };

  const handleLoadEdit = (ex: PrepExerciseItem) => {
    setEditingId(ex.id);
    setName(ex.name);
    setSectionType(ex.sectionType);
    setWarmupCategory(ex.warmupCategory || "dynamic_mobility");
    setBodyRegion(ex.bodyRegion);
    setTrackingType(ex.trackingType);
    setIsUnilateral(ex.isUnilateral);
    setDefaultSets(ex.defaultSets || 1);
    setDefaultReps(ex.defaultReps || 10);
    setDefaultDurationSeconds(ex.defaultDurationSeconds || 30);
    setNotes(ex.notes || "");
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Exercise name is required.");
      return;
    }

    const loadingType = trackingType === "weighted_reps" ? "weighted" : "bodyweight";
    const payload = {
      name: trimmed,
      sectionType,
      warmupCategory: sectionType === "warmup" ? warmupCategory : null,
      bodyRegion,
      trackingType,
      loadingType: loadingType as PrepExerciseItem["loadingType"],
      defaultSets: Math.max(1, Number(defaultSets) || 1),
      defaultReps:
        trackingType === "duration" ? null : Math.max(1, Number(defaultReps) || 10),
      defaultDurationSeconds:
        trackingType === "duration"
          ? Math.max(5, Number(defaultDurationSeconds) || 30)
          : null,
      isUnilateral,
      notes: notes.trim() || null,
    };

    if (editingId) {
      updateCustomPrepExercise(editingId, payload);
      resetForm();
      return;
    }

    const created = addCustomPrepExercise(payload);
    resetForm();
    onCreated?.(created);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl bg-white rounded-[24px] border border-[#142746]/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-[#F8FAFC]">
          <div>
            <h2 className="text-lg font-extrabold text-[#142746]">
              {editingId ? "Edit Custom Prep Exercise" : "Custom Warm-up & Mobility Exercise"}
            </h2>
            <p className="text-xs text-[#8993A5]">
              Create personal bodyweight, weighted, or duration-based prep drills.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            className="h-9 w-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-[#142746] hover:bg-gray-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                  Exercise Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Banded Face Pulls or 90-90 Hip Switch"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746] focus:outline-none focus:border-[#142746]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                  Section Type
                </label>
                <select
                  value={sectionType}
                  onChange={(e) => setSectionType(e.target.value as RoutineType)}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746] bg-white"
                >
                  <option value="warmup">Warm-up</option>
                  <option value="mobility">Mobility / Cool-down</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                  Body Region
                </label>
                <select
                  value={bodyRegion}
                  onChange={(e) => setBodyRegion(e.target.value as BodyRegion)}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746] bg-white"
                >
                  {BODY_REGION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {sectionType === "warmup" && (
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                    Warm-up Category
                  </label>
                  <select
                    value={warmupCategory}
                    onChange={(e) => setWarmupCategory(e.target.value as WarmupCategory)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746] bg-white"
                  >
                    <option value="general_warmup">General Warm-up</option>
                    <option value="dynamic_mobility">Dynamic Mobility</option>
                    <option value="muscle_activation">Muscle Activation</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                  Tracking Method
                </label>
                <select
                  value={trackingType}
                  onChange={(e) => setTrackingType(e.target.value as PrepTrackingType)}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746] bg-white"
                >
                  <option value="reps">Bodyweight Reps</option>
                  <option value="sets_reps">Sets &amp; Reps (Bodyweight)</option>
                  <option value="weighted_reps">Weighted Reps</option>
                  <option value="duration">Duration (Seconds)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                  Default Sets
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={defaultSets}
                  onChange={(e) => setDefaultSets(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746]"
                />
              </div>

              {trackingType === "duration" ? (
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                    Default Duration (Seconds)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={defaultDurationSeconds}
                    onChange={(e) => setDefaultDurationSeconds(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                    Default Reps
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={defaultReps}
                    onChange={(e) => setDefaultReps(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-[#142746]"
                  />
                </div>
              )}
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-gray-100 cursor-pointer">
              <input
                type="checkbox"
                checked={isUnilateral}
                onChange={(e) => setIsUnilateral(e.target.checked)}
                className="h-4 w-4 accent-[#142746]"
              />
              <div>
                <div className="text-xs font-extrabold text-[#142746]">
                  Unilateral (Left &amp; Right Side Tracking)
                </div>
                <div className="text-[11px] text-[#8993A5]">
                  Logs Left and Right holds or reps independently per set.
                </div>
              </div>
            </label>

            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-[#8993A5] mb-1">
                Cues / Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Breathing cue, band tension, or posture tip..."
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-[#142746]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-[#8993A5] hover:bg-gray-50"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="submit"
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#142746] text-[#E9FF91] text-xs font-extrabold hover:bg-[#1e3a66] cursor-pointer"
              >
                {editingId ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {editingId ? "Save Changes" : "Save Custom Exercise"}
              </button>
            </div>
          </form>

          {customExercises.length > 0 && (
            <div className="pt-4 border-t border-gray-100 space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#8993A5]">
                Your Custom Prep Exercises ({customExercises.length})
              </h3>
              <div className="space-y-2">
                {customExercises.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-gray-100"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#142746] truncate">{ex.name}</div>
                      <div className="text-[11px] font-semibold text-[#8993A5] capitalize">
                        {ex.sectionType} &bull; {ex.bodyRegion.replace("_", " ")} &bull;{" "}
                        {ex.trackingType === "duration"
                          ? `${ex.defaultDurationSeconds || 30}s`
                          : `${ex.defaultSets}x${ex.defaultReps || 10}`}
                        {ex.isUnilateral ? " • Left/Right" : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadEdit(ex)}
                        className="p-2 rounded-lg bg-white border border-gray-200 text-[#142746] hover:bg-gray-50"
                        title="Edit custom exercise"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomPrepExercise(ex.id)}
                        className="p-2 rounded-lg bg-white border border-gray-200 text-red-500 hover:bg-red-50"
                        title="Delete custom exercise"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
