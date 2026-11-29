import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createPool } from "@/db/index";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    if (process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME) {
      const adapter = new PrismaPg(createPool());
      globalForPrisma.prisma = new PrismaClient({ adapter });
    } else if (process.env.DATABASE_URL) {
      globalForPrisma.prisma = new PrismaClient();
    } else {
      throw new Error(
        "Database configuration is missing. Configure Cloud SQL (SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME) before starting the app."
      );
    }
  }
  return globalForPrisma.prisma;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    if (prop === "then") return undefined;
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
