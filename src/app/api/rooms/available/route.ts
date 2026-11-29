import { NextRequest, NextResponse } from "next/server";
import { getAvailableRooms } from "@/lib/reservations";
import { getCurrentUser } from "@/lib/auth/guards";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const checkIn = searchParams.get("checkIn");
  const checkOut = searchParams.get("checkOut");
  const excludeReservationId = searchParams.get("excludeId") || undefined;

  if (!checkIn || !checkOut) {
    return NextResponse.json({ error: "checkIn and checkOut are required" }, { status: 400 });
  }
  const checkInDate = new Date(checkIn);
  const checkOutDate = new Date(checkOut);
  if (Number.isNaN(checkInDate.getTime()) || Number.isNaN(checkOutDate.getTime())) {
    return NextResponse.json({ error: "Invalid checkIn or checkOut date." }, { status: 400 });
  }
  if (checkOutDate <= checkInDate) {
    return NextResponse.json({ error: "checkOut must be after checkIn." }, { status: 400 });
  }
  const rooms = await getAvailableRooms(checkInDate, checkOutDate, excludeReservationId);
  return NextResponse.json({ rooms });
}
