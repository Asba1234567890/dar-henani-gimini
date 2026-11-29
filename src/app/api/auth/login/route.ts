import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth/password";
import {
  SESSION_COOKIE,
  getSessionCookieOptions,
  sanitizeNextPath,
  signSession,
} from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import type { Language } from "@prisma/client";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
// Valid bcrypt cost-12 hash used to equalize timing when a username does not exist.
const DUMMY_PASSWORD_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO9u6M6i4oZ8tN5T8H3C4f2pC6J8kN8mG";

const loginSchema = z.object({
  identifier: z.string().min(1, "Username or email is required."),
  password: z.string().min(1, "Password is required."),
  next: z.string().optional(),
});

function detectRequestLanguage(req: NextRequest): Language {
  const acceptLanguage = req.headers.get("accept-language") ?? "";
  return acceptLanguage.toLowerCase().startsWith("fr") ? "FR" : "EN";
}

export async function POST(req: NextRequest) {
  const fallbackDict = getDictionary(detectRequestLanguage(req));

  let input: z.infer<typeof loginSchema>;
  try {
    const body = await req.json();
    input = loginSchema.parse(body);
  } catch {
    return NextResponse.json(
      { ok: false, error: fallbackDict.login.invalidCredentials },
      { status: 400 }
    );
  }

  const identifier = input.identifier.trim();
  const destination = sanitizeNextPath(input.next);

  try {
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: identifier, mode: "insensitive" } },
          { email: { equals: identifier, mode: "insensitive" } },
        ],
      },
    });

    if (!user) {
      await verifyPassword(input.password, DUMMY_PASSWORD_HASH).catch(() => {});
      return NextResponse.json(
        { ok: false, error: fallbackDict.login.invalidCredentials },
        { status: 401 }
      );
    }

    const dict = getDictionary(user.language);

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutesLeft = Math.max(
        1,
        Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000)
      );
      return NextResponse.json(
        { ok: false, error: dict.login.locked.replace("{minutes}", String(minutesLeft)) },
        { status: 429 }
      );
    }

    // Verify password BEFORE revealing disabled-account state to prevent account enumeration.
    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      const attempts = user.failedLoginAttempts + 1;
      const lockedUntil =
        attempts >= MAX_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60000) : null;
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: lockedUntil ? 0 : attempts, lockedUntil },
      });
      await logAudit(user.id, "LOGIN_FAILED", { targetType: "User", targetId: user.id }).catch(
        () => {}
      );
      return NextResponse.json(
        { ok: false, error: dict.login.invalidCredentials },
        { status: 401 }
      );
    }

    if (!user.active) {
      await logAudit(user.id, "LOGIN_BLOCKED_INACTIVE", {
        targetType: "User",
        targetId: user.id,
      }).catch(() => {});
      return NextResponse.json(
        { ok: false, error: dict.login.disabledAccount },
        { status: 403 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const token = await signSession({
      sub: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      language: user.language,
      tv: user.tokenVersion,
      authTime: Math.floor(Date.now() / 1000),
    });

    const isHttps =
      req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";
    const response = NextResponse.json({ ok: true, redirectTo: destination });
    response.cookies.set(SESSION_COOKIE, token, getSessionCookieOptions(isHttps));

    await logAudit(user.id, "LOGIN_SUCCESS", {
      targetType: "User",
      targetId: user.id,
      metadata: { provider: "credentials" },
    }).catch(() => {});

    return response;
  } catch (err) {
    console.error("POST /api/auth/login failed:", err);
    return NextResponse.json(
      { ok: false, error: fallbackDict.common.somethingWentWrong },
      { status: 500 }
    );
  }
}
