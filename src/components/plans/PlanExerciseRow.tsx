import { ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import { Exercise, PlanExerciseItem, SetType } from "@/types";
import { resolveExerciseLoadingType } from "@/lib/config/exerciseConfig";
import { cn } from "@/lib/utils";

interface PlanExerciseRowProps {
  planId: string;
  dayId: string;
  planExercise: PlanExerciseItem;
  index: number;
  totalExercises: number;
  exerciseMeta?: Exercise;
  onMove: (planId: string, dayId: string, planExerciseId: string, direction: "up" | "down") => void;
  onRemove: (planId: string, dayId: string, planExerciseId: string) => void;
  onUpdate: (
    planId: string,
    dayId: string,
    planExerciseId: string,
    updates: Partial<PlanExerciseItem>
  ) => void;
}

export function PlanExerciseRow({
  planId,
  dayId,
  planExercise: pe,
  index,
  totalExercises,
  exerciseMeta,
  onMove,
  onRemove,
  onUpdate,
}: PlanExerciseRowProps) {
  const setType: SetType = pe.setType || "normal";
  const warmupSets = pe.warmupSets ?? 0;
  const dropSets = pe.dropSets ?? 0;
  const supersetGroup = pe.supersetGroup || "";
  const loadingType = resolveExerciseLoadingType(exerciseMeta);
  const isBodyweightOnly = loadingType === "bodyweight";
  const isAssisted = loadingType === "assisted";

  return (
    <div
      className={cn(
        "p-4 rounded-2xl bg-[#FAF9FD] border-[1.5px] border-[#142746] space-y-3",
        supersetGroup && "border-l-[6px] border-l-[#142746]"
      )}
    >
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-xl bg-[#E9FF91] text-[#142746] border-[1.5px] border-[#142746] text-xs flex items-center justify-center font-extrabold shrink-0">
            {index + 1}
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className="font-heading font-extrabold text-sm text-[#142746] truncate">
                {exerciseMeta?.name || "Exercise"}
              </h4>
              {supersetGroup && (
                <span className="px-2 py-0.5 rounded-full bg-[#E9FF91] border border-[#142746] text-[10px] font-extrabold text-[#142746]">
                  Superset {supersetGroup}
                </span>
              )}
              {setType === "warmup" && (
                <span className="px-2 py-0.5 rounded-full bg-[#EBCBF7] border border-[#142746] text-[10px] font-extrabold text-[#142746]">
                  Warmup
                </span>
              )}
              {setType !== "warmup" && warmupSets > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#EBCBF7] border border-[#142746] text-[10px] font-extrabold text-[#142746]">
                  +{warmupSets} Warmup
                </span>
              )}
              {(setType === "drop" || dropSets > 0) && (
                <span className="px-2 py-0.5 rounded-full bg-[#F8C3B5] border border-[#142746] text-[10px] font-extrabold text-[#142746]">
                  Drop Set{dropSets > 1 ? ` ×${dropSets}` : ""}
                </span>
              )}
              {setType === "failure" && (
                <span className="px-2 py-0.5 rounded-full bg-[#F2FA91] border border-[#142746] text-[10px] font-extrabold text-[#142746]">
                  To Failure
                </span>
              )}
            </div>
            <span className="block text-[11px] font-medium capitalize text-[#8993A5]">
              {exerciseMeta?.primaryMuscleGroup?.replace("_", " ")}
              {exerciseMeta?.targetMusclePart ? ` (${exerciseMeta.targetMusclePart})` : ""} •{" "}
              {exerciseMeta?.equipment?.replace("_", " ")}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => onMove(planId, dayId, pe.id, "up")}
            disabled={index === 0}
            aria-label="Move Up"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border-[1.5px] border-[#142746] bg-white hover:bg-[#E9FF91] text-[#142746] disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onMove(planId, dayId, pe.id, "down")}
            disabled={index === totalExercises - 1}
            aria-label="Move Down"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border-[1.5px] border-[#142746] bg-white hover:bg-[#E9FF91] text-[#142746] disabled:opacity-30 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onRemove(planId, dayId, pe.id)}
            aria-label="Remove Exercise"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border-[1.5px] border-[#142746] bg-[#F8C3B5] text-[#142746] ml-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5 pt-2.5 border-t border-[#142746]/10 text-xs">
        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            Target Sets
          </label>
          <input
            type="number"
            min={1}
            max={15}
            value={pe.targetSets}
            onChange={(e) =>
              onUpdate(planId, dayId, pe.id, { targetSets: Number(e.target.value) })
            }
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
              value={pe.minReps}
              onChange={(e) =>
                onUpdate(planId, dayId, pe.id, { minReps: Number(e.target.value) })
              }
              className="w-full px-2 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs text-center focus:outline-none"
            />
            <span className="font-bold text-[#142746]">-</span>
            <input
              type="number"
              min={1}
              max={50}
              value={pe.maxReps}
              onChange={(e) =>
                onUpdate(planId, dayId, pe.id, { maxReps: Number(e.target.value) })
              }
              className="w-full px-2 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs text-center focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            {isBodyweightOnly
              ? "Resistance"
              : isAssisted
              ? "Assistance (kg)"
              : loadingType === "weighted_bodyweight"
              ? "Added Weight (kg)"
              : "Start Weight (kg)"}
          </label>
          {isBodyweightOnly ? (
            <div className="w-full px-2.5 py-1.5 rounded-xl bg-[#BDF7B6]/45 border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs text-center">
              Bodyweight Only
            </div>
          ) : (
            <input
              type="number"
              min={0}
              step={0.5}
              value={pe.defaultWeight}
              onChange={(e) =>
                onUpdate(planId, dayId, pe.id, { defaultWeight: Number(e.target.value) })
              }
              className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs focus:outline-none"
            />
          )}
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            Rest (sec)
          </label>
          <input
            type="number"
            min={15}
            step={15}
            value={pe.restDuration}
            onChange={(e) =>
              onUpdate(planId, dayId, pe.id, { restDuration: Number(e.target.value) })
            }
            className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs focus:outline-none"
          />
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            {isBodyweightOnly
              ? "Progression"
              : isAssisted
              ? "Assist Reduce (-kg)"
              : "Step (+kg)"}
          </label>
          {isBodyweightOnly ? (
            <div className="w-full px-2.5 py-1.5 rounded-xl bg-[#E9FF91]/55 border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs text-center">
              +2 Reps / Set
            </div>
          ) : (
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={pe.progressionIncrement}
              onChange={(e) =>
                onUpdate(planId, dayId, pe.id, {
                  progressionIncrement: Number(e.target.value),
                })
              }
              className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs focus:outline-none"
            />
          )}
        </div>
      </div>

      {/* Set Structure, Techniques & Superset Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-2.5 pt-2 border-t border-[#142746]/10 text-xs">
        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            Set Style
          </label>
          <select
            value={setType}
            onChange={(e) => {
              const nextType = e.target.value as SetType;
              onUpdate(planId, dayId, pe.id, {
                setType: nextType,
                dropSets: nextType === "drop" ? Math.max(1, dropSets) : dropSets,
                warmupSets: nextType === "warmup" ? 0 : warmupSets,
              });
            }}
            className={cn(
              "w-full px-2.5 py-1.5 rounded-xl border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs cursor-pointer focus:outline-none",
              setType === "warmup"
                ? "bg-[#EBCBF7]"
                : setType === "drop"
                ? "bg-[#F8C3B5]"
                : setType === "failure"
                ? "bg-[#F2FA91]"
                : "bg-white"
            )}
          >
            <option value="normal">Standard</option>
            <option value="warmup">Warmup Set</option>
            <option value="drop">Drop Set</option>
            <option value="failure">To Failure</option>
          </select>
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            Warmup Sets
          </label>
          <input
            type="number"
            min={0}
            max={5}
            disabled={setType === "warmup"}
            value={setType === "warmup" ? 0 : warmupSets}
            onChange={(e) =>
              onUpdate(planId, dayId, pe.id, {
                warmupSets: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
              })
            }
            className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs disabled:opacity-40 focus:outline-none"
          />
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            Drop Sets
          </label>
          <input
            type="number"
            min={0}
            max={5}
            disabled={setType === "warmup"}
            value={setType === "warmup" ? 0 : dropSets}
            onChange={(e) =>
              onUpdate(planId, dayId, pe.id, {
                dropSets: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
              })
            }
            className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs disabled:opacity-40 focus:outline-none"
          />
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            Superset
          </label>
          <select
            value={supersetGroup}
            onChange={(e) =>
              onUpdate(planId, dayId, pe.id, {
                supersetGroup: e.target.value || null,
              })
            }
            className={cn(
              "w-full px-2.5 py-1.5 rounded-xl border-[1.5px] border-[#142746] text-[#142746] font-bold text-xs cursor-pointer focus:outline-none",
              supersetGroup ? "bg-[#E9FF91]" : "bg-white"
            )}
          >
            <option value="">None</option>
            <option value="A">Superset A</option>
            <option value="B">Superset B</option>
            <option value="C">Superset C</option>
            <option value="D">Superset D</option>
          </select>
        </div>

        <div className="col-span-2">
          <label className="text-[10px] font-bold uppercase text-[#8993A5] block mb-1">
            Notes / Cues
          </label>
          <input
            type="text"
            value={pe.notes || ""}
            onChange={(e) => onUpdate(planId, dayId, pe.id, { notes: e.target.value })}
            placeholder="Tempo, drop % or superset cue..."
            className="w-full px-2.5 py-1.5 rounded-xl bg-white border-[1.5px] border-[#142746]/60 focus:border-[#142746] text-[#142746] font-medium text-xs placeholder:text-[#8993A5] focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
