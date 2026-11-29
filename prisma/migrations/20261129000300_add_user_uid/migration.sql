-- Add optional nullable Firebase Auth UID column on User so Prisma schema
-- stays in sync across both Cloud SQL and external PostgreSQL (Supabase/Vercel).
--
-- Safety: Strictly additive, nullable column. Existing users are untouched.
-- Reversibility:
--   DROP INDEX IF EXISTS "User_uid_key";
--   ALTER TABLE "User" DROP COLUMN IF EXISTS "uid";

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "uid" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_uid_key" ON "User"("uid");
