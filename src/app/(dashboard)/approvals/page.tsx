import type { Metadata } from "next";
import { BatchControls } from "@/components/expenses/batch-controls";
import { ExpenseTable, TriageList } from "@/components/expenses/expense-list";
import { EmptyState, Money, PageHeader, Panel } from "@/components/shared/primitives";
import { requirePermissionOrRedirect } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { listExpenses, listPendingExpenses } from "@/lib/dal/expenses";
import { formatDateTimeAz } from "@/lib/labels";
import { sum, toMoneyString } from "@/lib/money";
import { toExpenseDTO, type ExpenseDTO } from "@/lib/services/dto";

export const metadata: Metadata = { title: "Təsdiqlər" };

export default async function ApprovalsPage() {
  const ctx = await requirePermissionOrRedirect("expense:approve");
  const [pendingRows, approvedRows, rejectedRows] = await Promise.all([
    listPendingExpenses({ take: 300 }),
    listExpenses({ status: "APPROVED", take: 10 }),
    listExpenses({ status: "REJECTED", take: 10 }),
  ]);
  const audience = { finance: can(ctx.role, "finance:view") };
  const pending = pendingRows.map((e) => toExpenseDTO(e, audience));
  const recent = [...approvedRows, ...rejectedRows]
    .map((e) => toExpenseDTO(e, audience))
    .sort((a, b) => (b.approvedAt ?? b.expenseDate).localeCompare(a.approvedAt ?? a.expenseDate))
    .slice(0, 15);

  // Multi-line receipts (same batchId) are reviewed together; everything else is a single item.
  const batches = new Map<string, ExpenseDTO[]>();
  for (const e of pending) if (e.batchId) batches.set(e.batchId, [...(batches.get(e.batchId) ?? []), e]);
  const batchGroups = [...batches.entries()].filter(([, items]) => items.length > 1);
  const batched = new Set(batchGroups.flatMap(([, items]) => items.map((i) => i.id)));
  const singles = pending.filter((e) => !batched.has(e.id));
  const anomalies = singles.filter((e) => e.isAnomaly);
  const clean = singles.filter((e) => !e.isAnomaly);
  const total = sum(pending, (e) => e.totalAmount);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Təsdiqlər"
        description={
          pending.length > 0 ? (
            <>
              {pending.length} xərc · <Money value={toMoneyString(total)} className="font-medium text-foreground" /> təsdiq gözləyir
            </>
          ) : (
            "Növbə boşdur"
          )
        }
      />

      {pending.length === 0 ? (
        <Panel>
          <EmptyState title="Təsdiq gözləyən xərc yoxdur 🎉" description="Prorablar Telegram və ya web vasitəsilə xərc göndərdikdə burada görünəcək." />
        </Panel>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {anomalies.length > 0 ? (
            <Panel title={`Anomaliyalar (${anomalies.length})`} className="border-danger/30" bodyClassName="py-1">
              <TriageList expenses={anomalies} canApprove currentUserId={ctx.userId} />
            </Panel>
          ) : null}
          {clean.length > 0 ? (
            <Panel title={`Yoxlanılıb, problem yoxdur (${clean.length})`} bodyClassName="py-1">
              <TriageList expenses={clean} canApprove currentUserId={ctx.userId} />
            </Panel>
          ) : null}
          {batchGroups.map(([batchId, items]) => {
            const first = items[0]!;
            return (
              <Panel
                key={batchId}
                title={`Qaimə · ${items.length} sətir · ${first.projectName}`}
                action={<BatchControls batchId={batchId} count={items.length} hasAnomalies={items.some((i) => i.isAnomaly)} />}
                bodyClassName="py-1"
              >
                <p className="pt-2 text-xs text-muted-foreground">
                  {first.submittedByName} · {formatDateTimeAz(first.expenseDate)}
                  {first.vendorName ? ` · ${first.vendorName}` : ""} · cəmi <Money value={toMoneyString(sum(items, (i) => i.totalAmount))} />
                </p>
                <TriageList expenses={items} canApprove currentUserId={ctx.userId} />
              </Panel>
            );
          })}
        </div>
      )}

      <Panel title="Son qərarlar" bodyClassName="p-0">
        <ExpenseTable expenses={recent} canApprove currentUserId={ctx.userId} showProject emptyTitle="Hələ qərar verilməyib" />
      </Panel>
    </div>
  );
}
