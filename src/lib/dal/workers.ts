import "server-only";
import { prisma } from "@/lib/prisma";
import type { WorkerInput, WorkerLedgerInput } from "@/lib/validation/domain";
import { writeAudit } from "./audit";
import { getScope, getScopeWith } from "./context";
import { InvalidStateError, NotFoundError } from "./errors";
import { ledgerScope, orgScope, projectScope } from "./scope";

export async function listWorkers(params: { includeInactive?: boolean } = {}) {
  const ctx = await getScope();
  return prisma.worker.findMany({
    where: { ...orgScope(ctx), ...(params.includeInactive ? {} : { isActive: true }) },
    orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
  });
}

export async function getWorker(workerId: string) {
  const ctx = await getScope();
  const worker = await prisma.worker.findFirst({ where: { id: workerId, ...orgScope(ctx) } });
  if (!worker) throw new NotFoundError("Worker");
  return worker;
}

export async function createWorker(input: WorkerInput) {
  const ctx = await getScopeWith("worker:manage");
  return prisma.worker.create({ data: { ...input, organizationId: ctx.organizationId }, select: { id: true } });
}

export async function updateWorker(workerId: string, input: WorkerInput) {
  const ctx = await getScopeWith("worker:manage");
  const { count } = await prisma.worker.updateMany({ where: { id: workerId, ...orgScope(ctx) }, data: input });
  if (count === 0) throw new NotFoundError("Worker");
  return { id: workerId };
}

/** Workers are deactivated rather than deleted so their ledger history stays intact. */
export async function setWorkerActive(workerId: string, isActive: boolean) {
  const ctx = await getScopeWith("worker:manage");
  const { count } = await prisma.worker.updateMany({ where: { id: workerId, ...orgScope(ctx) }, data: { isActive } });
  if (count === 0) throw new NotFoundError("Worker");
}

/* ---------- Ledger ---------- */

export async function listLedgerEntries(params: { projectId?: string; workerId?: string; take?: number }) {
  const ctx = await getScopeWith("finance:view");
  return prisma.workerLedgerEntry.findMany({
    where: { ...ledgerScope(ctx), projectId: params.projectId, workerId: params.workerId },
    orderBy: { entryDate: "desc" },
    take: Math.min(params.take ?? 500, 2000),
    include: {
      worker: { select: { id: true, fullName: true, specialty: true } },
      project: { select: { id: true, name: true, code: true } },
    },
  });
}

/** Per worker × type sums, optionally for one project — input for the finance engine's worker balance. */
export async function getLedgerTotals(params: { projectId?: string } = {}) {
  const ctx = await getScopeWith("finance:view");
  return prisma.workerLedgerEntry.groupBy({
    by: ["workerId", "type"],
    where: { ...ledgerScope(ctx), projectId: params.projectId },
    _sum: { amount: true },
  });
}

export async function addLedgerEntry(input: WorkerLedgerInput) {
  const ctx = await getScopeWith("worker:manage");
  return prisma.$transaction(async (tx) => {
    const [project, worker] = await Promise.all([
      tx.project.findFirst({ where: { id: input.projectId, ...projectScope(ctx) }, select: { id: true } }),
      tx.worker.findFirst({ where: { id: input.workerId, ...orgScope(ctx) }, select: { id: true, isActive: true } }),
    ]);
    if (!project) throw new NotFoundError("Project");
    if (!worker) throw new NotFoundError("Worker");
    if (!worker.isActive) throw new InvalidStateError("Worker inactive", "Deaktiv ustaya əməliyyat yazmaq olmaz.");
    const entry = await tx.workerLedgerEntry.create({
      data: {
        organizationId: ctx.organizationId,
        projectId: project.id,
        workerId: worker.id,
        type: input.type,
        amount: input.amount,
        description: input.description,
        entryDate: input.entryDate ?? new Date(),
      },
      select: { id: true, projectId: true },
    });
    await writeAudit(tx, ctx, "WORKER_LEDGER_ENTRY", "WorkerLedgerEntry", entry.id, {
      projectId: project.id,
      workerId: worker.id,
      type: input.type,
      amount: input.amount,
    });
    return entry;
  });
}

export async function deleteLedgerEntry(entryId: string) {
  const ctx = await getScopeWith("worker:manage");
  return prisma.$transaction(async (tx) => {
    const entry = await tx.workerLedgerEntry.findFirst({
      where: { id: entryId, ...ledgerScope(ctx) },
      select: { id: true, projectId: true, type: true, amount: true },
    });
    if (!entry) throw new NotFoundError("WorkerLedgerEntry");
    await tx.workerLedgerEntry.delete({ where: { id: entry.id } });
    await writeAudit(tx, ctx, "WORKER_LEDGER_DELETED", "WorkerLedgerEntry", entry.id, {
      projectId: entry.projectId,
      type: entry.type,
      amount: entry.amount.toString(),
    });
    return { projectId: entry.projectId };
  });
}
