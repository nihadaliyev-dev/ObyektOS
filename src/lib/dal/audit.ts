import "server-only";
import type { Prisma } from "@prisma/client";
import type { AuthContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getScopeWith } from "./context";

export type AuditAction =
  | "PROJECT_CREATED"
  | "PROJECT_UPDATED"
  | "PROJECT_DELETED"
  | "PORTAL_TOKEN_REGENERATED"
  | "PORTAL_TOGGLED"
  | "STAGE_UPDATED"
  | "ESTIMATE_UPDATED"
  | "ESTIMATE_GENERATED"
  | "EXPENSE_CREATED"
  | "EXPENSE_UPDATED"
  | "EXPENSE_APPROVED"
  | "EXPENSE_REJECTED"
  | "ANOMALY_OVERRIDDEN"
  | "PAYMENT_RECORDED"
  | "PAYMENT_DELETED"
  | "WORKER_LEDGER_ENTRY"
  | "WORKER_LEDGER_DELETED"
  | "SITE_LOG_PUBLISHED"
  | "SETTINGS_UPDATED"
  | "TEAM_UPDATED"
  | "PROPOSAL_PDF_EXPORTED"
  | "PROJECT_EXCEL_EXPORTED"
  | "TELEGRAM_LINKED";

type Db = Prisma.TransactionClient | typeof prisma;

/** Writes an audit row. Pass the transaction client when called inside `$transaction`. */
export async function writeAudit(
  db: Db,
  ctx: Pick<AuthContext, "organizationId" | "userId">,
  action: AuditAction,
  entityType: string,
  entityId: string,
  metadata?: Prisma.InputJsonValue,
): Promise<void> {
  await db.auditLog.create({
    data: { organizationId: ctx.organizationId, actorId: ctx.userId, action, entityType, entityId, metadata },
  });
}

export async function listAuditLog(params: { entityType?: string; entityId?: string; take?: number } = {}) {
  const ctx = await getScopeWith("audit:view");
  return prisma.auditLog.findMany({
    where: { organizationId: ctx.organizationId, entityType: params.entityType, entityId: params.entityId },
    orderBy: { createdAt: "desc" },
    take: Math.min(params.take ?? 50, 200),
    include: { actor: { select: { fullName: true } } },
  });
}
