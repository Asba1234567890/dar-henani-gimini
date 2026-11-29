import { prisma } from "@/lib/prisma";
import type { Language } from "@prisma/client";
import {
  tunisDayRange,
  tunisWeekRange,
  tunisMonthRange,
  tunisYearRange,
  tunisCustomRange,
  eachDateKeyBetween,
  eachMonthKeyBetween,
  formatTunisDateKey,
  formatTunisMonthKey,
  formatDateKeyLabel,
  formatMonthKeyLabel,
  diffCalendarDays,
} from "@/lib/dates";
import { roundMoney } from "@/lib/status";

export type AnalyticsRange = "today" | "week" | "month" | "year" | "custom";

export function resolveRange(range: AnalyticsRange, from?: string, to?: string) {
  const now = new Date();
  switch (range) {
    case "today": {
      const r = tunisDayRange(now);
      return { start: r.start, end: r.end, startKey: r.dateKey, endKey: r.dateKey };
    }
    case "week":
      return tunisWeekRange(now);
    case "year":
      return tunisYearRange(now);
    case "custom":
      return tunisCustomRange(from, to, now);
    case "month":
    default:
      return tunisMonthRange(now);
  }
}

export async function getAnalyticsData(
  range: AnalyticsRange,
  from?: string,
  to?: string,
  language: Language = "EN"
) {
  const { start, end, startKey, endKey } = resolveRange(range, from, to);
  const days = Math.max(diffCalendarDays(startKey, endKey) + 1, 1);
  const useMonthlyBuckets = days > 62;
  const locale = language === "FR" ? "fr-FR" : "en-GB";

  const [payments, reservationsCreated, totalRooms, stayReservationsInRange] = await Promise.all([
    prisma.payment.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        reservation: { status: { not: "CANCELLED" } },
      },
      include: { reservation: { select: { type: true, source: true } } },
    }),
    prisma.reservation.findMany({
      where: { createdAt: { gte: start, lte: end } },
      select: { id: true, status: true, totalAmount: true, type: true },
    }),
    prisma.room.count({ where: { status: { not: "OUT_OF_SERVICE" } } }),
    prisma.reservation.findMany({
      where: {
        type: "STAY",
        status: { notIn: ["CANCELLED", "NO_SHOW"] },
        checkIn: { lte: end },
        checkOut: { gte: start },
      },
      select: { checkIn: true, checkOut: true },
    }),
  ]);

  const buckets = useMonthlyBuckets
    ? eachMonthKeyBetween(startKey, endKey)
    : eachDateKeyBetween(startKey, endKey);

  const revenueMap = new Map(buckets.map((b) => [b, 0]));
  for (const p of payments) {
    const key = useMonthlyBuckets ? formatTunisMonthKey(p.createdAt) : formatTunisDateKey(p.createdAt);
    if (revenueMap.has(key)) {
      revenueMap.set(key, roundMoney((revenueMap.get(key) ?? 0) + p.amount));
    }
  }

  const revenueSeries = buckets.map((b) => ({
    label: useMonthlyBuckets ? formatMonthKeyLabel(b, locale) : formatDateKeyLabel(b, locale),
    value: revenueMap.get(b) ?? 0,
  }));

  const totalRevenue = roundMoney(payments.reduce((s, p) => s + p.amount, 0));
  const revenueByType = { STAY: 0, EVENT: 0 };
  const revenueBySource: Record<string, number> = {};
  for (const p of payments) {
    revenueByType[p.reservation.type] = roundMoney(revenueByType[p.reservation.type] + p.amount);
    revenueBySource[p.reservation.source] = roundMoney((revenueBySource[p.reservation.source] ?? 0) + p.amount);
  }

  const totalReservations = reservationsCreated.length;
  const cancelledCount = reservationsCreated.filter(
    (r) => r.status === "CANCELLED" || r.status === "NO_SHOW"
  ).length;
  const cancellationRate = totalReservations > 0 ? (cancelledCount / totalReservations) * 100 : 0;

  const validReservations = reservationsCreated.filter(
    (r) => r.status !== "CANCELLED" && r.status !== "NO_SHOW"
  );
  const avgBookingValue =
    validReservations.length > 0
      ? roundMoney(validReservations.reduce((s, r) => s + r.totalAmount, 0) / validReservations.length)
      : 0;

  // Room-nights occupied within range (clamped to Africa/Tunis calendar dates).
  const rangeEndExclusiveKey = (() => {
    const [y, m, d] = endKey.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  })();

  let occupiedRoomNights = 0;
  for (const r of stayReservationsInRange) {
    if (!r.checkIn || !r.checkOut) continue;
    const ciKey = formatTunisDateKey(r.checkIn);
    const coKey = formatTunisDateKey(r.checkOut);
    const clampedStart = ciKey > startKey ? ciKey : startKey;
    const clampedEnd = coKey < rangeEndExclusiveKey ? coKey : rangeEndExclusiveKey;
    const nights = Math.max(diffCalendarDays(clampedStart, clampedEnd), 0);
    occupiedRoomNights += nights;
  }

  const availableRoomNights = totalRooms * days;
  const occupancyRate =
    availableRoomNights > 0 ? Math.min((occupiedRoomNights / availableRoomNights) * 100, 100) : 0;
  const adr = occupiedRoomNights > 0 ? roundMoney(revenueByType.STAY / occupiedRoomNights) : 0;
  const revPAR = availableRoomNights > 0 ? roundMoney(revenueByType.STAY / availableRoomNights) : 0;

  return {
    range: { start, end, startKey, endKey, days },
    revenueSeries,
    totalRevenue,
    revenueByType,
    revenueBySource,
    totalReservations,
    cancellationRate,
    avgBookingValue,
    occupancyRate,
    adr,
    revPAR,
  };
}
