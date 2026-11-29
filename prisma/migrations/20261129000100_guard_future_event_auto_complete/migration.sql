-- Guard automatic EVENT completion so future/today events paid in advance stay
-- CONFIRMED (still blocking availability, visible on Dashboard, and eligible for
-- reminders) until their eventDate has passed in Africa/Tunis timezone.
--
-- Safety: Does NOT modify or delete any existing Reservation or Payment records.
-- Reversibility: Re-run the original CREATE OR REPLACE FUNCTION from
-- 20260905050615_auto_complete_paid_events/migration.sql to revert.

CREATE OR REPLACE FUNCTION mark_fully_paid_event_completed()
RETURNS TRIGGER AS $$
DECLARE
  reservation_record RECORD;
  paid_total DOUBLE PRECISION;
  event_tunis_date DATE;
  today_tunis_date DATE;
BEGIN
  SELECT id, type, status, "totalAmount", "eventDate"
  INTO reservation_record
  FROM "Reservation"
  WHERE id = NEW."reservationId";

  IF reservation_record.type = 'EVENT'
     AND reservation_record.status NOT IN ('CANCELLED', 'NO_SHOW', 'COMPLETED')
     AND reservation_record."eventDate" IS NOT NULL THEN
    event_tunis_date := ((reservation_record."eventDate" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Tunis')::date;
    today_tunis_date := (NOW() AT TIME ZONE 'Africa/Tunis')::date;

    IF event_tunis_date < today_tunis_date THEN
      SELECT COALESCE(SUM(amount), 0)
      INTO paid_total
      FROM "Payment"
      WHERE "reservationId" = reservation_record.id;

      IF paid_total >= reservation_record."totalAmount" - 0.005 THEN
        UPDATE "Reservation"
        SET status = 'COMPLETED', "updatedAt" = NOW()
        WHERE id = reservation_record.id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
