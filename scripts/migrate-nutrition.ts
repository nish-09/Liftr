import postgres from "postgres";
import * as dotenv from "dotenv";
import * as fs from "node:fs";
import * as path from "node:path";
import { DEFAULT_VERIFIED_FOODS } from "../src/lib/constants/defaultFoods";

dotenv.config({ path: ".env.local" });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set in .env.local");
  process.exit(1);
}

const sql = postgres(connectionString, { prepare: false });

async function migrateAndSeed() {
  try {
    console.log("Applying additive Nutrition, Hydration & Activity schema + RLS migration...");
    const migrationSql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/20261201000001_nutrition_hydration_activity.sql"
      ),
      "utf-8"
    );

    await sql.unsafe(migrationSql);
    console.log("Schema and RLS migration applied safely (zero existing rows touched).");

    let inserted = 0;
    let updated = 0;

    for (const food of DEFAULT_VERIFIED_FOODS) {
      const res = await sql`
        INSERT INTO food_items (
          id,
          user_id,
          name,
          brand,
          category,
          aliases,
          serving_size,
          serving_unit,
          grams_per_serving,
          unit_weights_grams,
          unit_volumes_ml,
          calories,
          protein,
          carbohydrates,
          fat,
          fibre,
          sugar,
          saturated_fat,
          sodium,
          source,
          is_verified,
          is_favorite
        ) VALUES (
          ${food.id},
          NULL,
          ${food.name},
          ${food.brand || null},
          ${food.category},
          ${sql.json(food.aliases)},
          ${food.servingSize},
          ${food.servingUnit},
          ${food.gramsPerServing ?? null},
          ${sql.json(food.unitWeightsGrams || {})},
          ${sql.json(food.unitVolumesMl || {})},
          ${food.calories},
          ${food.protein},
          ${food.carbohydrates},
          ${food.fat},
          ${food.fibre},
          ${food.sugar ?? null},
          ${food.saturatedFat ?? null},
          ${food.sodium ?? null},
          ${food.source},
          true,
          false
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          brand = EXCLUDED.brand,
          category = EXCLUDED.category,
          aliases = EXCLUDED.aliases,
          serving_size = EXCLUDED.serving_size,
          serving_unit = EXCLUDED.serving_unit,
          grams_per_serving = EXCLUDED.grams_per_serving,
          unit_weights_grams = EXCLUDED.unit_weights_grams,
          unit_volumes_ml = EXCLUDED.unit_volumes_ml,
          calories = EXCLUDED.calories,
          protein = EXCLUDED.protein,
          carbohydrates = EXCLUDED.carbohydrates,
          fat = EXCLUDED.fat,
          fibre = EXCLUDED.fibre,
          sugar = EXCLUDED.sugar,
          saturated_fat = EXCLUDED.saturated_fat,
          sodium = EXCLUDED.sodium,
          source = EXCLUDED.source,
          is_verified = true,
          updated_at = NOW()
        RETURNING id, (xmax = 0) AS is_insert;
      `;

      if (res[0]?.is_insert) {
        inserted++;
      } else {
        updated++;
      }
    }

    const totalRes = await sql`SELECT count(*) FROM food_items WHERE is_verified = true`;
    console.log(
      `Seeded verified food_items: ${inserted} inserted, ${updated} updated. Total verified foods: ${totalRes[0].count}.`
    );
  } catch (err) {
    console.error("Nutrition migration error:", err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

migrateAndSeed();
