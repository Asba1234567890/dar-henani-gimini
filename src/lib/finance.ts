import { prisma } from "@/lib/prisma";
import { tunisDayRange, tunisWeekRange, tunisMonthRange } from "@/lib/dates";
import { MONEY_EPSILON, roundMoney } from "@/lib/status";

export async function getFinanceData() {
  const now = new Date();
  const { start: dayStart, end: dayEnd } = tunisDayRange(now);
  const { start: weekStart, end: weekEnd } = tunisWeekRange(now);
  const { start: monthStart, end: monthEnd } = tunisMonthRange(now);

  const nonCancelledPaymentWhere = { reservation: { status: { not: "CANCELLED" as const } } };

  const [
    revenueToday,
    revenueWeek,
    revenueMonth,
    totalPaidAgg,
    activeReservations,
    expensesMonthAgg,
    paymentsByMethod,
    reservationsForRevenueSplit,
    recentPayments,
    dueReservations,
    recentExpenses,
  ] = await Promise.all([
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { createdAt: { gte: dayStart, lte: dayEnd }, ...nonCancelledPaymentWhere },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { createdAt: { gte: weekStart, lte: weekEnd }, ...nonCancelledPaymentWhere },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { createdAt: { gte: monthStart, lte: monthEnd }, ...nonCancelledPaymentWhere },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: nonCancelledPaymentWhere,
    }),
    prisma.reservation.findMany({
      where: { status: { in: ["CONFIRMED", "PENDING", "CHECKED_IN", "CHECKED_OUT"] } },
      select: { totalAmount: true, payments: { select: { amount: true } } },
    }),
    prisma.expense.aggregate({
      _sum: { amount: true },
      where: { date: { gte: monthStart, lte: monthEnd } },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      _sum: { amount: true },
      where: nonCancelledPaymentWhere,
    }),
    prisma.reservation.findMany({
      where: { status: { not: "CANCELLED" } },
      select: { type: true, payments: { select: { amount: true } } },
    }),
    prisma.payment.findMany({
      where: nonCancelledPaymentWhere,
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { reservation: { include: { guest: true } } },
    }),
    prisma.reservation.findMany({
      where: { status: { in: ["CONFIRMED", "PENDING", "CHECKED_IN", "CHECKED_OUT"] } },
      include: {
        guest: true,
        room: { select: { id: true, name: true } },
        eventSpace: true,
        payments: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.expense.findMany({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 20,
      include: { recordedBy: { select: { name: true } } },
    }),
  ]);

  const outstanding = roundMoney(
    activeReservations.reduce((sum, r) => {
      const paid = r.payments.reduce((s, p) => s + p.amount, 0);
      return sum + Math.max(r.totalAmount - paid, 0);
    }, 0)
  );

  const revenueByType = { STAY: 0, EVENT: 0 };
  for (const r of reservationsForRevenueSplit) {
    const paid = r.payments.reduce((s, p) => s + p.amount, 0);
    revenueByType[r.type] = roundMoney(revenueByType[r.type] + paid);
  }

  const expensesMonth = roundMoney(expensesMonthAgg._sum.amount ?? 0);
  const totalPaid = roundMoney(totalPaidAgg._sum.amount ?? 0);
  const revMonth = roundMoney(revenueMonth._sum.amount ?? 0);
  const netRevenueMonth = roundMoney(revMonth - expensesMonth);

  const dueDerived = dueReservations
    .map((r) => {
      const paid = roundMoney(r.payments.reduce((s, p) => s + p.amount, 0));
      return { ...r, amountPaid: paid, remainingAmount: roundMoney(Math.max(r.totalAmount - paid, 0)) };
    })
    .filter((r) => r.remainingAmount > MONEY_EPSILON)
    .sort((a, b) => b.remainingAmount - a.remainingAmount);

  return {
    kpis: {
      revenueToday: roundMoney(revenueToday._sum.amount ?? 0),
      revenueWeek: roundMoney(revenueWeek._sum.amount ?? 0),
      revenueMonth: revMonth,
      totalPaid,
      outstanding,
      expensesMonth,
      netRevenueMonth,
    },
    revenueByType,
    paymentsByMethod: paymentsByMethod.map((p) => ({
      method: p.method,
      amount: roundMoney(p._sum.amount ?? 0),
    })),
    recentPayments,
    recentExpenses,
    dueReservations: dueDerived,
  };
}
