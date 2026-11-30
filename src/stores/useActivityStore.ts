import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { getActiveClientUserId } from "@/lib/offline/db";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { estimateActivityCaloriesBurned } from "@/lib/nutrition/activity";
import { ActivityLogItem, ActivityType, DailyStepLog, StepSource } from "@/types";
import {
  deleteActivityLogFromSupabase,
  syncActivityLogToSupabase,
  syncDailyStepLogToSupabase,
} from "@/lib/sync/nutritionSync";

export const DEFAULT_STEP_TARGET = 10000;

export interface UpsertStepsResult {
  success: boolean;
  requiresConfirmation?: boolean;
  existingSteps?: number;
  log?: DailyStepLog;
}

export interface AddActivityInput {
  activityType: ActivityType;
  activityDate: string;
  startTime?: string | null;
  durationMinutes?: number | null;
  distanceKm?: number | null;
  steps?: number | null;
  includesInDailySteps?: boolean;
  bodyWeightKg?: number | null;
  notes?: string | null;
}

interface ActivityStore {
  stepLogs: DailyStepLog[];
  activityLogs: ActivityLogItem[];
  defaultStepTarget: number;

  upsertDailySteps: (params: {
    logDate: string;
    totalSteps: number;
    stepTarget?: number;
    confirmOverwrite?: boolean;
    source?: StepSource;
  }) => UpsertStepsResult;

  setDefaultStepTarget: (target: number, currentDate?: string) => void;

  addActivityLog: (input: AddActivityInput) => ActivityLogItem;
  updateActivityLog: (
    id: string,
    updates: Partial<AddActivityInput>,
    bodyWeightKg?: number | null
  ) => void;
  deleteActivityLog: (id: string) => void;

  getStepLogForDate: (logDate: string) => DailyStepLog | undefined;
  getActivitiesForDate: (activityDate: string) => ActivityLogItem[];
}

export const useActivityStore = create<ActivityStore>()(
  persist(
    (set, get) => ({
      stepLogs: [],
      activityLogs: [],
      defaultStepTarget: DEFAULT_STEP_TARGET,

      upsertDailySteps: ({
        logDate,
        totalSteps,
        stepTarget,
        confirmOverwrite = false,
        source = "manual",
      }) => {
        const userId = getActiveClientUserId();
        const safeSteps = Math.max(0, Math.round(totalSteps));
        const existing = get().stepLogs.find((s) => s.logDate === logDate);

        if (
          existing &&
          existing.totalSteps > 0 &&
          !confirmOverwrite &&
          existing.totalSteps !== safeSteps
        ) {
          return {
            success: false,
            requiresConfirmation: true,
            existingSteps: existing.totalSteps,
          };
        }

        const nowIso = new Date().toISOString();
        const resolvedTarget = Math.max(
          500,
          Math.round(stepTarget ?? existing?.stepTarget ?? get().defaultStepTarget)
        );

        const nextRecord: DailyStepLog = existing
          ? {
              ...existing,
              totalSteps: safeSteps,
              stepTarget: resolvedTarget,
              source,
              updatedAt: nowIso,
            }
          : {
              id: crypto.randomUUID(),
              userId,
              logDate,
              totalSteps: safeSteps,
              stepTarget: resolvedTarget,
              source,
              createdAt: nowIso,
              updatedAt: nowIso,
            };

        set((state) => ({
          stepLogs: existing
            ? state.stepLogs.map((s) => (s.logDate === logDate ? nextRecord : s))
            : [nextRecord, ...state.stepLogs].sort((a, b) =>
                b.logDate.localeCompare(a.logDate)
              ),
        }));

        void syncDailyStepLogToSupabase(nextRecord);
        return { success: true, log: nextRecord };
      },

      setDefaultStepTarget: (target, currentDate) => {
        const safeTarget = Math.max(500, Math.min(100000, Math.round(target)));
        set({ defaultStepTarget: safeTarget });

        usePreferencesStore.getState().updatePreferences({
          defaultStepTarget: safeTarget,
        });

        // Also update today's authoritative step target if a log already exists for today
        if (currentDate) {
          const existing = get().stepLogs.find((s) => s.logDate === currentDate);
          if (existing) {
            const updated: DailyStepLog = {
              ...existing,
              stepTarget: safeTarget,
              updatedAt: new Date().toISOString(),
            };
            set((state) => ({
              stepLogs: state.stepLogs.map((s) =>
                s.logDate === currentDate ? updated : s
              ),
            }));
            void syncDailyStepLogToSupabase(updated);
          }
        }
      },

      addActivityLog: (input) => {
        const userId = getActiveClientUserId();
        const nowIso = new Date().toISOString();
        const est = estimateActivityCaloriesBurned({
          activityType: input.activityType,
          durationMinutes: input.durationMinutes,
          distanceKm: input.distanceKm,
          bodyWeightKg: input.bodyWeightKg,
        });

        const newActivity: ActivityLogItem = {
          id: crypto.randomUUID(),
          userId,
          activityType: input.activityType,
          activityDate: input.activityDate,
          startTime: input.startTime || null,
          durationMinutes: est.effectiveDurationMinutes,
          distanceKm: input.distanceKm != null ? Number(input.distanceKm) : null,
          steps: input.steps != null && input.steps > 0 ? Math.round(input.steps) : null,
          includesInDailySteps: input.includesInDailySteps !== false,
          estimatedCaloriesBurned: est.estimatedCalories,
          bodyWeightUsedKg: est.weightUsedKg,
          calorieEstimateSource: est.formulaSource,
          notes: input.notes?.trim() || null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        set((state) => ({
          activityLogs: [newActivity, ...state.activityLogs].sort((a, b) =>
            b.activityDate.localeCompare(a.activityDate)
          ),
        }));

        void syncActivityLogToSupabase(newActivity);
        return newActivity;
      },

      updateActivityLog: (id, updates, bodyWeightKg) => {
        const existing = get().activityLogs.find((a) => a.id === id);
        if (!existing) return;

        const nextType = updates.activityType ?? existing.activityType;
        const nextDur =
          updates.durationMinutes !== undefined
            ? updates.durationMinutes
            : existing.durationMinutes;
        const nextDist =
          updates.distanceKm !== undefined ? updates.distanceKm : existing.distanceKm;
        const weight =
          updates.bodyWeightKg !== undefined
            ? updates.bodyWeightKg
            : bodyWeightKg ?? existing.bodyWeightUsedKg;

        const est = estimateActivityCaloriesBurned({
          activityType: nextType,
          durationMinutes: nextDur,
          distanceKm: nextDist,
          bodyWeightKg: weight,
        });

        const updated: ActivityLogItem = {
          ...existing,
          activityType: nextType,
          activityDate: updates.activityDate ?? existing.activityDate,
          startTime: updates.startTime !== undefined ? updates.startTime : existing.startTime,
          durationMinutes: est.effectiveDurationMinutes,
          distanceKm: nextDist != null ? Number(nextDist) : null,
          steps:
            updates.steps !== undefined
              ? updates.steps != null && updates.steps > 0
                ? Math.round(updates.steps)
                : null
              : existing.steps,
          includesInDailySteps:
            updates.includesInDailySteps !== undefined
              ? updates.includesInDailySteps
              : existing.includesInDailySteps,
          estimatedCaloriesBurned: est.estimatedCalories,
          bodyWeightUsedKg: est.weightUsedKg,
          calorieEstimateSource: est.formulaSource,
          notes: updates.notes !== undefined ? updates.notes : existing.notes,
          updatedAt: new Date().toISOString(),
        };

        set((state) => ({
          activityLogs: state.activityLogs.map((a) => (a.id === id ? updated : a)),
        }));
        void syncActivityLogToSupabase(updated);
      },

      deleteActivityLog: (id) => {
        const userId = getActiveClientUserId();
        set((state) => ({
          activityLogs: state.activityLogs.filter((a) => a.id !== id),
        }));
        void deleteActivityLogFromSupabase(id, userId);
      },

      getStepLogForDate: (logDate) => {
        return get().stepLogs.find((s) => s.logDate === logDate);
      },

      getActivitiesForDate: (activityDate) => {
        return get().activityLogs.filter((a) => a.activityDate === activityDate);
      },
    }),
    {
      name: "liftr-activity-storage",
      version: 1,
      storage: createJSONStorage(() => localStorage),
    }
  )
);
