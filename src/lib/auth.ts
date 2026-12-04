import "server-only";
import type { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { can, type Permission } from "@/lib/auth/permissions";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSessionToken, verifySessionToken } from "@/lib/auth/session-token";
import { ForbiddenError, UnauthorizedError } from "@/lib/dal/errors";
import { serverEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";

/** Verified identity + authorization data for the current request. Always loaded from the DB. */
export interface AuthContext {
  userId: string;
  organizationId: string;
  organizationName: string;
  role: UserRole;
  fullName: string;
  email: string;
}

const BCRYPT_COST = 12;
// Hash of a random string: compared against when the user does not exist, so that response time
// does not reveal whether an e-mail is registered.
const DUMMY_HASH = "$2b$12$xq01vegvcco34DSY7GA.X.LBaO6q.dxqIV4gLsgW17tCUlAZfXE2q";

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_COST);
}

export async function verifyPassword(plain: string, hash: string | null): Promise<boolean> {
  const ok = await bcrypt.compare(plain, hash ?? DUMMY_HASH);
  return hash !== null && ok;
}

export async function createSession(user: { id: string; organizationId: string }): Promise<void> {
  const token = await signSessionToken({ sub: user.id, org: user.organizationId }, serverEnv().JWT_SECRET);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: serverEnv().NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Loads the auth context for a user id, or null if the user is missing or deactivated. */
export async function loadAuthContextForUser(userId: string, expectedOrganizationId?: string): Promise<AuthContext | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      organizationId: true,
      role: true,
      fullName: true,
      email: true,
      isActive: true,
      organization: { select: { name: true } },
    },
  });
  if (!user || !user.isActive) return null;
  if (expectedOrganizationId !== undefined && user.organizationId !== expectedOrganizationId) return null;
  return {
    userId: user.id,
    organizationId: user.organizationId,
    organizationName: user.organization.name,
    role: user.role,
    fullName: user.fullName,
    email: user.email,
  };
}

/**
 * Current request's auth context, or null when signed out / session invalid.
 * Memoized per request with React `cache()`, so many DAL calls cost one DB lookup.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const jar = await cookies();
  const payload = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, serverEnv().JWT_SECRET);
  if (!payload) return null;
  return loadAuthContextForUser(payload.sub, payload.org);
});

/** For Server Actions / DAL: throws UnauthorizedError when signed out. */
export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) throw new UnauthorizedError();
  return ctx;
}

/**
 * Platform operators (not customer directors): may see server/env diagnostics.
 * `SUPER_ADMIN_EMAILS` is a comma-separated list; in development everyone qualifies.
 */
export function isSuperAdmin(ctx: Pick<AuthContext, "email">): boolean {
  if (process.env.NODE_ENV === "development") return true;
  const list = (process.env.SUPER_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(ctx.email.trim().toLowerCase());
}

export function assertPermission(ctx: AuthContext, permission: Permission): void {
  if (!can(ctx.role, permission)) throw new ForbiddenError(permission);
}

/** For pages and layouts: redirects to /login instead of throwing. */
export async function requireUserOrRedirect(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  return ctx;
}

/** For pages: redirects to /dashboard when the role lacks the permission. */
export async function requirePermissionOrRedirect(permission: Permission): Promise<AuthContext> {
  const ctx = await requireUserOrRedirect();
  if (!can(ctx.role, permission)) redirect("/dashboard");
  return ctx;
}
