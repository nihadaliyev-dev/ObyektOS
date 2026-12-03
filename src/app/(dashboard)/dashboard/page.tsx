import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CategoryDonut, CashflowChart, PlanFactChart } from "@/components/dashboard/charts";
import { AiIntakeDialog } from "@/components/expenses/ai-intake-dialog";
import { ExpenseTable, TriageList } from "@/components/expenses/expense-list";
import { HealthPill } from "@/components/projects/project-badges";
import { Bar, EmptyState, Money, PageHeader, Panel, Pct } from "@/components/shared/primitives";
import { buttonVariants } from "@/components/ui/button";
import { aiStatus } from "@/lib/ai/config";
import { requireUserOrRedirect, type AuthContext } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { countPendingExpenses, listExpenses, listPendingExpenses } from "@/lib/dal/expenses";
import { listProjects } from "@/lib/dal/projects";
import { projectProgressPct } from "@/lib/engines/finance-engine";
import { formatPct, toDecimal } from "@/lib/money";
import { getCashflowSeries, getCategoryBreakdown, toChartNumber } from "@/lib/services/dashboard";
import { toExpenseDTO } from "@/lib/services/dto";
import { getPortfolio } from "@/lib/services/metrics";

export const metadata: Metadata = { title: "İdarə paneli" };

function Kpi({ label, value, sub, footer, tone }: { label: string; value: ReactNode; sub?: ReactNode; footer?: ReactNode; tone?: "danger" }) {
  return (
    <section className="flex flex-col rounded-xl border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={`tabular mt-2 text-2xl font-semibold tracking-tight ${tone === "danger" ? "text-danger" : ""}`}>{value}</p>
      {sub ? <div className="mt-1 text-xs text-muted-foreground">{sub}</div> : null}
      {footer ? <div className="mt-auto pt-3">{footer}</div> : null}
    </section>
  );
}

export default async function DashboardPage() {
  const ctx = await requireUserOrRedirect();
  if (!can(ctx.role, "finance:view")) return <ForemanDashboard ctx={ctx} />;
  return <ExecutiveDashboard ctx={ctx} />;
}

async function ExecutiveDashboard({ ctx }: { ctx: AuthContext }) {
  const canApprove = can(ctx.role, "expense:approve");
  const [{ projects, totals }, counts, categories, cashflow, pending] = await Promise.all([
    getPortfolio(),
    countPendingExpenses(),
    getCategoryBreakdown(),
    getCashflowSeries({ months: 6 }),
    canApprove ? listPendingExpenses({ take: 5 }) : Promise.resolve([]),
  ]);
  const budgetUsed = totals.budgetUsedPct ? toDecimal(totals.budgetUsedPct).toNumber() : 0;
  const liveProfitNegative = toDecimal(totals.liveEstimatedProfit).isNegative();

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Salam, ${ctx.fullName.split(" ")[0]}`}
        description={`${ctx.organizationName} · aktiv obyektlər üzrə canlı göstəricilər`}
        actions={
          projects.length > 0 ? (
            <AiIntakeDialog
              projects={projects.map((p) => ({ id: p.id, name: p.name, code: p.code }))}
              aiReady={aiStatus().configured}
              canApprove={canApprove}
              triggerLabel="Qaimə Yüklə / Səs Yaz (AI Analiz)"
              triggerVariant="default"
            />
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Müqavilə dəyəri" value={<Money value={totals.contractValue} />} sub={`${projects.length} aktiv obyekt`} />
        <Kpi
          label="Faktiki xərc / plan maya"
          value={<Money value={totals.actualApprovedCost} />}
          sub={
            <>
              Plan: <Money value={totals.plannedInternalCost} /> · {formatPct(totals.budgetUsedPct)} istifadə
            </>
          }
          footer={<Bar value={budgetUsed} warnAt={85} />}
        />
        <Kpi
          label="Gözlənilən mənfəət"
          value={<Money value={totals.liveEstimatedProfit} />}
          tone={liveProfitNegative ? "danger" : undefined}
          sub={
            <>
              Canlı marja <Pct value={totals.liveMarginPct} /> · plan <Pct value={totals.projectedMarginPct} />
            </>
          }
        />
        <Kpi
          label="Təsdiq gözləyir"
          value={counts.pending}
          tone={counts.anomalies > 0 ? "danger" : undefined}
          sub={counts.anomalies > 0 ? `${counts.anomalies} anomaliya yoxlanılmalıdır` : "Anomaliya yoxdur"}
          footer={
            canApprove && counts.pending > 0 ? (
              <Link href="/approvals" className="text-sm font-medium text-primary hover:underline">
                Təsdiqlərə keç →
              </Link>
            ) : null
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Plan və fakt — obyektlər üzrə" className="xl:col-span-2">
          {projects.length === 0 ? (
            <EmptyState title="Aktiv obyekt yoxdur" description="İlk obyekti yaradın — smeta və xərclər burada görünəcək." />
          ) : (
            <PlanFactChart
              data={projects.map((p) => ({
                name: p.name,
                contract: toChartNumber(p.financials.contractValue),
                plan: toChartNumber(p.financials.plannedInternalCost),
                fact: toChartNumber(p.financials.actualApprovedCost),
              }))}
            />
          )}
        </Panel>
        <Panel title="Xərclər kateqoriya üzrə">
          {categories.length === 0 ? <EmptyState title="Hələ təsdiqlənmiş xərc yoxdur" /> : <CategoryDonut data={categories} />}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Pul axını — son 6 ay" className="xl:col-span-2">
          <CashflowChart data={cashflow} />
        </Panel>
        {canApprove ? (
          <Panel
            title="Təsdiq növbəsi"
            action={
              counts.pending > pending.length ? (
                <Link href="/approvals" className="text-xs font-medium text-primary hover:underline">
                  Hamısı ({counts.pending})
                </Link>
              ) : null
            }
            bodyClassName="py-1"
          >
            <TriageList expenses={pending.map((e) => toExpenseDTO(e, { finance: true }))} canApprove currentUserId={ctx.userId} />
          </Panel>
        ) : null}
      </div>

      <Panel title="Obyektlərin vəziyyəti" bodyClassName="p-0">
        {projects.length === 0 ? (
          <EmptyState title="Aktiv obyekt yoxdur" />
        ) : (
          <ul className="divide-y">
            {projects.map((p) => (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className="grid items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto]">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.code} · {p.clientName}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Bar value={p.progressPct} className="w-24" />
                    <span className="tabular text-xs text-muted-foreground">{p.progressPct}%</span>
                  </span>
                  <span className="text-right text-sm">
                    <Money value={p.financials.liveEstimatedProfit} signed /> <Pct value={p.financials.liveMarginPct} className="text-xs text-muted-foreground" />
                  </span>
                  <HealthPill health={p.health} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** Foreman view: no money totals — only assigned sites, progress and own submissions. */
async function ForemanDashboard({ ctx }: { ctx: AuthContext }) {
  const [projects, recent] = await Promise.all([listProjects({ status: "ACTIVE" }), listExpenses({ take: 10 })]);
  return (
    <div className="space-y-6">
      <PageHeader
        title={`Salam, ${ctx.fullName.split(" ")[0]}`}
        description="Sizə təyin edilmiş obyektlər"
        actions={
          projects.length > 0 ? (
            <AiIntakeDialog
              projects={projects.map((p) => ({ id: p.id, name: p.name, code: p.code }))}
              aiReady={aiStatus().configured}
              canApprove={false}
              triggerLabel="Qaimə Yüklə / Səs Yaz (AI Analiz)"
              triggerVariant="default"
            />
          ) : null
        }
      />
      {projects.length === 0 ? (
        <Panel>
          <EmptyState title="Sizə təyin edilmiş aktiv obyekt yoxdur" description="Rəhbərinizdən obyektə təyin olunmağı xahiş edin." />
        </Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => {
            const progress = projectProgressPct(p.stages);
            return (
              <section key={p.id} className="flex flex-col rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{p.code}</p>
                <h2 className="mt-0.5 font-semibold">{p.name}</h2>
                <p className="truncate text-sm text-muted-foreground">{p.address}</p>
                <div className="mt-4 flex items-center gap-2">
                  <Bar value={progress} />
                  <span className="tabular text-sm font-medium">{progress}%</span>
                </div>
                <div className="mt-4 flex gap-2">
                  <Link href={`/projects/${p.id}`} className={buttonVariants({ size: "sm" })}>
                    Obyektə keç
                  </Link>
                  <Link href={`/projects/${p.id}?tab=expenses&new=1`} className={buttonVariants({ size: "sm", variant: "outline" })}>
                    Xərc əlavə et
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      )}
      <Panel title="Son göndərdiyim xərclər" bodyClassName="p-0">
        <ExpenseTable expenses={recent.map((e) => toExpenseDTO(e, { finance: false }))} canApprove={false} currentUserId={ctx.userId} showProject emptyTitle="Hələ xərc göndərilməyib" />
      </Panel>
    </div>
  );
}
