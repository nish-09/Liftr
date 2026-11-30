"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

/**
 * Manages the Screen Wake Lock API safely for active workouts.
 * Automatically reacquires when returning to visibility and releases on deactivation.
 */
export function useWakeLock(shouldKeepAwake: boolean) {
  const [isSupported, setIsSupported] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    setIsSupported(
      typeof navigator !== "undefined" &&
        "wakeLock" in navigator &&
        typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock
          ?.request === "function"
    );
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (sentinelRef.current) {
      try {
        if (!sentinelRef.current.released) {
          await sentinelRef.current.release();
        }
      } catch {
        // Ignore release errors
      }
      sentinelRef.current = null;
    }
    setIsActive(false);
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      return false;
    }
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return false;
    }
    try {
      const nav = navigator as unknown as {
        wakeLock: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock.request("screen");
      sentinelRef.current = sentinel;
      setIsActive(true);
      sentinel.addEventListener?.("release", () => {
        setIsActive(false);
      });
      return true;
    } catch {
      setIsActive(false);
      return false;
    }
  }, []);

  useEffect(() => {
    if (shouldKeepAwake && isSupported) {
      void requestWakeLock();
    } else {
      void releaseWakeLock();
    }

    return () => {
      void releaseWakeLock();
    };
  }, [shouldKeepAwake, isSupported, requestWakeLock, releaseWakeLock]);

  useEffect(() => {
    if (!shouldKeepAwake || !isSupported) return;

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void requestWakeLock();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pageshow", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pageshow", handleVisibility);
    };
  }, [shouldKeepAwake, isSupported, requestWakeLock]);

  return {
    isSupported,
    isActive,
    requestWakeLock,
    releaseWakeLock,
  };
}
