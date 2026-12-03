import { DeleteRowButton, LedgerEntryDialog } from "@/components/projects/finance-dialogs";
import { BalancePill } from "@/components/workers/balance-pill";
import { DataTable, EmptyState, Money, Panel, Pill } from "@/components/shared/primitives";
import { can } from "@/lib/auth/permissions";
import { getLedgerTotals, listLedgerEntries, listWorkers } from "@/lib/dal/workers";
import { computeWorkerBalances } from "@/lib/engines/finance-engine";
import { LEDGER_TYPE_LABELS, formatDateAz } from "@/lib/labels";
import { add, toDecimal, toMoneyString } from "@/lib/money";
import type { TabProps } from "./types";

const TYPE_TONE = { ADVANCE: "warning", WORK_COMPLETED: "info", PAYOUT: "success", DEDUCTION: "danger" } as const;

export async function WorkersTab({ ctx, project }: TabProps) {
  const canManage = can(ctx.role, "worker:manage");
  const [totals, entries, workers] = await Promise.all([
    getLedgerTotals({ projectId: project.id }),
    listLedgerEntries({ projectId: project.id }),
    listWorkers(),
  ]);
  const balances = computeWorkerBalances(totals);

  // Workers with entries on this project, plus their names from the ledger (inactive workers included).
  const names = new Map(entries.map((e) => [e.worker.id, e.worker]));
  const rows = [...balances].map(([workerId, balance]) => ({ worker: names.get(workerId), workerId, balance }));
  const sum = rows.reduce(
    (t, r) => ({ earned: add(t.earned, r.balance.earned), paid: add(t.paid, r.balance.paidOut), balance: add(t.balance, r.balance.balance) }),
    { earned: toDecimal(0), paid: toDecimal(0), balance: toDecimal(0) },
  );
  const pickable = workers.map((w) => ({ id: w.id, fullName: w.fullName, specialty: w.specialty }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Qazanılıb <Money value={toMoneyString(sum.earned)} className="font-medium text-foreground" /> · Verilib{" "}
          <Money value={toMoneyString(sum.paid)} className="font-medium text-foreground" /> · Qalıq{" "}
          <Money value={toMoneyString(sum.balance)} className="font-medium text-foreground" />
        </p>
        {canManage ? <LedgerEntryDialog projectId={project.id} workers={pickable} /> : null}
      </div>

      <Panel title="Ustalar üzrə balans" bodyClassName="p-0">
        {rows.length === 0 ? (
          <EmptyState title="Bu obyektdə hələ usta əməliyyatı yoxdur" description="Avans və ya görülən işi qeyd etdikdə usta burada görünəcək." />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th>Usta</th>
                <th className="text-right">Qazanılıb</th>
                <th className="text-right">Avans</th>
                <th className="text-right">Ödənilib</th>
                <th className="text-right">Tutulma</th>
                <th className="text-right">Xalis balans</th>
                <th>Vəziyyət</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.workerId}>
                  <td>
                    <span className="font-medium">{r.worker?.fullName ?? "—"}</span>
                    <span className="block text-xs text-muted-foreground">{r.worker?.specialty}</span>
                  </td>
                  <td className="text-right">
                    <Money value={toMoneyString(r.balance.earned)} />
                  </td>
                  <td className="text-right">
                    <Money value={toMoneyString(r.balance.advances)} />
                  </td>
                  <td className="text-right">
                    <Money value={toMoneyString(r.balance.payouts)} />
                  </td>
                  <td className="text-right">
                    <Money value={toMoneyString(r.balance.deductions)} />
                  </td>
                  <td className="text-right font-semibold">
                    <Money value={toMoneyString(r.balance.balance.abs())} />
                  </td>
                  <td>
                    <BalancePill status={r.balance.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Panel>

      <Panel title="Əməliyyat tarixçəsi" bodyClassName="p-0">
        {entries.length === 0 ? (
          <EmptyState title="Əməliyyat yoxdur" />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th>Tarix</th>
                <th>Usta</th>
                <th>Növ</th>
                <th>Təsvir</th>
                <th className="text-right">Məbləğ</th>
                {canManage ? <th aria-label="Əməliyyatlar" /> : null}
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap text-muted-foreground">{formatDateAz(e.entryDate)}</td>
                  <td>{e.worker.fullName}</td>
                  <td>
                    <Pill tone={TYPE_TONE[e.type]}>{LEDGER_TYPE_LABELS[e.type]}</Pill>
                  </td>
                  <td className="max-w-80 truncate text-muted-foreground">{e.description}</td>
                  <td className="text-right font-medium">
                    <Money value={e.amount.toString()} />
                  </td>
                  {canManage ? (
                    <td className="text-right">
                      <DeleteRowButton kind="ledger" id={e.id} label={`${LEDGER_TYPE_LABELS[e.type]} — ${e.worker.fullName}`} />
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
