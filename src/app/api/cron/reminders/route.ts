import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getTomorrowReminderCandidates,
  getSevenDayReminderCandidates,
  formatReminder,
} from "@/lib/reminders";
import { sendPushToUser } from "@/lib/push";
import { timingSafeSecretEqual } from "@/lib/auth/crypto";
import { tunisDayRange } from "@/lib/dates";
import { MONEY_EPSILON, roundMoney } from "@/lib/status";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function processBatch(
  candidates: Awaited<ReturnType<typeof getTomorrowReminderCandidates>>,
  kind: "TOMORROW" | "SEVEN_DAY",
  pushEnabled: boolean,
  activeUsers: { id: string; language: "EN" | "FR" }[]
) {
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const reservation of candidates) {
    let logId: string | null = null;
    try {
      // Unique (reservationId, type) prevents concurrent duplicate sends.
      const created = await prisma.reminderLog.create({
        data: { reservationId: reservation.id, type: kind, status: "SENT" },
        select: { id: true },
      });
      logId = created.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        // Retry previously FAILED reminders, but skip SENT ones.
        const existing = await prisma.reminderLog.findUnique({
          where: { reservationId_type: { reservationId: reservation.id, type: kind } },
          select: { id: true, status: true },
        });
        if (existing?.status === "FAILED") {
          logId = existing.id;
        } else {
          skipped++;
          continue;
        }
      } else {
        console.error(`Failed to log reminder for reservation ${reservation.id}:`, err);
        failed++;
        continue;
      }
    }

    try {
      await prisma.notification.createMany({
        data: activeUsers.map((u) => {
          const { title, body } = formatReminder(reservation, kind, u.language);
          return { userId: u.id, title, body, reservationId: reservation.id };
        }),
      });

      if (pushEnabled) {
        await Promise.all(
          activeUsers.map((u) => {
            const { title, body } = formatReminder(reservation, kind, u.language);
            return sendPushToUser(
              u.id,
              { title, body, url: `/reservations/${reservation.id}`, tag: `${kind}-${reservation.id}` },
              { skipEnrich: true }
            );
          })
        );
      }

      if (logId) {
        await prisma.reminderLog.update({
          where: { id: logId },
          data: { status: "SENT", sentAt: new Date() },
        });
      }
      sent++;
    } catch (err) {
      console.error(`Failed to notify for reservation ${reservation.id}:`, err);
      failed++;
      if (logId) {
        await prisma.reminderLog
          .update({ where: { id: logId }, data: { status: "FAILED" } })
          .catch(() => {});
      }
    }
  }

  return { sent, skipped, failed };
}

/** Auto-completes past EVENT reservations (eventDate strictly before today in Africa/Tunis)
 * that are fully paid and still in an active status. */
async function completePastPaidEvents(): Promise<number> {
  const { start: todayStart } = tunisDayRange();
  const pastEvents = await prisma.reservation.findMany({
    where: {
      type: "EVENT",
      status: { in: ["CONFIRMED", "PENDING", "CHECKED_IN"] },
      eventDate: { lt: todayStart },
      totalAmount: { gt: 0 },
    },
    select: {
      id: true,
      totalAmount: true,
      payments: { select: { amount: true } },
    },
  });

  const idsToComplete = pastEvents
    .filter((ev) => {
      const paid = roundMoney(ev.payments.reduce((sum, p) => sum + p.amount, 0));
      return paid >= roundMoney(ev.totalAmount) - MONEY_EPSILON;
    })
    .map((ev) => ev.id);

  if (idsToComplete.length === 0) return 0;

  const updated = await prisma.reservation.updateMany({
    where: { id: { in: idsToComplete } },
    data: { status: "COMPLETED" },
  });
  return updated.count;
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not configured.");
    return NextResponse.json({ error: "Server misconfigured." }, { status: 500 });
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (!timingSafeSecretEqual(authHeader, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const settings = await prisma.propertySettings.upsert({
      where: { id: "default" },
      create: { id: "default" },
      update: {},
    });

    const activeUsers = await prisma.user.findMany({
      where: { active: true },
      select: { id: true, language: true },
    });

    const results = {
      tomorrow: { sent: 0, skipped: 0, failed: 0 },
      sevenDay: { sent: 0, skipped: 0, failed: 0 },
      completedPastEvents: 0,
    };

    if (settings.tomorrowRemindersEnabled) {
      const candidates = await getTomorrowReminderCandidates();
      results.tomorrow = await processBatch(candidates, "TOMORROW", settings.pushNotificationsEnabled, activeUsers);
    }

    if (settings.sevenDayRemindersEnabled) {
      const candidates = await getSevenDayReminderCandidates();
      results.sevenDay = await processBatch(candidates, "SEVEN_DAY", settings.pushNotificationsEnabled, activeUsers);
    }

    results.completedPastEvents = await completePastPaidEvents();

    return NextResponse.json({ ok: true, ...results });
  } catch (err) {
    console.error("Reminder cron failed:", err);
    return NextResponse.json({ error: "Reminder job failed." }, { status: 500 });
  }
}
