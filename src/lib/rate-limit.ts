import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Fixed-window rate limiter (login attempts, paid AI calls) stored in PostgreSQL, so every app
 * instance shares the same counters. Each hit is a single atomic upsert: concurrent requests can
 * never both slip under the limit, and an expired window restarts in the same statement.
 */

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

const retryAfter = (resetAt: Date, now: Date) => Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));

/** Adds one hit to the key's current window (starting a new window if it expired); returns the new count. */
async function hit(key: string, windowMs: number, now: Date): Promise<{ count: number; resetAt: Date }> {
  const resetAt = new Date(now.getTime() + windowMs);
  const rows = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt") VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimitBucket"."resetAt" <= ${now} THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now} THEN ${resetAt} ELSE "RateLimitBucket"."resetAt" END
    RETURNING "count", "resetAt"`;
  maybeSweep(now);
  return rows[0]!;
}

/** Occasionally removes long-expired buckets so the table stays small (no cron needed). */
function maybeSweep(now: Date) {
  if (Math.random() > 0.01) return;
  prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: new Date(now.getTime() - 60 * 60_000) } } }).catch((error) => console.error("[rate-limit] sweep failed", error));
}

/** Read-only check: is the key currently blocked? (Login: check first, count only failures.) */
export async function checkRateLimit(key: string, limit: number, now = new Date()): Promise<RateLimitResult> {
  const bucket = await prisma.rateLimitBucket.findUnique({ where: { key } });
  if (!bucket || bucket.resetAt <= now || bucket.count < limit) return { allowed: true, retryAfterSeconds: 0 };
  return { allowed: false, retryAfterSeconds: retryAfter(bucket.resetAt, now) };
}

export async function recordFailure(key: string, windowMs: number, now = new Date()): Promise<void> {
  await hit(key, windowMs, now);
}

export async function resetRateLimit(key: string): Promise<void> {
  await prisma.rateLimitBucket.deleteMany({ where: { key } });
}

/** Counts one use and reports whether it was within the limit (metered actions such as AI calls). */
export async function consumeRateLimit(key: string, limit: number, windowMs: number, now = new Date()): Promise<RateLimitResult> {
  const { count, resetAt } = await hit(key, windowMs, now);
  return count <= limit ? { allowed: true, retryAfterSeconds: 0 } : { allowed: false, retryAfterSeconds: retryAfter(resetAt, now) };
}
