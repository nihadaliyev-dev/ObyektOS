import "server-only";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "./audit";
import { getScopeWith } from "./context";
import { NotFoundError } from "./errors";
import { expenseScope, ledgerScope, paymentScope, projectScope, viaProjectScope } from "./scope";

/**
 * Data for exported documents. Each loader re-checks `finance:view`, scopes every query to the
 * caller's tenant, and records the export in the audit log.
 */

const organizationSelect = { name: true, voen: true, phone: true, address: true, bankDetails: true, proposalTerms: true, logoUrl: true } as const;

/**
 * Commercial proposal (client-facing PDF). Selects ONLY client prices — `unitCostPrice` is never
 * read, so internal cost or margin cannot leak into the document even through a template bug.
 */
export async function getProposalData(projectId: string) {
  const ctx = await getScopeWith("finance:view");
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(ctx) },
    select: {
      id: true,
      code: true,
      name: true,
      address: true,
      clientName: true,
      clientPhone: true,
      areaSqm: true,
      packageType: true,
      startDate: true,
      targetEndDate: true,
      organization: { select: organizationSelect },
    },
  });
  if (!project) throw new NotFoundError("Project");

  const items = await prisma.estimateItem.findMany({
    where: { projectId: project.id, ...viaProjectScope(ctx) },
    orderBy: [{ stage: { orderIndex: "asc" } }, { createdAt: "asc" }],
    select: { id: true, name: true, unit: true, plannedQty: true, unitClientPrice: true, stage: { select: { name: true, orderIndex: true } } },
  });

  await writeAudit(prisma, ctx, "PROPOSAL_PDF_EXPORTED", "Project", project.id, { lines: items.length });
  const { organization, ...rest } = project;
  return { project: rest, organization, organizationId: ctx.organizationId, items, preparedBy: ctx.fullName };
}

/** Internal financial workbook: full estimate (cost + client), all expenses, payments and worker ledger. */
export async function getProjectWorkbookData(projectId: string) {
  const ctx = await getScopeWith("finance:view");
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(ctx) },
    select: { id: true, code: true, name: true, address: true, clientName: true, areaSqm: true, organization: { select: { name: true } } },
  });
  if (!project) throw new NotFoundError("Project");

  const [estimate, expenses, payments, ledger] = await Promise.all([
    prisma.estimateItem.findMany({
      where: { projectId: project.id, ...viaProjectScope(ctx) },
      orderBy: [{ stage: { orderIndex: "asc" } }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        category: true,
        unit: true,
        plannedQty: true,
        unitCostPrice: true,
        unitClientPrice: true,
        stage: { select: { name: true } },
      },
    }),
    prisma.expense.findMany({
      where: { projectId: project.id, ...expenseScope(ctx) },
      orderBy: { expenseDate: "asc" },
      select: {
        id: true,
        expenseDate: true,
        itemName: true,
        category: true,
        quantity: true,
        unit: true,
        unitPrice: true,
        totalAmount: true,
        vendorName: true,
        source: true,
        status: true,
        isAnomaly: true,
        anomalySeverity: true,
        rejectionReason: true,
        estimateItemId: true,
        submittedBy: { select: { fullName: true } },
        approvedBy: { select: { fullName: true } },
      },
    }),
    prisma.clientPayment.findMany({ where: { projectId: project.id, ...paymentScope(ctx) }, orderBy: { paidAt: "asc" } }),
    prisma.workerLedgerEntry.findMany({
      where: { projectId: project.id, ...ledgerScope(ctx) },
      orderBy: { entryDate: "asc" },
      select: { id: true, entryDate: true, type: true, amount: true, description: true, worker: { select: { fullName: true, specialty: true } } },
    }),
  ]);

  await writeAudit(prisma, ctx, "PROJECT_EXCEL_EXPORTED", "Project", project.id, { expenses: expenses.length });
  return { project, estimate, expenses, payments, ledger, exportedBy: ctx.fullName };
}

export type ProposalData = Awaited<ReturnType<typeof getProposalData>>;
export type WorkbookData = Awaited<ReturnType<typeof getProjectWorkbookData>>;
