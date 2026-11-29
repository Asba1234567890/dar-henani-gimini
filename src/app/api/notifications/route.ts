import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/guards";
import { formatReservationNotificationBody } from "@/lib/notification-format";
import { getPropertySettings } from "@/lib/settings";

const NEW_RESERVATION_TITLES = new Set(["New reservation", "Nouvelle réservation"]);

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [notifications, unreadCount, settings] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.notification.count({ where: { userId: user.id, read: false } }),
    getPropertySettings(),
  ]);

  const enrichableIds = notifications
    .filter((n) => n.reservationId && NEW_RESERVATION_TITLES.has(n.title))
    .map((n) => n.reservationId as string);

  const reservations = enrichableIds.length
    ? await prisma.reservation.findMany({
        where: { id: { in: enrichableIds } },
        include: {
          guest: true,
          room: { select: { name: true } },
          eventSpace: { select: { name: true } },
          createdBy: { select: { name: true } },
        },
      })
    : [];

  const reservationById = new Map(reservations.map((r) => [r.id, r]));

  const enrichedNotifications = notifications.map((notification) => {
    if (!notification.reservationId || !NEW_RESERVATION_TITLES.has(notification.title)) {
      // Keep reminder bodies (TOMORROW / SEVEN_DAY) intact rather than overwriting them.
      return notification;
    }

    const reservation = reservationById.get(notification.reservationId);
    if (!reservation) return notification;

    return {
      ...notification,
      body: formatReservationNotificationBody(reservation, user.language, settings.currency),
    };
  });

  return NextResponse.json({ notifications: enrichedNotifications, unreadCount });
}
