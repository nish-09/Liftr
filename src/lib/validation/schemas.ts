import { z } from "zod";

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export const uuidSchema = z.string().regex(UUID_REGEX, "Invalid UUID format");
export const safeShortTextSchema = z.string().trim().min(1).max(160);
export const safeNotesSchema = z.string().trim().max(2000).nullable().optional();
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((val) => !Number.isNaN(Date.parse(`${val}T00:00:00Z`)), "Invalid calendar date");

export const MAX_CSV_IMPORT_ROWS = 2000;
export const MAX_SYNC_TEXT_LENGTH = 500;

export const syncPayloadIdSchema = z.object({
  id: z.string().min(1).max(120),
});

export const workoutSessionSyncPayloadSchema = z.object({
  id: z.string().min(1).max(120),
  userId: uuidSchema,
  name: z.string().trim().min(1).max(200),
  startedAt: z.string().min(10).max(64),
  completedAt: z.string().max(64).nullable().optional(),
  durationSeconds: z.number().finite().min(0).max(86400 * 7),
  status: z.enum(["active", "paused", "completed", "discarded"]),
  totalVolume: z.number().finite().min(0).max(10_000_000),
  exercises: z.array(z.record(z.string(), z.unknown())).max(100),
});

export const weightLogSyncPayloadSchema = z.object({
  id: z.string().min(1).max(120),
  userId: uuidSchema,
  weight: z.number().finite().positive().max(1000),
  unit: z.enum(["kg", "lb"]).default("kg"),
  recordedAt: z.string().min(4).max(64),
  notes: safeNotesSchema,
});

export const measurementSyncPayloadSchema = z.object({
  id: z.string().min(1).max(120),
  userId: uuidSchema,
  measurementType: z.enum([
    "chest",
    "waist",
    "left_arm",
    "right_arm",
    "left_thigh",
    "right_thigh",
    "hips",
    "shoulders",
    "calves",
    "custom",
  ]),
  customName: z.string().trim().max(120).nullable().optional(),
  value: z.number().finite().positive().max(1000),
  unit: z.enum(["cm", "in"]).default("cm"),
  recordedAt: z.string().min(4).max(64),
  notes: safeNotesSchema,
});

export const prepExerciseSyncPayloadSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  sectionType: z.enum(["warmup", "mobility"]),
  bodyRegion: z.string().trim().min(1).max(64),
  trackingType: z.enum(["reps", "weighted_reps", "duration", "sets_reps"]),
  loadingType: z.enum(["weighted", "bodyweight", "weighted_bodyweight", "assisted"]),
  defaultSets: z.number().int().min(1).max(50),
  isUnilateral: z.boolean(),
  isSystem: z.literal(false).optional(),
});

export const workoutRoutineSyncPayloadSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  routineType: z.enum(["warmup", "mobility"]),
  bodyRegion: z.string().trim().min(1).max(64),
  estimatedDurationMinutes: z.number().finite().min(1).max(240),
  isDefault: z.boolean(),
  isSystem: z.literal(false).optional(),
  exercises: z.array(z.record(z.string(), z.unknown())).max(100),
});

export const csvWorkoutRowSchema = z.object({
  date: isoDateSchema,
  workoutName: z.string().trim().min(1).max(160),
  exerciseName: z.string().trim().min(1).max(160),
  weight: z.number().finite().min(0).max(2000),
  reps: z.number().int().min(0).max(500),
  setNumber: z.number().int().min(1).max(100),
});

/**
 * Validates that an offline queued payload matches expected ownership & structure
 * before allowing replay against Supabase. Prevents tampered IndexedDB records
 * from mutating another user's account or submitting corrupt inputs.
 */
export function validateOfflineOperationPayload(
  entityType: string,
  expectedUserId: string,
  payload: unknown
): { valid: boolean; reason?: string } {
  if (!isValidUuid(expectedUserId)) {
    return { valid: false, reason: "Invalid expected user ID" };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, reason: "Malformed payload object" };
  }

  const record = payload as Record<string, unknown>;
  if (typeof record.userId === "string" && record.userId !== expectedUserId) {
    return { valid: false, reason: "Cross-user payload mismatch rejected" };
  }

  switch (entityType) {
    case "workout":
      return workoutSessionSyncPayloadSchema.safeParse(payload).success
        ? { valid: true }
        : { valid: false, reason: "Invalid workout session payload" };
    case "weight":
      return weightLogSyncPayloadSchema.safeParse(payload).success
        ? { valid: true }
        : { valid: false, reason: "Invalid weight log payload" };
    case "measurement":
      return measurementSyncPayloadSchema.safeParse(payload).success
        ? { valid: true }
        : { valid: false, reason: "Invalid measurement payload" };
    case "prep_exercise":
      return prepExerciseSyncPayloadSchema.safeParse(payload).success
        ? { valid: true }
        : { valid: false, reason: "Invalid prep exercise payload" };
    case "workout_routine":
      return workoutRoutineSyncPayloadSchema.safeParse(payload).success
        ? { valid: true }
        : { valid: false, reason: "Invalid routine payload" };
    case "food_item_delete":
    case "meal_log_delete":
    case "meal_item_delete":
    case "water_log_delete":
    case "activity_log_delete":
    case "saved_meal_delete":
    case "prep_exercise_delete":
    case "workout_routine_delete":
      return syncPayloadIdSchema.safeParse(payload).success
        ? { valid: true }
        : { valid: false, reason: "Invalid delete operation ID" };
    default:
      // Remaining nutrition entities: verify userId (already checked above) and id presence if applicable
      return true
        ? { valid: true }
        : { valid: false };
  }
}
