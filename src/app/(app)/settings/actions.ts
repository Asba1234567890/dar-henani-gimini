"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { generateSecureTempPassword } from "@/lib/auth/crypto";
import { logAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/i18n/get-dictionary";

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const propertySchema = z.object({
  propertyName: z.string().trim().min(1),
  address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  currency: z.string().trim().min(1).max(10),
  checkInTime: z.string().regex(timeRegex, "Invalid check-in time"),
  checkOutTime: z.string().regex(timeRegex, "Invalid check-out time"),
});

export async function updateProperty(raw: z.infer<typeof propertySchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = propertySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || dict.settings.invalidInput };
  }

  try {
    const input = parsed.data;
    await prisma.propertySettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...input },
      update: input,
    });
    await logAudit(auth.user.id, "SETTINGS_UPDATED", { targetType: "PropertySettings", metadata: { section: "property" } });
    revalidatePath("/", "layout");
    return { ok: true as const };
  } catch (err) {
    console.error("updateProperty failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

const reservationSettingsSchema = z.object({
  cancellationPolicy: z.string().optional(),
  defaultDepositPercent: z.number().finite().min(0).max(100),
});

export async function updateReservationSettings(raw: z.infer<typeof reservationSettingsSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = reservationSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, error: dict.settings.invalidInput };
  }

  try {
    const input = parsed.data;
    await prisma.propertySettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...input },
      update: input,
    });
    await logAudit(auth.user.id, "SETTINGS_UPDATED", { targetType: "PropertySettings", metadata: { section: "reservations" } });
    revalidatePath("/settings");
    revalidatePath("/reservations");
    return { ok: true as const };
  } catch (err) {
    console.error("updateReservationSettings failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

const systemSettingsSchema = z.object({
  emailNotifications: z.boolean(),
  lowOccupancyAlerts: z.boolean(),
});

export async function updateSystemSettings(raw: z.infer<typeof systemSettingsSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = systemSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, error: dict.settings.invalidInput };
  }

  try {
    const input = parsed.data;
    await prisma.propertySettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...input },
      update: input,
    });
    await logAudit(auth.user.id, "SETTINGS_UPDATED", { targetType: "PropertySettings", metadata: { section: "system" } });
    revalidatePath("/settings");
    return { ok: true as const };
  } catch (err) {
    console.error("updateSystemSettings failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

const notificationSettingsSchema = z.object({
  pushNotificationsEnabled: z.boolean(),
  tomorrowRemindersEnabled: z.boolean(),
  sevenDayRemindersEnabled: z.boolean(),
});

export async function updateNotificationSettings(raw: z.infer<typeof notificationSettingsSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = notificationSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, error: dict.settings.invalidInput };
  }

  try {
    const input = parsed.data;
    await prisma.propertySettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...input },
      update: input,
    });
    await logAudit(auth.user.id, "SETTINGS_UPDATED", { targetType: "PropertySettings", metadata: { section: "notifications" } });
    revalidatePath("/settings");
    return { ok: true as const };
  } catch (err) {
    console.error("updateNotificationSettings failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function addRoomType(name: string, description?: string) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) return { ok: false as const, error: dict.settings.nameRequired };

  try {
    await prisma.roomType.create({ data: { name: trimmed, description: description?.trim() || undefined } });
    revalidatePath("/settings");
    revalidatePath("/rooms");
    return { ok: true as const };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false as const, error: dict.settings.alreadyExists };
    }
    console.error("addRoomType failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function deleteRoomType(id: string) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);
  if (typeof id !== "string" || !id) return { ok: false as const, error: dict.settings.invalidInput };

  try {
    const assignedRooms = await prisma.room.count({ where: { roomTypeId: id } });
    if (assignedRooms > 0) {
      return { ok: false as const, error: dict.settings.deleteRoomTypeFailed };
    }
    await prisma.roomType.delete({ where: { id } });
    revalidatePath("/settings");
    revalidatePath("/rooms");
    return { ok: true as const };
  } catch (err) {
    console.error("deleteRoomType failed:", err);
    return { ok: false as const, error: dict.settings.deleteRoomTypeFailed };
  }
}

export async function addAmenity(name: string) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) return { ok: false as const, error: dict.settings.nameRequired };

  try {
    await prisma.amenity.create({ data: { name: trimmed } });
    revalidatePath("/settings");
    revalidatePath("/rooms");
    return { ok: true as const };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false as const, error: dict.settings.alreadyExists };
    }
    console.error("addAmenity failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function deleteAmenity(id: string) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);
  if (typeof id !== "string" || !id) return { ok: false as const, error: dict.settings.invalidInput };

  try {
    await prisma.amenity.delete({ where: { id } });
    revalidatePath("/settings");
    revalidatePath("/rooms");
    return { ok: true as const };
  } catch (err) {
    console.error("deleteAmenity failed:", err);
    return { ok: false as const, error: dict.settings.deleteAmenityFailed };
  }
}

const eventSpaceSchema = z.object({
  name: z.string().trim().min(1),
  capacity: z.number().int().min(1).nullable().optional(),
  description: z.string().trim().optional(),
});

export async function addEventSpace(raw: z.infer<typeof eventSpaceSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = eventSpaceSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, error: dict.settings.invalidInput };

  try {
    const space = await prisma.eventSpace.create({
      data: {
        name: parsed.data.name,
        capacity: parsed.data.capacity ?? null,
        description: parsed.data.description || null,
      },
    });
    await logAudit(auth.user.id, "EVENT_SPACE_CREATED", { targetType: "EventSpace", targetId: space.id });
    revalidatePath("/settings");
    revalidatePath("/reservations");
    return { ok: true as const, id: space.id };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false as const, error: dict.settings.alreadyExists };
    }
    console.error("addEventSpace failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function updateEventSpace(id: string, raw: z.infer<typeof eventSpaceSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);
  if (typeof id !== "string" || !id) return { ok: false as const, error: dict.settings.invalidInput };

  const parsed = eventSpaceSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, error: dict.settings.invalidInput };

  try {
    await prisma.eventSpace.update({
      where: { id },
      data: {
        name: parsed.data.name,
        capacity: parsed.data.capacity ?? null,
        description: parsed.data.description || null,
      },
    });
    await logAudit(auth.user.id, "EVENT_SPACE_UPDATED", { targetType: "EventSpace", targetId: id });
    revalidatePath("/settings");
    revalidatePath("/reservations");
    return { ok: true as const };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false as const, error: dict.settings.alreadyExists };
    }
    console.error("updateEventSpace failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function deleteEventSpace(id: string) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);
  if (typeof id !== "string" || !id) return { ok: false as const, error: dict.settings.invalidInput };

  try {
    const linkedCount = await prisma.reservation.count({ where: { eventSpaceId: id } });
    if (linkedCount > 0) {
      return { ok: false as const, error: dict.settings.deleteEventSpaceInUse };
    }
    await prisma.eventSpace.delete({ where: { id } });
    await logAudit(auth.user.id, "EVENT_SPACE_DELETED", { targetType: "EventSpace", targetId: id });
    revalidatePath("/settings");
    revalidatePath("/reservations");
    return { ok: true as const };
  } catch (err) {
    console.error("deleteEventSpace failed:", err);
    return { ok: false as const, error: dict.settings.deleteEventSpaceFailed };
  }
}

const userSchema = z.object({
  name: z.string().trim().min(1),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username can only contain letters, numbers, dots, dashes and underscores."),
  email: z.string().trim().email().optional().or(z.literal("")),
  role: z.enum(["ADMIN", "USER"]),
  language: z.enum(["EN", "FR"]).default("EN"),
  temporaryPassword: z.string().min(8, "Temporary password must be at least 8 characters."),
});

export async function createUser(raw: z.infer<typeof userSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsed = userSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || dict.settings.invalidInput };
  }
  const input = parsed.data;

  try {
    const existingUsername = await prisma.user.findFirst({
      where: { username: { equals: input.username, mode: "insensitive" } },
    });
    if (existingUsername) return { ok: false as const, error: dict.settings.usernameTaken };
    if (input.email) {
      const existingEmail = await prisma.user.findFirst({
        where: { email: { equals: input.email, mode: "insensitive" } },
      });
      if (existingEmail) return { ok: false as const, error: dict.settings.emailTaken };
    }

    const passwordHash = await hashPassword(input.temporaryPassword);
    const user = await prisma.user.create({
      data: {
        name: input.name,
        username: input.username,
        email: input.email || undefined,
        role: input.role,
        language: input.language,
        passwordHash,
      },
    });
    await logAudit(auth.user.id, "USER_CREATED", { targetType: "User", targetId: user.id, metadata: { role: input.role } });
    revalidatePath("/settings/users");
    return { ok: true as const };
  } catch (err) {
    console.error("createUser failed:", err);
    return { ok: false as const, error: dict.settings.createUserFailed };
  }
}

const roleSchema = z.enum(["ADMIN", "USER"]);
const languageSchema = z.enum(["EN", "FR"]);

export async function updateUserRole(id: string, role: "ADMIN" | "USER") {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsedRole = roleSchema.safeParse(role);
  if (typeof id !== "string" || !id || !parsedRole.success) {
    return { ok: false as const, error: dict.settings.invalidInput };
  }
  if (id === auth.user.id && parsedRole.data !== "ADMIN") {
    return { ok: false as const, error: dict.settings.cannotRemoveOwnAdmin };
  }

  try {
    await prisma.user.update({
      where: { id },
      data: { role: parsedRole.data, tokenVersion: { increment: 1 } },
    });
    await logAudit(auth.user.id, "USER_ROLE_CHANGED", { targetType: "User", targetId: id, metadata: { role: parsedRole.data } });
    revalidatePath("/settings/users");
    return { ok: true as const };
  } catch (err) {
    console.error("updateUserRole failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function updateUserLanguage(id: string, language: "EN" | "FR") {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  const parsedLang = languageSchema.safeParse(language);
  if (typeof id !== "string" || !id || !parsedLang.success) {
    return { ok: false as const, error: dict.settings.invalidInput };
  }

  try {
    await prisma.user.update({ where: { id }, data: { language: parsedLang.data } });
    revalidatePath("/settings/users");
    return { ok: true as const };
  } catch (err) {
    console.error("updateUserLanguage failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function toggleUserActive(id: string, active: boolean) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  if (typeof id !== "string" || !id || typeof active !== "boolean") {
    return { ok: false as const, error: dict.settings.invalidInput };
  }
  if (id === auth.user.id && !active) {
    return { ok: false as const, error: dict.settings.cannotDeactivateSelf };
  }

  try {
    await prisma.user.update({
      where: { id },
      data: { active, ...(active ? {} : { tokenVersion: { increment: 1 } }) },
    });
    await logAudit(auth.user.id, active ? "USER_ACTIVATED" : "USER_DEACTIVATED", { targetType: "User", targetId: id });
    revalidatePath("/settings/users");
    return { ok: true as const };
  } catch (err) {
    console.error("toggleUserActive failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}

export async function resetUserPassword(id: string) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);
  if (typeof id !== "string" || !id) return { ok: false as const, error: dict.settings.invalidInput };

  try {
    const temporaryPassword = generateSecureTempPassword(14);
    const passwordHash = await hashPassword(temporaryPassword);
    await prisma.user.update({
      where: { id },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: { increment: 1 },
      },
    });
    await logAudit(auth.user.id, "USER_PASSWORD_RESET", { targetType: "User", targetId: id });
    revalidatePath("/settings/users");
    return { ok: true as const, temporaryPassword };
  } catch (err) {
    console.error("resetUserPassword failed:", err);
    return { ok: false as const, error: dict.common.somethingWentWrong };
  }
}
