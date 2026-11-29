-- Add User.tokenVersion for immediate session revocation on password change,
-- password reset, role change, or deactivation, plus missing query indexes.
--
-- Safety: Strictly additive with DEFAULT 0. Existing users and sessions remain
-- intact without downtime.
-- Reversibility:
--   DROP INDEX IF EXISTS "Notification_reservationId_idx";
--   DROP INDEX IF EXISTS "Reservation_createdAt_idx";
--   DROP INDEX IF EXISTS "Reservation_eventSpaceId_idx";
--   ALTER TABLE "User" DROP COLUMN IF EXISTS "tokenVersion";

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Reservation_eventSpaceId_idx" ON "Reservation"("eventSpaceId");
CREATE INDEX IF NOT EXISTS "Reservation_createdAt_idx" ON "Reservation"("createdAt");
CREATE INDEX IF NOT EXISTS "Notification_reservationId_idx" ON "Notification"("reservationId");
