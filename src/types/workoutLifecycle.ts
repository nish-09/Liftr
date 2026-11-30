import type { ExerciseLoadingType } from "./index";

export type WorkoutStage =
  | "warmup"
  | "main"
  | "mobility"
  | "ready_to_finish"
  | "completed";

export type SectionType = "warmup" | "main" | "mobility";

export type SectionStatus = "pending" | "active" | "completed" | "skipped";

export type RoutineType = "warmup" | "mobility";

export type WarmupCategory =
  | "general_warmup"
  | "dynamic_mobility"
  | "muscle_activation";

export type BodyRegion =
  | "upper_body"
  | "lower_body"
  | "full_body"
  | "core"
  | "hips"
  | "shoulders"
  | "thoracic"
  | "ankles";

export type PrepTrackingType = "reps" | "weighted_reps" | "duration" | "sets_reps";

export type SideMode = "none" | "left_right" | "both";

export type ActiveSide = "none" | "left" | "right";

export interface PrepExerciseItem {
  id: string;
  userId?: string | null;
  name: string;
  sectionType: RoutineType;
  warmupCategory?: WarmupCategory | null;
  bodyRegion: BodyRegion;
  trackingType: PrepTrackingType;
  loadingType: ExerciseLoadingType;
  defaultDurationSeconds?: number | null;
  defaultSets: number;
  defaultReps?: number | null;
  isUnilateral: boolean;
  notes?: string | null;
  isSystem: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkoutRoutineExercise {
  id: string;
  routineId: string;
  prepExerciseId?: string | null;
  exerciseName: string;
  sectionType: RoutineType;
  warmupCategory?: WarmupCategory | null;
  bodyRegion: BodyRegion;
  trackingType: PrepTrackingType;
  loadingType: ExerciseLoadingType;
  orderIndex: number;
  targetSets: number;
  targetReps?: number | null;
  targetDurationSeconds?: number | null;
  targetWeight?: number | null;
  isUnilateral: boolean;
  notes?: string | null;
}

export interface WorkoutRoutine {
  id: string;
  userId?: string | null;
  name: string;
  routineType: RoutineType;
  description?: string | null;
  bodyRegion: BodyRegion;
  estimatedDurationMinutes: number;
  isDefault: boolean;
  isSystem: boolean;
  exercises: WorkoutRoutineExercise[];
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkoutSectionSetLog {
  id: string;
  sectionExerciseId: string;
  setNumber: number;
  side: ActiveSide;
  weight?: number | null;
  reps?: number | null;
  durationSeconds?: number | null;
  targetReps?: number | null;
  targetDurationSeconds?: number | null;
  targetWeight?: number | null;
  isCompleted: boolean;
  isSkipped?: boolean;
  completedAt?: string | null;
  timerStartedAt?: number | null;
  accumulatedDurationMs?: number;
  isTimerRunning?: boolean;
}

export interface WorkoutSectionExercise {
  id: string;
  sectionId: string;
  prepExerciseId?: string | null;
  exerciseName: string;
  sectionType: RoutineType;
  warmupCategory?: WarmupCategory | null;
  bodyRegion: BodyRegion;
  trackingType: PrepTrackingType;
  loadingType: ExerciseLoadingType;
  isUnilateral: boolean;
  orderIndex: number;
  isSkipped: boolean;
  isCompleted: boolean;
  notes?: string | null;
  sets: WorkoutSectionSetLog[];
}

export interface WorkoutSessionSection {
  id: string;
  sessionId: string;
  sectionType: SectionType;
  routineId?: string | null;
  routineName?: string | null;
  status: SectionStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  skippedAt?: string | null;
  skipReason?: string | null;
  accumulatedElapsedMs: number;
  currentSegmentStartedAt?: number | null;
  durationSeconds: number;
  exercises: WorkoutSectionExercise[];
}

export interface StageDurationsSummary {
  totalSeconds: number;
  warmupSeconds: number;
  mainSeconds: number;
  mobilitySeconds: number;
}

export interface SessionLifecycleSummary {
  sessionId: string;
  durations: StageDurationsSummary;
  warmupStatus: SectionStatus;
  mainStatus: SectionStatus;
  mobilityStatus: SectionStatus;
  warmupCompletedExercises: number;
  warmupTotalExercises: number;
  warmupCompletedSets: number;
  mainCompletedSets: number;
  mainTotalSets: number;
  mainWorkingVolume: number;
  mobilityCompletedExercises: number;
  mobilityTotalExercises: number;
  mobilityCompletedSets: number;
  canFinish: boolean;
}
