import "server-only";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE, getSessionCookieOptions } from "@/lib/auth/session";

async function isHttpsRequest(): Promise<boolean> {
  try {
    const h = await headers();
    const proto = h.get("x-forwarded-proto");
    return proto === "https";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export async function setSessionCookie(token: string) {
  const store = await cookies();
  const https = await isHttpsRequest();
  store.set(SESSION_COOKIE, token, getSessionCookieOptions(https));
}

export async function clearSessionCookie() {
  const store = await cookies();
  const https = await isHttpsRequest();
  const opts = getSessionCookieOptions(https);
  store.set(SESSION_COOKIE, "", { ...opts, maxAge: 0 });
}

export async function readSessionCookie() {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}
