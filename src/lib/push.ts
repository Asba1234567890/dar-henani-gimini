import "server-only";
import webpush from "web-push";
import { prisma } from "@/lib/prisma";
import { formatReservationNotificationBody } from "@/lib/notification-format";
import { getPropertySettings } from "@/lib/settings";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@example.com";
  if (!publicKey || !privateKey) {
    throw new Error("VAPID keys are not configured (NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).");
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = true;
}

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

async function enrichReservationPush(userId: string, payload: PushPayload): Promise<PushPayload> {
  const match = payload.url?.match(/^\/reservations\/([^/?#]+)/);
  if (!match) return payload;

  const [reservation, user, settings] = await Promise.all([
    prisma.reservation.findUnique({
      where: { id: match[1] },
      include: {
        guest: true,
        room: { select: { name: true } },
        eventSpace: { select: { name: true } },
        createdBy: { select: { name: true } },
      },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { language: true } }),
    getPropertySettings(),
  ]);
  if (!reservation) return payload;

  const body = formatReservationNotificationBody(
    reservation,
    user?.language ?? "EN",
    settings.currency
  );
  return { ...payload, body };
}

/** Sends a push notification to every subscription owned by `userId`.
 * Silently drops subscriptions the push service reports as gone (410/404). */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
  options?: { skipEnrich?: boolean }
) {
  ensureConfigured();
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
  if (subscriptions.length === 0) return;

  const finalPayload = options?.skipEnrich
    ? payload
    : await enrichReservationPush(userId, payload).catch((err) => {
        console.error(`Failed to enrich push payload for user ${userId}:`, err);
        return payload;
      });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(finalPayload)
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        } else {
          console.error(`sendPushToUser failed for subscription ${sub.id}:`, err);
        }
      }
    })
  );
}
