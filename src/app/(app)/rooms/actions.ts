"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/auth/guards";
import { logAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { roundMoney } from "@/lib/status";

const VALID_PHOTO_REGEX = /^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/.+)$/;
const MAX_PHOTO_LENGTH = 2_500_000;

const roomSchema = z.object({
  name: z.string().trim().min(1).max(120),
  roomTypeId: z.string().optional(),
  capacity: z.number().int().min(1).max(50),
  pricePerNight: z.number().finite().min(0),
  description: z.string().trim().max(2000).optional(),
  amenityIds: z.array(z.string().min(1)).max(50).default([]),
  photos: z
    .array(
      z
        .string()
        .max(MAX_PHOTO_LENGTH)
        .refine((v) => VALID_PHOTO_REGEX.test(v), "Invalid photo format")
    )
    .max(6)
    .default([]),
});

const roomStatusSchema = z.enum(["AVAILABLE", "OCCUPIED", "CLEANING", "MAINTENANCE", "OUT_OF_SERVICE"]);

export async function createRoom(raw: z.infer<typeof roomSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  try {
    const input = roomSchema.parse(raw);
    const room = await prisma.room.create({
      data: {
        name: input.name,
        roomTypeId: input.roomTypeId || null,
        capacity: input.capacity,
        pricePerNight: roundMoney(input.pricePerNight),
        description: input.description || null,
        photos: input.photos.length > 0 ? JSON.stringify(input.photos) : null,
        amenities: { create: input.amenityIds.map((amenityId) => ({ amenityId })) },
      },
    });
    await logAudit(auth.user.id, "ROOM_CREATED", { targetType: "Room", targetId: room.id });
    revalidatePath("/rooms");
    revalidatePath("/dashboard");
    return { ok: true as const, id: room.id };
  } catch (err) {
    console.error("createRoom failed:", err);
    return { ok: false as const, error: dict.rooms.createRoomFailed };
  }
}

export async function updateRoom(id: string, raw: z.infer<typeof roomSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  try {
    const input = roomSchema.parse(raw);
    await prisma.$transaction(async (tx) => {
      await tx.roomAmenity.deleteMany({ where: { roomId: id } });
      await tx.room.update({
        where: { id },
        data: {
          name: input.name,
          roomTypeId: input.roomTypeId || null,
          capacity: input.capacity,
          pricePerNight: roundMoney(input.pricePerNight),
          description: input.description || null,
          photos: input.photos.length > 0 ? JSON.stringify(input.photos) : null,
          amenities: { create: input.amenityIds.map((amenityId) => ({ amenityId })) },
        },
      });
    });
    await logAudit(auth.user.id, "ROOM_UPDATED", { targetType: "Room", targetId: id });
    revalidatePath("/rooms");
    revalidatePath("/dashboard");
    return { ok: true as const };
  } catch (err) {
    console.error("updateRoom failed:", err);
    return { ok: false as const, error: dict.rooms.updateRoomFailed };
  }
}

export async function updateRoomStatus(
  id: string,
  status: "AVAILABLE" | "OCCUPIED" | "CLEANING" | "MAINTENANCE" | "OUT_OF_SERVICE"
) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = roomStatusSchema.safeParse(status);
  if (!parsed.success) {
    return { ok: false as const, error: dict.rooms.updateRoomStatusFailed };
  }

  try {
    await prisma.room.update({ where: { id }, data: { status: parsed.data } });
    await logAudit(auth.user.id, "ROOM_STATUS_UPDATED", {
      targetType: "Room",
      targetId: id,
      metadata: { status: parsed.data },
    });
    revalidatePath("/rooms");
    revalidatePath("/dashboard");
    return { ok: true as const };
  } catch (err) {
    console.error("updateRoomStatus failed:", err);
    return { ok: false as const, error: dict.rooms.updateRoomStatusFailed };
  }
}
