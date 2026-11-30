-- Liftr Nutrition, Hydration & Daily Activity Additive Schema + RLS Migration

ALTER TABLE "user_preferences"
  ADD COLUMN IF NOT EXISTS "default_step_target" integer DEFAULT 10000 NOT NULL;

CREATE TABLE IF NOT EXISTS "food_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "brand" text,
  "category" text NOT NULL,
  "aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "serving_size" numeric(8, 2) NOT NULL,
  "serving_unit" text NOT NULL,
  "grams_per_serving" numeric(8, 2),
  "unit_weights_grams" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "unit_volumes_ml" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "calories" numeric(8, 2) NOT NULL,
  "protein" numeric(7, 2) NOT NULL,
  "carbohydrates" numeric(7, 2) NOT NULL,
  "fat" numeric(7, 2) NOT NULL,
  "fibre" numeric(7, 2) DEFAULT '0' NOT NULL,
  "sugar" numeric(7, 2),
  "saturated_fat" numeric(7, 2),
  "sodium" numeric(8, 2),
  "source" text DEFAULT 'User Custom' NOT NULL,
  "is_verified" boolean DEFAULT false NOT NULL,
  "is_favorite" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "meal_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "log_date" date NOT NULL,
  "meal_type" text NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "meal_log_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "meal_log_id" uuid NOT NULL REFERENCES "public"."meal_logs"("id") ON DELETE cascade,
  "user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "food_item_id" uuid REFERENCES "public"."food_items"("id") ON DELETE set null,
  "food_name_snapshot" text NOT NULL,
  "brand_snapshot" text,
  "quantity" numeric(8, 2) NOT NULL,
  "serving_unit" text NOT NULL,
  "calories_snapshot" numeric(8, 2) NOT NULL,
  "protein_snapshot" numeric(7, 2) NOT NULL,
  "carbohydrates_snapshot" numeric(7, 2) NOT NULL,
  "fat_snapshot" numeric(7, 2) NOT NULL,
  "fibre_snapshot" numeric(7, 2) DEFAULT '0' NOT NULL,
  "sugar_snapshot" numeric(7, 2),
  "saturated_fat_snapshot" numeric(7, 2),
  "sodium_snapshot" numeric(8, 2),
  "logged_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "nutrition_targets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL UNIQUE REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "daily_calories" numeric(7, 2) DEFAULT '2200' NOT NULL,
  "protein_target" numeric(6, 2) DEFAULT '140' NOT NULL,
  "carbs_target" numeric(6, 2) DEFAULT '250' NOT NULL,
  "fat_target" numeric(6, 2) DEFAULT '70' NOT NULL,
  "fibre_target" numeric(6, 2) DEFAULT '30' NOT NULL,
  "goal_type" text DEFAULT 'maintenance' NOT NULL,
  "activity_level" text DEFAULT 'moderate' NOT NULL,
  "is_estimated" boolean DEFAULT false NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "water_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "log_date" date NOT NULL,
  "amount_ml" integer NOT NULL,
  "logged_at" timestamp with time zone DEFAULT now() NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "water_targets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL UNIQUE REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "daily_target_ml" integer DEFAULT 3000 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "daily_step_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "log_date" date NOT NULL,
  "total_steps" integer DEFAULT 0 NOT NULL,
  "step_target" integer DEFAULT 10000 NOT NULL,
  "source" text DEFAULT 'manual' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_daily_step_logs_user_date" ON "daily_step_logs" ("user_id", "log_date");

CREATE TABLE IF NOT EXISTS "activity_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "activity_type" text NOT NULL,
  "activity_date" date NOT NULL,
  "start_time" text,
  "duration_minutes" numeric(7, 2) NOT NULL,
  "distance_km" numeric(7, 3),
  "steps" integer,
  "includes_in_daily_steps" boolean DEFAULT true NOT NULL,
  "estimated_calories_burned" numeric(8, 2) NOT NULL,
  "body_weight_used_kg" numeric(6, 2),
  "calorie_estimate_source" text DEFAULT 'MET' NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "saved_meals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "description" text,
  "default_meal_type" text DEFAULT 'breakfast' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "saved_meal_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "saved_meal_id" uuid NOT NULL REFERENCES "public"."saved_meals"("id") ON DELETE cascade,
  "user_id" uuid NOT NULL REFERENCES "public"."profiles"("id") ON DELETE cascade,
  "food_item_id" uuid REFERENCES "public"."food_items"("id") ON DELETE set null,
  "food_name_snapshot" text NOT NULL,
  "brand_snapshot" text,
  "quantity" numeric(8, 2) NOT NULL,
  "serving_unit" text NOT NULL,
  "calories_snapshot" numeric(8, 2) NOT NULL,
  "protein_snapshot" numeric(7, 2) NOT NULL,
  "carbohydrates_snapshot" numeric(7, 2) NOT NULL,
  "fat_snapshot" numeric(7, 2) NOT NULL,
  "fibre_snapshot" numeric(7, 2) DEFAULT '0' NOT NULL,
  "sugar_snapshot" numeric(7, 2),
  "saturated_fat_snapshot" numeric(7, 2),
  "sodium_snapshot" numeric(8, 2),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- Enable Row Level Security
ALTER TABLE "food_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_log_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nutrition_targets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "water_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "water_targets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_step_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "activity_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_meals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_meal_items" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "food_items","meal_logs","meal_log_items","nutrition_targets","water_logs","water_targets","daily_step_logs","activity_logs","saved_meals","saved_meal_items" FROM anon;
GRANT SELECT ON TABLE "food_items" TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "food_items","meal_logs","meal_log_items","nutrition_targets","water_logs","water_targets","daily_step_logs","activity_logs","saved_meals","saved_meal_items" TO authenticated;

-- RLS Policies
DROP POLICY IF EXISTS "Read verified and user foods" ON "food_items";
CREATE POLICY "Read verified and user foods" ON "food_items"
  FOR SELECT USING ((is_verified = true AND user_id IS NULL) OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage custom foods" ON "food_items";
CREATE POLICY "Manage custom foods" ON "food_items"
  FOR ALL
  USING (is_verified = false AND auth.uid() = user_id)
  WITH CHECK (is_verified = false AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own meal logs" ON "meal_logs";
CREATE POLICY "Manage own meal logs" ON "meal_logs"
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own meal log items" ON "meal_log_items";
CREATE POLICY "Manage own meal log items" ON "meal_log_items"
  FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM "meal_logs"
      WHERE "meal_logs".id = "meal_log_items".meal_log_id
        AND "meal_logs".user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM "meal_logs"
      WHERE "meal_logs".id = "meal_log_items".meal_log_id
        AND "meal_logs".user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Manage own nutrition targets" ON "nutrition_targets";
CREATE POLICY "Manage own nutrition targets" ON "nutrition_targets"
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own water logs" ON "water_logs";
CREATE POLICY "Manage own water logs" ON "water_logs"
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own water targets" ON "water_targets";
CREATE POLICY "Manage own water targets" ON "water_targets"
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own daily step logs" ON "daily_step_logs";
CREATE POLICY "Manage own daily step logs" ON "daily_step_logs"
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own activity logs" ON "activity_logs";
CREATE POLICY "Manage own activity logs" ON "activity_logs"
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own saved meals" ON "saved_meals";
CREATE POLICY "Manage own saved meals" ON "saved_meals"
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Manage own saved meal items" ON "saved_meal_items";
CREATE POLICY "Manage own saved meal items" ON "saved_meal_items"
  FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM "saved_meals"
      WHERE "saved_meals".id = "saved_meal_items".saved_meal_id
        AND "saved_meals".user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM "saved_meals"
      WHERE "saved_meals".id = "saved_meal_items".saved_meal_id
        AND "saved_meals".user_id = auth.uid()
    )
  );

-- Indexes
CREATE INDEX IF NOT EXISTS idx_food_items_category ON "food_items"("category");
CREATE INDEX IF NOT EXISTS idx_food_items_user ON "food_items"("user_id");
CREATE INDEX IF NOT EXISTS idx_meal_logs_user_date ON "meal_logs"("user_id", "log_date" DESC);
CREATE INDEX IF NOT EXISTS idx_meal_log_items_meal ON "meal_log_items"("meal_log_id");
CREATE INDEX IF NOT EXISTS idx_meal_log_items_user ON "meal_log_items"("user_id");
CREATE INDEX IF NOT EXISTS idx_water_logs_user_date ON "water_logs"("user_id", "log_date" DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_date ON "activity_logs"("user_id", "activity_date" DESC);
CREATE INDEX IF NOT EXISTS idx_saved_meals_user ON "saved_meals"("user_id");
CREATE INDEX IF NOT EXISTS idx_saved_meal_items_meal ON "saved_meal_items"("saved_meal_id");
