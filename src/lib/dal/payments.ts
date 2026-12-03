import "server-only";
import { prisma } from "@/lib/prisma";
import type { ClientPaymentInput } from "@/lib/validation/domain";
import { writeAudit } from "./audit";
import { getScopeWith } from "./context";
import { NotFoundError } from "./errors";
import { paymentScope, projectScope } from "./scope";

export async function listClientPayments(projectId: string) {
  const ctx = await getScopeWith("finance:view");
  return prisma.clientPayment.findMany({ where: { projectId, ...paymentScope(ctx) }, orderBy: { paidAt: "desc" } });
}

export async function createClientPayment(input: ClientPaymentInput) {
  const ctx = await getScopeWith("payment:manage");
  return prisma.$transaction(async (tx) => {
    const project = await tx.project.findFirst({ where: { id: input.projectId, ...projectScope(ctx) }, select: { id: true } });
    if (!project) throw new NotFoundError("Project");
    const payment = await tx.clientPayment.create({
      data: { ...input, organizationId: ctx.organizationId, projectId: project.id },
      select: { id: true, projectId: true },
    });
    await writeAudit(tx, ctx, "PAYMENT_RECORDED", "ClientPayment", payment.id, { projectId: project.id, amount: input.amount });
    return payment;
  });
}

export async function deleteClientPayment(paymentId: string) {
  const ctx = await getScopeWith("payment:manage");
  return prisma.$transaction(async (tx) => {
    const payment = await tx.clientPayment.findFirst({ where: { id: paymentId, ...paymentScope(ctx) }, select: { id: true, projectId: true, amount: true } });
    if (!payment) throw new NotFoundError("ClientPayment");
    await tx.clientPayment.delete({ where: { id: payment.id } });
    await writeAudit(tx, ctx, "PAYMENT_DELETED", "ClientPayment", payment.id, { projectId: payment.projectId, amount: payment.amount.toString() });
    return { projectId: payment.projectId };
  });
}
