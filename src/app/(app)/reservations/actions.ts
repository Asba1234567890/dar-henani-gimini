"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  generateReservationCode,
  isRoomAvailable,
  isEventSpaceAvailable,
} from "@/lib/reservations";
import { authorize } from "@/lib/auth/guards";
import { logAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { sendPushToUser } from "@/lib/push";
import { formatReservationNotificationBody } from "@/lib/notification-format";
import { formatTunisDateKey, isEventInPast } from "@/lib/dates";
import { MONEY_EPSILON, roundMoney } from "@/lib/status";

const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const guestSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100),
  lastName: z.string().trim().min(1, "Last name is required").max(100),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  idNumber: z.string().trim().max(80).optional(),
});

const baseSchema = z.object({
  guest: guestSchema,
  source: z.enum(["BOOKING_COM", "AIRBNB", "PHONE", "WHATSAPP", "DIRECT", "WALK_IN", "OTHER"]),
  basePrice: z.number().finite().min(0),
  extraCharges: z.number().finite().min(0).default(0),
  discount: z.number().finite().min(0).default(0),
  depositAmount: z.number().finite().min(0).default(0),
  paymentMethod: z.enum(["CASH", "CARD", "BANK_TRANSFER", "OTHER"]).default("CASH"),
  notes: z.string().max(4000).optional(),
});

const staySchema = baseSchema.extend({
  type: z.literal("STAY"),
  roomId: z.string().min(1, "Room is required"),
  checkIn: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid check-in date"),
  checkOut: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid check-out date"),
  adults: z.number().int().min(1).max(50).default(1),
  children: z.number().int().min(0).max(50).default(0),
});

const eventSchema = baseSchema.extend({
  type: z.literal("EVENT"),
  eventType: z.enum([
    "WEDDING",
    "HENNA",
    "BIRTHDAY",
    "ENGAGEMENT",
    "CORPORATE",
    "PRIVATE_EVENT",
    "DINNER",
    "PHOTOSHOOT",
    "OTHER",
  ]),
  eventName: z.string().trim().max(160).optional(),
  eventSpaceId: z.string().min(1, "Event space is required"),
  eventDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid event date"),
  eventStart: z.string().regex(TIME_24H_REGEX, "Invalid start time"),
  eventEnd: z.string().regex(TIME_24H_REGEX, "Invalid end time"),
  guestCount: z.number().int().min(1).max(5000),
  services: z.array(z.string().max(60)).max(20).default([]),
});

const createReservationSchema = z
  .discriminatedUnion("type", [staySchema, eventSchema])
  .refine(
    (v) => roundMoney(v.depositAmount) <= roundMoney(Math.max(v.basePrice + v.extraCharges - v.discount, 0)) + MONEY_EPSILON,
    {
      message: "Deposit cannot exceed the total amount.",
      path: ["depositAmount"],
    }
  )
  .refine((v) => (v.type === "EVENT" ? v.eventEnd > v.eventStart : true), {
    message: "Event end time must be after start time.",
    path: ["eventEnd"],
  });

export type CreateReservationInput = z.infer<typeof createReservationSchema>;

const updateBaseSchema = z.object({
  guest: guestSchema,
  source: z.enum(["BOOKING_COM", "AIRBNB", "PHONE", "WHATSAPP", "DIRECT", "WALK_IN", "OTHER"]),
  basePrice: z.number().finite().min(0),
  extraCharges: z.number().finite().min(0).default(0),
  discount: z.number().finite().min(0).default(0),
  notes: z.string().max(4000).optional(),
});

const updateStaySchema = updateBaseSchema.extend({
  type: z.literal("STAY"),
  roomId: z.string().min(1),
  checkIn: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid check-in date"),
  checkOut: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid check-out date"),
  adults: z.number().int().min(1).max(50).default(1),
  children: z.number().int().min(0).max(50).default(0),
});

const updateEventSchema = updateBaseSchema.extend({
  type: z.literal("EVENT"),
  eventType: z.enum([
    "WEDDING",
    "HENNA",
    "BIRTHDAY",
    "ENGAGEMENT",
    "CORPORATE",
    "PRIVATE_EVENT",
    "DINNER",
    "PHOTOSHOOT",
    "OTHER",
  ]),
  eventName: z.string().trim().max(160).optional(),
  eventSpaceId: z.string().min(1),
  eventDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid event date"),
  eventStart: z.string().regex(TIME_24H_REGEX, "Invalid start time"),
  eventEnd: z.string().regex(TIME_24H_REGEX, "Invalid end time"),
  guestCount: z.number().int().min(1).max(5000),
  services: z.array(z.string().max(60)).max(20).default([]),
});

const updateReservationSchema = z
  .discriminatedUnion("type", [updateStaySchema, updateEventSchema])
  .refine((v) => (v.type === "EVENT" ? v.eventEnd > v.eventStart : true), {
    message: "Event end time must be after start time.",
    path: ["eventEnd"],
  });

export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;

const addPaymentSchema = z.object({
  reservationId: z.string().min(1),
  amount: z.number().finite().positive(),
  method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "OTHER"]),
  note: z.string().trim().max(500).optional(),
});

const updateStatusSchema = z.object({
  reservationId: z.string().min(1),
  status: z.enum(["CONFIRMED", "PENDING", "CHECKED_IN", "CHECKED_OUT", "COMPLETED", "CANCELLED", "NO_SHOW"]),
});

class DomainValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainValidationError";
  }
}

/** Reuses an existing guest record ONLY when phone AND normalized name match,
 * preventing bookings under a shared/agency phone from overwriting another guest's name. */
async function findOrCreateGuest(
  tx: Prisma.TransactionClient,
  input: z.infer<typeof guestSchema>
) {
  const phone = input.phone?.trim() || undefined;
  const email = input.email?.trim() || undefined;
  const idNumber = input.idNumber?.trim() || undefined;

  if (phone) {
    const existing = await tx.guest.findFirst({
      where: {
        phone,
        firstName: { equals: input.firstName, mode: "insensitive" },
        lastName: { equals: input.lastName, mode: "insensitive" },
      },
    });
    if (existing) {
      return tx.guest.update({
        where: { id: existing.id },
        data: {
          email: email || existing.email,
          idNumber: idNumber || existing.idNumber,
        },
      });
    }
  }

  return tx.guest.create({
    data: {
      firstName: input.firstName,
      lastName: input.lastName,
      phone,
      email,
      idNumber,
    },
  });
}

const MAX_CODE_ATTEMPTS = 5;

async function notifyReservationCreated(reservationId: string) {
  try {
    const [settings, activeUsers, reservation] = await Promise.all([
      prisma.propertySettings.upsert({
        where: { id: "default" },
        create: { id: "default" },
        update: {},
      }),
      prisma.user.findMany({
        where: { active: true },
        select: { id: true, language: true },
      }),
      prisma.reservation.findUnique({
        where: { id: reservationId },
        include: {
          guest: true,
          room: { select: { name: true } },
          eventSpace: { select: { name: true } },
          createdBy: { select: { name: true } },
        },
      }),
    ]);

    if (!reservation) return;

    const currency = settings.currency || "TND";
    const bodyByLang = {
      EN: formatReservationNotificationBody(reservation, "EN", currency),
      FR: formatReservationNotificationBody(reservation, "FR", currency),
    };

    await prisma.notification.createMany({
      data: activeUsers.map((user) => ({
        userId: user.id,
        title: user.language === "FR" ? "Nouvelle réservation" : "New reservation",
        body: bodyByLang[user.language],
        reservationId,
      })),
    });

    if (settings.pushNotificationsEnabled) {
      await Promise.all(
        activeUsers.map((user) =>
          sendPushToUser(
            user.id,
            {
              title: user.language === "FR" ? "Nouvelle réservation" : "New reservation",
              body: bodyByLang[user.language],
              url: `/reservations/${reservationId}`,
              tag: `NEW_RESERVATION-${reservationId}`,
            },
            { skipEnrich: true }
          )
        )
      );
    }
  } catch (err) {
    // Notification delivery must never make an already-created reservation fail.
    console.error(`Failed to notify users about reservation ${reservationId}:`, err);
  }
}

export async function createReservation(raw: CreateReservationInput) {
  const auth = await authorize();
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  let input: CreateReservationInput;
  try {
    input = createReservationSchema.parse(raw);
  } catch {
    return { ok: false as const, error: dict.reservations.invalidReservationDetails };
  }

  const basePrice = roundMoney(input.basePrice);
  const extraCharges = roundMoney(input.extraCharges);
  const discount = roundMoney(input.discount);
  const depositAmount = roundMoney(input.depositAmount);
  const totalAmount = roundMoney(Math.max(basePrice + extraCharges - discount, 0));

  try {
    let reservation: { id: string; code: string } | null = null;

    if (input.type === "STAY") {
      const checkIn = new Date(input.checkIn);
      const checkOut = new Date(input.checkOut);
      if (checkOut <= checkIn) {
        return { ok: false as const, error: dict.reservations.checkOutBeforeCheckIn };
      }

      const lockKey = `stay:${input.roomId}`;

      for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
        try {
          reservation = await prisma.$transaction(async (tx) => {
            // Transaction-scoped advisory lock serializes concurrent bookings for the same room (PgBouncer-safe).
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

            const room = await tx.room.findUnique({ where: { id: input.roomId }, select: { id: true, status: true } });
            if (!room) throw new DomainValidationError(dict.reservations.roomNoLongerExists);
            if (room.status === "MAINTENANCE" || room.status === "OUT_OF_SERVICE") {
              throw new DomainValidationError(dict.reservations.roomNotAvailableForBooking);
            }

            const available = await isRoomAvailable(input.roomId, checkIn, checkOut, undefined, tx);
            if (!available) throw new DomainValidationError(dict.reservations.roomUnavailable);

            const guest = await findOrCreateGuest(tx, input.guest);
            const code = await generateReservationCode(tx, attempt);

            const created = await tx.reservation.create({
              data: {
                code,
                type: "STAY",
                status: "CONFIRMED",
                guest: { connect: { id: guest.id } },
                room: { connect: { id: input.roomId } },
                createdBy: { connect: { id: auth.user.id } },
                checkIn,
                checkOut,
                adults: input.adults,
                children: input.children,
                source: input.source,
                basePrice,
                extraCharges,
                discount,
                totalAmount,
                notes: input.notes?.trim() || undefined,
              },
              select: { id: true, code: true },
            });

            if (depositAmount > 0) {
              await tx.payment.create({
                data: {
                  reservationId: created.id,
                  amount: depositAmount,
                  method: input.paymentMethod,
                  recordedById: auth.user.id,
                },
              });
            }

            return created;
          });
          break;
        } catch (err) {
          if (err instanceof DomainValidationError) {
            return { ok: false as const, error: err.message };
          }
          const isCodeCollision =
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === "P2002" &&
            (err.meta?.target as string[] | undefined)?.includes("code");
          if (isCodeCollision && attempt < MAX_CODE_ATTEMPTS - 1) continue;
          throw err;
        }
      }

      if (!reservation) {
        return { ok: false as const, error: dict.reservations.createFailedGeneric };
      }

      const createdId = reservation.id;
      await logAudit(auth.user.id, "RESERVATION_CREATED", {
        targetType: "Reservation",
        targetId: createdId,
        metadata: { code: reservation.code, type: "STAY" },
      });
      after(() => notifyReservationCreated(createdId));
      revalidatePath("/reservations");
      revalidatePath("/dashboard");
      revalidatePath("/rooms");
      revalidatePath("/finance");
      revalidatePath("/analytics");
      return { ok: true as const, id: reservation.id, code: reservation.code };
    }

    // EVENT
    const eventDate = new Date(input.eventDate);
    const lockKey = `event:${input.eventSpaceId}:${formatTunisDateKey(eventDate)}`;

    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      try {
        reservation = await prisma.$transaction(async (tx) => {
          // Transaction-scoped advisory lock serializes concurrent bookings for the same event space + date.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

          const eventSpace = await tx.eventSpace.findUnique({
            where: { id: input.eventSpaceId },
            select: { id: true },
          });
          if (!eventSpace) throw new DomainValidationError(dict.reservations.eventSpaceNoLongerExists);

          const available = await isEventSpaceAvailable(
            input.eventSpaceId,
            eventDate,
            input.eventStart,
            input.eventEnd,
            undefined,
            tx
          );
          if (!available) throw new DomainValidationError(dict.reservations.eventSpaceUnavailable);

          const guest = await findOrCreateGuest(tx, input.guest);
          const code = await generateReservationCode(tx, attempt);

          const created = await tx.reservation.create({
            data: {
              code,
              type: "EVENT",
              status: "CONFIRMED",
              guest: { connect: { id: guest.id } },
              eventSpace: { connect: { id: input.eventSpaceId } },
              createdBy: { connect: { id: auth.user.id } },
              eventType: input.eventType,
              eventName: input.eventName?.trim() || undefined,
              eventDate,
              eventStart: input.eventStart,
              eventEnd: input.eventEnd,
              guestCount: input.guestCount,
              services: JSON.stringify(input.services),
              source: input.source,
              basePrice,
              extraCharges,
              discount,
              totalAmount,
              notes: input.notes?.trim() || undefined,
            },
            select: { id: true, code: true },
          });

          if (depositAmount > 0) {
            await tx.payment.create({
              data: {
                reservationId: created.id,
                amount: depositAmount,
                method: input.paymentMethod,
                recordedById: auth.user.id,
              },
            });
          }

          return created;
        });
        break;
      } catch (err) {
        if (err instanceof DomainValidationError) {
          return { ok: false as const, error: err.message };
        }
        const isCodeCollision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          (err.meta?.target as string[] | undefined)?.includes("code");
        if (isCodeCollision && attempt < MAX_CODE_ATTEMPTS - 1) continue;
        throw err;
      }
    }

    if (!reservation) {
      return { ok: false as const, error: dict.reservations.createFailedGeneric };
    }

    const createdId = reservation.id;
    await logAudit(auth.user.id, "RESERVATION_CREATED", {
      targetType: "Reservation",
      targetId: createdId,
      metadata: { code: reservation.code, type: "EVENT" },
    });
    after(() => notifyReservationCreated(createdId));
    revalidatePath("/reservations");
    revalidatePath("/dashboard");
    revalidatePath("/finance");
    revalidatePath("/analytics");
    return { ok: true as const, id: reservation.id, code: reservation.code };
  } catch (err) {
    console.error("createReservation failed:", err);
    return { ok: false as const, error: dict.reservations.createFailedGeneric };
  }
}

export async function updateReservation(reservationId: string, raw: UpdateReservationInput) {
  const auth = await authorize();
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  let input: UpdateReservationInput;
  try {
    input = updateReservationSchema.parse(raw);
  } catch {
    return { ok: false as const, error: dict.reservations.invalidReservationDetails };
  }

  const basePrice = roundMoney(input.basePrice);
  const extraCharges = roundMoney(input.extraCharges);
  const discount = roundMoney(input.discount);
  const totalAmount = roundMoney(Math.max(basePrice + extraCharges - discount, 0));

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.reservation.findUnique({
        where: { id: reservationId },
        select: { id: true, type: true, status: true, guestId: true, roomId: true },
      });
      if (!existing) throw new DomainValidationError(dict.reservations.reservationNotFound);
      if (existing.type !== input.type) {
        throw new DomainValidationError(dict.reservations.invalidReservationDetails);
      }

      const isActiveBooking = existing.status !== "CANCELLED" && existing.status !== "NO_SHOW";

      if (input.type === "STAY") {
        const checkIn = new Date(input.checkIn);
        const checkOut = new Date(input.checkOut);
        if (checkOut <= checkIn) {
          throw new DomainValidationError(dict.reservations.checkOutBeforeCheckIn);
        }

        const lockKey = `stay:${input.roomId}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

        const room = await tx.room.findUnique({ where: { id: input.roomId }, select: { id: true, status: true } });
        if (!room) throw new DomainValidationError(dict.reservations.roomNoLongerExists);
        if (
          input.roomId !== existing.roomId &&
          (room.status === "MAINTENANCE" || room.status === "OUT_OF_SERVICE")
        ) {
          throw new DomainValidationError(dict.reservations.roomNotAvailableForBooking);
        }

        if (isActiveBooking) {
          const available = await isRoomAvailable(input.roomId, checkIn, checkOut, reservationId, tx);
          if (!available) throw new DomainValidationError(dict.reservations.roomUnavailable);
        }

        await tx.guest.update({
          where: { id: existing.guestId },
          data: {
            firstName: input.guest.firstName,
            lastName: input.guest.lastName,
            phone: input.guest.phone?.trim() || null,
            email: input.guest.email?.trim() || null,
            idNumber: input.guest.idNumber?.trim() || null,
          },
        });

        return tx.reservation.update({
          where: { id: reservationId },
          data: {
            roomId: input.roomId,
            checkIn,
            checkOut,
            adults: input.adults,
            children: input.children,
            source: input.source,
            basePrice,
            extraCharges,
            discount,
            totalAmount,
            notes: input.notes?.trim() || null,
          },
          select: { id: true, code: true },
        });
      }

      // EVENT
      const eventDate = new Date(input.eventDate);
      const lockKey = `event:${input.eventSpaceId}:${formatTunisDateKey(eventDate)}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

      const eventSpace = await tx.eventSpace.findUnique({
        where: { id: input.eventSpaceId },
        select: { id: true },
      });
      if (!eventSpace) throw new DomainValidationError(dict.reservations.eventSpaceNoLongerExists);

      if (isActiveBooking) {
        const available = await isEventSpaceAvailable(
          input.eventSpaceId,
          eventDate,
          input.eventStart,
          input.eventEnd,
          reservationId,
          tx
        );
        if (!available) throw new DomainValidationError(dict.reservations.eventSpaceUnavailable);
      }

      await tx.guest.update({
        where: { id: existing.guestId },
        data: {
          firstName: input.guest.firstName,
          lastName: input.guest.lastName,
          phone: input.guest.phone?.trim() || null,
          email: input.guest.email?.trim() || null,
          idNumber: input.guest.idNumber?.trim() || null,
        },
      });

      return tx.reservation.update({
        where: { id: reservationId },
        data: {
          eventSpaceId: input.eventSpaceId,
          eventType: input.eventType,
          eventName: input.eventName?.trim() || null,
          eventDate,
          eventStart: input.eventStart,
          eventEnd: input.eventEnd,
          guestCount: input.guestCount,
          services: JSON.stringify(input.services),
          source: input.source,
          basePrice,
          extraCharges,
          discount,
          totalAmount,
          notes: input.notes?.trim() || null,
        },
        select: { id: true, code: true },
      });
    });

    await logAudit(auth.user.id, "RESERVATION_UPDATED", {
      targetType: "Reservation",
      targetId: updated.id,
      metadata: { code: updated.code, type: input.type },
    });

    revalidatePath(`/reservations/${reservationId}`);
    revalidatePath("/reservations");
    revalidatePath("/dashboard");
    revalidatePath("/rooms");
    revalidatePath("/finance");
    revalidatePath("/analytics");
    return { ok: true as const };
  } catch (err) {
    if (err instanceof DomainValidationError) {
      return { ok: false as const, error: err.message };
    }
    console.error("updateReservation failed:", err);
    return { ok: false as const, error: dict.reservations.updateFailed };
  }
}

export async function addPayment(
  reservationId: string,
  amount: number,
  method: "CASH" | "CARD" | "BANK_TRANSFER" | "OTHER",
  note?: string
) {
  const auth = await authorize();
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = addPaymentSchema.safeParse({ reservationId, amount, method, note });
  if (!parsed.success) {
    return { ok: false as const, error: dict.reservations.amountMustBePositive };
  }

  const roundedAmount = roundMoney(parsed.data.amount);

  try {
    await prisma.$transaction(async (tx) => {
      const lockKey = `payment:${parsed.data.reservationId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

      const reservation = await tx.reservation.findUnique({
        where: { id: parsed.data.reservationId },
        select: {
          id: true,
          status: true,
          totalAmount: true,
          payments: { select: { amount: true } },
        },
      });
      if (!reservation) throw new DomainValidationError(dict.reservations.reservationNotFound);
      if (reservation.status === "CANCELLED" || reservation.status === "NO_SHOW") {
        throw new DomainValidationError(dict.reservations.cannotPayCancelled);
      }

      const alreadyPaid = roundMoney(reservation.payments.reduce((s, p) => s + p.amount, 0));
      const remaining = roundMoney(Math.max(reservation.totalAmount - alreadyPaid, 0));
      if (roundedAmount > remaining + MONEY_EPSILON) {
        throw new DomainValidationError(dict.reservations.overpaymentError);
      }

      await tx.payment.create({
        data: {
          reservationId: parsed.data.reservationId,
          amount: roundedAmount,
          method: parsed.data.method,
          note: parsed.data.note || undefined,
          recordedById: auth.user.id,
        },
      });
    });

    await logAudit(auth.user.id, "PAYMENT_ADDED", {
      targetType: "Reservation",
      targetId: parsed.data.reservationId,
      metadata: { amount: roundedAmount, method: parsed.data.method },
    });
    revalidatePath(`/reservations/${parsed.data.reservationId}`);
    revalidatePath("/reservations");
    revalidatePath("/dashboard");
    revalidatePath("/finance");
    revalidatePath("/analytics");
    return { ok: true as const };
  } catch (err) {
    if (err instanceof DomainValidationError) {
      return { ok: false as const, error: err.message };
    }
    console.error("addPayment failed:", err);
    return { ok: false as const, error: dict.reservations.addPaymentFailed };
  }
}

export async function updateReservationStatus(
  reservationId: string,
  status: "CONFIRMED" | "PENDING" | "CHECKED_IN" | "CHECKED_OUT" | "COMPLETED" | "CANCELLED" | "NO_SHOW"
) {
  const auth = await authorize();
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = updateStatusSchema.safeParse({ reservationId, status });
  if (!parsed.success) {
    return { ok: false as const, error: dict.reservations.invalidStatusTransition };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({ where: { id: reservationId } });
      if (!reservation) throw new DomainValidationError(dict.reservations.reservationNotFound);

      const current = reservation.status;
      const next = parsed.data.status;

      // Enforce valid lifecycle transitions by reservation type.
      const isValidTransition = (() => {
        if (current === next) return true;
        if (next === "CHECKED_IN") {
          return reservation.type === "STAY" && (current === "CONFIRMED" || current === "PENDING");
        }
        if (next === "CHECKED_OUT") {
          return reservation.type === "STAY" && current === "CHECKED_IN";
        }
        if (next === "COMPLETED") {
          return (
            reservation.type === "EVENT" &&
            (current === "CONFIRMED" || current === "PENDING" || current === "CHECKED_IN")
          );
        }
        if (next === "CONFIRMED") {
          return current === "PENDING";
        }
        if (next === "NO_SHOW") {
          return current === "CONFIRMED" || current === "PENDING";
        }
        if (next === "CANCELLED") {
          if (current === "CONFIRMED" || current === "PENDING" || current === "CHECKED_IN") return true;
          // Allow cancelling future events that were previously marked COMPLETED before their date.
          if (current === "COMPLETED" && reservation.type === "EVENT" && !isEventInPast(reservation.eventDate)) {
            return true;
          }
          return false;
        }
        return false;
      })();

      if (!isValidTransition) {
        throw new DomainValidationError(dict.reservations.invalidStatusTransition);
      }

      await tx.reservation.update({ where: { id: reservationId }, data: { status: next } });

      if (reservation.type === "STAY" && reservation.roomId) {
        if (next === "CHECKED_IN") {
          await tx.room.update({ where: { id: reservation.roomId }, data: { status: "OCCUPIED" } });
        } else if (next === "CHECKED_OUT") {
          await tx.room.update({ where: { id: reservation.roomId }, data: { status: "CLEANING" } });
        } else if (next === "CANCELLED" && current === "CHECKED_IN") {
          // Only mark room AVAILABLE if the cancelled reservation was actually checked-in
          // and no other checked-in reservation occupies the same room.
          const otherCheckedIn = await tx.reservation.findFirst({
            where: {
              roomId: reservation.roomId,
              id: { not: reservationId },
              status: "CHECKED_IN",
            },
            select: { id: true },
          });
          if (!otherCheckedIn) {
            await tx.room.update({ where: { id: reservation.roomId }, data: { status: "AVAILABLE" } });
          }
        }
      }
    });

    await logAudit(auth.user.id, "RESERVATION_STATUS_CHANGED", {
      targetType: "Reservation",
      targetId: reservationId,
      metadata: { status: parsed.data.status },
    });
    revalidatePath(`/reservations/${reservationId}`);
    revalidatePath("/reservations");
    revalidatePath("/dashboard");
    revalidatePath("/rooms");
    revalidatePath("/finance");
    revalidatePath("/analytics");
    return { ok: true as const };
  } catch (err) {
    if (err instanceof DomainValidationError) {
      return { ok: false as const, error: err.message };
    }
    console.error("updateReservationStatus failed:", err);
    return { ok: false as const, error: dict.reservations.updateStatusFailed };
  }
}

export async function updateReservationNotes(reservationId: string, notes: string) {
  const auth = await authorize();
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  if (typeof notes !== "string" || notes.length > 4000) {
    return { ok: false as const, error: dict.reservations.updateNotesFailed };
  }

  try {
    const reservation = await prisma.reservation.findUnique({ where: { id: reservationId }, select: { id: true } });
    if (!reservation) return { ok: false as const, error: dict.reservations.reservationNotFound };

    await prisma.reservation.update({ where: { id: reservationId }, data: { notes: notes.trim() || null } });
    revalidatePath(`/reservations/${reservationId}`);
    return { ok: true as const };
  } catch (err) {
    console.error("updateReservationNotes failed:", err);
    return { ok: false as const, error: dict.reservations.updateNotesFailed };
  }
}
