import type { Language } from "@prisma/client";
import { PROPERTY_TIMEZONE } from "@/lib/dates";
import { formatCurrency } from "@/lib/utils";

export type NotificationReservationSummary = {
  code: string;
  type: "STAY" | "EVENT";
  checkIn: Date | null;
  checkOut: Date | null;
  adults: number | null;
  children: number | null;
  eventDate: Date | null;
  eventStart: string | null;
  eventEnd: string | null;
  guestCount: number | null;
  totalAmount: number;
  guest: { firstName: string; lastName: string };
  room: { name: string } | null;
  eventSpace: { name: string } | null;
  createdBy: { name: string } | null;
};

function formatShortDate(value: Date | null, locale: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: PROPERTY_TIMEZONE,
  }).format(value);
}

/** Formats a detailed localized summary for a new-reservation notification using Africa/Tunis and configured currency. */
export function formatReservationNotificationBody(
  reservation: NotificationReservationSummary,
  language: Language,
  currency = "TND"
): string {
  const isFrench = language === "FR";
  const locale = isFrench ? "fr-FR" : "en-GB";
  const guestName = `${reservation.guest.firstName} ${reservation.guest.lastName}`.trim();
  const creatorName = reservation.createdBy?.name || "—";
  const amount = formatCurrency(reservation.totalAmount, currency, language);

  if (reservation.type === "STAY") {
    return isFrench
      ? `${reservation.code} · Client : ${guestName} · Chambre : ${reservation.room?.name || "—"} · ${formatShortDate(reservation.checkIn, locale)} → ${formatShortDate(reservation.checkOut, locale)} · ${reservation.adults || 0} adulte(s), ${reservation.children || 0} enfant(s) · ${amount} · Créée par : ${creatorName}`
      : `${reservation.code} · Guest: ${guestName} · Room: ${reservation.room?.name || "—"} · ${formatShortDate(reservation.checkIn, locale)} → ${formatShortDate(reservation.checkOut, locale)} · ${reservation.adults || 0} adult(s), ${reservation.children || 0} child(ren) · ${amount} · Created by: ${creatorName}`;
  }

  return isFrench
    ? `${reservation.code} · Client : ${guestName} · Espace : ${reservation.eventSpace?.name || "—"} · ${formatShortDate(reservation.eventDate, locale)} · ${reservation.eventStart || "—"}–${reservation.eventEnd || "—"} · ${reservation.guestCount || 0} invité(s) · ${amount} · Créée par : ${creatorName}`
    : `${reservation.code} · Guest: ${guestName} · Space: ${reservation.eventSpace?.name || "—"} · ${formatShortDate(reservation.eventDate, locale)} · ${reservation.eventStart || "—"}–${reservation.eventEnd || "—"} · ${reservation.guestCount || 0} guest(s) · ${amount} · Created by: ${creatorName}`;
}
