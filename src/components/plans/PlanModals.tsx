import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { X, Search, Dumbbell, Flame, Layers, Zap, Sparkles } from "lucide-react";
import { Exercise, MuscleGroup, SetType } from "@/types";
import { PastelCard } from "@/components/ui/DesignSystem";
import { cn } from "@/lib/utils";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { resolveExerciseConfig } from "@/lib/config/exerciseConfig";

export interface PlanExerciseAddOptions {
  setType: SetType;
  warmupSets: number;
  dropSets: number;
  supersetGroup: string | null;
  targetSets: number;
  minReps: number;
  maxReps: number;
  restDuration: number;
  notes: string;
}

const SUPERSET_GROUPS = ["A", "B", "C", "D"] as const;

const PLAN_MUSCLE_GROUPS: { label: string; value: MuscleGroup | "all" }[] = [
  { label: "All Muscles", value: "all" },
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
];

interface NewPlanModalProps {
  isOpen: boolean;
  name: string;
  phase: string;
  description: string;
  phases: string[];
  onNameChange: (val: string) => void;
  onPhaseChange: (val: string) => void;
  onDescriptionChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function NewPlanModal({
  isOpen,
  name,
  phase,
  description,
  phases,
  onNameChange,
  onPhaseChange,
  onDescriptionChange,
  onClose,
  onSubmit,
}: NewPlanModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center p-4 bg-[#142746]/50 backdrop-blur-sm overflow-y-auto w-full h-full min-h-[100dvh]">
      <PastelCard tone="white" className="p-5 sm:p-6 w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto my-auto shadow-neo-xl">
        <div className="flex items-center justify-between mb-4 border-b border-[#142746]/15 pb-3">
          <h3 className="font-heading font-extrabold text-xl text-[#142746]">
            Create New Workout Plan
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl border-[1.5px] border-[#142746] bg-[#FAF9FD] hover:bg-[#EBCBF7] text-[#142746] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#142746] mb-1.5">Plan Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="e.g., 4-Day Upper / Lower Wave"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-sm focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#142746] mb-1.5">
              Training Phase
            </label>
            <select
              value={phase}
              onChange={(e) => onPhaseChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-xs font-bold cursor-pointer focus:outline-none"
            >
              {phases.map((ph) => (
                <option key={ph} value={ph}>
                  {ph}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#142746] mb-1.5">
              Description / Goals
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="Focus on compound strength and deload every 6th week..."
              className="w-full px-3.5 py-2 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-sm resize-none focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#142746]/15">
            <button
              type="button"
              onClick={onClose}
              className="neo-btn px-4 py-2 rounded-xl bg-white text-[#142746] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="neo-btn px-5 py-2 rounded-xl bg-[#142746] text-white text-xs font-bold cursor-pointer"
            >
              Create Plan
            </button>
          </div>
        </form>
      </PastelCard>
    </div>
  );
}

interface AddPlanExerciseModalProps {
  isOpen: boolean;
  exercises: Exercise[];
  selectedExerciseId: string;
  existingDayExercises?: { exerciseName: string; supersetGroup?: string | null }[];
  onSelectExercise: (id: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent, options: PlanExerciseAddOptions) => void;
}

export function AddPlanExerciseModal({
  isOpen,
  exercises,
  selectedExerciseId,
  existingDayExercises = [],
  onSelectExercise,
  onClose,
  onSubmit,
}: AddPlanExerciseModalProps) {
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroup | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [setType, setSetType] = useState<SetType>("normal");
  const [warmupSets, setWarmupSets] = useState<number>(0);
  const [dropSets, setDropSets] = useState<number>(0);
  const [supersetGroup, setSupersetGroup] = useState<string | null>(null);
  const [targetSets, setTargetSets] = useState<number>(3);
  const [minReps, setMinReps] = useState<number>(8);
  const [maxReps, setMaxReps] = useState<number>(12);
  const [restDuration, setRestDuration] = useState<number>(90);
  const [notes, setNotes] = useState<string>("");

  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      const matchesMuscle =
        selectedMuscle === "all" || ex.primaryMuscleGroup === selectedMuscle;
      const matchesSearch =
        !searchQuery.trim() ||
        ex.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (ex.targetMusclePart &&
          ex.targetMusclePart.toLowerCase().includes(searchQuery.toLowerCase())) ||
        ex.equipment.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesMuscle && matchesSearch;
    });
  }, [exercises, selectedMuscle, searchQuery]);

  // When filtered exercises change, ensure selected exercise is valid
  useEffect(() => {
    if (filteredExercises.length > 0) {
      const isCurrentlySelectedInList = filteredExercises.some(
        (ex) => ex.id === selectedExerciseId
      );
      if (!isCurrentlySelectedInList && filteredExercises[0]) {
        onSelectExercise(filteredExercises[0].id);
      }
    }
  }, [filteredExercises, selectedExerciseId, onSelectExercise]);

  const preferences = usePreferencesStore((s) => s.preferences);

  const selectedExercise = useMemo(() => {
    return exercises.find((ex) => ex.id === selectedExerciseId);
  }, [exercises, selectedExerciseId]);

  useEffect(() => {
    if (selectedExercise) {
      const resolved = resolveExerciseConfig({
        exercise: selectedExercise,
        preferences,
      });
      setRestDuration(resolved.restDuration);
      setMinReps(resolved.minReps);
      setMaxReps(resolved.maxReps);
    }
  }, [selectedExercise, preferences]);

  function handleFormSubmit(e: React.FormEvent) {
    onSubmit(e, {
      setType,
      warmupSets: setType === "warmup" ? 0 : warmupSets,
      dropSets: setType === "warmup" ? 0 : dropSets,
      supersetGroup,
      targetSets: Math.max(1, targetSets || 1),
      minReps: Math.max(1, minReps || 1),
      maxReps: Math.max(minReps || 1, maxReps || 1),
      restDuration: Math.max(15, restDuration || 90),
      notes: notes.trim(),
    });
    // Reset per-addition modifiers while keeping muscle filter handy
    setSetType("normal");
    setWarmupSets(0);
    setDropSets(0);
    setSupersetGroup(null);
    setTargetSets(3);
    setMinReps(8);
    setMaxReps(12);
    setNotes("");
  }

  const supersetPairings = useMemo(() => {
    const map: Record<string, string[]> = {};
    existingDayExercises.forEach((item) => {
      if (item.supersetGroup) {
        if (!map[item.supersetGroup]) map[item.supersetGroup] = [];
        map[item.supersetGroup].push(item.exerciseName);
      }
    });
    return map;
  }, [existingDayExercises]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center p-4 bg-[#142746]/50 backdrop-blur-sm overflow-y-auto w-full h-full min-h-[100dvh]">
      <PastelCard tone="white" className="p-5 sm:p-6 w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto my-auto shadow-neo-xl space-y-4">
        <div className="flex items-center justify-between border-b border-[#142746]/15 pb-3">
          <div>
            <h3 className="font-heading font-extrabold text-xl text-[#142746]">
              Select Movement to Add
            </h3>
            <p className="text-xs text-[#8993A5] mt-0.5">
              Filter by muscle group and configure set types, warmups, drops, or supersets.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl border-[1.5px] border-[#142746] bg-[#FAF9FD] hover:bg-[#EBCBF7] text-[#142746] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {exercises.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746] text-center space-y-2">
            <p className="text-xs text-[#8993A5]">
              No exercises found in your library. Add exercises in the Exercise Library first.
            </p>
            <Link
              href="/exercises"
              className="neo-btn inline-block px-3 py-1.5 rounded-lg bg-[#E9FF91] text-[#142746] text-xs font-bold"
            >
              Go to Exercise Library →
            </Link>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="space-y-4">
            {/* Filter by Muscle Group */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-[#142746]">
                  Filter by Muscle Group
                </label>
                <span className="text-[11px] text-[#8993A5] font-semibold">
                  {filteredExercises.length} movement{filteredExercises.length !== 1 ? "s" : ""}
                </span>
              </div>

              {/* Muscle Group Quick Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-thin">
                {PLAN_MUSCLE_GROUPS.map((mg) => {
                  const isSelected = selectedMuscle === mg.value;
                  const count =
                    mg.value === "all"
                      ? exercises.length
                      : exercises.filter((e) => e.primaryMuscleGroup === mg.value).length;

                  return (
                    <button
                      key={mg.value}
                      type="button"
                      onClick={() => setSelectedMuscle(mg.value)}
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

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8993A5] absolute left-3.5 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, target head, or equipment..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746]/30 text-xs text-[#142746] placeholder:text-[#8993A5] focus:outline-none focus:border-[#142746]"
              />
            </div>

            {/* Exercise Select Dropdown */}
            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1.5">
                Choose Movement *
              </label>
              {filteredExercises.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-[#FAF9FD] border-[1.5px] border-[#142746]/20 text-center space-y-1">
                  <p className="text-xs text-[#8993A5]">No movements found for this filter.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMuscle("all");
                      setSearchQuery("");
                    }}
                    className="text-xs text-[#142746] font-bold underline cursor-pointer"
                  >
                    Reset Filter to All
                  </button>
                </div>
              ) : (
                <select
                  value={selectedExerciseId}
                  onChange={(e) => onSelectExercise(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-xs font-bold cursor-pointer focus:outline-none"
                >
                  {filteredExercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} — {ex.primaryMuscleGroup.replace("_", " ")}
                      {ex.targetMusclePart ? ` (${ex.targetMusclePart})` : ""} • {ex.equipment}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Selected Movement Preview Card */}
            {selectedExercise && (
              <div className="p-3 rounded-xl bg-[#FAF9FD] border border-[#142746]/20 flex items-center justify-between text-xs text-[#142746]">
                <div className="flex items-center gap-2 min-w-0">
                  <Dumbbell className="w-4 h-4 text-[#142746] shrink-0" />
                  <span className="font-bold truncate">{selectedExercise.name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedExercise.targetMusclePart && (
                    <span className="px-2 py-0.5 rounded-md bg-[#BDF7B6]/50 border border-[#142746]/30 text-[10px] font-bold">
                      {selectedExercise.targetMusclePart}
                    </span>
                  )}
                  <span className="text-[10px] uppercase font-semibold text-[#8993A5]">
                    {selectedExercise.equipment}
                  </span>
                </div>
              </div>
            )}

            {/* Set Style & Training Techniques */}
            <div className="p-3.5 rounded-2xl bg-[#FAF9FD] border-[1.5px] border-[#142746]/25 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1.5">
                  Set Style / Technique
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { value: "normal", label: "Standard", activeClass: "bg-[#E9FF91]", icon: Dumbbell },
                      { value: "warmup", label: "Warmup Set", activeClass: "bg-[#EBCBF7]", icon: Sparkles },
                      { value: "drop", label: "Drop Set", activeClass: "bg-[#F8C3B5]", icon: Zap },
                      { value: "failure", label: "To Failure", activeClass: "bg-[#F2FA91]", icon: Flame },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = setType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSetType(opt.value);
                          if (opt.value === "drop" && dropSets === 0) {
                            setDropSets(1);
                          }
                          if (opt.value === "warmup") {
                            setWarmupSets(0);
                            setDropSets(0);
                          }
                        }}
                        className={cn(
                          "px-2.5 py-2 rounded-xl border-[1.5px] text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                          active
                            ? `${opt.activeClass} border-[#142746] text-[#142746] shadow-neo-xs`
                            : "bg-white border-[#142746]/20 text-[#142746]/75 hover:border-[#142746]"
                        )}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Prep Warmup & Drop Sets */}
              {setType !== "warmup" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#142746] mb-1">
                      Warmup Prep Sets
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[0, 1, 2, 3].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setWarmupSets(cnt)}
                          className={cn(
                            "flex-1 py-1.5 rounded-lg border-[1.5px] text-xs font-bold cursor-pointer transition-all",
                            warmupSets === cnt
                              ? "bg-[#EBCBF7] border-[#142746] text-[#142746]"
                              : "bg-white border-[#142746]/20 text-[#142746]/70 hover:border-[#142746]"
                          )}
                        >
                          {cnt === 0 ? "None" : `+${cnt} W`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#142746] mb-1">
                      Drop Sets (at end)
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[0, 1, 2, 3].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => {
                            setDropSets(cnt);
                            if (cnt > 0 && setType === "normal") {
                              setSetType("drop");
                            } else if (cnt === 0 && setType === "drop") {
                              setSetType("normal");
                            }
                          }}
                          className={cn(
                            "flex-1 py-1.5 rounded-lg border-[1.5px] text-xs font-bold cursor-pointer transition-all",
                            dropSets === cnt
                              ? "bg-[#F8C3B5] border-[#142746] text-[#142746]"
                              : "bg-white border-[#142746]/20 text-[#142746]/70 hover:border-[#142746]"
                          )}
                        >
                          {cnt === 0 ? "None" : `+${cnt} D`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Superset Pairing */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-[#142746] flex items-center gap-1">
                    <Layers className="w-3 h-3" />
                    Superset Group
                  </label>
                  {supersetGroup && supersetPairings[supersetGroup]?.length ? (
                    <span className="text-[10px] font-semibold text-[#142746]/75 truncate max-w-[220px]">
                      Paired with {supersetPairings[supersetGroup].join(", ")}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSupersetGroup(null)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg border-[1.5px] text-xs font-bold cursor-pointer transition-all",
                      supersetGroup === null
                        ? "bg-[#142746] text-white border-[#142746]"
                        : "bg-white border-[#142746]/20 text-[#142746]/70 hover:border-[#142746]"
                    )}
                  >
                    No Superset
                  </button>
                  {SUPERSET_GROUPS.map((grp) => {
                    const pairedCount = supersetPairings[grp]?.length || 0;
                    return (
                      <button
                        key={grp}
                        type="button"
                        onClick={() => setSupersetGroup(grp)}
                        className={cn(
                          "px-2.5 py-1 rounded-lg border-[1.5px] text-xs font-bold cursor-pointer transition-all",
                          supersetGroup === grp
                            ? "bg-[#E9FF91] text-[#142746] border-[#142746]"
                            : "bg-white border-[#142746]/20 text-[#142746]/75 hover:border-[#142746]"
                        )}
                      >
                        Superset {grp}
                        {pairedCount > 0 ? ` (${pairedCount})` : ""}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sets, Reps & Rest */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
                    {setType === "warmup" ? "Warmup Sets" : "Working Sets"}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={targetSets}
                    onChange={(e) => setTargetSets(Number(e.target.value) || 1)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
                    Rep Range
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={minReps}
                      onChange={(e) => setMinReps(Number(e.target.value) || 1)}
                      className="w-full px-1.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs text-center focus:outline-none"
                    />
                    <span className="font-bold text-[#142746]">-</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={maxReps}
                      onChange={(e) => setMaxReps(Number(e.target.value) || 1)}
                      className="w-full px-1.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs text-center focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
                    Rest (sec)
                  </label>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    value={restDuration}
                    onChange={(e) => setRestDuration(Number(e.target.value) || 60)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs focus:outline-none"
                  />
                </div>
              </div>

              {/* Optional Cue / Notes */}
              <div>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional set notes (e.g., drop 25% weight, 3s eccentric)..."
                  className="w-full px-3 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746]/25 text-xs text-[#142746] placeholder:text-[#8993A5] focus:outline-none focus:border-[#142746]"
                />
              </div>
            </div>

            {/* Live Prescription Summary */}
            <div className="px-3 py-2 rounded-xl bg-[#BDF7B6]/45 border border-[#142746]/30 text-[11px] font-bold text-[#142746] flex flex-wrap items-center gap-1.5">
              <span>Prescription:</span>
              {setType === "warmup" ? (
                <span>{targetSets} Warmup set{targetSets !== 1 ? "s" : ""}</span>
              ) : (
                <>
                  {warmupSets > 0 && <span>{warmupSets} Warmup +</span>}
                  <span>
                    {targetSets} {setType === "failure" ? "Failure" : "Working"} set
                    {targetSets !== 1 ? "s" : ""}
                  </span>
                  {dropSets > 0 && (
                    <span>+ {dropSets} Drop set{dropSets !== 1 ? "s" : ""}</span>
                  )}
                </>
              )}
              <span>• {minReps}-{maxReps} reps</span>
              <span>• {restDuration}s rest</span>
              {supersetGroup && <span>• Superset {supersetGroup}</span>}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#142746]/15">
              <button
                type="button"
                onClick={onClose}
                className="neo-btn px-4 py-2 rounded-xl bg-white text-[#142746] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={filteredExercises.length === 0}
                className="neo-btn px-5 py-2 rounded-xl bg-[#142746] text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
              >
                Add Movement
              </button>
            </div>
          </form>
        )}
      </PastelCard>
    </div>
  );
}
