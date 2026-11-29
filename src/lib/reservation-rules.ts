import { computePaymentStatus, roundMoney } from "@/lib/status";

/** Pure helper: derives paid, remaining, and paymentStatus from a reservation + its payments. */
export function deriveReservation<T extends { totalAmount: number; payments: { amount: number }[] }>(
  reservation: T
) {
  const amountPaid = roundMoney(reservation.payments.reduce((sum, p) => sum + p.amount, 0));
  const remainingAmount = roundMoney(Math.max(reservation.totalAmount - amountPaid, 0));
  const paymentStatus = computePaymentStatus(reservation.totalAmount, amountPaid);
  return { ...reservation, amountPaid, remainingAmount, paymentStatus };
}

/** Strict half-open time-range overlap check for HH:mm strings.
 * Back-to-back events (e.g. 10:00–14:00 and 14:00–18:00) do NOT overlap. */
export function doTimeRangesOverlap(
  startA: string | null | undefined,
  endA: string | null | undefined,
  startB: string | null | undefined,
  endB: string | null | undefined
): boolean {
  if (!startA || !endA || !startB || !endB) return false;
  return startA < endB && endA > startB;
}

/** Stay reservations that block a room for their date range. */
export const STAY_BLOCKING_STATUSES = ["CONFIRMED", "PENDING", "CHECKED_IN"] as const;

/** Event reservations that block an event space.
 * Includes COMPLETED so fully paid future events continue blocking their space until their date passes. */
export const EVENT_BLOCKING_STATUSES = ["CONFIRMED", "PENDING", "CHECKED_IN", "COMPLETED"] as const;
