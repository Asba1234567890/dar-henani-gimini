import type { PaymentStatus, ReservationStatus, RoomStatus, BookingSource, EventType, PaymentMethod } from "@prisma/client";

export type EnumDictionary = {
  enums: {
    reservationStatus?: Record<string, string>;
    paymentStatus?: Record<string, string>;
    roomStatus?: Record<string, string>;
    bookingSource?: Record<string, string>;
    eventType?: Record<string, string>;
    paymentMethod?: Record<string, string>;
    [key: string]: Record<string, string> | undefined;
  };
};

export const reservationStatusVariant: Record<ReservationStatus, "success" | "warning" | "info" | "neutral" | "error"> = {
  CONFIRMED: "info",
  PENDING: "warning",
  CHECKED_IN: "success",
  CHECKED_OUT: "neutral",
  COMPLETED: "success",
  CANCELLED: "error",
  NO_SHOW: "error",
};

export const paymentStatusVariant: Record<PaymentStatus, "success" | "warning" | "error"> = {
  UNPAID: "error",
  PARTIALLY_PAID: "warning",
  PAID: "success",
};

export const roomStatusVariant: Record<RoomStatus, "success" | "info" | "warning" | "error" | "neutral"> = {
  AVAILABLE: "success",
  OCCUPIED: "info",
  CLEANING: "warning",
  MAINTENANCE: "error",
  OUT_OF_SERVICE: "neutral",
};

export function reservationStatusLabel(dict: EnumDictionary, status: ReservationStatus) {
  return dict.enums.reservationStatus?.[status] ?? status;
}

export function paymentStatusLabel(dict: EnumDictionary, status: PaymentStatus) {
  return dict.enums.paymentStatus?.[status] ?? status;
}

export function roomStatusLabel(dict: EnumDictionary, status: RoomStatus) {
  return dict.enums.roomStatus?.[status] ?? status;
}

export function bookingSourceLabel(dict: EnumDictionary, source: BookingSource) {
  return dict.enums.bookingSource?.[source] ?? source;
}

export function eventTypeLabel(dict: EnumDictionary, type: EventType) {
  return dict.enums.eventType?.[type] ?? type;
}

export function paymentMethodLabel(dict: EnumDictionary, method: PaymentMethod) {
  return dict.enums.paymentMethod?.[method] ?? method;
}

/** Rounds a monetary amount cleanly to 2 decimal places to prevent IEEE-754 drift (e.g. 0.1 + 0.2). */
export function roundMoney(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export const MONEY_EPSILON = 0.005;

export function computePaymentStatus(totalAmount: number, amountPaid: number): PaymentStatus {
  const total = roundMoney(totalAmount);
  const paid = roundMoney(amountPaid);
  if (total <= MONEY_EPSILON) return paid > MONEY_EPSILON ? "PAID" : "UNPAID";
  if (paid <= MONEY_EPSILON) return "UNPAID";
  if (paid >= total - MONEY_EPSILON) return "PAID";
  return "PARTIALLY_PAID";
}
