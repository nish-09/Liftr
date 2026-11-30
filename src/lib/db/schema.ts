import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  pgEnum,
  jsonb,
  date,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Enums
export const muscleGroupEnum = pgEnum("muscle_group", [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "quadriceps",
  "hamstrings",
  "glutes",
  "calves",
  "abs",
  "full_body",
]);

export const equipmentEnum = pgEnum("equipment", [
  "barbell",
  "dumbbell",
  "cable",
  "machine",
  "bodyweight",
  "smith_machine",
  "other",
]);

export const weightUnitEnum = pgEnum("weight_unit", ["kg", "lb"]);
export const heightUnitEnum = pgEnum("height_unit", ["cm", "ft_in"]);
export const measurementUnitEnum = pgEnum("measurement_unit", ["cm", "in"]);

export const goalTypeEnum = pgEnum("goal_type", [
  "gain",
  "loss",
  "maintenance",
]);

export const setTypeEnum = pgEnum("set_type", [
  "normal",
  "warmup",
  "drop",
  "failure",
]);

export const sessionStatusEnum = pgEnum("session_status", [
  "active",
  "completed",
  "discarded",
]);

export const prTypeEnum = pgEnum("pr_type", [
  "max_weight",
  "max_reps",
  "max_1rm",
  "max_volume",
]);

export const measurementTypeEnum = pgEnum("measurement_type", [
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
]);

// 1. Profiles Table
export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().notNull(),
  email: text("email").notNull(),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  experienceLevel: text("experience_level").default("intermediate"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 2. User Preferences
export const userPreferences = pgTable("user_preferences", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull().unique(),
  weightUnit: weightUnitEnum("weight_unit").default("kg").notNull(),
  dateFormat: text("date_format").default("YYYY-MM-DD").notNull(),
  timeZone: text("time_zone").default("UTC").notNull(),
  defaultRestDuration: integer("default_rest_duration").default(90).notNull(), // seconds
  defaultRepRangeMin: integer("default_rep_range_min").default(8).notNull(),
  defaultRepRangeMax: integer("default_rep_range_max").default(12).notNull(),
  defaultProgressionIncrement: numeric("default_progression_increment", { precision: 5, scale: 2 }).default("2.5").notNull(),
  progressionSuggestionsEnabled: boolean("progression_suggestions_enabled").default(true).notNull(),
  timerSoundEnabled: boolean("timer_sound_enabled").default(true).notNull(),
  timerVibrateEnabled: boolean("timer_vibrate_enabled").default(true).notNull(),
  browserNotificationsEnabled: boolean("browser_notifications_enabled").default(false).notNull(),
  keepScreenAwake: boolean("keep_screen_awake").default(false).notNull(),
  defaultStepTarget: integer("default_step_target").default(10000).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 3. User Body Profiles
export const userBodyProfiles = pgTable("user_body_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull().unique(),
  height: numeric("height", { precision: 5, scale: 2 }), // in cm
  heightUnit: heightUnitEnum("height_unit").default("cm").notNull(),
  startingWeight: numeric("starting_weight", { precision: 5, scale: 2 }),
  targetWeight: numeric("target_weight", { precision: 5, scale: 2 }),
  targetDate: date("target_date"),
  goalType: goalTypeEnum("goal_type").default("gain").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 4. Weight Logs
export const weightLogs = pgTable("weight_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  weight: numeric("weight", { precision: 5, scale: 2 }).notNull(),
  unit: weightUnitEnum("unit").default("kg").notNull(),
  recordedAt: date("recorded_at").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 5. Body Measurements
export const bodyMeasurements = pgTable("body_measurements", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  measurementType: measurementTypeEnum("measurement_type").notNull(),
  customName: text("custom_name"),
  value: numeric("value", { precision: 5, scale: 2 }).notNull(),
  unit: measurementUnitEnum("unit").default("cm").notNull(),
  recordedAt: date("recorded_at").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 6. Exercises
export const exercises = pgTable("exercises", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }), // null if system exercise
  name: text("name").notNull(),
  primaryMuscleGroup: muscleGroupEnum("primary_muscle_group").notNull(),
  targetMusclePart: text("target_muscle_part"),
  secondaryMuscleGroups: jsonb("secondary_muscle_groups").$type<string[]>().default([]).notNull(),
  equipment: equipmentEnum("equipment").notNull(),
  loadingType: text("loading_type"),
  weightUnit: weightUnitEnum("weight_unit").default("kg").notNull(),
  defaultRestDuration: integer("default_rest_duration"),
  progressionIncrement: numeric("progression_increment", { precision: 5, scale: 2 }),
  defaultMinReps: integer("default_min_reps"),
  defaultMaxReps: integer("default_max_reps"),
  description: text("description"),
  isSystem: boolean("is_system").default(false).notNull(),
  isFavorite: boolean("is_favorite").default(false).notNull(),
  isArchived: boolean("is_archived").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 7. Training Phases
export const trainingPhases = pgTable("training_phases", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  name: text("name").notNull(), // Bulking, Recomp, Cutting, Strength, Custom
  description: text("description"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
  isActive: boolean("is_active").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 8. Workout Plans
export const workoutPlans = pgTable("workout_plans", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  phaseId: uuid("phase_id").references(() => trainingPhases.id, { onDelete: "set null" }),
  warmupRoutineId: uuid("warmup_routine_id"),
  mobilityRoutineId: uuid("mobility_routine_id"),
  isActive: boolean("is_active").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 9. Plan Days
export const planDays = pgTable("plan_days", {
  id: uuid("id").defaultRandom().primaryKey(),
  planId: uuid("plan_id").references(() => workoutPlans.id, { onDelete: "cascade" }).notNull(),
  dayNumber: integer("day_number").notNull(),
  name: text("name").notNull(), // e.g., "Push A - Chest & Triceps"
  notes: text("notes"),
  warmupRoutineId: uuid("warmup_routine_id"),
  mobilityRoutineId: uuid("mobility_routine_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 10. Plan Exercises
export const planExercises = pgTable("plan_exercises", {
  id: uuid("id").defaultRandom().primaryKey(),
  planDayId: uuid("plan_day_id").references(() => planDays.id, { onDelete: "cascade" }).notNull(),
  exerciseId: uuid("exercise_id").references(() => exercises.id, { onDelete: "restrict" }).notNull(),
  orderInDay: integer("order_in_day").notNull(),
  targetSets: integer("target_sets").default(3).notNull(),
  minReps: integer("min_reps").default(8).notNull(),
  maxReps: integer("max_reps").default(12).notNull(),
  defaultWeight: numeric("default_weight", { precision: 5, scale: 2 }).default("0").notNull(),
  restDuration: integer("rest_duration").default(90).notNull(),
  progressionIncrement: numeric("progression_increment", { precision: 5, scale: 2 }).default("2.5").notNull(),
  progressionEnabled: boolean("progression_enabled").default(true).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 11. Workout Sessions
export const workoutSessions = pgTable("workout_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  planId: uuid("plan_id").references(() => workoutPlans.id, { onDelete: "set null" }),
  planDayId: uuid("plan_day_id").references(() => planDays.id, { onDelete: "set null" }),
  phaseId: uuid("phase_id").references(() => trainingPhases.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  durationSeconds: integer("duration_seconds").default(0).notNull(),
  isPaused: boolean("is_paused").default(false).notNull(),
  accumulatedElapsedMs: integer("accumulated_elapsed_ms").default(0).notNull(),
  currentSegmentStartedAt: text("current_segment_started_at"),
  pausedAt: text("paused_at"),
  status: sessionStatusEnum("status").default("active").notNull(),
  currentStage: text("current_stage").default("warmup").notNull(),
  warmupRoutineId: uuid("warmup_routine_id"),
  mobilityRoutineId: uuid("mobility_routine_id"),
  notes: text("notes"),
  totalVolume: numeric("total_volume", { precision: 10, scale: 2 }).default("0").notNull(),
  idempotencyKey: text("idempotency_key").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 12. Session Exercises
export const sessionExercises = pgTable("session_exercises", {
  id: uuid("id").defaultRandom().primaryKey(),
  sessionId: uuid("session_id").references(() => workoutSessions.id, { onDelete: "cascade" }).notNull(),
  exerciseId: uuid("exercise_id").references(() => exercises.id, { onDelete: "restrict" }).notNull(),
  orderInSession: integer("order_in_session").notNull(),
  minReps: integer("min_reps"),
  maxReps: integer("max_reps"),
  restDuration: integer("rest_duration"),
  progressionIncrement: numeric("progression_increment", { precision: 5, scale: 2 }),
  supersetGroup: text("superset_group"),
  notes: text("notes"),
  isCompleted: boolean("is_completed").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 13. Set Logs (Each set is an independent row)
export const setLogs = pgTable("set_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  sessionExerciseId: uuid("session_exercise_id").references(() => sessionExercises.id, { onDelete: "cascade" }).notNull(),
  sessionId: uuid("session_id").references(() => workoutSessions.id, { onDelete: "cascade" }).notNull(),
  exerciseId: uuid("exercise_id").references(() => exercises.id, { onDelete: "restrict" }).notNull(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  setNumber: integer("set_number").notNull(),
  setType: setTypeEnum("set_type").default("normal").notNull(),
  weight: numeric("weight", { precision: 6, scale: 2 }).notNull(),
  reps: integer("reps").notNull(),
  isCompleted: boolean("is_completed").default(false).notNull(),
  rpe: numeric("rpe", { precision: 3, scale: 1 }),
  previousWeight: numeric("previous_weight", { precision: 6, scale: 2 }),
  previousReps: integer("previous_reps"),
  targetWeight: numeric("target_weight", { precision: 6, scale: 2 }),
  targetReps: integer("target_reps"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 14. Personal Records
export const personalRecords = pgTable("personal_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  exerciseId: uuid("exercise_id").references(() => exercises.id, { onDelete: "cascade" }).notNull(),
  setLogId: uuid("set_log_id").references(() => setLogs.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id").references(() => workoutSessions.id, { onDelete: "cascade" }),
  prType: prTypeEnum("pr_type").notNull(),
  value: numeric("value", { precision: 8, scale: 2 }).notNull(),
  weight: numeric("weight", { precision: 6, scale: 2 }).notNull(),
  reps: integer("reps").notNull(),
  achievedAt: timestamp("achieved_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 15. Offline Sync Operations
export const offlineSyncOperations = pgTable("offline_sync_operations", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  clientOperationId: text("client_operation_id").notNull().unique(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(), // create, update, delete
  payload: jsonb("payload").notNull(),
  status: text("status").default("pending").notNull(), // pending, synced, failed
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
});

// Relations
export const profilesRelations = relations(profiles, ({ one, many }) => ({
  preferences: one(userPreferences, {
    fields: [profiles.id],
    references: [userPreferences.userId],
  }),
  bodyProfile: one(userBodyProfiles, {
    fields: [profiles.id],
    references: [userBodyProfiles.userId],
  }),
  weightLogs: many(weightLogs),
  bodyMeasurements: many(bodyMeasurements),
  workoutSessions: many(workoutSessions),
  workoutPlans: many(workoutPlans),
  personalRecords: many(personalRecords),
}));

export const workoutPlansRelations = relations(workoutPlans, ({ one, many }) => ({
  user: one(profiles, {
    fields: [workoutPlans.userId],
    references: [profiles.id],
  }),
  phase: one(trainingPhases, {
    fields: [workoutPlans.phaseId],
    references: [trainingPhases.id],
  }),
  days: many(planDays),
}));

export const planDaysRelations = relations(planDays, ({ one, many }) => ({
  plan: one(workoutPlans, {
    fields: [planDays.planId],
    references: [workoutPlans.id],
  }),
  exercises: many(planExercises),
}));

export const planExercisesRelations = relations(planExercises, ({ one }) => ({
  planDay: one(planDays, {
    fields: [planExercises.planDayId],
    references: [planDays.id],
  }),
  exercise: one(exercises, {
    fields: [planExercises.exerciseId],
    references: [exercises.id],
  }),
}));

export const workoutSessionsRelations = relations(workoutSessions, ({ one, many }) => ({
  user: one(profiles, {
    fields: [workoutSessions.userId],
    references: [profiles.id],
  }),
  plan: one(workoutPlans, {
    fields: [workoutSessions.planId],
    references: [workoutPlans.id],
  }),
  exercises: many(sessionExercises),
  setLogs: many(setLogs),
}));

export const sessionExercisesRelations = relations(sessionExercises, ({ one, many }) => ({
  session: one(workoutSessions, {
    fields: [sessionExercises.sessionId],
    references: [workoutSessions.id],
  }),
  exercise: one(exercises, {
    fields: [sessionExercises.exerciseId],
    references: [exercises.id],
  }),
  sets: many(setLogs),
}));

export const setLogsRelations = relations(setLogs, ({ one }) => ({
  sessionExercise: one(sessionExercises, {
    fields: [setLogs.sessionExerciseId],
    references: [sessionExercises.id],
  }),
  session: one(workoutSessions, {
    fields: [setLogs.sessionId],
    references: [workoutSessions.id],
  }),
  exercise: one(exercises, {
    fields: [setLogs.exerciseId],
    references: [exercises.id],
  }),
}));

// ============================================================
// NUTRITION, HYDRATION & DAILY ACTIVITY TRACKER TABLES
// ============================================================

// 16. Food Items (Verified Global + User Custom Foods)
export const foodItems = pgTable("food_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  brand: text("brand"),
  category: text("category").notNull(),
  aliases: jsonb("aliases").$type<string[]>().default([]).notNull(),
  servingSize: numeric("serving_size", { precision: 8, scale: 2 }).notNull(),
  servingUnit: text("serving_unit").notNull(),
  gramsPerServing: numeric("grams_per_serving", { precision: 8, scale: 2 }),
  unitWeightsGrams: jsonb("unit_weights_grams").$type<Record<string, number>>().default({}).notNull(),
  unitVolumesMl: jsonb("unit_volumes_ml").$type<Record<string, number>>().default({}).notNull(),
  calories: numeric("calories", { precision: 8, scale: 2 }).notNull(),
  protein: numeric("protein", { precision: 7, scale: 2 }).notNull(),
  carbohydrates: numeric("carbohydrates", { precision: 7, scale: 2 }).notNull(),
  fat: numeric("fat", { precision: 7, scale: 2 }).notNull(),
  fibre: numeric("fibre", { precision: 7, scale: 2 }).default("0").notNull(),
  sugar: numeric("sugar", { precision: 7, scale: 2 }),
  saturatedFat: numeric("saturated_fat", { precision: 7, scale: 2 }),
  sodium: numeric("sodium", { precision: 8, scale: 2 }),
  source: text("source").default("User Custom").notNull(),
  isVerified: boolean("is_verified").default(false).notNull(),
  isFavorite: boolean("is_favorite").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 17. Meal Logs
export const mealLogs = pgTable("meal_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  logDate: date("log_date").notNull(),
  mealType: text("meal_type").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 18. Meal Log Items (Snapshots preserve history if source food edits/deletes)
export const mealLogItems = pgTable("meal_log_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  mealLogId: uuid("meal_log_id").references(() => mealLogs.id, { onDelete: "cascade" }).notNull(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  foodItemId: uuid("food_item_id").references(() => foodItems.id, { onDelete: "set null" }),
  foodNameSnapshot: text("food_name_snapshot").notNull(),
  brandSnapshot: text("brand_snapshot"),
  quantity: numeric("quantity", { precision: 8, scale: 2 }).notNull(),
  servingUnit: text("serving_unit").notNull(),
  caloriesSnapshot: numeric("calories_snapshot", { precision: 8, scale: 2 }).notNull(),
  proteinSnapshot: numeric("protein_snapshot", { precision: 7, scale: 2 }).notNull(),
  carbohydratesSnapshot: numeric("carbohydrates_snapshot", { precision: 7, scale: 2 }).notNull(),
  fatSnapshot: numeric("fat_snapshot", { precision: 7, scale: 2 }).notNull(),
  fibreSnapshot: numeric("fibre_snapshot", { precision: 7, scale: 2 }).default("0").notNull(),
  sugarSnapshot: numeric("sugar_snapshot", { precision: 7, scale: 2 }),
  saturatedFatSnapshot: numeric("saturated_fat_snapshot", { precision: 7, scale: 2 }),
  sodiumSnapshot: numeric("sodium_snapshot", { precision: 8, scale: 2 }),
  loggedAt: timestamp("logged_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 19. Nutrition Targets
export const nutritionTargets = pgTable("nutrition_targets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull().unique(),
  dailyCalories: numeric("daily_calories", { precision: 7, scale: 2 }).default("2200").notNull(),
  proteinTarget: numeric("protein_target", { precision: 6, scale: 2 }).default("140").notNull(),
  carbsTarget: numeric("carbs_target", { precision: 6, scale: 2 }).default("250").notNull(),
  fatTarget: numeric("fat_target", { precision: 6, scale: 2 }).default("70").notNull(),
  fibreTarget: numeric("fibre_target", { precision: 6, scale: 2 }).default("30").notNull(),
  goalType: text("goal_type").default("maintenance").notNull(),
  activityLevel: text("activity_level").default("moderate").notNull(),
  isEstimated: boolean("is_estimated").default(false).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 20. Water Logs
export const waterLogs = pgTable("water_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  logDate: date("log_date").notNull(),
  amountMl: integer("amount_ml").notNull(),
  loggedAt: timestamp("logged_at", { withTimezone: true }).defaultNow().notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 21. Water Targets
export const waterTargets = pgTable("water_targets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull().unique(),
  dailyTargetMl: integer("daily_target_ml").default(3000).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 22. Daily Step Logs (1 authoritative row per user per date)
export const dailyStepLogs = pgTable(
  "daily_step_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
    logDate: date("log_date").notNull(),
    totalSteps: integer("total_steps").default(0).notNull(),
    stepTarget: integer("step_target").default(10000).notNull(),
    source: text("source").default("manual").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userDateUniqueIdx: uniqueIndex("idx_daily_step_logs_user_date").on(table.userId, table.logDate),
  })
);

// 23. Activity Logs
export const activityLogs = pgTable("activity_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  activityType: text("activity_type").notNull(),
  activityDate: date("activity_date").notNull(),
  startTime: text("start_time"),
  durationMinutes: numeric("duration_minutes", { precision: 7, scale: 2 }).notNull(),
  distanceKm: numeric("distance_km", { precision: 7, scale: 3 }),
  steps: integer("steps"),
  includesInDailySteps: boolean("includes_in_daily_steps").default(true).notNull(),
  estimatedCaloriesBurned: numeric("estimated_calories_burned", { precision: 8, scale: 2 }).notNull(),
  bodyWeightUsedKg: numeric("body_weight_used_kg", { precision: 6, scale: 2 }),
  calorieEstimateSource: text("calorie_estimate_source").default("MET").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 24. Saved Meals
export const savedMeals = pgTable("saved_meals", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  defaultMealType: text("default_meal_type").default("breakfast").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 25. Saved Meal Items
export const savedMealItems = pgTable("saved_meal_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  savedMealId: uuid("saved_meal_id").references(() => savedMeals.id, { onDelete: "cascade" }).notNull(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  foodItemId: uuid("food_item_id").references(() => foodItems.id, { onDelete: "set null" }),
  foodNameSnapshot: text("food_name_snapshot").notNull(),
  brandSnapshot: text("brand_snapshot"),
  quantity: numeric("quantity", { precision: 8, scale: 2 }).notNull(),
  servingUnit: text("serving_unit").notNull(),
  caloriesSnapshot: numeric("calories_snapshot", { precision: 8, scale: 2 }).notNull(),
  proteinSnapshot: numeric("protein_snapshot", { precision: 7, scale: 2 }).notNull(),
  carbohydratesSnapshot: numeric("carbohydrates_snapshot", { precision: 7, scale: 2 }).notNull(),
  fatSnapshot: numeric("fat_snapshot", { precision: 7, scale: 2 }).notNull(),
  fibreSnapshot: numeric("fibre_snapshot", { precision: 7, scale: 2 }).default("0").notNull(),
  sugarSnapshot: numeric("sugar_snapshot", { precision: 7, scale: 2 }),
  saturatedFatSnapshot: numeric("saturated_fat_snapshot", { precision: 7, scale: 2 }),
  sodiumSnapshot: numeric("sodium_snapshot", { precision: 8, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const mealLogsRelations = relations(mealLogs, ({ one, many }) => ({
  user: one(profiles, {
    fields: [mealLogs.userId],
    references: [profiles.id],
  }),
  items: many(mealLogItems),
}));

export const mealLogItemsRelations = relations(mealLogItems, ({ one }) => ({
  mealLog: one(mealLogs, {
    fields: [mealLogItems.mealLogId],
    references: [mealLogs.id],
  }),
}));

export const savedMealsRelations = relations(savedMeals, ({ one, many }) => ({
  user: one(profiles, {
    fields: [savedMeals.userId],
    references: [profiles.id],
  }),
  items: many(savedMealItems),
}));

export const savedMealItemsRelations = relations(savedMealItems, ({ one }) => ({
  savedMeal: one(savedMeals, {
    fields: [savedMealItems.savedMealId],
    references: [savedMeals.id],
  }),
}));

// 26. Warm-up / Mobility Prep Exercises (System + User Custom)
export const prepExercises = pgTable("prep_exercises", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sectionType: text("section_type").notNull(), // warmup | mobility
  warmupCategory: text("warmup_category"), // general_warmup | dynamic_mobility | muscle_activation
  bodyRegion: text("body_region").default("full_body").notNull(),
  trackingType: text("tracking_type").default("reps").notNull(), // reps | weighted_reps | duration | sets_reps
  loadingType: text("loading_type").default("bodyweight").notNull(),
  defaultDurationSeconds: integer("default_duration_seconds"),
  defaultSets: integer("default_sets").default(1).notNull(),
  defaultReps: integer("default_reps"),
  isUnilateral: boolean("is_unilateral").default(false).notNull(),
  notes: text("notes"),
  isSystem: boolean("is_system").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 27. Reusable Warm-up & Mobility Routines
export const workoutRoutines = pgTable("workout_routines", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  routineType: text("routine_type").notNull(), // warmup | mobility
  description: text("description"),
  bodyRegion: text("body_region").default("full_body").notNull(),
  estimatedDurationMinutes: integer("estimated_duration_minutes").default(8).notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  isSystem: boolean("is_system").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 28. Routine Exercises
export const workoutRoutineExercises = pgTable("workout_routine_exercises", {
  id: uuid("id").defaultRandom().primaryKey(),
  routineId: uuid("routine_id").references(() => workoutRoutines.id, { onDelete: "cascade" }).notNull(),
  prepExerciseId: uuid("prep_exercise_id").references(() => prepExercises.id, { onDelete: "set null" }),
  exerciseName: text("exercise_name").notNull(),
  sectionType: text("section_type").notNull(),
  warmupCategory: text("warmup_category"),
  bodyRegion: text("body_region").default("full_body").notNull(),
  trackingType: text("tracking_type").default("reps").notNull(),
  loadingType: text("loading_type").default("bodyweight").notNull(),
  orderIndex: integer("order_index").default(0).notNull(),
  targetSets: integer("target_sets").default(1).notNull(),
  targetReps: integer("target_reps"),
  targetDurationSeconds: integer("target_duration_seconds"),
  targetWeight: numeric("target_weight", { precision: 6, scale: 2 }),
  isUnilateral: boolean("is_unilateral").default(false).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 29. Workout Session Sections
export const workoutSessionSections = pgTable("workout_session_sections", {
  id: uuid("id").defaultRandom().primaryKey(),
  sessionId: uuid("session_id").references(() => workoutSessions.id, { onDelete: "cascade" }).notNull(),
  sectionType: text("section_type").notNull(), // warmup | main | mobility
  routineId: uuid("routine_id").references(() => workoutRoutines.id, { onDelete: "set null" }),
  routineName: text("routine_name"),
  status: text("status").default("pending").notNull(), // pending | active | completed | skipped
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  skippedAt: timestamp("skipped_at", { withTimezone: true }),
  skipReason: text("skip_reason"),
  accumulatedElapsedMs: integer("accumulated_elapsed_ms").default(0).notNull(),
  currentSegmentStartedAt: text("current_segment_started_at"),
  durationSeconds: integer("duration_seconds").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 30. Workout Section Exercises
export const workoutSectionExercises = pgTable("workout_section_exercises", {
  id: uuid("id").defaultRandom().primaryKey(),
  sectionId: uuid("section_id").references(() => workoutSessionSections.id, { onDelete: "cascade" }).notNull(),
  sessionId: uuid("session_id").references(() => workoutSessions.id, { onDelete: "cascade" }).notNull(),
  prepExerciseId: uuid("prep_exercise_id").references(() => prepExercises.id, { onDelete: "set null" }),
  exerciseName: text("exercise_name").notNull(),
  sectionType: text("section_type").notNull(),
  warmupCategory: text("warmup_category"),
  bodyRegion: text("body_region").default("full_body").notNull(),
  trackingType: text("tracking_type").default("reps").notNull(),
  loadingType: text("loading_type").default("bodyweight").notNull(),
  isUnilateral: boolean("is_unilateral").default(false).notNull(),
  orderIndex: integer("order_index").default(0).notNull(),
  isSkipped: boolean("is_skipped").default(false).notNull(),
  isCompleted: boolean("is_completed").default(false).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 31. Workout Section Set Logs
export const workoutSectionSetLogs = pgTable("workout_section_set_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  sectionExerciseId: uuid("section_exercise_id").references(() => workoutSectionExercises.id, { onDelete: "cascade" }).notNull(),
  sessionId: uuid("session_id").references(() => workoutSessions.id, { onDelete: "cascade" }).notNull(),
  userId: uuid("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
  setNumber: integer("set_number").default(1).notNull(),
  side: text("side").default("none").notNull(), // none | left | right
  weight: numeric("weight", { precision: 6, scale: 2 }),
  reps: integer("reps"),
  durationSeconds: integer("duration_seconds"),
  targetReps: integer("target_reps"),
  targetDurationSeconds: integer("target_duration_seconds"),
  targetWeight: numeric("target_weight", { precision: 6, scale: 2 }),
  isCompleted: boolean("is_completed").default(false).notNull(),
  isSkipped: boolean("is_skipped").default(false).notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  timerStartedAt: text("timer_started_at"),
  accumulatedDurationMs: integer("accumulated_duration_ms").default(0).notNull(),
  isTimerRunning: boolean("is_timer_running").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
