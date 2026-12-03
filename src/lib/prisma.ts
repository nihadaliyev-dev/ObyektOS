import "server-only";
import { PrismaClient } from "@prisma/client";

/**
 * Single PrismaClient per process. In development, Next.js hot reload re-evaluates modules,
 * so the instance is cached on globalThis to avoid exhausting database connections.
 *
 * Application code must NOT query business entities through this client directly —
 * use the org-scoped repositories in `src/lib/dal/`.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
