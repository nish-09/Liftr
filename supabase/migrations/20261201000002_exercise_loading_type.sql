-- Additive exercise loading_type metadata column (non-destructive)
ALTER TABLE "exercises"
  ADD COLUMN IF NOT EXISTS "loading_type" text;

-- Safe metadata-first backfill for existing system exercises without destroying user customizations
UPDATE "exercises"
SET "loading_type" = CASE
  WHEN "equipment" = 'bodyweight' AND lower("name") ~ '\bweighted\b' THEN 'weighted_bodyweight'
  WHEN lower("name") ~ '\bassisted\b' THEN 'assisted'
  WHEN "equipment" = 'bodyweight' THEN 'bodyweight'
  ELSE 'weighted'
END
WHERE "loading_type" IS NULL;
