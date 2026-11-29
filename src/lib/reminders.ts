import "server-only";
import { prisma } from "@/lib/prisma";
import { EVENT_BLOCKING_STATUSES } from "@/lib/reservations";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { addDaysToKey, PROPERTY_TIMEZONE, tunisDayRange, tunisTodayISO } from "@/lib/dates";
import type { Reservation, Guest, EventSpace, Language } from "@prisma/client";

const ACTIVE_STAY_STATUSES = ["CONFIRMED", "PENDING", "CHECKED_IN"] as const;

type ReminderReservation = Reservation & {
  guest: Guest;
  room: { id: string; name: string } | null;
  eventSpace: EventSpace | null;
};

async function findActiveReservationsOnDateKey(targetDateKey: string): Promise<ReminderReservation[]> {
  const { start, nextDayStart } = tunisDayRange(targetDateKey);
  const [stays, events] = await Promise.all([
    prisma.reservation.findMany({
      where: {
        type: "STAY",
        status: { in: [...ACTIVE_STAY_STATUSES] },
        checkIn: { gte: start, lt: nextDayStart },
      },
      include: { guest: true, room: { select: { id: true, name: true } }, eventSpace: true },
    }),
    prisma.reservation.findMany({
      where: {
        type: "EVENT",
        // Include COMPLETED so fully paid future events still trigger 7-day and tomorrow reminders.
        status: { in: [...EVENT_BLOCKING_STATUSES] },
        eventDate: { gte: start, lt: nextDayStart },
      },
      include: { guest: true, room: { select: { id: true, name: true } }, eventSpace: true },
    }),
  ]);
  return [...stays, ...events];
}

function formatReminderDate(date: Date, language: Language) {
  return date.toLocaleDateString(language === "FR" ? "fr-FR" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: PROPERTY_TIMEZONE,
  });
}

/** Builds the reminder title/body in the given user's language. Called once per
 * (reservation, recipient) pair so every admin/user sees it in their own preferred language. */
export function formatReminder(
  reservation: ReminderReservation,
  kind: "TOMORROW" | "SEVEN_DAY",
  language: Language
) {
  const dict = getDictionary(language);
  const guestName = `${reservation.guest.firstName} ${reservation.guest.lastName}`.trim();
  const typeLabel = reservation.type === "EVENT" ? dict.reservations.event : dict.reservations.stay;
  const title = kind === "TOMORROW" ? dict.notifications.tomorrowTitle : dict.notifications.weekTitle;

  const lines: string[] = [`${guestName} — ${typeLabel}`];

  if (reservation.type === "STAY") {
    lines.push(
      kind === "TOMORROW"
        ? dict.common.tomorrow
        : reservation.checkIn
          ? formatReminderDate(reservation.checkIn, language)
          : "—"
    );
    lines.push(reservation.room?.name ?? dict.rooms.room);
    if (kind === "SEVEN_DAY" && reservation.checkOut) {
      lines.push(`${dict.reservations.checkOut} ${formatReminderDate(reservation.checkOut, language)}`);
    }
  } else {
    lines.push(
      kind === "TOMORROW"
        ? dict.common.tomorrow
        : reservation.eventDate
          ? formatReminderDate(reservation.eventDate, language)
          : "—"
    );
    lines.push(reservation.eventSpace?.name ?? dict.reservations.eventSpace);
    if (reservation.eventStart && reservation.eventEnd) {
      lines.push(`${reservation.eventStart}–${reservation.eventEnd}`);
    }
    if (kind === "SEVEN_DAY" && reservation.guestCount) {
      lines.push(`${reservation.guestCount} ${dict.common.guests}`);
    }
  }

  lines.push(reservation.code);

  return { title, body: lines.join(" • "), reservation };
}

export async function getTomorrowReminderCandidates() {
  const tomorrowKey = addDaysToKey(tunisTodayISO(), 1);
  return findActiveReservationsOnDateKey(tomorrowKey);
}

export async function getSevenDayReminderCandidates() {
  const inSevenDaysKey = addDaysToKey(tunisTodayISO(), 7);
  return findActiveReservationsOnDateKey(inSevenDaysKey);
}
