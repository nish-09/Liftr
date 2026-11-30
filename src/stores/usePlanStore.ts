import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { getActiveClientUserId } from "@/lib/offline/db";
import { WorkoutPlanItem, PlanDayItem, PlanExerciseItem } from "@/types";
import {
  syncWorkoutPlanToSupabase,
  deleteWorkoutPlanFromSupabase,
  deletePlanDayFromSupabase,
  deletePlanExerciseFromSupabase,
} from "@/lib/sync/supabaseSync";

export type TrainingPhase = "Bulking" | "Recomp" | "Cutting" | "Strength" | "Custom";


interface PlanStore {
  plans: WorkoutPlanItem[];
  createPlan: (name: string, description?: string, phase?: string) => WorkoutPlanItem;
  updatePlan: (id: string, updates: Partial<WorkoutPlanItem>) => void;
  deletePlan: (id: string) => void;
  duplicatePlan: (id: string) => void;
  setActivePlan: (id: string) => void;
  addDayToPlan: (planId: string, dayName: string) => void;
  removeDayFromPlan: (planId: string, dayId: string) => void;
  duplicateDayInPlan: (planId: string, dayId: string) => void;
  updateDayName: (planId: string, dayId: string, name: string) => void;
  updateDayRoutines: (
    planId: string,
    dayId: string,
    routines: { warmupRoutineId?: string | null; mobilityRoutineId?: string | null }
  ) => void;
  addExerciseToDay: (
    planId: string,
    dayId: string,
    exerciseId: string,
    targets?: Partial<PlanExerciseItem>
  ) => void;
  removeExerciseFromDay: (planId: string, dayId: string, planExerciseId: string) => void;
  updatePlanExercise: (
    planId: string,
    dayId: string,
    planExerciseId: string,
    updates: Partial<PlanExerciseItem>
  ) => void;
  moveExerciseOrder: (planId: string, dayId: string, planExerciseId: string, direction: "up" | "down") => void;
}

export const usePlanStore = create<PlanStore>()(
  persist(
    (set, get) => ({
      plans: [],

      createPlan: (name, description, phase = "Bulking") => {
        const newPlanId = crypto.randomUUID();
        const newDayId = crypto.randomUUID();
        const newPlan: WorkoutPlanItem = {
          id: newPlanId,
          userId: getActiveClientUserId(),
          name,
          description: description || "",
          phaseId: phase,
          isActive: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          days: [
            {
              id: newDayId,
              planId: newPlanId,
              dayNumber: 1,
              name: "Day 1 - Push",
              exercises: [],
            },
          ],
        };

        set((state) => ({
          plans: [newPlan, ...state.plans],
        }));

        // Async sync to Supabase
        syncWorkoutPlanToSupabase(newPlan).catch((err) =>
          console.error("Failed to sync new plan to Supabase:", err)
        );

        return newPlan;
      },

      updatePlan: (id, updates) => {
        set((state) => ({
          plans: state.plans.map((p) =>
            p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
          ),
        }));

        const updated = get().plans.find((p) => p.id === id);
        if (updated) {
          syncWorkoutPlanToSupabase(updated).catch((err) =>
            console.error("Failed to sync updated plan to Supabase:", err)
          );
        }
      },

      deletePlan: (id) => {
        set((state) => ({
          plans: state.plans.filter((p) => p.id !== id),
        }));
        deleteWorkoutPlanFromSupabase(id).catch((err) =>
          console.error("Failed to delete plan from Supabase:", err)
        );
      },

      duplicatePlan: (id) => {
        const original = get().plans.find((p) => p.id === id);
        if (!original) return;

        const newPlanId = crypto.randomUUID();
        const clonedDays: PlanDayItem[] = original.days.map((d, dIdx) => {
          const newDayId = crypto.randomUUID();
          return {
            ...d,
            id: newDayId,
            planId: newPlanId,
            dayNumber: dIdx + 1,
            exercises: d.exercises.map((e) => ({
              ...e,
              id: crypto.randomUUID(),
              planDayId: newDayId,
            })),
          };
        });

        const duplicated: WorkoutPlanItem = {
          ...original,
          id: newPlanId,
          name: `${original.name} (Copy)`,
          isActive: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          days: clonedDays,
        };

        set((state) => ({
          plans: [duplicated, ...state.plans],
        }));

        syncWorkoutPlanToSupabase(duplicated).catch((err) =>
          console.error("Failed to sync duplicated plan to Supabase:", err)
        );
      },

      setActivePlan: (id) => {
        set((state) => ({
          plans: state.plans.map((p) => ({
            ...p,
            isActive: p.id === id,
          })),
        }));

        // Sync active status for all plans
        get().plans.forEach((p) => {
          syncWorkoutPlanToSupabase(p).catch(() => {});
        });
      },

      addDayToPlan: (planId, dayName) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            const newDay: PlanDayItem = {
              id: crypto.randomUUID(),
              planId,
              dayNumber: p.days.length + 1,
              name: dayName,
              exercises: [],
            };
            return {
              ...p,
              days: [...p.days, newDay],
              updatedAt: new Date().toISOString(),
            };
          }),
        }));

        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      removeDayFromPlan: (planId, dayId) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            const remaining = p.days.filter((d) => d.id !== dayId);
            const renumbered = remaining.map((d, idx) => ({ ...d, dayNumber: idx + 1 }));
            return {
              ...p,
              days: renumbered,
              updatedAt: new Date().toISOString(),
            };
          }),
        }));

        deletePlanDayFromSupabase(dayId).catch(() => {});
        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      duplicateDayInPlan: (planId, dayId) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            const targetDay = p.days.find((d) => d.id === dayId);
            if (!targetDay) return p;

            const newDayId = crypto.randomUUID();
            const clonedDay: PlanDayItem = {
              ...targetDay,
              id: newDayId,
              name: `${targetDay.name} (Copy)`,
              dayNumber: p.days.length + 1,
              exercises: targetDay.exercises.map((e) => ({
                ...e,
                id: crypto.randomUUID(),
                planDayId: newDayId,
              })),
            };

            return {
              ...p,
              days: [...p.days, clonedDay],
              updatedAt: new Date().toISOString(),
            };
          }),
        }));

        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      updateDayName: (planId, dayId, name) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            return {
              ...p,
              days: p.days.map((d) => (d.id === dayId ? { ...d, name } : d)),
            };
          }),
        }));

        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      updateDayRoutines: (planId, dayId, routines) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            return {
              ...p,
              days: p.days.map((d) => (d.id === dayId ? { ...d, ...routines } : d)),
              updatedAt: new Date().toISOString(),
            };
          }),
        }));

        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      addExerciseToDay: (planId, dayId, exerciseId, targets) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            return {
              ...p,
              days: p.days.map((d) => {
                if (d.id !== dayId) return d;
                const newPlanExercise: PlanExerciseItem = {
                  id: crypto.randomUUID(),
                  planDayId: dayId,
                  exerciseId,
                  orderInDay: d.exercises.length + 1,
                  targetSets: targets?.targetSets ?? 3,
                  minReps: targets?.minReps ?? 8,
                  maxReps: targets?.maxReps ?? 12,
                  defaultWeight: targets?.defaultWeight ?? 0,
                  restDuration: targets?.restDuration ?? 90,
                  progressionIncrement: targets?.progressionIncrement ?? 2.5,
                  progressionEnabled: targets?.progressionEnabled ?? true,
                  setType: targets?.setType ?? "normal",
                  warmupSets: targets?.warmupSets ?? 0,
                  dropSets: targets?.dropSets ?? 0,
                  supersetGroup: targets?.supersetGroup ?? null,
                  notes: targets?.notes || "",
                };
                return {
                  ...d,
                  exercises: [...d.exercises, newPlanExercise],
                };
              }),
            };
          }),
        }));

        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      removeExerciseFromDay: (planId, dayId, planExerciseId) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            return {
              ...p,
              days: p.days.map((d) => {
                if (d.id !== dayId) return d;
                const filtered = d.exercises.filter((e) => e.id !== planExerciseId);
                const reordered = filtered.map((e, idx) => ({ ...e, orderInDay: idx + 1 }));
                return { ...d, exercises: reordered };
              }),
            };
          }),
        }));

        deletePlanExerciseFromSupabase(planExerciseId).catch(() => {});
        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      updatePlanExercise: (planId, dayId, planExerciseId, updates) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            return {
              ...p,
              days: p.days.map((d) => {
                if (d.id !== dayId) return d;
                return {
                  ...d,
                  exercises: d.exercises.map((e) =>
                    e.id === planExerciseId ? { ...e, ...updates } : e
                  ),
                };
              }),
            };
          }),
        }));

        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },

      moveExerciseOrder: (planId, dayId, planExerciseId, direction) => {
        set((state) => ({
          plans: state.plans.map((p) => {
            if (p.id !== planId) return p;
            return {
              ...p,
              days: p.days.map((d) => {
                if (d.id !== dayId) return d;
                const idx = d.exercises.findIndex((e) => e.id === planExerciseId);
                if (idx < 0) return d;
                if (direction === "up" && idx === 0) return d;
                if (direction === "down" && idx === d.exercises.length - 1) return d;

                const targetIdx = direction === "up" ? idx - 1 : idx + 1;
                const newExs = [...d.exercises];
                const temp = newExs[idx];
                newExs[idx] = newExs[targetIdx];
                newExs[targetIdx] = temp;

                // Reorder numbers
                const renumbered = newExs.map((e, i) => ({ ...e, orderInDay: i + 1 }));
                return { ...d, exercises: renumbered };
              }),
            };
          }),
        }));

        const updated = get().plans.find((p) => p.id === planId);
        if (updated) syncWorkoutPlanToSupabase(updated).catch(() => {});
      },
    }),
    {
      name: "liftr-plans-storage",
      version: 2,
      migrate: () => ({ plans: [] }),
      storage: createJSONStorage(() => localStorage),
    }
  )
);
