-- Liftr Local Supabase Migration (Schema, Columns, Profile Trigger, and RLS)

CREATE TYPE "public"."equipment" AS ENUM('barbell', 'dumbbell', 'cable', 'machine', 'bodyweight', 'smith_machine', 'other');
CREATE TYPE "public"."goal_type" AS ENUM('gain', 'loss', 'maintenance');
CREATE TYPE "public"."height_unit" AS ENUM('cm', 'ft_in');
CREATE TYPE "public"."measurement_type" AS ENUM('chest', 'waist', 'left_arm', 'right_arm', 'left_thigh', 'right_thigh', 'hips', 'shoulders', 'calves', 'custom');
CREATE TYPE "public"."measurement_unit" AS ENUM('cm', 'in');
CREATE TYPE "public"."muscle_group" AS ENUM('chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abs', 'full_body');
CREATE TYPE "public"."pr_type" AS ENUM('max_weight', 'max_reps', 'max_1rm', 'max_volume');
CREATE TYPE "public"."session_status" AS ENUM('active', 'completed', 'discarded');
CREATE TYPE "public"."set_type" AS ENUM('normal', 'warmup', 'drop', 'failure');
CREATE TYPE "public"."weight_unit" AS ENUM('kg', 'lb');

CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"avatar_url" text,
	"experience_level" text DEFAULT 'intermediate',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL UNIQUE REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"weight_unit" "weight_unit" DEFAULT 'kg' NOT NULL,
	"date_format" text DEFAULT 'YYYY-MM-DD' NOT NULL,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"default_rest_duration" integer DEFAULT 90 NOT NULL,
	"default_rep_range_min" integer DEFAULT 8 NOT NULL,
	"default_rep_range_max" integer DEFAULT 12 NOT NULL,
	"default_progression_increment" numeric(5, 2) DEFAULT '2.5' NOT NULL,
	"progression_suggestions_enabled" boolean DEFAULT true NOT NULL,
	"timer_sound_enabled" boolean DEFAULT true NOT NULL,
	"timer_vibrate_enabled" boolean DEFAULT true NOT NULL,
	"browser_notifications_enabled" boolean DEFAULT false NOT NULL,
	"keep_screen_awake" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_body_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL UNIQUE REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"height" numeric(5, 2),
	"height_unit" "height_unit" DEFAULT 'cm' NOT NULL,
	"starting_weight" numeric(5, 2),
	"target_weight" numeric(5, 2),
	"target_date" date,
	"goal_type" "goal_type" DEFAULT 'gain' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "weight_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"weight" numeric(5, 2) NOT NULL,
	"unit" "weight_unit" DEFAULT 'kg' NOT NULL,
	"recorded_at" date NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "body_measurements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"measurement_type" "measurement_type" NOT NULL,
	"custom_name" text,
	"value" numeric(5, 2) NOT NULL,
	"unit" "measurement_unit" DEFAULT 'cm' NOT NULL,
	"recorded_at" date NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"primary_muscle_group" "muscle_group" NOT NULL,
	"target_muscle_part" text,
	"secondary_muscle_groups" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"equipment" "equipment" NOT NULL,
	"weight_unit" "weight_unit" DEFAULT 'kg' NOT NULL,
	"default_rest_duration" integer,
	"progression_increment" numeric(5, 2),
	"default_min_reps" integer,
	"default_max_reps" integer,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_favorite" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "training_phases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"description" text,
	"start_date" date NOT NULL,
	"end_date" date,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "workout_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"description" text,
	"phase_id" uuid REFERENCES "public"."training_phases"("id") ON DELETE set null,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "plan_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL REFERENCES "public"."workout_plans"("id") ON DELETE cascade,
	"day_number" integer NOT NULL,
	"name" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "plan_exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_day_id" uuid NOT NULL REFERENCES "public"."plan_days"("id") ON DELETE cascade,
	"exercise_id" uuid NOT NULL REFERENCES "public"."exercises"("id") ON DELETE restrict,
	"order_in_day" integer NOT NULL,
	"target_sets" integer DEFAULT 3 NOT NULL,
	"min_reps" integer DEFAULT 8 NOT NULL,
	"max_reps" integer DEFAULT 12 NOT NULL,
	"default_weight" numeric(5, 2) DEFAULT '0' NOT NULL,
	"rest_duration" integer DEFAULT 90 NOT NULL,
	"progression_increment" numeric(5, 2) DEFAULT '2.5' NOT NULL,
	"progression_enabled" boolean DEFAULT true NOT NULL,
	"set_type" text DEFAULT 'normal',
	"warmup_sets" integer DEFAULT 0,
	"drop_sets" integer DEFAULT 0,
	"superset_group" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "workout_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"plan_id" uuid REFERENCES "public"."workout_plans"("id") ON DELETE set null,
	"plan_day_id" uuid REFERENCES "public"."plan_days"("id") ON DELETE set null,
	"phase_id" uuid REFERENCES "public"."training_phases"("id") ON DELETE set null,
	"name" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"duration_seconds" integer DEFAULT 0 NOT NULL,
	"is_paused" boolean DEFAULT false NOT NULL,
	"accumulated_elapsed_ms" integer DEFAULT 0 NOT NULL,
	"current_segment_started_at" bigint,
	"paused_at" bigint,
	"status" "session_status" DEFAULT 'active' NOT NULL,
	"notes" text,
	"total_volume" numeric(10, 2) DEFAULT '0' NOT NULL,
	"idempotency_key" text UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "session_exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL REFERENCES "public"."workout_sessions"("id") ON DELETE cascade,
	"exercise_id" uuid NOT NULL REFERENCES "public"."exercises"("id") ON DELETE restrict,
	"order_in_session" integer NOT NULL,
	"min_reps" integer,
	"max_reps" integer,
	"rest_duration" integer,
	"progression_increment" numeric(5, 2),
	"superset_group" text,
	"notes" text,
	"is_completed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "set_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_exercise_id" uuid NOT NULL REFERENCES "public"."session_exercises"("id") ON DELETE cascade,
	"session_id" uuid NOT NULL REFERENCES "public"."workout_sessions"("id") ON DELETE cascade,
	"exercise_id" uuid NOT NULL REFERENCES "public"."exercises"("id") ON DELETE restrict,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"set_number" integer NOT NULL,
	"set_type" "set_type" DEFAULT 'normal' NOT NULL,
	"weight" numeric(6, 2) NOT NULL,
	"reps" integer NOT NULL,
	"is_completed" boolean DEFAULT false NOT NULL,
	"rpe" numeric(3, 1),
	"previous_weight" numeric(6, 2),
	"previous_reps" integer,
	"target_weight" numeric(6, 2),
	"target_reps" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "personal_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"exercise_id" uuid NOT NULL REFERENCES "public"."exercises"("id") ON DELETE cascade,
	"set_log_id" uuid REFERENCES "public"."set_logs"("id") ON DELETE cascade,
	"session_id" uuid REFERENCES "public"."workout_sessions"("id") ON DELETE cascade,
	"pr_type" "pr_type" NOT NULL,
	"value" numeric(8, 2) NOT NULL,
	"weight" numeric(6, 2) NOT NULL,
	"reps" integer NOT NULL,
	"achieved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "offline_sync_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
	"client_operation_id" text NOT NULL UNIQUE,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"action" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone
);

-- Automatic profile + preferences + body profile trigger on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  user_display_name text;
BEGIN
  user_display_name := COALESCE(
    NEW.raw_user_meta_data->>'display_name',
    split_part(NEW.email, '@', 1)
  );

  INSERT INTO public.profiles (id, email, display_name, experience_level, created_at, updated_at)
  VALUES (NEW.id, COALESCE(NEW.email, ''), user_display_name, 'intermediate', NOW(), NOW())
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = COALESCE(public.profiles.display_name, EXCLUDED.display_name),
    updated_at = NOW();

  INSERT INTO public.user_preferences (user_id, created_at, updated_at)
  VALUES (NEW.id, NOW(), NOW())
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_body_profiles (user_id, height_unit, goal_type, created_at, updated_at)
  VALUES (NEW.id, 'cm', 'maintenance', NOW(), NOW())
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Enable RLS across all 15 tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_body_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE weight_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE body_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE set_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE offline_sync_operations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM authenticated;
GRANT SELECT ON TABLE exercises TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

CREATE POLICY "Users can read own profile" ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can read own preferences" ON user_preferences FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own preferences" ON user_preferences FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own preferences" ON user_preferences FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can manage own body profile" ON user_body_profiles FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can manage own weight logs" ON weight_logs FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can manage own measurements" ON body_measurements FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Read system and user exercises" ON exercises FOR SELECT USING (is_system = true OR auth.uid() = user_id);
CREATE POLICY "Manage custom exercises" ON exercises FOR ALL USING (is_system = false AND auth.uid() = user_id) WITH CHECK (is_system = false AND auth.uid() = user_id);

CREATE POLICY "Manage own training phases" ON training_phases FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Manage own workout plans" ON workout_plans FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Manage own plan days" ON plan_days FOR ALL
  USING (EXISTS (SELECT 1 FROM workout_plans WHERE workout_plans.id = plan_days.plan_id AND workout_plans.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM workout_plans WHERE workout_plans.id = plan_days.plan_id AND workout_plans.user_id = auth.uid()));
CREATE POLICY "Manage own plan exercises" ON plan_exercises FOR ALL
  USING (EXISTS (SELECT 1 FROM plan_days JOIN workout_plans ON workout_plans.id = plan_days.plan_id WHERE plan_days.id = plan_exercises.plan_day_id AND workout_plans.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM plan_days JOIN workout_plans ON workout_plans.id = plan_days.plan_id WHERE plan_days.id = plan_exercises.plan_day_id AND workout_plans.user_id = auth.uid()));

CREATE POLICY "Manage own workout sessions" ON workout_sessions FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Manage own session exercises" ON session_exercises FOR ALL
  USING (EXISTS (SELECT 1 FROM workout_sessions WHERE workout_sessions.id = session_exercises.session_id AND workout_sessions.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM workout_sessions WHERE workout_sessions.id = session_exercises.session_id AND workout_sessions.user_id = auth.uid()));
CREATE POLICY "Manage own set logs" ON set_logs FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Manage own personal records" ON personal_records FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Manage own offline operations" ON offline_sync_operations FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
