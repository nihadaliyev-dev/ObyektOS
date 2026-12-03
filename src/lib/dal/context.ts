import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { assertPermission, requireAuth, type AuthContext } from "@/lib/auth";
import type { Permission } from "@/lib/auth/permissions";

/**
 * Where the DAL gets its tenant scope from.
 *
 * Web requests: the verified session cookie (`requireAuth()`).
 * Non-cookie entry points (Telegram webhook): the caller resolves the user from a trusted
 * identifier (e.g. a verified Telegram user id), loads an AuthContext from the DB with
 * `loadAuthContextForUser()`, and wraps the work in `runAsUser()`.
 *
 * Repository functions never accept `organizationId` / `userId` as arguments.
 */
const scopeStorage = new AsyncLocalStorage<AuthContext>();

export function runAsUser<T>(ctx: AuthContext, fn: () => Promise<T>): Promise<T> {
  return scopeStorage.run(ctx, fn);
}

export async function getScope(): Promise<AuthContext> {
  return scopeStorage.getStore() ?? requireAuth();
}

export async function getScopeWith(permission: Permission): Promise<AuthContext> {
  const ctx = await getScope();
  assertPermission(ctx, permission);
  return ctx;
}
