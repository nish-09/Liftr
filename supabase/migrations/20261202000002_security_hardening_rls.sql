-- Security Hardening RLS Migration
-- Enforces explicit least-privilege grants on warmup/mobility tables and
-- prevents cross-user foreign key linking across routine, prep exercise,
-- workout section, and food item references.

-- 1. Enforce strict anon revocation on user/session lifecycle tables
REVOKE ALL ON TABLE
  prep_exercises,
  workout_routines,
  workout_routine_exercises,
  workout_session_sections,
  workout_section_exercises,
  workout_section_set_logs
FROM anon;

REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE
  prep_exercises,
  workout_routines,
  workout_routine_exercises,
  workout_session_sections,
  workout_section_exercises,
  workout_section_set_logs
FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  prep_exercises,
  workout_routines,
  workout_routine_exercises,
  workout_session_sections,
  workout_section_exercises,
  workout_section_set_logs
TO authenticated;

-- 2. Harden workout_plans WITH CHECK to validate assigned warmup/mobility routine ownership
DROP POLICY IF EXISTS "Manage own workout plans" ON workout_plans;
CREATE POLICY "Manage own workout plans" ON workout_plans
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      phase_id IS NULL
      OR EXISTS (
        SELECT 1 FROM training_phases
        WHERE training_phases.id = workout_plans.phase_id
          AND training_phases.user_id = auth.uid()
      )
    )
    AND (
      warmup_routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_routines
        WHERE workout_routines.id = workout_plans.warmup_routine_id
          AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
      )
    )
    AND (
      mobility_routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_routines
        WHERE workout_routines.id = workout_plans.mobility_routine_id
          AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
      )
    )
  );

-- 3. Harden plan_days WITH CHECK to validate parent plan + warmup/mobility routine ownership
DROP POLICY IF EXISTS "Manage own plan days" ON plan_days;
CREATE POLICY "Manage own plan days" ON plan_days
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM workout_plans
      WHERE workout_plans.id = plan_days.plan_id
        AND workout_plans.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workout_plans
      WHERE workout_plans.id = plan_days.plan_id
        AND workout_plans.user_id = auth.uid()
    )
    AND (
      warmup_routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_routines
        WHERE workout_routines.id = plan_days.warmup_routine_id
          AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
      )
    )
    AND (
      mobility_routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_routines
        WHERE workout_routines.id = plan_days.mobility_routine_id
          AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
      )
    )
  );

-- 4. Harden workout_sessions WITH CHECK to validate warmup/mobility routine ownership
DROP POLICY IF EXISTS "Manage own workout sessions" ON workout_sessions;
CREATE POLICY "Manage own workout sessions" ON workout_sessions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      plan_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_plans
        WHERE workout_plans.id = workout_sessions.plan_id
          AND workout_plans.user_id = auth.uid()
      )
    )
    AND (
      plan_day_id IS NULL
      OR EXISTS (
        SELECT 1 FROM plan_days
        JOIN workout_plans ON workout_plans.id = plan_days.plan_id
        WHERE plan_days.id = workout_sessions.plan_day_id
          AND workout_plans.user_id = auth.uid()
      )
    )
    AND (
      phase_id IS NULL
      OR EXISTS (
        SELECT 1 FROM training_phases
        WHERE training_phases.id = workout_sessions.phase_id
          AND training_phases.user_id = auth.uid()
      )
    )
    AND (
      warmup_routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_routines
        WHERE workout_routines.id = workout_sessions.warmup_routine_id
          AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
      )
    )
    AND (
      mobility_routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_routines
        WHERE workout_routines.id = workout_sessions.mobility_routine_id
          AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
      )
    )
  );

-- 5. Harden workout_routine_exercises prep_exercise_id FK ownership
DROP POLICY IF EXISTS "Manage own routine exercises" ON workout_routine_exercises;
CREATE POLICY "Manage own routine exercises" ON workout_routine_exercises
  FOR ALL
  USING (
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
    AND (
      prep_exercise_id IS NULL
      OR EXISTS (
        SELECT 1 FROM prep_exercises
        WHERE prep_exercises.id = workout_routine_exercises.prep_exercise_id
          AND (prep_exercises.is_system = true OR prep_exercises.user_id = auth.uid())
      )
    )
  );

-- 6. Harden workout_session_sections routine_id FK ownership
DROP POLICY IF EXISTS "Manage own workout session sections" ON workout_session_sections;
CREATE POLICY "Manage own workout session sections" ON workout_session_sections
  FOR ALL
  USING (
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
    AND (
      routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM workout_routines
        WHERE workout_routines.id = workout_session_sections.routine_id
          AND (workout_routines.is_system = true OR workout_routines.user_id = auth.uid())
      )
    )
  );

-- 7. Harden workout_section_exercises section_id + session_id consistency & prep_exercise_id FK ownership
DROP POLICY IF EXISTS "Manage own workout section exercises" ON workout_section_exercises;
CREATE POLICY "Manage own workout section exercises" ON workout_section_exercises
  FOR ALL
  USING (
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
    AND EXISTS (
      SELECT 1 FROM workout_session_sections
      WHERE workout_session_sections.id = workout_section_exercises.section_id
        AND workout_session_sections.session_id = workout_section_exercises.session_id
    )
    AND (
      prep_exercise_id IS NULL
      OR EXISTS (
        SELECT 1 FROM prep_exercises
        WHERE prep_exercises.id = workout_section_exercises.prep_exercise_id
          AND (prep_exercises.is_system = true OR prep_exercises.user_id = auth.uid())
      )
    )
  );

-- 8. Harden meal_log_items & saved_meal_items food_item_id FK ownership
DROP POLICY IF EXISTS "Manage own meal log items" ON meal_log_items;
CREATE POLICY "Manage own meal log items" ON meal_log_items
  FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM meal_logs
      WHERE meal_logs.id = meal_log_items.meal_log_id
        AND meal_logs.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM meal_logs
      WHERE meal_logs.id = meal_log_items.meal_log_id
        AND meal_logs.user_id = auth.uid()
    )
    AND (
      food_item_id IS NULL
      OR EXISTS (
        SELECT 1 FROM food_items
        WHERE food_items.id = meal_log_items.food_item_id
          AND ((food_items.is_verified = true AND food_items.user_id IS NULL) OR food_items.user_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Manage own saved meal items" ON saved_meal_items;
CREATE POLICY "Manage own saved meal items" ON saved_meal_items
  FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM saved_meals
      WHERE saved_meals.id = saved_meal_items.saved_meal_id
        AND saved_meals.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM saved_meals
      WHERE saved_meals.id = saved_meal_items.saved_meal_id
        AND saved_meals.user_id = auth.uid()
    )
    AND (
      food_item_id IS NULL
      OR EXISTS (
        SELECT 1 FROM food_items
        WHERE food_items.id = saved_meal_items.food_item_id
          AND ((food_items.is_verified = true AND food_items.user_id IS NULL) OR food_items.user_id = auth.uid())
      )
    )
  );
