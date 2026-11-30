import { useBodyStore } from "@/stores/useBodyStore";
import { useExerciseStore } from "@/stores/useExerciseStore";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { usePlanStore } from "@/stores/usePlanStore";
import { useWorkoutStore } from "@/stores/useWorkoutStore";
import { usePreferencesStore, DEFAULT_USER_PREFERENCES } from "@/stores/usePreferencesStore";
import { clearAllOfflineData } from "@/lib/offline/db";
import { clearHydrationCache } from "@/lib/sync/hydration";
import { DEFAULT_SYSTEM_EXERCISES } from "@/lib/constants/defaultExercises";

const OWNER_UID_KEY = "liftr_session_owner_uid";

const PERSISTED_STORE_KEYS = [
  "liftr-body-storage",
  "liftr-exercises-storage",
  "liftr-history-storage",
  "liftr-plans-storage",
  "liftr-workout-storage",
  "liftr-preferences-storage",
];

/**
 * Returns the authenticated owner userId persisted for the current browser session.
 */
export function getActiveClientUserId(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(OWNER_UID_KEY) || "";
  } catch {
    return "";
  }
}

/**
 * Purges in-memory Zustand state and localStorage caches on logout/account switch.
 * IndexedDB records are strictly partitioned by `userId` (`active_${userId}` & `sync_queue.userId`),
 * so unfinished offline workouts and unsynchronized items are safely preserved for the owning user
 * unless `clearIndexedDB: true` is explicitly passed.
 */
export function clearAllUserBrowserData(options?: { clearIndexedDB?: boolean }): void {
  if (typeof window === "undefined") return;

  clearHydrationCache();

  try {
    useWorkoutStore.setState({
      activeSession: null,
      syncStatus: "synced",
      elapsedSeconds: 0,
      restTimer: {
        remainingSeconds: 0,
        totalSeconds: 0,
        isRunning: false,
        endsAt: null,
        remainingMsWhenPaused: null,
        notifiedForEndsAt: null,
      },
    });
    useHistoryStore.setState({
      sessions: [],
      personalRecords: [],
    });
    usePlanStore.setState({
      plans: [],
    });
    useExerciseStore.setState({
      exercises: DEFAULT_SYSTEM_EXERCISES,
    });
    useBodyStore.setState({
      userBodyProfile: {
        id: "profile-default",
        userId: "",
        height: null,
        heightUnit: "cm",
        startingWeight: null,
        targetWeight: null,
        targetDate: null,
        goalType: "maintenance",
      },
      weightLogs: [],
      bodyMeasurements: [],
    });
    usePreferencesStore.setState({
      preferences: DEFAULT_USER_PREFERENCES,
    });
  } catch {
    // Ignore store reset errors
  }

  try {
    PERSISTED_STORE_KEYS.forEach((key) => localStorage.removeItem(key));
    localStorage.removeItem(OWNER_UID_KEY);
  } catch {
    // Ignore storage access errors
  }

  if (options?.clearIndexedDB) {
    void clearAllOfflineData();
  }
}

/**
 * Verifies localStorage/IndexedDB ownership matches the authenticated Supabase userId.
 * If another user (or an unowned pre-migration store) was cached, wipes all client data first.
 */
export function reconcileClientSessionOwner(activeUserId: string | null | undefined): void {
  if (typeof window === "undefined") return;

  if (!activeUserId) {
    clearAllUserBrowserData();
    return;
  }

  try {
    const storedUid = localStorage.getItem(OWNER_UID_KEY);
    if (storedUid !== activeUserId) {
      clearAllUserBrowserData();
      localStorage.setItem(OWNER_UID_KEY, activeUserId);
    }
  } catch {
    // Ignore storage errors
  }
}
