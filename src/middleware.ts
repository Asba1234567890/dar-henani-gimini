import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, getSessionCookieOptions, signSession, verifySession } from "@/lib/auth/session";

const PUBLIC_PATHS = [
  "/login",
  "/manifest.json",
  "/sw.js",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/api/auth/clear-session",
  "/api/auth/firebase",
  "/api/auth/login",
  "/api/auth/session",
];

function isPublicPath(pathname: string) {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  if (pathname.startsWith("/icons/")) return true;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname.startsWith("/api/cron/")) return true; // authenticated separately via CRON_SECRET
  return false;
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isHttps =
    req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";

  if (isPublicPath(pathname)) {
    // Signed-in users shouldn't see the login screen again.
    if (pathname === "/login") {
      const token = req.cookies.get(SESSION_COOKIE)?.value;
      const session = token ? await verifySession(token) : null;
      if (session) return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    if (pathname !== "/") loginUrl.searchParams.set("next", `${pathname}${search}`);
    const response = NextResponse.redirect(loginUrl);
    if (token) {
      response.cookies.set(SESSION_COOKIE, "", { ...getSessionCookieOptions(isHttps), maxAge: 0 });
    }
    return response;
  }

  // Rolling session: re-issue the cookie with a fresh rolling expiry while preserving
  // authTime (enforcing the 7-day absolute cap) and tv (tokenVersion).
  const response = NextResponse.next();
  const refreshed = await signSession(session);
  response.cookies.set(SESSION_COOKIE, refreshed, getSessionCookieOptions(isHttps));
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
