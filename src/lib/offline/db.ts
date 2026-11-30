import { openDB, DBSchema, IDBPDatabase } from "idb";
import { WorkoutSessionItem } from "@/types";

export type SyncEntityType =
  | "workout"
  | "weight"
  | "measurement"
  | "food_item"
  | "food_item_delete"
  | "meal_log"
  | "meal_log_delete"
  | "meal_item_delete"
  | "nutrition_target"
  | "water_log"
  | "water_log_delete"
  | "water_target"
  | "step_log"
  | "activity_log"
  | "activity_log_delete"
  | "saved_meal"
  | "saved_meal_delete"
  | "prep_exercise"
  | "prep_exercise_delete"
  | "workout_routine"
  | "workout_routine_delete";

interface LiftrDB extends DBSchema {
  active_workout: {
    key: string;
    value: WorkoutSessionItem;
  };
  sync_queue: {
    key: string;
    value: {
      id: string;
      userId: string;
      action: "create" | "update" | "delete";
      entityType: SyncEntityType;
      payload: unknown;
      createdAt: string;
      idempotencyKey: string;
    };
  };
}

const DB_NAME = "liftr_offline_db";
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<LiftrDB>> | null = null;

function getActiveWorkoutKey(userId: string): string {
  return `active_${userId}`;
}

export function getDB() {
  if (typeof window === "undefined") return null;

  if (!dbPromise) {
    dbPromise = openDB<LiftrDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("active_workout")) {
          db.createObjectStore("active_workout");
        }
        if (!db.objectStoreNames.contains("sync_queue")) {
          db.createObjectStore("sync_queue", { keyPath: "id" });
        }
      },
    });
  }

  return dbPromise;
}

/**
 * Persists active workout locally to IndexedDB keyed strictly by owner userId.
 */
export async function saveActiveWorkoutOffline(session: WorkoutSessionItem): Promise<void> {
  if (!session.userId) return;
  try {
    const db = await getDB();
    if (!db) return;
    const now = Date.now();
    const record: WorkoutSessionItem = {
      ...session,
      lastPersistedAt: now,
      updatedAt: session.updatedAt ?? now,
    };
    await db.put("active_workout", record, getActiveWorkoutKey(session.userId));
  } catch {
    // Ignore IndexedDB quota/private-mode errors gracefully
  }
}

/**
 * Loads active workout from IndexedDB strictly for expectedUserId.
 * Supports migrating legacy `"current"` key if it matches expectedUserId.
 */
export async function loadActiveWorkoutOffline(
  expectedUserId: string
): Promise<WorkoutSessionItem | undefined> {
  if (!expectedUserId) return undefined;
  try {
    const db = await getDB();
    if (!db) return undefined;

    const scoped = await db.get("active_workout", getActiveWorkoutKey(expectedUserId));
    if (scoped) {
      if (scoped.userId !== expectedUserId) {
        await db.delete("active_workout", getActiveWorkoutKey(expectedUserId));
        return undefined;
      }
      return scoped;
    }

    // Legacy key cleanup/migration guard
    const legacy = await db.get("active_workout", "current");
    if (legacy) {
      await db.delete("active_workout", "current");
      if (legacy.userId === expectedUserId) {
        await db.put("active_workout", legacy, getActiveWorkoutKey(expectedUserId));
        return legacy;
      }
    }

    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Clears active workout from IndexedDB upon completion or explicit discard.
 */
export async function clearActiveWorkoutOffline(userId?: string): Promise<void> {
  try {
    const db = await getDB();
    if (!db) return;
    if (userId) {
      await db.delete("active_workout", getActiveWorkoutKey(userId));
    }
    await db.delete("active_workout", "current");
  } catch {
    // Ignore IndexedDB cleanup errors
  }
}

/**
 * Enqueues a sync operation tagged with owner userId and idempotency key.
 * Deduplicates identical idempotencyKey entries so the queue always holds the latest payload.
 */
export async function queueSyncOperation(operation: {
  userId: string;
  action: "create" | "update" | "delete";
  entityType: SyncEntityType;
  payload: unknown;
  idempotencyKey: string;
}): Promise<void> {
  if (!operation.userId) return;
  try {
    const db = await getDB();
    if (!db) return;

    // Replace any existing queued item with the same userId + idempotencyKey
    const existing = await db.getAll("sync_queue");
    const dup = existing.find(
      (item) =>
        item.userId === operation.userId &&
        item.idempotencyKey === operation.idempotencyKey
    );

    const id = dup ? dup.id : crypto.randomUUID();
    await db.put("sync_queue", {
      id,
      ...operation,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Ignore IndexedDB write errors
  }
}

/**
 * Returns all pending offline sync operations belonging to expectedUserId.
 */
export async function getPendingSyncOperations(expectedUserId: string) {
  if (!expectedUserId) return [];
  try {
    const db = await getDB();
    if (!db) return [];
    const all = await db.getAll("sync_queue");
    return all
      .filter((op) => op.userId === expectedUserId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  } catch {
    return [];
  }
}

/**
 * Removes a successfully synchronized operation from the IndexedDB sync queue.
 */
export async function removeSyncOperation(id: string): Promise<void> {
  try {
    const db = await getDB();
    if (!db) return;
    await db.delete("sync_queue", id);
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Clears all offline IndexedDB stores (only when explicitly requested).
 */
export async function clearAllOfflineData(): Promise<void> {
  try {
    const db = await getDB();
    if (!db) return;
    await db.clear("active_workout");
    await db.clear("sync_queue");
  } catch {
    // Ignore IndexedDB errors when restricted in private/sandbox contexts
  }
}

export function getActiveClientUserId(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem("liftr_session_owner_uid") || "";
  } catch {
    return "";
  }
}
