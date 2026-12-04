import { ArrowUpRight, Building2, ClipboardCheck, HandCoins, Plus, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CategoryDonut, CashflowChart, PlanFactChart } from "@/components/dashboard/charts-lazy";
import { AiIntakeDialog } from "@/components/expenses/ai-intake-dialog";
import { ExpenseTable, TriageList } from "@/components/expenses/expense-list";
import { HealthPill } from "@/components/projects/project-badges";
import { CountUp } from "@/components/shared/count-up";
import { Bar, EmptyState, Money, PageHeader, Panel, Pct, StatTile } from "@/components/shared/primitives";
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
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "İcmal" };

/** Greeting by the hour in Baku, where every customer works. */
function greeting(): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Baku" }).format(new Date()));
  if (hour >= 5 && hour < 12) return "Sabahınız xeyir";
  if (hour >= 12 && hour < 18) return "Günortanız xeyir";
  return "Axşamınız xeyir";
}

function todayLabel(): string {
  return new Intl.DateTimeFormat("az-AZ", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Baku" }).format(new Date());
}

const firstName = (ctx: AuthContext) => ctx.fullName.split(" ")[0];

export default async function DashboardPage() {
  const ctx = await requireUserOrRedirect();
  if (!can(ctx.role, "finance:view")) return <ForemanDashboard ctx={ctx} />;
  return <ExecutiveDashboard ctx={ctx} />;
}

async function ExecutiveDashboard({ ctx }: { ctx: AuthContext }) {
  const canApprove = can(ctx.role, "expense:approve");
  const [{ projects, totals }, counts, categories, cashflow, pending, recent] = await Promise.all([
    getPortfolio(),
    countPendingExpenses(),
    getCategoryBreakdown(),
    getCashflowSeries({ months: 6 }),
    canApprove ? listPendingExpenses({ take: 5 }) : Promise.resolve([]),
    listExpenses({ take: 6 }),
  ]);
  const budgetUsed = totals.budgetUsedPct ? toDecimal(totals.budgetUsedPct).toNumber() : 0;
  const hasPlan = toDecimal(totals.plannedInternalCost).greaterThan(0);
  const hasCashflow = cashflow.some((r) => r.inflow !== 0 || r.outflow !== 0);
  const liveProfitNegative = toDecimal(totals.liveEstimatedProfit).isNegative();
  const topProjects = [...projects].sort((a, b) => toChartNumber(b.financials.contractValue) - toChartNumber(a.financials.contractValue)).slice(0, 3);
  const pickerProjects = projects.map((p) => ({ id: p.id, name: p.name, code: p.code }));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={todayLabel()}
        title={`${greeting()}, ${firstName(ctx)}`}
        description="Obyektlərinizin pulu, işi və riskləri — bir baxışda."
        actions={
          projects.length > 0 ? (
            <AiIntakeDialog projects={pickerProjects} aiReady={aiStatus().configured} canApprove={canApprove} triggerLabel="Qaimə / səs yüklə" triggerVariant="brand" triggerSize="lg" triggerClassName="shine" />
          ) : (
            <Link href="/projects" className={buttonVariants({ variant: "brand", size: "lg" })}>
              <Plus /> İlk obyekti yarat
            </Link>
          )
        }
      />

      <div className="stagger grid gap-4 xl:grid-cols-12">
        {/* Portfolio */}
        <section className="surface flex flex-col p-5 xl:col-span-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Portfelin müqavilə dəyəri</p>
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{projects.length} aktiv obyekt</span>
          </div>
          <p className="tabular mt-3 text-[2.5rem] leading-none font-semibold tracking-[-0.04em]">
            <CountUp value={totals.contractValue} durationMs={1400} />
          </p>
          <p className="mt-2.5 text-xs text-muted-foreground">
            Gözlənilən mənfəət <Money value={totals.liveEstimatedProfit} signed className="font-semibold" /> · marja <Pct value={totals.liveMarginPct} />
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Link href="/projects" className={buttonVariants({ size: "lg", className: "w-full" })}>
              <Building2 /> Obyektlər
            </Link>
            <Link href={canApprove ? "/approvals" : "/projects"} className={buttonVariants({ variant: "secondary", size: "lg", className: "w-full" })}>
              <ClipboardCheck /> Təsdiqlər
            </Link>
          </div>
          {topProjects.length > 0 ? (
            <div className="mt-5 rounded-2xl bg-muted/60 p-3">
              <p className="px-1 text-xs font-medium text-muted-foreground">Ən böyük obyektlər</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
                {topProjects.map((p) => (
                  <Link key={p.id} href={`/projects/${p.id}`} className="lift group min-w-0 rounded-xl bg-card p-3 shadow-card">
                    <p className="truncate text-xs text-muted-foreground">{p.code}</p>
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <p className="mt-1.5 text-sm">
                      <Money value={p.financials.contractValue} />
                    </p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <Bar value={p.progressPct} className="h-1.5" />
                      <span className="tabular text-[11px] text-muted-foreground">{p.progressPct}%</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        {/* KPI tiles */}
        <div className="stagger grid grid-cols-2 gap-4 xl:col-span-4">
          <StatTile
            tone="brand"
            label="Faktiki xərc"
            icon={<Wallet />}
            value={<CountUp value={totals.actualApprovedCost} />}
            sub={hasPlan && totals.budgetUsedPct ? <>planın {formatPct(totals.budgetUsedPct)}-i</> : "Smeta təyin edilməyib"}
          />
          <StatTile
            label="Gözlənilən mənfəət"
            icon={<TrendingUp />}
            danger={liveProfitNegative}
            value={<CountUp value={totals.liveEstimatedProfit} />}
            sub={
              <>
                marja <Pct value={totals.liveMarginPct} /> · plan <Pct value={totals.projectedMarginPct} />
              </>
            }
          />
          <StatTile
            label="Müştəri borcu"
            icon={<HandCoins />}
            value={<CountUp value={totals.clientReceivable} />}
            sub={
              <>
                ödənilib <Money value={totals.clientPaidTotal} />
              </>
            }
          />
          <StatTile
            tone={counts.anomalies > 0 ? "ink" : "default"}
            label="Təsdiq gözləyir"
            icon={<ReceiptText />}
            value={<CountUp value={counts.pending} format="int" durationMs={700} />}
            sub={
              counts.anomalies > 0 ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-70" />
                    <span className="relative size-2 rounded-full bg-primary" />
                  </span>
                  {counts.anomalies} şübhəli xərc
                </span>
              ) : (
                "Anomaliya yoxdur"
              )
            }
            footer={
              canApprove && counts.pending > 0 ? (
                <Link href="/approvals" className="inline-flex items-center gap-1 text-xs font-semibold underline-offset-4 hover:underline">
                  Yoxla <ArrowUpRight className="size-3.5" />
                </Link>
              ) : null
            }
          />
        </div>

        {/* Cashflow */}
        <Panel title="Pul axını" action={<span className="text-xs text-muted-foreground">son 6 ay</span>} className="xl:col-span-4">
          {hasCashflow ? (
            <CashflowChart data={cashflow} />
          ) : (
            <EmptyState title="Hələ pul axını yoxdur" description="Müştəri ödənişləri və təsdiqlənmiş xərclər burada aylar üzrə görünəcək." />
          )}
        </Panel>

        {/* Budget + categories */}
        <div className="grid gap-4 xl:col-span-4">
          <section className="surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[0.95rem] font-semibold tracking-[-0.01em]">Büdcə istifadəsi</h2>
              <span className={cn("tabular text-sm font-semibold", budgetUsed > 100 ? "text-danger" : budgetUsed >= 85 ? "text-amber-600" : "")}>{formatPct(totals.budgetUsedPct)}</span>
            </div>
            <div className="mt-4 h-3 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("hatch hatch-drift bar-grow h-full rounded-full transition-[width] duration-700", budgetUsed > 100 ? "bg-danger" : budgetUsed >= 85 ? "bg-warning" : "bg-primary")}
                style={{ width: `${Math.min(100, Math.max(0, budgetUsed))}%` }}
              />
            </div>
            <div className="mt-2.5 flex justify-between text-xs text-muted-foreground">
              <span>
                <Money value={totals.actualApprovedCost} className="font-medium text-foreground" /> xərclənib
              </span>
              <span>
                plan <Money value={totals.plannedInternalCost} />
              </span>
            </div>
          </section>
          <Panel title="Xərclər kateqoriya üzrə">
            {categories.length === 0 ? <EmptyState title="Hələ təsdiqlənmiş xərc yoxdur" /> : <CategoryDonut data={categories} />}
          </Panel>
        </div>

        {/* Recent activity */}
        <Panel
          title="Son əməliyyatlar"
          className="xl:col-span-8"
          bodyClassName="px-2 pb-2 sm:px-3"
          action={
            <Link href="/projects" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Hamısı
            </Link>
          }
        >
          <ExpenseTable expenses={recent.map((e) => toExpenseDTO(e, { finance: true }))} canApprove={canApprove} currentUserId={ctx.userId} showProject emptyTitle="Hələ xərc yoxdur" />
        </Panel>

        {/* Plan vs fact */}
        <Panel title="Plan və fakt — obyektlər üzrə" className={canApprove ? "xl:col-span-8" : "xl:col-span-12"}>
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

        {canApprove ? (
          <Panel
            title="Təsdiq növbəsi"
            className="xl:col-span-4"
            action={
              counts.pending > pending.length ? (
                <Link href="/approvals" className="text-xs font-semibold text-primary hover:underline">
                  Hamısı ({counts.pending})
                </Link>
              ) : null
            }
            bodyClassName="py-1"
          >
            <TriageList expenses={pending.map((e) => toExpenseDTO(e, { finance: true }))} canApprove currentUserId={ctx.userId} />
          </Panel>
        ) : null}

        {/* Project health */}
        <Panel title="Obyektlərin vəziyyəti" className="xl:col-span-12" bodyClassName="px-2 pb-2 sm:px-3">
          {projects.length === 0 ? (
            <EmptyState title="Aktiv obyekt yoxdur" />
          ) : (
            <ul className="stagger grid gap-1">
              {projects.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/projects/${p.id}`}
                    className="grid items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-muted/60 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto]"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{p.name.slice(0, 2).toLocaleUpperCase("az")}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {p.code} · {p.clientName}
                        </span>
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Bar value={p.progressPct} className="w-28" />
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
    </div>
  );
}

/** Foreman view: no money totals — only assigned sites, progress and own submissions. */
async function ForemanDashboard({ ctx }: { ctx: AuthContext }) {
  const [projects, recent] = await Promise.all([listProjects({ status: "ACTIVE" }), listExpenses({ take: 10 })]);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={todayLabel()} title={`${greeting()}, ${firstName(ctx)}`} description="Sizə təyin edilmiş obyektlər" />
      {projects.length > 0 ? (
        <AiIntakeDialog
          projects={projects.map((p) => ({ id: p.id, name: p.name, code: p.code }))}
          aiReady={aiStatus().configured}
          canApprove={false}
          triggerLabel="Qaimə şəkli / səs göndər"
          triggerVariant="brand"
          triggerSize="lg"
          triggerClassName="shine h-14 w-full text-base sm:w-auto"
        />
      ) : null}
      {projects.length === 0 ? (
        <Panel>
          <EmptyState title="Sizə təyin edilmiş aktiv obyekt yoxdur" description="Rəhbərinizdən obyektə təyin olunmağı xahiş edin." />
        </Panel>
      ) : (
        <div className="stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p, i) => {
            const progress = projectProgressPct(p.stages);
            const highlight = i === 0;
            return (
              <section key={p.id} className={cn("flex flex-col rounded-3xl p-5", highlight ? "hatch hatch-drift bg-primary text-primary-foreground shadow-[0_18px_40px_-18px_var(--primary)]" : "surface lift")}>
                <p className={cn("text-xs", highlight ? "opacity-80" : "text-muted-foreground")}>{p.code}</p>
                <h2 className="mt-0.5 text-lg font-semibold tracking-tight">{p.name}</h2>
                <p className={cn("truncate text-sm", highlight ? "opacity-80" : "text-muted-foreground")}>{p.address}</p>
                <div className="mt-5 flex items-end justify-between">
                  <span className="tabular text-3xl font-semibold tracking-tight">{progress}%</span>
                  <span className={cn("text-xs", highlight ? "opacity-80" : "text-muted-foreground")}>irəliləyiş</span>
                </div>
                <div className={cn("mt-2 h-2 overflow-hidden rounded-full", highlight ? "bg-white/25" : "bg-muted")}>
                  <div className={cn("bar-grow h-full rounded-full", highlight ? "bg-white" : "bg-primary")} style={{ width: `${Math.min(100, progress)}%` }} />
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <Link href={`/projects/${p.id}`} className={buttonVariants({ variant: highlight ? "secondary" : "default", className: "w-full" })}>
                    Obyektə keç
                  </Link>
                  <Link href={`/projects/${p.id}?tab=expenses&new=1`} className={buttonVariants({ variant: "outline", className: cn("w-full", highlight && "border-white/40 bg-transparent text-white hover:bg-white/10") })}>
                    <Plus /> Xərc
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      )}
      <Panel title="Son göndərdiyim xərclər" bodyClassName="px-2 pb-2 sm:px-3">
        <ExpenseTable expenses={recent.map((e) => toExpenseDTO(e, { finance: false }))} canApprove={false} currentUserId={ctx.userId} showProject emptyTitle="Hələ xərc göndərilməyib" />
      </Panel>
    </div>
  );
}
