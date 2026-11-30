import { WorkoutSessionItem } from "@/types";

export interface RecoveryInput {
  authenticatedUserId: string;
  localIndexedDbSession: WorkoutSessionItem | null;
  zustandSession: WorkoutSessionItem | null;
  cloudActiveSession: WorkoutSessionItem | null;
  cloudCompletedIds: Set<string>;
  cloudDiscardedIds: Set<string>;
}

export interface RecoveryDecision {
  session: WorkoutSessionItem | null;
  source: "local" | "cloud" | "none";
  shouldClearLocal: boolean;
  shouldSyncToCloud: boolean;
  reason: string;
}

function getEffectiveTimestamp(s: WorkoutSessionItem | null): number {
  if (!s) return 0;
  return (
    s.updatedAt ??
    s.lastPersistedAt ??
    s.pausedAt ??
    s.currentSegmentStartedAt ??
    (s.startedAt ? new Date(s.startedAt).getTime() : 0)
  );
}

function isOwnedAndValid(
  s: WorkoutSessionItem | null,
  authenticatedUserId: string
): s is WorkoutSessionItem {
  if (!s || !s.id || !authenticatedUserId) return false;
  if (s.userId && s.userId !== authenticatedUserId) return false;
  return s.status === "active" || s.status === "paused";
}

/**
 * Deterministic Multi-Source Active Workout Recovery & Conflict Resolver
 *
 * Priority rules:
 * 1. Enforce strict userId ownership (reject foreign user sessions).
 * 2. Never resurrect workouts already completed or discarded in Supabase.
 * 3. Merge Zustand & IndexedDB local candidates by latest timestamp.
 * 4. When both local & cloud active sessions exist:
 *    - Prefer local if local has unsynchronized mutations (`updatedAt > lastSyncedAt` or `localTs > cloudTs`).
 *    - Prefer cloud if cloud is newer (e.g., cross-device progress/pause/resume).
 */
export function resolveActiveWorkoutRecovery(input: RecoveryInput): RecoveryDecision {
  const {
    authenticatedUserId,
    localIndexedDbSession,
    zustandSession,
    cloudActiveSession,
    cloudCompletedIds,
    cloudDiscardedIds,
  } = input;

  if (!authenticatedUserId) {
    return {
      session: null,
      source: "none",
      shouldClearLocal: false,
      shouldSyncToCloud: false,
      reason: "No authenticated user",
    };
  }

  // Filter out foreign or non-active sessions
  const validLocalIdb = isOwnedAndValid(localIndexedDbSession, authenticatedUserId)
    ? { ...localIndexedDbSession, userId: authenticatedUserId }
    : null;
  const validZustand = isOwnedAndValid(zustandSession, authenticatedUserId)
    ? { ...zustandSession, userId: authenticatedUserId }
    : null;
  const validCloud = isOwnedAndValid(cloudActiveSession, authenticatedUserId)
    ? { ...cloudActiveSession, userId: authenticatedUserId }
    : null;

  // Pick newest local candidate between IndexedDB and Zustand
  let bestLocal: WorkoutSessionItem | null = null;
  if (validLocalIdb && validZustand) {
    bestLocal =
      getEffectiveTimestamp(validLocalIdb) >= getEffectiveTimestamp(validZustand)
        ? validLocalIdb
        : validZustand;
  } else {
    bestLocal = validLocalIdb || validZustand;
  }

  // Edge case: local workout was completed or discarded on another device
  if (
    bestLocal &&
    (cloudCompletedIds.has(bestLocal.id) || cloudDiscardedIds.has(bestLocal.id))
  ) {
    if (validCloud && validCloud.id !== bestLocal.id) {
      return {
        session: validCloud,
        source: "cloud",
        shouldClearLocal: false,
        shouldSyncToCloud: false,
        reason: "Stale local workout completed/discarded on another device; restored newer cloud session",
      };
    }
    return {
      session: null,
      source: "none",
      shouldClearLocal: true,
      shouldSyncToCloud: false,
      reason: "Cached local workout was already completed or discarded in Supabase",
    };
  }

  // Case 1: Only local exists (created offline or before initial sync)
  if (bestLocal && !validCloud) {
    return {
      session: bestLocal,
      source: "local",
      shouldClearLocal: false,
      shouldSyncToCloud: true,
      reason: "Recovered unfinished local workout (not yet in cloud)",
    };
  }

  // Case 2: Only cloud exists (browser closed/cleared, device switch, or logout/login)
  if (!bestLocal && validCloud) {
    return {
      session: validCloud,
      source: "cloud",
      shouldClearLocal: false,
      shouldSyncToCloud: false,
      reason: "Recovered active workout from Supabase cloud",
    };
  }

  // Case 3: Both local and cloud exist
  if (bestLocal && validCloud) {
    const localTs = getEffectiveTimestamp(bestLocal);
    const cloudTs = getEffectiveTimestamp(validCloud);
    const localUnsynced = (bestLocal.updatedAt ?? 0) > (bestLocal.lastSyncedAt ?? 0);

    if (bestLocal.id === validCloud.id) {
      if (localUnsynced && localTs >= cloudTs) {
        return {
          session: bestLocal,
          source: "local",
          shouldClearLocal: false,
          shouldSyncToCloud: true,
          reason: "Local active session has newer unsynchronized edits",
        };
      }
      if (cloudTs > localTs) {
        return {
          session: validCloud,
          source: "cloud",
          shouldClearLocal: false,
          shouldSyncToCloud: false,
          reason: "Cloud active session is newer than local cache",
        };
      }
      return {
        session: bestLocal,
        source: "local",
        shouldClearLocal: false,
        shouldSyncToCloud: localUnsynced,
        reason: "Local and cloud sessions aligned",
      };
    }

    // Different session IDs: pick whichever was updated most recently
    if (localTs >= cloudTs) {
      return {
        session: bestLocal,
        source: "local",
        shouldClearLocal: false,
        shouldSyncToCloud: true,
        reason: "Selected newer local session over older cloud session",
      };
    }

    return {
      session: validCloud,
      source: "cloud",
      shouldClearLocal: false,
      shouldSyncToCloud: false,
      reason: "Selected newer cloud session over older local session",
    };
  }

  return {
    session: null,
    source: "none",
    shouldClearLocal: Boolean(localIndexedDbSession && !validLocalIdb),
    shouldSyncToCloud: false,
    reason: "No active workout found",
  };
}
