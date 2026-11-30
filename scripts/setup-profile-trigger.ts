import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error("No DATABASE_URL found in .env.local");
  process.exit(1);
}

const sql = postgres(connectionString, { prepare: false });

async function migrate() {
  try {
    console.log("Applying profile auto-creation trigger & backfill...");

    await sql.unsafe(`
      -- 1. Create function to automatically handle new users from auth.users
      CREATE OR REPLACE FUNCTION public.handle_new_user()
      RETURNS trigger
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, auth, pg_temp
      AS $$
      DECLARE
        user_display_name text;
      BEGIN
        -- Extract display_name from raw_user_meta_data if present, otherwise fallback to email prefix
        user_display_name := COALESCE(
          NEW.raw_user_meta_data->>'display_name',
          split_part(NEW.email, '@', 1)
        );

        -- Insert into public.profiles
        INSERT INTO public.profiles (
          id,
          email,
          display_name,
          experience_level,
          created_at,
          updated_at
        )
        VALUES (
          NEW.id,
          COALESCE(NEW.email, ''),
          user_display_name,
          'intermediate',
          NOW(),
          NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          email = EXCLUDED.email,
          display_name = COALESCE(public.profiles.display_name, EXCLUDED.display_name),
          updated_at = NOW();

        -- Also ensure default user_preferences exist
        INSERT INTO public.user_preferences (
          user_id,
          weight_unit,
          date_format,
          time_zone,
          default_rest_duration,
          default_rep_range_min,
          default_rep_range_max,
          default_progression_increment,
          progression_suggestions_enabled,
          timer_sound_enabled,
          timer_vibrate_enabled,
          browser_notifications_enabled,
          created_at,
          updated_at
        )
        VALUES (
          NEW.id,
          'kg',
          'YYYY-MM-DD',
          'UTC',
          90,
          8,
          12,
          2.5,
          true,
          true,
          true,
          false,
          NOW(),
          NOW()
        )
        ON CONFLICT (user_id) DO NOTHING;

        -- Also ensure default user_body_profiles exist
        INSERT INTO public.user_body_profiles (
          user_id,
          height_unit,
          goal_type,
          created_at,
          updated_at
        )
        VALUES (
          NEW.id,
          'cm',
          'maintenance',
          NOW(),
          NOW()
        )
        ON CONFLICT (user_id) DO NOTHING;

        RETURN NEW;
      END;
      $$;

      -- 2. Drop trigger if already exists and recreate
      DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
      CREATE TRIGGER on_auth_user_created
        AFTER INSERT ON auth.users
        FOR EACH ROW
        EXECUTE FUNCTION public.handle_new_user();

      -- 3. Backfill all existing auth.users into profiles, preferences, and body profiles
      INSERT INTO public.profiles (
        id,
        email,
        display_name,
        experience_level,
        created_at,
        updated_at
      )
      SELECT
        id,
        COALESCE(email, ''),
        COALESCE(raw_user_meta_data->>'display_name', split_part(email, '@', 1)),
        'intermediate',
        created_at,
        NOW()
      FROM auth.users
      ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        display_name = COALESCE(public.profiles.display_name, EXCLUDED.display_name),
        updated_at = NOW();

      INSERT INTO public.user_preferences (
        user_id,
        weight_unit,
        date_format,
        time_zone,
        default_rest_duration,
        default_rep_range_min,
        default_rep_range_max,
        default_progression_increment,
        progression_suggestions_enabled,
        timer_sound_enabled,
        timer_vibrate_enabled,
        browser_notifications_enabled,
        created_at,
        updated_at
      )
      SELECT
        id,
        'kg',
        'YYYY-MM-DD',
        'UTC',
        90,
        8,
        12,
        2.5,
        true,
        true,
        true,
        false,
        NOW(),
        NOW()
      FROM auth.users
      ON CONFLICT (user_id) DO NOTHING;

      INSERT INTO public.user_body_profiles (
        user_id,
        height_unit,
        goal_type,
        created_at,
        updated_at
      )
      SELECT
        id,
        'cm',
        'maintenance',
        NOW(),
        NOW()
      FROM auth.users
      ON CONFLICT (user_id) DO NOTHING;
    `);

    console.log("Trigger created and existing auth users backfilled successfully!");

    const profiles = await sql`SELECT id, email, display_name FROM public.profiles`;
    console.log(`Current profiles count: ${profiles.length}`);
    for (const p of profiles) {
      console.log(`- Profile: ${p.id} (${p.email}, display: ${p.display_name})`);
    }

    await sql.end();
  } catch (err) {
    console.error("Migration error:", err);
    await sql.end();
    process.exit(1);
  }
}

migrate();
