import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;
  return NextResponse.json(
    { authenticated: Boolean(session) },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
