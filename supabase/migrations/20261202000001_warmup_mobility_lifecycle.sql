-- Warm-up, Main Workout, Mobility / Cool-down Lifecycle Migration
-- Additive and idempotent: preserves all existing workout data and RLS guarantees.

-- 1. System & Custom Warm-up / Mobility Exercises
CREATE TABLE IF NOT EXISTS prep_exercises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  section_type TEXT NOT NULL CHECK (section_type IN ('warmup', 'mobility')),
  warmup_category TEXT CHECK (warmup_category IS NULL OR warmup_category IN ('general_warmup', 'dynamic_mobility', 'muscle_activation')),
  body_region TEXT NOT NULL DEFAULT 'full_body',
  tracking_type TEXT NOT NULL DEFAULT 'reps' CHECK (tracking_type IN ('reps', 'weighted_reps', 'duration', 'sets_reps')),
  loading_type TEXT NOT NULL DEFAULT 'bodyweight' CHECK (loading_type IN ('weighted', 'bodyweight', 'weighted_bodyweight', 'assisted')),
  default_duration_seconds INTEGER,
  default_sets INTEGER NOT NULL DEFAULT 1,
  default_reps INTEGER,
  is_unilateral BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Reusable Warm-up & Mobility Routines
CREATE TABLE IF NOT EXISTS workout_routines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  routine_type TEXT NOT NULL CHECK (routine_type IN ('warmup', 'mobility')),
  description TEXT,
  body_region TEXT NOT NULL DEFAULT 'full_body',
  estimated_duration_minutes INTEGER NOT NULL DEFAULT 8,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Exercises inside a Routine
CREATE TABLE IF NOT EXISTS workout_routine_exercises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  routine_id UUID NOT NULL REFERENCES workout_routines(id) ON DELETE CASCADE,
  prep_exercise_id UUID REFERENCES prep_exercises(id) ON DELETE SET NULL,
  exercise_name TEXT NOT NULL,
  section_type TEXT NOT NULL CHECK (section_type IN ('warmup', 'mobility')),
  warmup_category TEXT CHECK (warmup_category IS NULL OR warmup_category IN ('general_warmup', 'dynamic_mobility', 'muscle_activation')),
  body_region TEXT NOT NULL DEFAULT 'full_body',
  tracking_type TEXT NOT NULL DEFAULT 'reps' CHECK (tracking_type IN ('reps', 'weighted_reps', 'duration', 'sets_reps')),
  loading_type TEXT NOT NULL DEFAULT 'bodyweight' CHECK (loading_type IN ('weighted', 'bodyweight', 'weighted_bodyweight', 'assisted')),
  order_index INTEGER NOT NULL DEFAULT 0,
  target_sets INTEGER NOT NULL DEFAULT 1,
  target_reps INTEGER,
  target_duration_seconds INTEGER,
  target_weight NUMERIC(6, 2),
  is_unilateral BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Additive Routine Assignment Columns on Plans, Plan Days, and Workout Sessions
ALTER TABLE workout_plans
  ADD COLUMN IF NOT EXISTS warmup_routine_id UUID REFERENCES workout_routines(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mobility_routine_id UUID REFERENCES workout_routines(id) ON DELETE SET NULL;

ALTER TABLE plan_days
  ADD COLUMN IF NOT EXISTS warmup_routine_id UUID REFERENCES workout_routines(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mobility_routine_id UUID REFERENCES workout_routines(id) ON DELETE SET NULL;

ALTER TABLE workout_sessions
  ADD COLUMN IF NOT EXISTS current_stage TEXT NOT NULL DEFAULT 'warmup' CHECK (current_stage IN ('warmup', 'main', 'mobility', 'ready_to_finish', 'completed')),
  ADD COLUMN IF NOT EXISTS warmup_routine_id UUID REFERENCES workout_routines(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mobility_routine_id UUID REFERENCES workout_routines(id) ON DELETE SET NULL;

-- Backfill existing historical sessions safely without disturbing active/completed rows
UPDATE workout_sessions
SET current_stage = CASE
  WHEN status = 'completed' THEN 'completed'
  WHEN status = 'discarded' THEN 'completed'
  ELSE 'main'
END
WHERE current_stage = 'warmup'
  AND status IN ('completed', 'discarded');

-- 5. Session Sections (Warm-up, Main Workout, Mobility / Cool-down)
CREATE TABLE IF NOT EXISTS workout_session_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  section_type TEXT NOT NULL CHECK (section_type IN ('warmup', 'main', 'mobility')),
  routine_id UUID REFERENCES workout_routines(id) ON DELETE SET NULL,
  routine_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed', 'skipped')),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  skipped_at TIMESTAMPTZ,
  skip_reason TEXT,
  accumulated_elapsed_ms INTEGER NOT NULL DEFAULT 0,
  current_segment_started_at TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, section_type)
);

-- 6. Section Exercises (for Warm-up and Mobility sections; Main uses session_exercises/set_logs)
CREATE TABLE IF NOT EXISTS workout_section_exercises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id UUID NOT NULL REFERENCES workout_session_sections(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  prep_exercise_id UUID REFERENCES prep_exercises(id) ON DELETE SET NULL,
  exercise_name TEXT NOT NULL,
  section_type TEXT NOT NULL CHECK (section_type IN ('warmup', 'mobility')),
  warmup_category TEXT CHECK (warmup_category IS NULL OR warmup_category IN ('general_warmup', 'dynamic_mobility', 'muscle_activation')),
  body_region TEXT NOT NULL DEFAULT 'full_body',
  tracking_type TEXT NOT NULL DEFAULT 'reps' CHECK (tracking_type IN ('reps', 'weighted_reps', 'duration', 'sets_reps')),
  loading_type TEXT NOT NULL DEFAULT 'bodyweight' CHECK (loading_type IN ('weighted', 'bodyweight', 'weighted_bodyweight', 'assisted')),
  is_unilateral BOOLEAN NOT NULL DEFAULT FALSE,
  order_index INTEGER NOT NULL DEFAULT 0,
  is_skipped BOOLEAN NOT NULL DEFAULT FALSE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Section Set Logs
CREATE TABLE IF NOT EXISTS workout_section_set_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_exercise_id UUID NOT NULL REFERENCES workout_section_exercises(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL DEFAULT 1,
  side TEXT NOT NULL DEFAULT 'none' CHECK (side IN ('none', 'left', 'right')),
  weight NUMERIC(6, 2),
  reps INTEGER,
  duration_seconds INTEGER,
  target_reps INTEGER,
  target_duration_seconds INTEGER,
  target_weight NUMERIC(6, 2),
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  is_skipped BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  timer_started_at TEXT,
  accumulated_duration_ms INTEGER NOT NULL DEFAULT 0,
  is_timer_running BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Row Level Security
ALTER TABLE prep_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_routines ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_routine_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_session_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_section_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_section_set_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View system or own prep exercises" ON prep_exercises;
CREATE POLICY "View system or own prep exercises" ON prep_exercises
  FOR SELECT USING (is_system = true OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own custom prep exercises" ON prep_exercises;
CREATE POLICY "Manage own custom prep exercises" ON prep_exercises
  FOR ALL USING (auth.uid() = user_id AND is_system = false)
  WITH CHECK (auth.uid() = user_id AND is_system = false);

DROP POLICY IF EXISTS "View system or own workout routines" ON workout_routines;
CREATE POLICY "View system or own workout routines" ON workout_routines
  FOR SELECT USING (is_system = true OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own workout routines" ON workout_routines;
CREATE POLICY "Manage own workout routines" ON workout_routines
  FOR ALL USING (auth.uid() = user_id AND is_system = false)
  WITH CHECK (auth.uid() = user_id AND is_system = false);

DROP POLICY IF EXISTS "View routine exercises for accessible routines" ON workout_routine_exercises;
CREATE POLICY "View routine exercises for accessible routines" ON workout_routine_exercises
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM workout_routines
      WHERE workout_routines.id = workout_routine_exercises.routine_id
        AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Manage own routine exercises" ON workout_routine_exercises;
CREATE POLICY "Manage own routine exercises" ON workout_routine_exercises
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM workout_routines
      WHERE workout_routines.id = workout_routine_exercises.routine_id
        AND workout_routines.user_id = auth.uid()
        AND workout_routines.is_system = false
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workout_routines
      WHERE workout_routines.id = workout_routine_exercises.routine_id
        AND workout_routines.user_id = auth.uid()
        AND workout_routines.is_system = false
    )
  );

DROP POLICY IF EXISTS "Manage own workout session sections" ON workout_session_sections;
CREATE POLICY "Manage own workout session sections" ON workout_session_sections
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM workout_sessions
      WHERE workout_sessions.id = workout_session_sections.session_id
        AND workout_sessions.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workout_sessions
      WHERE workout_sessions.id = workout_session_sections.session_id
        AND workout_sessions.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Manage own workout section exercises" ON workout_section_exercises;
CREATE POLICY "Manage own workout section exercises" ON workout_section_exercises
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM workout_sessions
      WHERE workout_sessions.id = workout_section_exercises.session_id
        AND workout_sessions.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workout_sessions
      WHERE workout_sessions.id = workout_section_exercises.session_id
        AND workout_sessions.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Manage own workout section set logs" ON workout_section_set_logs;
CREATE POLICY "Manage own workout section set logs" ON workout_section_set_logs
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM workout_sessions
      WHERE workout_sessions.id = workout_section_set_logs.session_id
        AND workout_sessions.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM workout_sessions
      WHERE workout_sessions.id = workout_section_set_logs.session_id
        AND workout_sessions.user_id = auth.uid()
    )
  );

-- 9. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_prep_exercises_user_type ON prep_exercises(user_id, section_type);
CREATE INDEX IF NOT EXISTS idx_workout_routines_user_type ON workout_routines(user_id, routine_type);
CREATE INDEX IF NOT EXISTS idx_workout_routine_exercises_routine ON workout_routine_exercises(routine_id, order_index);
CREATE INDEX IF NOT EXISTS idx_workout_session_sections_session ON workout_session_sections(session_id);
CREATE INDEX IF NOT EXISTS idx_workout_section_exercises_section ON workout_section_exercises(section_id, order_index);
CREATE INDEX IF NOT EXISTS idx_workout_section_exercises_session ON workout_section_exercises(session_id);
CREATE INDEX IF NOT EXISTS idx_workout_section_set_logs_ex ON workout_section_set_logs(section_exercise_id, set_number);
CREATE INDEX IF NOT EXISTS idx_workout_section_set_logs_session ON workout_section_set_logs(session_id);
