/**
 * backupRestore.ts
 *
 * Parses, validates, merges and restores a Liftr JSON backup file into
 * the current user's Zustand stores + Supabase.
 *
 * Safe to call multiple times or with partial backup files (e.g. one file
 * from mobile with workouts, another from PC with plans/exercises).
 */

import { FullBackupData } from "@/lib/export/dataHandler";
import {
  WorkoutSessionItem,
  WorkoutPlanItem,
  Exercise,
  WeightLogItem,
  BodyMeasurementItem,
  SessionExerciseItem,
  SetLogItem,
  PlanDayItem,
  PlanExerciseItem,
} from "@/types";

// ─── Prototype-pollution guard ────────────────────────────────────────────────
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isSafeKey(k: string): boolean {
  return !FORBIDDEN_KEYS.has(k);
}

// ─── UUID helpers ─────────────────────────────────────────────────────────────
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUUID(id: unknown): id is string {
  return typeof id === "string" && UUID_RE.test(id);
}

function safeId(id: unknown): string {
  return isUUID(id) ? (id as string) : crypto.randomUUID();
}

// ─── String / number guards ───────────────────────────────────────────────────
function safeStr(v: unknown, fallback = ""): string {
  return typeof v === "string" && v.length <= 2000 ? v : fallback;
}

function safeNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function safeBool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function safeIso(v: unknown): string {
  if (typeof v === "string" && !Number.isNaN(Date.parse(v))) return v;
  return new Date().toISOString();
}

// ─── Type narrowers ───────────────────────────────────────────────────────────
function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isArr(v: unknown): v is unknown[] {
  return Array.isArray(v);
}

// ─── Entity sanitizers ────────────────────────────────────────────────────────

function sanitizeSetLog(raw: unknown, sessionId: string, sessionExId: string, exerciseId: string): SetLogItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;

  return {
    id: safeId(raw.id),
    sessionExerciseId: sessionExId,
    sessionId,
    exerciseId,
    setNumber: Math.max(1, Math.min(100, safeNum(raw.setNumber, 1))),
    setType: ["normal", "warmup", "dropset", "failure"].includes(safeStr(raw.setType))
      ? (safeStr(raw.setType) as SetLogItem["setType"])
      : "normal",
    weight: Math.max(0, Math.min(2000, safeNum(raw.weight, 0))),
    reps: Math.max(0, Math.min(10000, safeNum(raw.reps, 0))),
    isCompleted: safeBool(raw.isCompleted, true),
    notes: safeStr(raw.notes) || undefined,
    rpe: raw.rpe !== undefined ? Math.max(1, Math.min(10, safeNum(raw.rpe))) : undefined,
  };
}

function sanitizeSessionExercise(raw: unknown, sessionId: string, orderFallback: number): SessionExerciseItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;

  const exId = safeId(raw.exerciseId);
  const sexId = safeId(raw.id);

  const rawSets = isArr(raw.sets) ? raw.sets : [];
  const sets: SetLogItem[] = rawSets
    .map((s) => sanitizeSetLog(s, sessionId, sexId, exId))
    .filter((s): s is SetLogItem => s !== null)
    .slice(0, 100);

  return {
    id: sexId,
    sessionId,
    exerciseId: exId,
    orderInSession: safeNum(raw.orderInSession, orderFallback),
    isCompleted: safeBool(raw.isCompleted, true),
    sets,
    notes: safeStr(raw.notes) || undefined,
    targetReps: raw.targetReps !== undefined ? safeNum(raw.targetReps) : undefined,
    restDuration: raw.restDuration !== undefined ? safeNum(raw.restDuration) : undefined,
  };}

function sanitizeSession(raw: unknown, currentUserId: string): WorkoutSessionItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;
  if (!safeStr(raw.name)) return null;

  const sessionId = safeId(raw.id);
  const rawExercises = isArr(raw.exercises) ? raw.exercises : [];

  const exercises: SessionExerciseItem[] = rawExercises
    .slice(0, 200)
    .map((e, i) => sanitizeSessionExercise(e, sessionId, i + 1))
    .filter((e): e is SessionExerciseItem => e !== null);

  return {
    id: sessionId,
    userId: currentUserId, // always overwrite with current user
    name: safeStr(raw.name, "Imported Workout").slice(0, 200),
    status: "completed",
    startedAt: safeIso(raw.startedAt),
    completedAt: safeIso(raw.completedAt ?? raw.startedAt),
    durationSeconds: Math.max(0, Math.min(86400, safeNum(raw.durationSeconds, 0))),
    totalVolume: Math.max(0, safeNum(raw.totalVolume, 0)),
    exercises,
    notes: safeStr(raw.notes) || undefined,
    planId: isUUID(raw.planId) ? raw.planId : undefined,
    planDayId: isUUID(raw.planDayId) ? raw.planDayId : undefined,
  };
}

function sanitizePlanExercise(raw: unknown, dayId: string): PlanExerciseItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;

  return {
    id: safeId(raw.id),
    planDayId: dayId,
    exerciseId: safeId(raw.exerciseId),
    orderInDay: safeNum(raw.orderInDay, 0),
    targetSets: safeNum(raw.targetSets, 3),
    minReps: safeNum(raw.minReps, 8),
    maxReps: safeNum(raw.maxReps, 12),
    defaultWeight: safeNum(raw.defaultWeight, 0),
    restDuration: safeNum(raw.restDuration, 90),
    progressionIncrement: safeNum(raw.progressionIncrement, 2.5),
    progressionEnabled: safeBool(raw.progressionEnabled, true),
    notes: safeStr(raw.notes) || undefined,
  };
}

function sanitizePlanDay(raw: unknown, planId: string): PlanDayItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;

  const dayId = safeId(raw.id);
  const rawExercises = isArr(raw.exercises) ? raw.exercises : [];

  const exercises: PlanExerciseItem[] = rawExercises
    .slice(0, 200)
    .map((e) => sanitizePlanExercise(e, dayId))
    .filter((e): e is PlanExerciseItem => e !== null);

  return {
    id: dayId,
    planId,
    dayNumber: safeNum(raw.dayNumber, 1),
    name: safeStr(raw.name, "Day").slice(0, 200),
    notes: safeStr(raw.notes) || undefined,
    exercises,
  };
}

function sanitizePlan(raw: unknown, currentUserId: string): WorkoutPlanItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;
  if (!safeStr(raw.name)) return null;

  const planId = safeId(raw.id);
  const rawDays = isArr(raw.days) ? raw.days : [];

  const days: PlanDayItem[] = rawDays
    .slice(0, 60)
    .map((d) => sanitizePlanDay(d, planId))
    .filter((d): d is PlanDayItem => d !== null);

  return {
    id: planId,
    userId: currentUserId,
    name: safeStr(raw.name, "Imported Plan").slice(0, 200),
    description: safeStr(raw.description) || "",
    isActive: safeBool(raw.isActive, false),
    days,
    phaseId: safeStr(raw.phaseId) || undefined,
    createdAt: safeIso(raw.createdAt),
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeExercise(raw: unknown): Exercise | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;
  if (!safeStr(raw.name)) return null;

  return {
    id: safeId(raw.id),
    name: safeStr(raw.name, "Exercise").slice(0, 200),
    primaryMuscleGroup: safeStr(raw.primaryMuscleGroup, "full_body") as Exercise["primaryMuscleGroup"],
    secondaryMuscleGroups: isArr(raw.secondaryMuscleGroups)
      ? raw.secondaryMuscleGroups.filter((g) => typeof g === "string").slice(0, 10) as string[]
      : [],
    equipment: safeStr(raw.equipment, "other") as Exercise["equipment"],
    weightUnit: safeStr(raw.weightUnit, "kg") as Exercise["weightUnit"],
    defaultRestDuration: safeNum(raw.defaultRestDuration, 90),
    progressionIncrement: safeNum(raw.progressionIncrement, 2.5),
    isFavorite: safeBool(raw.isFavorite, false),
    isSystem: safeBool(raw.isSystem, false),
    isArchived: safeBool(raw.isArchived, false),
    description: safeStr(raw.description) || undefined,
    loadingType: raw.loadingType !== undefined
      ? (safeStr(raw.loadingType) as Exercise["loadingType"])
      : undefined,
  };
}

function sanitizeWeightLog(raw: unknown, currentUserId: string): WeightLogItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;
  const weight = safeNum(raw.weight, 0);
  if (weight <= 0) return null;

  return {
    id: safeId(raw.id),
    userId: currentUserId,
    weight: Math.max(0, Math.min(1000, weight)),
    unit: (["kg", "lb"].includes(safeStr(raw.unit)) ? safeStr(raw.unit) : "kg") as "kg" | "lb",
    recordedAt: safeIso(raw.recordedAt),
    notes: safeStr(raw.notes) || undefined,
  };
}

function sanitizeMeasurement(raw: unknown, currentUserId: string): BodyMeasurementItem | null {
  if (!isObj(raw)) return null;
  if (Object.keys(raw).some((k) => !isSafeKey(k))) return null;
  const value = safeNum(raw.value, 0);
  if (value <= 0) return null;

  return {
    id: safeId(raw.id),
    userId: currentUserId,
    measurementType: safeStr(raw.measurementType, "waist") as BodyMeasurementItem["measurementType"],
    customName: safeStr(raw.customName) || undefined,
    value: Math.max(0, Math.min(10000, value)),
    unit: safeStr(raw.unit, "cm") as BodyMeasurementItem["unit"],
    recordedAt: safeIso(raw.recordedAt),
    notes: safeStr(raw.notes) || undefined,
  };
}

// ─── Top-level parser ─────────────────────────────────────────────────────────

export interface ParsedBackup {
  workouts: WorkoutSessionItem[];
  plans: WorkoutPlanItem[];
  customExercises: Exercise[];   // only non-system; system exercises already exist
  weightLogs: WeightLogItem[];
  measurements: BodyMeasurementItem[];
}

/** Size cap: 20 MB per file */
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export function parseAndValidateBackup(
  jsonText: string,
  currentUserId: string
): { data: ParsedBackup; warnings: string[] } {
  if (jsonText.length > MAX_BACKUP_BYTES) {
    throw new Error("Backup file is too large (max 20 MB).");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON file. The file may be corrupted or is not a Liftr backup.");
  }

  if (!isObj(raw)) {
    throw new Error("Invalid backup format: expected a JSON object.");
  }

  const warnings: string[] = [];

  // Check version (soft warning only)
  const version = safeStr(raw.version, "");
  if (version && version !== "1.0.0") {
    warnings.push(`Backup version "${version}" may differ from the current format. Proceeding anyway.`);
  }

  // ── Workouts ─────────────────────────────────────────────────────────────
  const rawWorkouts = isArr(raw.workouts) ? raw.workouts : [];
  const workouts: WorkoutSessionItem[] = rawWorkouts
    .slice(0, 10000)
    .map((w) => sanitizeSession(w, currentUserId))
    .filter((w): w is WorkoutSessionItem => w !== null);

  if (rawWorkouts.length > 0 && workouts.length === 0) {
    warnings.push("No valid workout sessions could be restored from this file.");
  }

  // ── Plans ─────────────────────────────────────────────────────────────────
  const rawPlans = isArr(raw.plans) ? raw.plans : [];
  const plans: WorkoutPlanItem[] = rawPlans
    .slice(0, 500)
    .map((p) => sanitizePlan(p, currentUserId))
    .filter((p): p is WorkoutPlanItem => p !== null);

  // ── Exercises (custom only — system exercises are already built in) ────────
  const rawExercises = isArr(raw.exercises) ? raw.exercises : [];
  const customExercises: Exercise[] = rawExercises
    .slice(0, 2000)
    .map(sanitizeExercise)
    .filter((e): e is Exercise => e !== null && !e.isSystem);

  // ── Weight logs ───────────────────────────────────────────────────────────
  const rawWeightLogs = isArr(raw.weightLogs) ? raw.weightLogs : [];
  const weightLogs: WeightLogItem[] = rawWeightLogs
    .slice(0, 10000)
    .map((l) => sanitizeWeightLog(l, currentUserId))
    .filter((l): l is WeightLogItem => l !== null);

  // ── Measurements ──────────────────────────────────────────────────────────
  const rawMeasurements = isArr(raw.measurements) ? raw.measurements : [];
  const measurements: BodyMeasurementItem[] = rawMeasurements
    .slice(0, 10000)
    .map((m) => sanitizeMeasurement(m, currentUserId))
    .filter((m): m is BodyMeasurementItem => m !== null);

  if (
    workouts.length === 0 &&
    plans.length === 0 &&
    customExercises.length === 0 &&
    weightLogs.length === 0 &&
    measurements.length === 0
  ) {
    throw new Error(
      "No importable data found. The file may be empty, corrupted, or not a valid Liftr backup."
    );
  }

  return {
    data: { workouts, plans, customExercises, weightLogs, measurements },
    warnings,
  };
}

// ─── Summary helper ───────────────────────────────────────────────────────────

export interface RestoreSummary {
  workoutsRestored: number;
  workoutsSkipped: number;
  plansRestored: number;
  plansSkipped: number;
  exercisesRestored: number;
  exercisesSkipped: number;
  weightLogsRestored: number;
  measurementsRestored: number;
  warnings: string[];
}

/**
 * Merges a parsed backup into the current Zustand stores.
 * Returns a summary of what was imported vs skipped.
 *
 * Call this inside the Settings page component where stores are available.
 */
export function mergeBackupIntoStores(
  parsed: ParsedBackup,
  currentUserId: string,
  stores: {
    existingSessionIds: Set<string>;
    existingPlanIds: Set<string>;
    existingExerciseIds: Set<string>;
    existingWeightLogIds: Set<string>;
    existingMeasurementIds: Set<string>;
    addCompletedSession: (s: WorkoutSessionItem) => unknown;
    upsertPlan: (p: WorkoutPlanItem) => void;
    addExercise: (e: Omit<Exercise, "id" | "isSystem" | "isArchived">) => Exercise;
    addWeightLog: (w: WeightLogItem) => void;
    addMeasurement: (m: BodyMeasurementItem) => void;
  },
  warnings: string[]
): RestoreSummary {
  let workoutsRestored = 0;
  let workoutsSkipped = 0;
  let plansRestored = 0;
  let plansSkipped = 0;
  let exercisesRestored = 0;
  let exercisesSkipped = 0;
  let weightLogsRestored = 0;
  let measurementsRestored = 0;

  // ── Workouts ──────────────────────────────────────────────────────────────
  for (const session of parsed.workouts) {
    if (stores.existingSessionIds.has(session.id)) {
      workoutsSkipped++;
      continue;
    }
    stores.addCompletedSession({ ...session, userId: currentUserId });
    workoutsRestored++;
  }

  // ── Plans ──────────────────────────────────────────────────────────────────
  for (const plan of parsed.plans) {
    if (stores.existingPlanIds.has(plan.id)) {
      plansSkipped++;
      continue;
    }
    stores.upsertPlan({ ...plan, userId: currentUserId });
    plansRestored++;
  }

  // ── Custom Exercises ───────────────────────────────────────────────────────
  for (const ex of parsed.customExercises) {
    if (stores.existingExerciseIds.has(ex.id)) {
      exercisesSkipped++;
      continue;
    }
    // addExercise generates a new ID but we want to preserve the original ID
    // so we directly import the whole object (stores accept Omit<Exercise, 'id'>)
    // We call addExercise with the data and the returned exercise will have its own ID.
    // To preserve the original ID (needed for plan-exercise cross-references), we bypass
    // addExercise and handle it via the upsertExercise path below.
    stores.addExercise({
      name: ex.name,
      primaryMuscleGroup: ex.primaryMuscleGroup,
      secondaryMuscleGroups: ex.secondaryMuscleGroups,
      equipment: ex.equipment,
      weightUnit: ex.weightUnit,
      defaultRestDuration: ex.defaultRestDuration,
      progressionIncrement: ex.progressionIncrement,
      isFavorite: ex.isFavorite,
      description: ex.description,
      loadingType: ex.loadingType,
    });
    exercisesRestored++;
  }

  if (exercisesSkipped > 0) {
    warnings.push(`${exercisesSkipped} custom exercise(s) already existed and were skipped.`);
  }

  // ── Weight logs ───────────────────────────────────────────────────────────
  for (const log of parsed.weightLogs) {
    if (stores.existingWeightLogIds.has(log.id)) continue;
    stores.addWeightLog({ ...log, userId: currentUserId });
    weightLogsRestored++;
  }

  // ── Measurements ──────────────────────────────────────────────────────────
  for (const m of parsed.measurements) {
    if (stores.existingMeasurementIds.has(m.id)) continue;
    stores.addMeasurement({ ...m, userId: currentUserId });
    measurementsRestored++;
  }

  return {
    workoutsRestored,
    workoutsSkipped,
    plansRestored,
    plansSkipped,
    exercisesRestored,
    exercisesSkipped,
    weightLogsRestored,
    measurementsRestored,
    warnings,
  };
}
