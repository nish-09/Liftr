import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  getActiveClientUserId,
  saveActiveWorkoutOffline,
  clearActiveWorkoutOffline,
} from "@/lib/offline/db";
import type { WorkoutSessionItem, SessionExerciseItem, SetLogItem, SetType } from "@/types";
import { calculateVolume } from "@/lib/calculations/strength";
import { resolveExerciseConfig, validateSetCompletion } from "@/lib/config/exerciseConfig";
import {
  buildInitialExerciseSets,
  calculateProgression,
  getLatestCompletedWorkingSets,
  isWorkingSetType,
} from "@/lib/progression/engine";
import { useExerciseStore } from "@/stores/useExerciseStore";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import {
  syncWorkoutSessionToSupabase,
  discardActiveSessionInSupabase,
  deleteSessionExerciseFromSupabase,
  deleteSetLogFromSupabase,
} from "@/lib/sync/supabaseSync";

export interface RestTimerState {
  remainingSeconds: number;
  totalSeconds: number;
  isRunning: boolean;
  endsAt: number | null;
  remainingMsWhenPaused: number | null;
  notifiedForEndsAt?: number | null;
  exerciseName?: string;
  setNumber?: number;
}

/**
 * Pure timestamp-based elapsed time calculator for active/paused workouts.
 * Never depends on interval callback counts.
 */
export function computeSessionElapsedMs(
  session: WorkoutSessionItem | null,
  now: number = Date.now()
): number {
  if (!session) return 0;
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const base =
    typeof session.accumulatedElapsedMs === "number" &&
    Number.isFinite(session.accumulatedElapsedMs)
      ? Math.max(0, session.accumulatedElapsedMs)
      : 0;

  if (session.status === "paused" || session.isPaused) {
    return base;
  }

  if (session.status === "completed" || session.status === "discarded") {
    return base > 0 ? base : Math.max(0, (session.durationSeconds || 0) * 1000);
  }

  // Active segment (guard against backward device clock skew)
  const parsedStart = session.startedAt ? new Date(session.startedAt).getTime() : safeNow;
  const rawSegmentStart =
    typeof session.currentSegmentStartedAt === "number" &&
    Number.isFinite(session.currentSegmentStartedAt)
      ? session.currentSegmentStartedAt
      : Number.isFinite(parsedStart)
      ? parsedStart
      : safeNow;

  const deltaMs = safeNow >= rawSegmentStart ? safeNow - rawSegmentStart : 0;
  return Math.max(0, base + deltaMs);
}

/**
 * Pure timestamp-based remaining time calculator for the rest timer.
 */
export function computeRestRemainingMs(
  restTimer: RestTimerState,
  now: number = Date.now()
): number {
  if (restTimer.isRunning && restTimer.endsAt) {
    return Math.max(0, restTimer.endsAt - now);
  }
  if (!restTimer.isRunning && restTimer.remainingMsWhenPaused !== null) {
    return Math.max(0, restTimer.remainingMsWhenPaused);
  }
  return Math.max(0, (restTimer.remainingSeconds || 0) * 1000);
}

function triggerRestCompletionAlert(exerciseName?: string) {
  if (typeof window === "undefined") return;
  const prefs = usePreferencesStore.getState().preferences;

  if (prefs.timerVibrateEnabled) {
    try {
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    } catch {
      // Ignore vibration failure
    }
  }

  if (prefs.timerSoundEnabled) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1108.73, now + 0.14);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.36);
      }
    } catch {
      // Ignore audio policy blocks
    }
  }

  if (
    prefs.browserNotificationsEnabled &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    try {
      new Notification("Rest Complete — Liftr", {
        body: exerciseName
          ? `Ready for your next set of ${exerciseName}!`
          : "Rest interval finished. Time for your next set!",
        tag: "liftr-rest-timer",
      });
    } catch {
      // Ignore notification errors
    }
  }
}

interface WorkoutStore {
  activeSession: WorkoutSessionItem | null;
  syncStatus: "synced" | "pending" | "syncing" | "offline" | "error";
  elapsedSeconds: number;
  restTimer: RestTimerState;

  // Lifecycle & Timestamp Actions
  startWorkout: (session: Partial<WorkoutSessionItem> & { name: string }) => void;
  pauseWorkout: () => void;
  resumeWorkout: () => void;
  updateSessionMeta: (updates: Partial<WorkoutSessionItem>) => void;
  finishWorkout: () => WorkoutSessionItem | null;
  discardWorkout: () => void;
  syncTimersNow: () => void;
  tickElapsed: () => void;

  // Exercise and Set logging
  addExerciseToWorkout: (exerciseId: string, exerciseName?: string, defaultSets?: number) => void;
  removeExerciseFromWorkout: (sessionExerciseId: string) => void;
  addSetToExercise: (sessionExerciseId: string, setType?: SetType) => void;
  deleteSetFromExercise: (sessionExerciseId: string, setId: string) => void;
  updateSet: (sessionExerciseId: string, setId: string, updates: Partial<SetLogItem>) => void;
  toggleSetCompleted: (
    sessionExerciseId: string,
    setId: string
  ) => { ok: boolean; error?: string };

  // Rest Timer Actions
  startRestTimer: (seconds: number, exerciseName?: string, setNumber?: number) => void;
  pauseRestTimer: () => void;
  resumeRestTimer: () => void;
  resetRestTimer: () => void;
  addRestSeconds: (seconds: number) => void;
  tickRestTimer: () => void;

  // Sync
  setSyncStatus: (status: "synced" | "pending" | "syncing" | "offline" | "error") => void;
}

const EMPTY_REST_TIMER: RestTimerState = {
  remainingSeconds: 0,
  totalSeconds: 0,
  isRunning: false,
  endsAt: null,
  remainingMsWhenPaused: null,
  notifiedForEndsAt: null,
};

function persistActiveLocallyAndCloud(
  session: WorkoutSessionItem,
  setSyncStatus: (s: WorkoutStore["syncStatus"]) => void
) {
  void saveActiveWorkoutOffline(session);
  syncWorkoutSessionToSupabase(session)
    .then((ok) => {
      setSyncStatus(ok ? "synced" : "offline");
      if (ok) {
        const current = useWorkoutStore.getState().activeSession;
        if (current && current.id === session.id) {
          const stamped: WorkoutSessionItem = {
            ...current,
            lastSyncedAt: Date.now(),
          };
          useWorkoutStore.setState({ activeSession: stamped });
          void saveActiveWorkoutOffline(stamped);
        }
      }
    })
    .catch(() => setSyncStatus("offline"));
}

export const useWorkoutStore = create<WorkoutStore>()(
  persist(
    (set, get) => ({
      activeSession: null,
      syncStatus: "synced",
      elapsedSeconds: 0,
      restTimer: EMPTY_REST_TIMER,

      startWorkout: (sessionData) => {
        const now = Date.now();
        const id = sessionData.id || crypto.randomUUID();
        const newSession: WorkoutSessionItem = {
          id,
          userId: sessionData.userId || getActiveClientUserId(),
          planId: sessionData.planId || null,
          planDayId: sessionData.planDayId || null,
          phaseId: sessionData.phaseId || null,
          name: sessionData.name || "Live Workout Session",
          startedAt: sessionData.startedAt || new Date(now).toISOString(),
          durationSeconds: 0,
          accumulatedElapsedMs: 0,
          currentSegmentStartedAt: now,
          pausedAt: null,
          isPaused: false,
          updatedAt: now,
          lastPersistedAt: now,
          lastSyncedAt: null,
          status: "active",
          notes: sessionData.notes || "",
          totalVolume: 0,
          idempotencyKey: `sess_${id}`,
          exercises: sessionData.exercises || [],
        };

        set({
          activeSession: newSession,
          elapsedSeconds: 0,
          syncStatus: "pending",
        });

        persistActiveLocallyAndCloud(newSession, get().setSyncStatus);
      },

      pauseWorkout: () => {
        const { activeSession } = get();
        if (!activeSession || activeSession.status !== "active") return;

        const now = Date.now();
        const accumulatedMs = computeSessionElapsedMs(activeSession, now);
        const seconds = Math.floor(accumulatedMs / 1000);

        const pausedSession: WorkoutSessionItem = {
          ...activeSession,
          status: "paused",
          isPaused: true,
          accumulatedElapsedMs: accumulatedMs,
          currentSegmentStartedAt: null,
          pausedAt: now,
          updatedAt: now,
          durationSeconds: seconds,
        };

        set({
          activeSession: pausedSession,
          elapsedSeconds: seconds,
          syncStatus: "pending",
        });

        persistActiveLocallyAndCloud(pausedSession, get().setSyncStatus);
      },

      resumeWorkout: () => {
        const { activeSession } = get();
        if (!activeSession || activeSession.status !== "paused") return;

        const now = Date.now();
        const resumedSession: WorkoutSessionItem = {
          ...activeSession,
          status: "active",
          isPaused: false,
          currentSegmentStartedAt: now,
          pausedAt: null,
          updatedAt: now,
        };

        set({
          activeSession: resumedSession,
          syncStatus: "pending",
        });

        persistActiveLocallyAndCloud(resumedSession, get().setSyncStatus);
      },

      updateSessionMeta: (updates) => {
        const { activeSession } = get();
        if (!activeSession) return;
        const nextSession: WorkoutSessionItem = {
          ...activeSession,
          ...updates,
          updatedAt: Date.now(),
        };
        set({
          activeSession: nextSession,
          syncStatus: "pending",
        });
        void saveActiveWorkoutOffline(nextSession);
      },

      finishWorkout: () => {
        const { activeSession } = get();
        if (!activeSession) return null;

        const now = Date.now();
        const finalElapsedMs = computeSessionElapsedMs(activeSession, now);
        const durationSeconds = Math.floor(finalElapsedMs / 1000);

        const totalVol = activeSession.exercises.reduce(
          (sum, ex) => sum + calculateVolume(ex.sets),
          0
        );

        const completedSession: WorkoutSessionItem = {
          ...activeSession,
          completedAt: new Date(now).toISOString(),
          durationSeconds,
          accumulatedElapsedMs: finalElapsedMs,
          currentSegmentStartedAt: null,
          pausedAt: null,
          isPaused: false,
          updatedAt: now,
          status: "completed",
          totalVolume: totalVol,
        };

        set({
          activeSession: null,
          elapsedSeconds: 0,
          syncStatus: "synced",
          restTimer: EMPTY_REST_TIMER,
        });

        void clearActiveWorkoutOffline(activeSession.userId);
        syncWorkoutSessionToSupabase(completedSession).catch((err) =>
          console.error("Failed to sync completed workout to Supabase:", err)
        );

        return completedSession;
      },

      discardWorkout: () => {
        const { activeSession } = get();
        set({
          activeSession: null,
          elapsedSeconds: 0,
          syncStatus: "synced",
          restTimer: EMPTY_REST_TIMER,
        });

        void clearActiveWorkoutOffline(activeSession?.userId);
        if (activeSession?.id) {
          discardActiveSessionInSupabase(activeSession.id).catch(() => {});
        }
      },

      syncTimersNow: () => {
        const now = Date.now();
        const { activeSession, elapsedSeconds, restTimer } = get();
        let nextElapsed = elapsedSeconds;
        let shouldUpdateSession = false;

        if (activeSession) {
          nextElapsed = Math.floor(computeSessionElapsedMs(activeSession, now) / 1000);
          if (nextElapsed !== elapsedSeconds) {
            shouldUpdateSession = true;
          }
        }

        let nextRestTimer = restTimer;
        let shouldUpdateRest = false;
        let completedForAlert = false;
        let alertExerciseName: string | undefined;

        if (restTimer.isRunning && restTimer.endsAt) {
          const remMs = Math.max(0, restTimer.endsAt - now);
          const remSec = Math.ceil(remMs / 1000);

          if (remMs <= 0) {
            shouldUpdateRest = true;
            if (restTimer.notifiedForEndsAt !== restTimer.endsAt) {
              completedForAlert = true;
              alertExerciseName = restTimer.exerciseName;
            }
            nextRestTimer = {
              ...restTimer,
              remainingSeconds: 0,
              isRunning: false,
              endsAt: null,
              remainingMsWhenPaused: null,
              notifiedForEndsAt: restTimer.endsAt,
            };
          } else if (remSec !== restTimer.remainingSeconds) {
            shouldUpdateRest = true;
            nextRestTimer = {
              ...restTimer,
              remainingSeconds: remSec,
            };
          }
        }

        if (shouldUpdateSession || shouldUpdateRest) {
          set({
            ...(shouldUpdateSession ? { elapsedSeconds: nextElapsed } : {}),
            ...(shouldUpdateRest ? { restTimer: nextRestTimer } : {}),
          });
        }

        if (completedForAlert) {
          triggerRestCompletionAlert(alertExerciseName);
        }
      },

      tickElapsed: () => {
        get().syncTimersNow();
      },

      addExerciseToWorkout: (exerciseId, _exerciseName, defaultSets = 3) => {
        const { activeSession } = get();
        if (!activeSession) return;

        const exercisesList = useExerciseStore.getState().exercises;
        const preferences = usePreferencesStore.getState().preferences;
        const historySessions = useHistoryStore.getState().sessions;

        const exMeta = exercisesList.find((ex) => ex.id === exerciseId);
        const resolved = resolveExerciseConfig({
          exercise: exMeta,
          preferences,
        });

        const previousWorkingSets = getLatestCompletedWorkingSets(
          historySessions,
          exerciseId
        );

        const sessionExerciseId = crypto.randomUUID();
        const initialSets = buildInitialExerciseSets({
          sessionExerciseId,
          sessionId: activeSession.id,
          exerciseId,
          loadingType: resolved.loadingType,
          workingSetCount: defaultSets,
          workingSetType: "normal",
          defaultWeight:
            resolved.loadingType === "bodyweight"
              ? 0
              : previousWorkingSets[0]?.weight ?? 0,
          minReps: resolved.minReps,
          maxReps: resolved.maxReps,
          increment: resolved.progressionIncrement,
          progressionEnabled: preferences.progressionSuggestionsEnabled,
          previousWorkingSets,
        });

        const newExercise: SessionExerciseItem = {
          id: sessionExerciseId,
          sessionId: activeSession.id,
          exerciseId,
          orderInSession: activeSession.exercises.length + 1,
          minReps: resolved.minReps,
          maxReps: resolved.maxReps,
          restDuration: resolved.restDuration,
          progressionIncrement: resolved.progressionIncrement,
          isCompleted: false,
          exercise: exMeta,
          sets: initialSets,
        };

        const updatedSession: WorkoutSessionItem = {
          ...activeSession,
          exercises: [...activeSession.exercises, newExercise],
          updatedAt: Date.now(),
        };

        set({
          activeSession: updatedSession,
          syncStatus: "pending",
        });

        persistActiveLocallyAndCloud(updatedSession, get().setSyncStatus);
      },

      removeExerciseFromWorkout: (sessionExerciseId) => {
        const { activeSession } = get();
        if (!activeSession) return;

        const updatedSession: WorkoutSessionItem = {
          ...activeSession,
          exercises: activeSession.exercises
            .filter((ex) => ex.id !== sessionExerciseId)
            .map((ex, i) => ({ ...ex, orderInSession: i + 1 })),
          updatedAt: Date.now(),
        };

        set({
          activeSession: updatedSession,
          syncStatus: "pending",
        });

        void saveActiveWorkoutOffline(updatedSession);
        deleteSessionExerciseFromSupabase(sessionExerciseId).catch(() => {});
      },

      addSetToExercise: (sessionExerciseId, setType = "normal") => {
        const { activeSession } = get();
        if (!activeSession) return;

        const exercisesList = useExerciseStore.getState().exercises;
        const preferences = usePreferencesStore.getState().preferences;
        const historySessions = useHistoryStore.getState().sessions;

        const updatedExercises = activeSession.exercises.map((ex) => {
          if (ex.id !== sessionExerciseId) return ex;

          const exMeta = exercisesList.find((e) => e.id === ex.exerciseId) || ex.exercise;
          const resolved = resolveExerciseConfig({
            exercise: exMeta,
            sessionExercise: ex,
            preferences,
          });

          const isBodyweightOnly = resolved.loadingType === "bodyweight";
          const lastSet = ex.sets[ex.sets.length - 1];
          const workingSetsSoFar = ex.sets.filter((s) => isWorkingSetType(s.setType));
          const nextWorkingIndex = workingSetsSoFar.length; // 0-based

          let targetWeight = isBodyweightOnly ? 0 : lastSet ? lastSet.weight : 0;
          let targetReps = resolved.minReps;
          let previousWeight: number | null = null;
          let previousReps: number | null = null;
          let progressionReason: SetLogItem["progressionReason"] = "FIRST_TIME";

          if (isWorkingSetType(setType)) {
            const prevWorkingSets = getLatestCompletedWorkingSets(
              historySessions,
              ex.exerciseId
            );
            const matchedPrev = prevWorkingSets[nextWorkingIndex];
            const lastWorkingTarget =
              workingSetsSoFar[workingSetsSoFar.length - 1]?.targetReps ?? null;

            const fallbackTarget =
              lastWorkingTarget !== null
                ? Math.max(1, lastWorkingTarget - 2)
                : Math.max(1, resolved.minReps - nextWorkingIndex * 2);

            const suggestion = calculateProgression({
              exerciseId: ex.exerciseId,
              setNumber: nextWorkingIndex + 1,
              minReps: resolved.minReps,
              maxReps: resolved.maxReps,
              increment: resolved.progressionIncrement,
              loadingType: resolved.loadingType,
              previousWeight: isBodyweightOnly ? 0 : matchedPrev?.weight ?? targetWeight,
              previousReps: matchedPrev?.reps ?? null,
              fallbackTargetReps: fallbackTarget,
              progressionEnabled: preferences.progressionSuggestionsEnabled,
            });

            targetWeight = isBodyweightOnly
              ? 0
              : suggestion.targetWeight > 0 || resolved.loadingType === "assisted"
                ? suggestion.targetWeight
                : targetWeight;
            targetReps = suggestion.targetReps;
            previousWeight = isBodyweightOnly ? null : matchedPrev?.weight ?? null;
            previousReps = matchedPrev?.reps ?? null;
            progressionReason = suggestion.reasonType;
          } else if (setType === "warmup") {
            targetWeight =
              !isBodyweightOnly && targetWeight > 0
                ? Math.round((targetWeight * 0.6) / 2.5) * 2.5
                : 0;
            targetReps = Math.min(resolved.minReps, 10);
          } else if (setType === "drop") {
            targetWeight =
              !isBodyweightOnly && targetWeight > 0
                ? Math.max(0, Math.round((targetWeight * 0.75) / 2.5) * 2.5)
                : 0;
            targetReps = resolved.maxReps;
          }

          const newSet: SetLogItem = {
            id: crypto.randomUUID(),
            sessionExerciseId,
            sessionId: activeSession.id,
            exerciseId: ex.exerciseId,
            setNumber: ex.sets.length + 1,
            setType,
            weight: targetWeight,
            reps: 0,
            previousWeight,
            previousReps,
            targetWeight,
            targetReps,
            progressionReason,
            isCompleted: false,
          };

          return {
            ...ex,
            sets: [...ex.sets, newSet],
          };
        });

        const updatedSession: WorkoutSessionItem = {
          ...activeSession,
          exercises: updatedExercises,
          updatedAt: Date.now(),
        };

        set({
          activeSession: updatedSession,
          syncStatus: "pending",
        });

        persistActiveLocallyAndCloud(updatedSession, get().setSyncStatus);
      },

      deleteSetFromExercise: (sessionExerciseId, setId) => {
        const { activeSession } = get();
        if (!activeSession) return;

        const updatedExercises = activeSession.exercises.map((ex) => {
          if (ex.id !== sessionExerciseId) return ex;
          const filteredSets = ex.sets.filter((s) => s.id !== setId);
          const renumbered = filteredSets.map((s, idx) => ({
            ...s,
            setNumber: idx + 1,
          }));
          return {
            ...ex,
            sets: renumbered,
          };
        });

        const updatedSession: WorkoutSessionItem = {
          ...activeSession,
          exercises: updatedExercises,
          updatedAt: Date.now(),
        };

        set({
          activeSession: updatedSession,
          syncStatus: "pending",
        });

        void saveActiveWorkoutOffline(updatedSession);
        deleteSetLogFromSupabase(setId).catch(() => {});
      },

      updateSet: (sessionExerciseId, setId, updates) => {
        const { activeSession } = get();
        if (!activeSession) return;

        const updatedExercises = activeSession.exercises.map((ex) => {
          if (ex.id !== sessionExerciseId) return ex;
          return {
            ...ex,
            sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...updates } : s)),
          };
        });

        const updatedSession: WorkoutSessionItem = {
          ...activeSession,
          exercises: updatedExercises,
          updatedAt: Date.now(),
        };

        set({
          activeSession: updatedSession,
          syncStatus: "pending",
        });

        void saveActiveWorkoutOffline(updatedSession);
      },

      toggleSetCompleted: (sessionExerciseId, setId) => {
        const { activeSession } = get();
        if (!activeSession) return { ok: false, error: "No active session" };

        let shouldStartTimer = false;
        let completedSetNum: number | undefined;
        let resolvedRestSeconds = 90;
        let resolvedExerciseName: string | undefined;
        let validationError: string | undefined;

        const exercisesList = useExerciseStore.getState().exercises;
        const preferences = usePreferencesStore.getState().preferences;

        const targetEx = activeSession.exercises.find((ex) => ex.id === sessionExerciseId);
        const targetSet = targetEx?.sets.find((s) => s.id === setId);
        if (!targetEx || !targetSet) {
          return { ok: false, error: "Set not found" };
        }

        const exMeta = exercisesList.find((e) => e.id === targetEx.exerciseId) || targetEx.exercise;
        const resolved = resolveExerciseConfig({
          exercise: exMeta,
          sessionExercise: targetEx,
          preferences,
        });

        if (!targetSet.isCompleted) {
          const check = validateSetCompletion(targetSet, resolved.loadingType);
          if (!check.valid) {
            validationError = check.error;
            return { ok: false, error: validationError };
          }
        }

        const updatedExercises = activeSession.exercises.map((ex) => {
          if (ex.id !== sessionExerciseId) return ex;

          return {
            ...ex,
            sets: ex.sets.map((s) => {
              if (s.id === setId) {
                const nextStatus = !s.isCompleted;
                if (nextStatus) {
                  shouldStartTimer = true;
                  completedSetNum = s.setNumber;
                  resolvedRestSeconds = resolved.restDuration;
                  resolvedExerciseName = exMeta?.name;
                }
                return { ...s, isCompleted: nextStatus };
              }
              return s;
            }),
          };
        });

        const updatedSession: WorkoutSessionItem = {
          ...activeSession,
          exercises: updatedExercises,
          updatedAt: Date.now(),
        };

        set({
          activeSession: updatedSession,
          syncStatus: "pending",
        });

        persistActiveLocallyAndCloud(updatedSession, get().setSyncStatus);

        if (shouldStartTimer) {
          get().startRestTimer(resolvedRestSeconds, resolvedExerciseName, completedSetNum);
        }

        return { ok: true };
      },

      startRestTimer: (seconds, exerciseName, setNumber) => {
        const safeSeconds = Math.max(1, Math.round(seconds));
        const endsAt = Date.now() + safeSeconds * 1000;
        set({
          restTimer: {
            remainingSeconds: safeSeconds,
            totalSeconds: safeSeconds,
            isRunning: true,
            endsAt,
            remainingMsWhenPaused: null,
            notifiedForEndsAt: null,
            exerciseName,
            setNumber,
          },
        });
      },

      pauseRestTimer: () => {
        const { restTimer } = get();
        if (!restTimer.isRunning) return;
        const remMs = computeRestRemainingMs(restTimer, Date.now());
        set({
          restTimer: {
            ...restTimer,
            isRunning: false,
            endsAt: null,
            remainingMsWhenPaused: remMs,
            remainingSeconds: Math.ceil(remMs / 1000),
          },
        });
      },

      resumeRestTimer: () => {
        const { restTimer } = get();
        if (restTimer.isRunning) return;
        const remMs =
          restTimer.remainingMsWhenPaused ?? restTimer.remainingSeconds * 1000;
        if (remMs <= 0) return;
        const endsAt = Date.now() + remMs;
        set({
          restTimer: {
            ...restTimer,
            isRunning: true,
            endsAt,
            remainingMsWhenPaused: null,
            notifiedForEndsAt: null,
          },
        });
      },

      resetRestTimer: () => {
        set({ restTimer: EMPTY_REST_TIMER });
      },

      addRestSeconds: (seconds) => {
        const { restTimer } = get();
        const deltaMs = seconds * 1000;
        if (restTimer.isRunning && restTimer.endsAt) {
          const nextEndsAt = restTimer.endsAt + deltaMs;
          const remMs = Math.max(0, nextEndsAt - Date.now());
          set({
            restTimer: {
              ...restTimer,
              endsAt: nextEndsAt,
              remainingSeconds: Math.ceil(remMs / 1000),
              totalSeconds: restTimer.totalSeconds + seconds,
              notifiedForEndsAt: null,
            },
          });
        } else {
          const baseMs =
            restTimer.remainingMsWhenPaused ?? restTimer.remainingSeconds * 1000;
          const nextMs = Math.max(0, baseMs + deltaMs);
          set({
            restTimer: {
              ...restTimer,
              remainingMsWhenPaused: nextMs,
              remainingSeconds: Math.ceil(nextMs / 1000),
              totalSeconds: restTimer.totalSeconds + seconds,
            },
          });
        }
      },

      tickRestTimer: () => {
        get().syncTimersNow();
      },

      setSyncStatus: (status) => set({ syncStatus: status }),
    }),
    {
      name: "liftr-workout-storage",
      version: 3,
      migrate: (persistedState: unknown) => {
        const prev = persistedState as Partial<WorkoutStore> | undefined;
        return {
          activeSession: prev?.activeSession || null,
          syncStatus: prev?.syncStatus || "synced",
          elapsedSeconds: prev?.elapsedSeconds || 0,
          restTimer: prev?.restTimer || EMPTY_REST_TIMER,
        };
      },
      storage: createJSONStorage(() => localStorage),
    }
  )
);
