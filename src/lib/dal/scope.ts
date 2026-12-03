/**
 * Pure tenant-scope `where` builders. Every DAL query composes its filters with one of these,
 * so isolation rules live in one place and are unit-tested without a database.
 *
 *  - Everyone is restricted to their own organization.
 *  - FOREMAN users only see projects assigned to them (and everything hanging off those projects).
 */
import type { Prisma, UserRole } from "@prisma/client";

export interface ScopeIdentity {
  organizationId: string;
  userId: string;
  role: UserRole;
}

export function projectScope(s: ScopeIdentity): Prisma.ProjectWhereInput {
  return s.role === "FOREMAN"
    ? { organizationId: s.organizationId, assignedForemanId: s.userId }
    : { organizationId: s.organizationId };
}

/** For models that hang off Project without their own organizationId column. */
export function viaProjectScope(s: ScopeIdentity): { project: Prisma.ProjectWhereInput } {
  return { project: projectScope(s) };
}

export function expenseScope(s: ScopeIdentity): Prisma.ExpenseWhereInput {
  // Expense.organizationId is denormalized for fast org-wide queries; the project relation is
  // also checked so a row can never leak across tenants even if the denormalized value were wrong.
  return { organizationId: s.organizationId, project: projectScope(s) };
}

export function paymentScope(s: ScopeIdentity): Prisma.ClientPaymentWhereInput {
  return { organizationId: s.organizationId, project: projectScope(s) };
}

export function ledgerScope(s: ScopeIdentity): Prisma.WorkerLedgerEntryWhereInput {
  return { organizationId: s.organizationId, project: projectScope(s) };
}

export function orgScope(s: ScopeIdentity): { organizationId: string } {
  return { organizationId: s.organizationId };
}
