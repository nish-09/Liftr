import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { getActiveClientUserId } from "@/lib/offline/db";
import {
  DEFAULT_SYSTEM_PREP_EXERCISES,
  DEFAULT_SYSTEM_ROUTINES,
  SYSTEM_ROUTINE_IDS,
} from "@/lib/constants/defaultRoutines";
import {
  deletePrepExerciseFromSupabase,
  deleteWorkoutRoutineFromSupabase,
  syncPrepExerciseToSupabase,
  syncWorkoutRoutineToSupabase,
} from "@/lib/sync/routineSync";
import type {
  PrepExerciseItem,
  RoutineType,
  WorkoutRoutine,
  WorkoutRoutineExercise,
} from "@/types/workoutLifecycle";

interface RoutineState {
  prepExercises: PrepExerciseItem[];
  routines: WorkoutRoutine[];
  defaultWarmupRoutineId: string | null;
  defaultMobilityRoutineId: string | null;

  addCustomPrepExercise: (
    data: Omit<PrepExerciseItem, "id" | "userId" | "isSystem" | "createdAt" | "updatedAt">
  ) => PrepExerciseItem;
  updateCustomPrepExercise: (id: string, updates: Partial<PrepExerciseItem>) => void;
  deleteCustomPrepExercise: (id: string) => void;

  createRoutine: (
    data: Omit<WorkoutRoutine, "id" | "userId" | "isSystem" | "createdAt" | "updatedAt">
  ) => WorkoutRoutine;
  updateRoutine: (id: string, updates: Partial<WorkoutRoutine>) => void;
  duplicateRoutine: (id: string) => WorkoutRoutine | null;
  deleteRoutine: (id: string) => void;
  setDefaultRoutine: (routineType: RoutineType, routineId: string) => void;
}

export const useRoutineStore = create<RoutineState>()(
  persist(
    (set, get) => ({
      prepExercises: DEFAULT_SYSTEM_PREP_EXERCISES,
      routines: DEFAULT_SYSTEM_ROUTINES,
      defaultWarmupRoutineId: SYSTEM_ROUTINE_IDS.FULL_BODY_WARMUP,
      defaultMobilityRoutineId: SYSTEM_ROUTINE_IDS.FULL_BODY_COOLDOWN,

      addCustomPrepExercise: (data) => {
        const nowIso = new Date().toISOString();
        const item: PrepExerciseItem = {
          ...data,
          id: crypto.randomUUID(),
          userId: getActiveClientUserId() || null,
          isSystem: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        set((state) => ({
          prepExercises: [...state.prepExercises, item],
        }));
        void syncPrepExerciseToSupabase(item);
        return item;
      },

      updateCustomPrepExercise: (id, updates) => {
        let updatedItem: PrepExerciseItem | null = null;
        set((state) => ({
          prepExercises: state.prepExercises.map((ex) => {
            if (ex.id !== id || ex.isSystem) return ex;
            updatedItem = {
              ...ex,
              ...updates,
              updatedAt: new Date().toISOString(),
            };
            return updatedItem;
          }),
        }));
        if (updatedItem) {
          void syncPrepExerciseToSupabase(updatedItem);
        }
      },

      deleteCustomPrepExercise: (id) => {
        const target = get().prepExercises.find((e) => e.id === id);
        if (!target || target.isSystem) return;
        set((state) => ({
          prepExercises: state.prepExercises.filter((e) => e.id !== id),
        }));
        void deletePrepExerciseFromSupabase(id);
      },

      createRoutine: (data) => {
        const nowIso = new Date().toISOString();
        const routineId = crypto.randomUUID();
        const exercises: WorkoutRoutineExercise[] = (data.exercises || []).map((ex, idx) => ({
          ...ex,
          id: ex.id || crypto.randomUUID(),
          routineId,
          orderIndex: idx,
        }));

        const routine: WorkoutRoutine = {
          ...data,
          id: routineId,
          userId: getActiveClientUserId() || null,
          isSystem: false,
          exercises,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        set((state) => {
          const updatedRoutines = state.routines.map((r) =>
            routine.isDefault && !r.isSystem && r.routineType === routine.routineType
              ? { ...r, isDefault: false }
              : r
          );
          return {
            routines: [routine, ...updatedRoutines],
            defaultWarmupRoutineId:
              routine.isDefault && routine.routineType === "warmup"
                ? routine.id
                : state.defaultWarmupRoutineId,
            defaultMobilityRoutineId:
              routine.isDefault && routine.routineType === "mobility"
                ? routine.id
                : state.defaultMobilityRoutineId,
          };
        });

        void syncWorkoutRoutineToSupabase(routine);
        return routine;
      },

      updateRoutine: (id, updates) => {
        let updatedRoutine: WorkoutRoutine | null = null;
        set((state) => {
          const target = state.routines.find((r) => r.id === id);
          if (!target || target.isSystem) return state;

          const nextExercises = (updates.exercises ?? target.exercises).map((ex, idx) => ({
            ...ex,
            id: ex.id || crypto.randomUUID(),
            routineId: id,
            orderIndex: idx,
          }));

          updatedRoutine = {
            ...target,
            ...updates,
            exercises: nextExercises,
            updatedAt: new Date().toISOString(),
          };

          const routines = state.routines.map((r) => {
            if (r.id === id) return updatedRoutine!;
            if (
              updatedRoutine!.isDefault &&
              !r.isSystem &&
              r.routineType === updatedRoutine!.routineType
            ) {
              return { ...r, isDefault: false };
            }
            return r;
          });

          return {
            routines,
            defaultWarmupRoutineId:
              updatedRoutine.isDefault && updatedRoutine.routineType === "warmup"
                ? updatedRoutine.id
                : state.defaultWarmupRoutineId,
            defaultMobilityRoutineId:
              updatedRoutine.isDefault && updatedRoutine.routineType === "mobility"
                ? updatedRoutine.id
                : state.defaultMobilityRoutineId,
          };
        });

        if (updatedRoutine) {
          void syncWorkoutRoutineToSupabase(updatedRoutine);
        }
      },

      duplicateRoutine: (id) => {
        const source = get().routines.find((r) => r.id === id);
        if (!source) return null;
        const newRoutineId = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        const copied: WorkoutRoutine = {
          ...source,
          id: newRoutineId,
          userId: getActiveClientUserId() || null,
          name: `${source.name} (Copy)`,
          isDefault: false,
          isSystem: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          exercises: source.exercises.map((ex, idx) => ({
            ...ex,
            id: crypto.randomUUID(),
            routineId: newRoutineId,
            orderIndex: idx,
          })),
        };
        set((state) => ({
          routines: [copied, ...state.routines],
        }));
        void syncWorkoutRoutineToSupabase(copied);
        return copied;
      },

      deleteRoutine: (id) => {
        const target = get().routines.find((r) => r.id === id);
        if (!target || target.isSystem) return;
        set((state) => ({
          routines: state.routines.filter((r) => r.id !== id),
          defaultWarmupRoutineId:
            state.defaultWarmupRoutineId === id
              ? SYSTEM_ROUTINE_IDS.FULL_BODY_WARMUP
              : state.defaultWarmupRoutineId,
          defaultMobilityRoutineId:
            state.defaultMobilityRoutineId === id
              ? SYSTEM_ROUTINE_IDS.FULL_BODY_COOLDOWN
              : state.defaultMobilityRoutineId,
        }));
        void deleteWorkoutRoutineFromSupabase(id);
      },

      setDefaultRoutine: (routineType, routineId) => {
        let updatedCustom: WorkoutRoutine | null = null;
        set((state) => {
          const nextRoutines = state.routines.map((r) => {
            if (r.isSystem || r.routineType !== routineType) return r;
            const shouldBeDefault = r.id === routineId;
            if (r.isDefault === shouldBeDefault) return r;
            const next = { ...r, isDefault: shouldBeDefault, updatedAt: new Date().toISOString() };
            if (shouldBeDefault) updatedCustom = next;
            return next;
          });

          return {
            routines: nextRoutines,
            defaultWarmupRoutineId:
              routineType === "warmup" ? routineId : state.defaultWarmupRoutineId,
            defaultMobilityRoutineId:
              routineType === "mobility" ? routineId : state.defaultMobilityRoutineId,
          };
        });

        if (updatedCustom) {
          void syncWorkoutRoutineToSupabase(updatedCustom);
        }
      },
    }),
    {
      name: "liftr-routines-storage",
      storage: createJSONStorage(() => localStorage),
    }
  )
);
