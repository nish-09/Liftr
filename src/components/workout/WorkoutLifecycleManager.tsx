"use client";

import { useEffect } from "react";
import { useWorkoutStore } from "@/stores/useWorkoutStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useDashboardUser } from "@/components/common/UserContext";
import { useWakeLock } from "@/hooks/useWakeLock";
import { flushOfflineSyncQueue } from "@/lib/sync/supabaseSync";

/**
 * Single centralized lifecycle manager for:
 * 1. Timestamp-based overall workout & rest timer UI updates (no duplicate intervals).
 * 2. Background / screen-lock catch-up (visibilitychange, pageshow, focus, online).
 * 3. Offline queue synchronization on reconnect.
 * 4. Optional Screen Wake Lock while workout is active.
 */
export default function WorkoutLifecycleManager() {
  const { userId } = useDashboardUser();
  const activeSessionStatus = useWorkoutStore((s) => s.activeSession?.status ?? null);
  const restRunning = useWorkoutStore((s) => s.restTimer.isRunning);
  const syncTimersNow = useWorkoutStore((s) => s.syncTimersNow);
  const keepScreenAwake = usePreferencesStore(
    (s) => Boolean(s.preferences.keepScreenAwake)
  );

  // Manage Screen Wake Lock strictly when a workout is actively running and enabled
  useWakeLock(activeSessionStatus === "active" && keepScreenAwake);

  // Single display update interval (only runs when workout or rest timer is active)
  useEffect(() => {
    syncTimersNow();

    if (activeSessionStatus !== "active" && !restRunning) {
      return;
    }

    const interval = setInterval(() => {
      syncTimersNow();
    }, 1000);

    return () => clearInterval(interval);
  }, [activeSessionStatus, restRunning, syncTimersNow]);

  // Background, screen-lock, tab switch, and reconnect listeners
  useEffect(() => {
    const handleResumeSync = () => {
      syncTimersNow();
    };

    const handleOnline = () => {
      syncTimersNow();
      if (userId) {
        void flushOfflineSyncQueue(userId);
      }
    };

    document.addEventListener("visibilitychange", handleResumeSync);
    window.addEventListener("pageshow", handleResumeSync);
    window.addEventListener("focus", handleResumeSync);
    window.addEventListener("online", handleOnline);

    return () => {
      document.removeEventListener("visibilitychange", handleResumeSync);
      window.removeEventListener("pageshow", handleResumeSync);
      window.removeEventListener("focus", handleResumeSync);
      window.removeEventListener("online", handleOnline);
    };
  }, [syncTimersNow, userId]);

  return null;
}
