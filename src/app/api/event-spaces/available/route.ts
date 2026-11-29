import { NextRequest, NextResponse } from "next/server";
import { getAvailableEventSpaces } from "@/lib/reservations";
import { getCurrentUser } from "@/lib/auth/guards";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date");
  const start = searchParams.get("start");
  const end = searchParams.get("end");
  const excludeReservationId = searchParams.get("excludeId") || undefined;

  if (!date) return NextResponse.json({ error: "date is required" }, { status: 400 });

  const eventDate = new Date(date);
  if (Number.isNaN(eventDate.getTime())) {
    return NextResponse.json({ error: "Invalid date." }, { status: 400 });
  }

  const spaces = await getAvailableEventSpaces(eventDate, start, end, excludeReservationId);
  return NextResponse.json({ spaces });
}
