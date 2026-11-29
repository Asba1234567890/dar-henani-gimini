import { prisma } from "@/lib/prisma";
import { deriveReservation, EVENT_BLOCKING_STATUSES } from "@/lib/reservations";
import { tunisDayRange, tunisMonthRange } from "@/lib/dates";
import { roundMoney } from "@/lib/status";

const ACTIVE_STAY_STATUSES = ["CONFIRMED", "PENDING", "CHECKED_IN"] as const;

export async function getDashboardData() {
  const now = new Date();
  const { start: dayStart, end: dayEnd } = tunisDayRange(now);
  const { start: monthStart, end: monthEnd } = tunisMonthRange(now);

  const [
    arrivalsRaw,
    departuresRaw,
    stayingRaw,
    upcomingCount,
    revenueTodayAgg,
    revenueMonthAgg,
    balanceReservations,
    totalRooms,
    occupiedRoomsRaw,
    eventsTodayRaw,
    recentReservationsRaw,
  ] = await Promise.all([
    prisma.reservation.findMany({
      where: {
        type: "STAY",
        checkIn: { gte: dayStart, lte: dayEnd },
        status: { in: [...ACTIVE_STAY_STATUSES] },
      },
      include: { guest: true, room: { select: { id: true, name: true } }, payments: true },
      orderBy: { checkIn: "asc" },
    }),
    prisma.reservation.findMany({
      where: {
        type: "STAY",
        checkOut: { gte: dayStart, lte: dayEnd },
        status: { in: ["CONFIRMED", "CHECKED_IN"] },
      },
      include: { guest: true, room: { select: { id: true, name: true } }, payments: true },
      orderBy: { checkOut: "asc" },
    }),
    prisma.reservation.findMany({
      where: {
        type: "STAY",
        status: "CHECKED_IN",
        checkIn: { lte: dayEnd },
        checkOut: { gt: dayStart },
      },
      select: { adults: true, children: true },
    }),
    prisma.reservation.count({
      where: {
        OR: [
          { type: "STAY", status: { in: ["CONFIRMED", "PENDING"] }, checkIn: { gt: dayEnd } },
          { type: "EVENT", status: { in: [...EVENT_BLOCKING_STATUSES] }, eventDate: { gt: dayEnd } },
        ],
      },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        createdAt: { gte: dayStart, lte: dayEnd },
        reservation: { status: { not: "CANCELLED" } },
      },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        createdAt: { gte: monthStart, lte: monthEnd },
        reservation: { status: { not: "CANCELLED" } },
      },
    }),
    prisma.reservation.findMany({
      where: { status: { in: ["CONFIRMED", "PENDING", "CHECKED_IN", "CHECKED_OUT"] } },
      select: { totalAmount: true, payments: { select: { amount: true } } },
    }),
    prisma.room.count({ where: { status: { notIn: ["OUT_OF_SERVICE"] } } }),
    prisma.reservation.findMany({
      where: {
        type: "STAY",
        status: { in: ["CHECKED_IN", "CONFIRMED"] },
        roomId: { not: null },
        checkIn: { lte: dayEnd },
        checkOut: { gt: dayStart },
      },
      select: { roomId: true },
    }),
    prisma.reservation.findMany({
      where: {
        type: "EVENT",
        eventDate: { gte: dayStart, lte: dayEnd },
        status: { in: [...EVENT_BLOCKING_STATUSES] },
      },
      include: { guest: true, eventSpace: true, payments: true },
      orderBy: { eventStart: "asc" },
    }),
    prisma.reservation.findMany({
      include: {
        guest: true,
        room: { select: { id: true, name: true } },
        eventSpace: true,
        payments: true,
      },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  const guestsStaying = stayingRaw.reduce((sum, r) => sum + (r.adults ?? 1) + (r.children ?? 0), 0);

  const outstanding = roundMoney(
    balanceReservations.reduce((sum, r) => {
      const paid = r.payments.reduce((s, p) => s + p.amount, 0);
      return sum + Math.max(r.totalAmount - paid, 0);
    }, 0)
  );

  const occupiedRoomCount = new Set(occupiedRoomsRaw.map((r) => r.roomId).filter(Boolean)).size;
  const occupancyRate = totalRooms > 0 ? Math.min(Math.round((occupiedRoomCount / totalRooms) * 100), 100) : 0;

  return {
    date: now,
    kpis: {
      arrivalsToday: arrivalsRaw.length,
      departuresToday: departuresRaw.length,
      guestsStaying,
      upcomingReservations: upcomingCount,
      revenueToday: roundMoney(revenueTodayAgg._sum.amount ?? 0),
      revenueMonth: roundMoney(revenueMonthAgg._sum.amount ?? 0),
      outstanding,
      occupancyRate,
    },
    arrivals: arrivalsRaw.map(deriveReservation),
    departures: departuresRaw.map(deriveReservation),
    eventsToday: eventsTodayRaw.map(deriveReservation),
    recentReservations: recentReservationsRaw.map(deriveReservation),
  };
}
