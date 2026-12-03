import { DeleteRowButton, PaymentDialog } from "@/components/projects/finance-dialogs";
import { Bar, DataTable, EmptyState, Money, Panel, Pct } from "@/components/shared/primitives";
import { can } from "@/lib/auth/permissions";
import { listClientPayments } from "@/lib/dal/payments";
import { PAYMENT_METHOD_LABELS, formatDateAz } from "@/lib/labels";
import { percentOf, toDecimal } from "@/lib/money";
import type { FinancialsDTO } from "@/lib/services/metrics";
import type { TabProps } from "./types";

export async function PaymentsTab({ ctx, project, financials }: TabProps & { financials: FinancialsDTO | null }) {
  const canManage = can(ctx.role, "payment:manage");
  const payments = await listClientPayments(project.id);
  const contract = financials?.contractValue ?? "0.00";
  const paid = financials?.clientPaidTotal ?? "0.00";
  const receivable = financials?.clientReceivable ?? "0.00";
  const paidPct = percentOf(paid, contract);

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-3 gap-6">
            <div>
              <p className="text-xs text-muted-foreground">Müqavilə məbləği</p>
              <p className="text-lg font-semibold">
                <Money value={contract} />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Ödənilib</p>
              <p className="text-lg font-semibold text-success">
                <Money value={paid} />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Qalıq borc</p>
              <p className="text-lg font-semibold">
                <Money value={receivable} />
              </p>
            </div>
          </div>
          {canManage ? <PaymentDialog projectId={project.id} suggestedAmount={toDecimal(receivable).greaterThan(0) ? receivable : undefined} /> : null}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Bar value={paidPct ? paidPct.toNumber() : 0} tone="success" className="h-2" />
          <Pct value={paidPct?.toFixed(2)} className="w-14 text-right text-sm font-medium" />
        </div>
      </Panel>

      <Panel title="Ödəniş tarixçəsi" bodyClassName="p-0">
        {payments.length === 0 ? (
          <EmptyState title="Hələ ödəniş qeyd olunmayıb" />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th>Tarix</th>
                <th>Üsul</th>
                <th>Sənəd №</th>
                <th>Qeyd</th>
                <th className="text-right">Məbləğ</th>
                {canManage ? <th aria-label="Əməliyyatlar" /> : null}
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">{formatDateAz(p.paidAt)}</td>
                  <td className="text-muted-foreground">{PAYMENT_METHOD_LABELS[p.paymentMethod]}</td>
                  <td className="text-muted-foreground">{p.referenceNo ?? "—"}</td>
                  <td className="max-w-80 truncate text-muted-foreground">{p.note ?? "—"}</td>
                  <td className="text-right font-medium">
                    <Money value={p.amount.toString()} />
                  </td>
                  {canManage ? (
                    <td className="text-right">
                      <DeleteRowButton kind="payment" id={p.id} label={`${formatDateAz(p.paidAt)} tarixli ödəniş`} />
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Panel>
    </div>
  );
}
