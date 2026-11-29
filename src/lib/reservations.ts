import { prisma } from "@/lib/prisma";
import { formatTunisDateKey, tunisDayRange, tunisTodayISO } from "@/lib/dates";
import {
  deriveReservation,
  doTimeRangesOverlap,
  STAY_BLOCKING_STATUSES,
  EVENT_BLOCKING_STATUSES,
} from "@/lib/reservation-rules";
import type { Prisma, Reservation, Payment, Guest, Room, EventSpace } from "@prisma/client";

export { deriveReservation, doTimeRangesOverlap, STAY_BLOCKING_STATUSES, EVENT_BLOCKING_STATUSES };

export type ReservationWithRelations = Reservation & {
  guest: Guest;
  room: Room | null;
  eventSpace: EventSpace | null;
  payments: Payment[];
};

/** Generate a human-friendly, sequential reservation code, e.g. DH-2026-0007.
 * Queries the highest existing suffix for the current Africa/Tunis year rather than count()
 * so deletions or gaps never cause repeated collisions. */
export async function generateReservationCode(tx: Prisma.TransactionClient = prisma, offset = 0) {
  const year = tunisTodayISO().slice(0, 4);
  const prefix = `DH-${year}-`;
  const latest = await tx.reservation.findFirst({
    where: { code: { startsWith: prefix } },
    orderBy: { code: "desc" },
    select: { code: true },
  });
  let maxNumber = 0;
  if (latest?.code) {
    const suffix = Number.parseInt(latest.code.slice(prefix.length), 10);
    if (Number.isFinite(suffix) && suffix > 0) maxNumber = suffix;
  }
  return `${prefix}${String(maxNumber + 1 + offset).padStart(4, "0")}`;
}

export async function isRoomAvailable(
  roomId: string,
  checkIn: Date,
  checkOut: Date,
  excludeReservationId?: string,
  tx: Prisma.TransactionClient = prisma
) {
  const overlapping = await tx.reservation.findFirst({
    where: {
      roomId,
      type: "STAY",
      status: { in: [...STAY_BLOCKING_STATUSES] },
      id: excludeReservationId ? { not: excludeReservationId } : undefined,
      AND: [{ checkIn: { lt: checkOut } }, { checkOut: { gt: checkIn } }],
    },
    select: { id: true },
  });
  return !overlapping;
}

export async function isEventSpaceAvailable(
  eventSpaceId: string,
  eventDate: Date,
  eventStart: string,
  eventEnd: string,
  excludeReservationId?: string,
  tx: Prisma.TransactionClient = prisma
) {
  const { start, nextDayStart } = tunisDayRange(formatTunisDateKey(eventDate));
  const overlapping = await tx.reservation.findFirst({
    where: {
      eventSpaceId,
      type: "EVENT",
      status: { in: [...EVENT_BLOCKING_STATUSES] },
      id: excludeReservationId ? { not: excludeReservationId } : undefined,
      eventDate: { gte: start, lt: nextDayStart },
      AND: [{ eventStart: { lt: eventEnd } }, { eventEnd: { gt: eventStart } }],
    },
    select: { id: true },
  });
  return !overlapping;
}

export async function getAvailableRooms(
  checkIn: Date,
  checkOut: Date,
  excludeReservationId?: string
) {
  const rooms = await prisma.room.findMany({
    where: { status: { notIn: ["MAINTENANCE", "OUT_OF_SERVICE"] } },
    select: {
      id: true,
      name: true,
      roomTypeId: true,
      capacity: true,
      pricePerNight: true,
      description: true,
      status: true,
      roomType: true,
      amenities: { include: { amenity: true } },
    },
    orderBy: { name: "asc" },
  });

  const overlapping = await prisma.reservation.findMany({
    where: {
      type: "STAY",
      status: { in: [...STAY_BLOCKING_STATUSES] },
      id: excludeReservationId ? { not: excludeReservationId } : undefined,
      AND: [{ checkIn: { lt: checkOut } }, { checkOut: { gt: checkIn } }],
    },
    select: { roomId: true },
  });
  const bookedRoomIds = new Set(overlapping.map((r) => r.roomId));

  return rooms.map((room) => ({ ...room, isAvailable: !bookedRoomIds.has(room.id) }));
}

export async function getAvailableEventSpaces(
  eventDate: Date,
  start: string | null,
  end: string | null,
  excludeReservationId?: string
) {
  const { start: dayStart, nextDayStart } = tunisDayRange(formatTunisDateKey(eventDate));

  const [spaces, existingEvents] = await Promise.all([
    prisma.eventSpace.findMany({ orderBy: { name: "asc" } }),
    prisma.reservation.findMany({
      where: {
        type: "EVENT",
        status: { in: [...EVENT_BLOCKING_STATUSES] },
        id: excludeReservationId ? { not: excludeReservationId } : undefined,
        eventDate: { gte: dayStart, lt: nextDayStart },
      },
      select: { eventSpaceId: true, eventStart: true, eventEnd: true },
    }),
  ]);

  const bookedSpaceIds = new Set<string>();
  for (const ev of existingEvents) {
    if (!ev.eventSpaceId) continue;
    if (!start || !end) {
      bookedSpaceIds.add(ev.eventSpaceId);
    } else if (doTimeRangesOverlap(ev.eventStart, ev.eventEnd, start, end)) {
      bookedSpaceIds.add(ev.eventSpaceId);
    }
  }

  return spaces.map((space) => ({
    ...space,
    isAvailable: !bookedSpaceIds.has(space.id),
  }));
}
