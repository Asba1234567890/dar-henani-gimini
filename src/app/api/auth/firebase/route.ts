import { NextResponse, type NextRequest } from "next/server";
import { adminAuth } from "@/lib/firebase-admin";
import { getOrCreateFirebaseUser } from "@/db/users";
import {
  SESSION_COOKIE,
  getSessionCookieOptions,
  sanitizeNextPath,
  signSession,
} from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized: Missing token" }, { status: 401 });
  }

  const idToken = authHeader.slice("Bearer ".length).trim();
  if (!idToken) {
    return NextResponse.json({ error: "Unauthorized: Missing token" }, { status: 401 });
  }

  let nextPath = "/dashboard";
  try {
    const body = (await req.json().catch(() => ({}))) as { next?: string };
    nextPath = sanitizeNextPath(body?.next);
  } catch {
    nextPath = "/dashboard";
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    return NextResponse.json({ error: "Unauthorized: Invalid token" }, { status: 401 });
  }

  try {
    const user = await getOrCreateFirebaseUser({
      uid: decoded.uid,
      email: decoded.email ?? null,
      name: decoded.name ?? null,
    });

    if (!user.active) {
      await logAudit(user.id, "LOGIN_BLOCKED_INACTIVE", { targetType: "User", targetId: user.id }).catch(() => {});
      return NextResponse.json(
        { error: "This account has been disabled. Contact your administrator." },
        { status: 403 }
      );
    }

    const sessionToken = await signSession({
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
    const response = NextResponse.json({ ok: true, redirectTo: nextPath });
    response.cookies.set(SESSION_COOKIE, sessionToken, getSessionCookieOptions(isHttps));

    await logAudit(user.id, "LOGIN_SUCCESS", {
      targetType: "User",
      targetId: user.id,
      metadata: { provider: "google" },
    }).catch(() => {});

    return response;
  } catch (error) {
    console.error("Failed to create session from Firebase login:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
