import { prisma } from "@/lib/prisma";
import { tunisDayRange } from "@/lib/dates";

export async function listRoomsWithOccupancy() {
  const { start: dayStart, end: dayEnd } = tunisDayRange();

  const rooms = await prisma.room.findMany({
    include: { roomType: true, amenities: { include: { amenity: true } } },
    orderBy: { name: "asc" },
  });

  const currentReservations = await prisma.reservation.findMany({
    where: {
      type: "STAY",
      status: { in: ["CHECKED_IN", "CONFIRMED"] },
      roomId: { not: null },
      checkIn: { lte: dayEnd },
      checkOut: { gt: dayStart },
    },
    include: { guest: true },
  });

  const byRoom = new Map(currentReservations.map((r) => [r.roomId, r]));

  return rooms.map((room) => ({ ...room, currentReservation: byRoom.get(room.id) ?? null }));
}
