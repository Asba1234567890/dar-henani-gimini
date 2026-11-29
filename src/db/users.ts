import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "./index";
import { users } from "./schema";

export type FirebaseUserInput = {
  uid: string;
  email?: string | null;
  name?: string | null;
};

function deriveUsername(email?: string | null, uid?: string) {
  const base = (email?.split("@")[0] || `user_${(uid || "").slice(0, 6)}`)
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "");
  return base.length >= 2 ? base : `staff_${crypto.randomBytes(3).toString("hex")}`;
}

/** Upserts a Firebase-authenticated Google user into PostgreSQL safely under concurrent requests. */
export async function getOrCreateFirebaseUser(input: FirebaseUserInput) {
  try {
    const normalizedEmail = input.email?.trim().toLowerCase() || null;
    const displayName = input.name?.trim() || normalizedEmail?.split("@")[0] || "Dar Henani Staff";

    // 1. Check if already linked by Firebase UID
    const [byUid] = await db.select().from(users).where(eq(users.uid, input.uid)).limit(1);
    if (byUid) {
      const [updated] = await db
        .update(users)
        .set({
          email: normalizedEmail ?? byUid.email,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, byUid.id))
        .returning();
      return updated ?? byUid;
    }

    // 2. Link existing account by email if present (e.g., seeded admin or staff user)
    if (normalizedEmail) {
      const [byEmail] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .limit(1);

      if (byEmail) {
        const [linked] = await db
          .update(users)
          .set({
            uid: input.uid,
            lastLoginAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(users.id, byEmail.id))
          .returning();
        return linked ?? byEmail;
      }
    }

    // 3. Determine role: first user or property owner becomes ADMIN
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);

    const role = count === 0 ? "ADMIN" : "USER";
    const baseUsername = deriveUsername(normalizedEmail, input.uid);
    const [existingUsername] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.username}) = ${baseUsername}`)
      .limit(1);

    const username = existingUsername
      ? `${baseUsername}_${crypto.randomBytes(2).toString("hex")}`
      : baseUsername;

    const id = `usr_${crypto.randomBytes(12).toString("hex")}`;
    const now = new Date();

    const [created] = await db
      .insert(users)
      .values({
        id,
        uid: input.uid,
        name: displayName,
        username,
        email: normalizedEmail,
        passwordHash: `firebase:${crypto.randomBytes(16).toString("hex")}`,
        role,
        language: "FR",
        active: true,
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          lastLoginAt: now,
          updatedAt: now,
        },
      })
      .returning();

    return created;
  } catch (error) {
    console.error("Failed to link Firebase user in Cloud SQL:", error);
    throw new Error("Unable to sign in right now. Please try again.", { cause: error });
  }
}
