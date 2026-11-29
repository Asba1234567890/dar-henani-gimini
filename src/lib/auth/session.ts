import { SignJWT, jwtVerify } from "jose";
import type { UserRole, Language } from "@prisma/client";

export const SESSION_COOKIE = "dh_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours rolling
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days absolute cap

export type SessionPayload = {
  sub: string;
  username: string;
  name: string;
  role: UserRole;
  language: Language;
  tv?: number;
  authTime?: number;
};

export function getSessionCookieOptions(isHttps: boolean) {
  const secure = isHttps || process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure,
    sameSite: (secure ? "none" : "lax") as "none" | "lax",
    ...(secure ? { partitioned: true } : {}),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

function getSecretKey() {
  const secret =
    process.env.AUTH_SECRET ||
    (process.env.SQL_PASSWORD ? `dar-henani-session:${process.env.SQL_PASSWORD}:${process.env.SQL_DB_NAME ?? ""}` : "");
  if (!secret) {
    throw new Error("AUTH_SECRET is not set. Set it in your environment before starting the app.");
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(payload: SessionPayload) {
  const authTime = payload.authTime ?? Math.floor(Date.now() / 1000);
  const tv = payload.tv ?? 0;
  return new SignJWT({
    sub: payload.sub,
    username: payload.username,
    name: payload.name,
    role: payload.role,
    language: payload.language,
    tv,
    authTime,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySession(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.sub !== "string" ||
      typeof payload.username !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.role !== "string" ||
      typeof payload.language !== "string"
    ) {
      return null;
    }

    const authTime = typeof payload.authTime === "number" ? payload.authTime : undefined;
    if (authTime !== undefined) {
      const nowSec = Math.floor(Date.now() / 1000);
      if (nowSec - authTime > SESSION_MAX_AGE_SECONDS) {
        return null;
      }
    }

    return {
      sub: payload.sub,
      username: payload.username,
      name: payload.name,
      role: payload.role as UserRole,
      language: payload.language as Language,
      tv: typeof payload.tv === "number" ? payload.tv : 0,
      authTime,
    };
  } catch {
    return null;
  }
}

/** Validates that a post-login redirect path is a safe same-origin relative path. */
export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/dashboard";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/login") || trimmed.startsWith("/api/")) {
    return "/dashboard";
  }
  return trimmed;
}
