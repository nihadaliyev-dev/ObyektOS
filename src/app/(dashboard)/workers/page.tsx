import type { Metadata } from "next";
import { DataTable, EmptyState, Money, PageHeader, Panel, Pill } from "@/components/shared/primitives";
import { BalancePill } from "@/components/workers/balance-pill";
import { WorkerActiveSwitch, WorkerDialog } from "@/components/workers/worker-dialogs";
import { requireUserOrRedirect } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { getLedgerTotals, listWorkers } from "@/lib/dal/workers";
import { computeWorkerBalances, type WorkerBalance } from "@/lib/engines/finance-engine";
import { add, toDecimal, toMoneyString } from "@/lib/money";
import { decimalString } from "@/lib/services/dto";

export const metadata: Metadata = { title: "Ustalar" };

export default async function WorkersPage() {
  const ctx = await requireUserOrRedirect();
  const finance = can(ctx.role, "finance:view");
  const canManage = can(ctx.role, "worker:manage");
  const [workers, totals] = await Promise.all([listWorkers({ includeInactive: canManage }), finance ? getLedgerTotals() : Promise.resolve(null)]);
  const balances: Map<string, WorkerBalance> = totals ? computeWorkerBalances(totals) : new Map();

  const owed = [...balances.values()].reduce(
    (t, b) => (b.balance.isPositive() ? { ...t, company: add(t.company, b.balance) } : { ...t, workers: add(t.workers, b.balance.abs()) }),
    { company: toDecimal(0), workers: toDecimal(0) },
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ustalar"
        description={
          finance ? (
            <>
              Ustalara borcumuz <Money value={toMoneyString(owed.company)} className="font-medium text-foreground" /> · ustalardakı avans{" "}
              <Money value={toMoneyString(owed.workers)} className="font-medium text-foreground" />
            </>
          ) : (
            "Şirkətin usta və briqadaları"
          )
        }
        actions={canManage ? <WorkerDialog /> : null}
      />

      <Panel bodyClassName="p-0">
        {workers.length === 0 ? (
          <EmptyState title="Hələ usta əlavə edilməyib" />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th>Usta</th>
                <th>Telefon</th>
                {finance ? (
                  <>
                    <th className="text-right">Günlük haqq</th>
                    <th className="text-right">Qazanılıb</th>
                    <th className="text-right">Verilib</th>
                    <th className="text-right">Balans</th>
                    <th>Vəziyyət</th>
                  </>
                ) : null}
                {canManage ? <th>Aktiv</th> : null}
                {canManage ? <th aria-label="Əməliyyatlar" /> : null}
              </tr>
            </thead>
            <tbody className="stagger">
              {workers.map((w) => {
                const b = balances.get(w.id);
                return (
                  <tr key={w.id} className={w.isActive ? undefined : "opacity-60"}>
                    <td>
                      <span className="font-medium">{w.fullName}</span>
                      <span className="block text-xs text-muted-foreground">{w.specialty}</span>
                    </td>
                    <td className="whitespace-nowrap text-muted-foreground">
                      {w.phone ? (
                        <a href={`tel:${w.phone.replace(/[^\d+]/g, "")}`} className="hover:text-foreground">
                          {w.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    {finance ? (
                      <>
                        <td className="text-right text-muted-foreground">{w.dailyRate ? <Money value={w.dailyRate.toString()} /> : "—"}</td>
                        <td className="text-right">{b ? <Money value={toMoneyString(b.earned)} /> : "—"}</td>
                        <td className="text-right">{b ? <Money value={toMoneyString(b.paidOut)} /> : "—"}</td>
                        <td className="text-right font-semibold">{b ? <Money value={toMoneyString(b.balance.abs())} /> : "—"}</td>
                        <td>{b ? <BalancePill status={b.status} /> : <Pill>Əməliyyat yoxdur</Pill>}</td>
                      </>
                    ) : null}
                    {canManage ? (
                      <td>
                        <WorkerActiveSwitch workerId={w.id} active={w.isActive} name={w.fullName} />
                      </td>
                    ) : null}
                    {canManage ? (
                      <td className="text-right">
                        <WorkerDialog
                          worker={{
                            id: w.id,
                            fullName: w.fullName,
                            specialty: w.specialty,
                            phone: w.phone ?? "",
                            dailyRate: w.dailyRate ? decimalString(w.dailyRate) : "",
                          }}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </Panel>
      {finance ? <p className="text-xs text-muted-foreground">Avans, görülən iş və ödənişlər obyektin “Ustalar” bölməsində qeyd olunur.</p> : null}
    </div>
  );
}
