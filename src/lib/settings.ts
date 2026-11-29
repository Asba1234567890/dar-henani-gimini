import "server-only";
import { prisma } from "@/lib/prisma";

export type PublicPropertySettings = {
  propertyName: string;
  currency: string;
  checkInTime: string;
  checkOutTime: string;
  defaultDepositPercent: number;
};

export async function getPropertySettings(): Promise<PublicPropertySettings> {
  const settings = await prisma.propertySettings.upsert({
    where: { id: "default" },
    create: { id: "default" },
    update: {},
    select: {
      propertyName: true,
      currency: true,
      checkInTime: true,
      checkOutTime: true,
      defaultDepositPercent: true,
    },
  });
  return settings;
}
