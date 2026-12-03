/**
 * Role-based permissions. Pure and client-safe: Client Components may use `can()` to hide
 * controls, but every server-side mutation re-checks through `requirePermission()`.
 */
import type { UserRole } from "@prisma/client";

export const PERMISSIONS = [
  "finance:view", // contract values, client prices, margins, profit
  "project:manage", // create / edit / delete projects, portal links
  "stage:update", // stage progress
  "estimate:manage",
  "catalog:manage",
  "expense:create",
  "expense:approve",
  "worker:manage",
  "payment:manage",
  "sitelog:create",
  "sitelog:publish", // make a daily log visible to the client
  "settings:manage",
  "team:manage",
  "audit:view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  OWNER: new Set(PERMISSIONS),
  ACCOUNTANT: new Set<Permission>([
    "finance:view",
    "expense:create",
    "expense:approve",
    "worker:manage",
    "payment:manage",
    "audit:view",
  ]),
  FOREMAN: new Set<Permission>(["stage:update", "expense:create", "sitelog:create"]),
};

export function can(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export const ROLE_LABELS_AZ: Record<UserRole, string> = {
  OWNER: "Direktor",
  ACCOUNTANT: "Mühasib",
  FOREMAN: "Prorab",
};
