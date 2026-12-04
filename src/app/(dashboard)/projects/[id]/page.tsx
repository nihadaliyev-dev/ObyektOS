import { ArrowLeft, FileText, Link2, MapPin, Pencil, Phone, Plus, User } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { HealthPill, ProjectStatusPill } from "@/components/projects/project-badges";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import { ProjectStatusMenu } from "@/components/projects/project-status-menu";
import { Bar, Money, Pct } from "@/components/shared/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireUserOrRedirect } from "@/lib/auth";
import { can, type Permission } from "@/lib/auth/permissions";
import { NotFoundError } from "@/lib/dal/errors";
import { listAssignableForemen } from "@/lib/dal/organization";
import { getProject } from "@/lib/dal/projects";
import { projectProgressPct, type ProjectHealth } from "@/lib/engines/finance-engine";
import { formatPct, percentOf } from "@/lib/money";
import { PACKAGE_LABELS, formatDateAz, toDateInput } from "@/lib/labels";
import { getProjectFinancials } from "@/lib/services/metrics";
import { cn } from "@/lib/utils";
import { EstimateTab } from "./_tabs/estimate-tab";
import { ExpensesTab } from "./_tabs/expenses-tab";
import { OverviewTab } from "./_tabs/overview-tab";
import { PaymentsTab } from "./_tabs/payments-tab";
import { ReportsTab } from "./_tabs/reports-tab";
import { WorkersTab } from "./_tabs/workers-tab";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const loadProject = cache(async (id: string) => {
  try {
    return await getProject(id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const project = await loadProject(id);
  return { title: project.name };
}

const TABS: { key: string; label: string; permission?: Permission }[] = [
  { key: "overview", label: "Ümumi" },
  { key: "estimate", label: "Smeta", permission: "finance:view" },
  { key: "expenses", label: "Xərclər" },
  { key: "workers", label: "Ustalar", permission: "finance:view" },
  { key: "payments", label: "Ödənişlər", permission: "finance:view" },
  { key: "reports", label: "Hesabat və portal" },
];

export default async function ProjectPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const ctx = await requireUserOrRedirect();
  const { id } = await params;
  const sp = await searchParams;
  const project = await loadProject(id);

  const tabs = TABS.filter((t) => !t.permission || can(ctx.role, t.permission));
  const requested = typeof sp.tab === "string" ? sp.tab : "overview";
  const tab = tabs.find((t) => t.key === requested)?.key ?? "overview";

  const finance = can(ctx.role, "finance:view");
  const canManage = can(ctx.role, "project:manage");
  const progressPct = projectProgressPct(project.stages);
  const [money, foremen] = await Promise.all([
    finance ? getProjectFinancials(project.id, progressPct) : Promise.resolve(null),
    canManage ? listAssignableForemen() : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-5">
      <Link href="/projects" className="inline-flex items-center gap-1.5 rounded-full bg-card py-1.5 pr-3.5 pl-2 text-sm text-muted-foreground shadow-card transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" /> Obyektlər
      </Link>

      <header className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">{project.code}</span>
              <ProjectStatusPill status={project.status} />
              {money ? <HealthPill health={money.health} /> : null}
            </div>
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] sm:text-[2rem]">{project.name}</h1>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" /> {project.address}
              </span>
              <span className="inline-flex items-center gap-1">
                <User className="size-3.5" /> {project.clientName}
              </span>
              <a href={`tel:${project.clientPhone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 hover:text-foreground">
                <Phone className="size-3.5" /> {project.clientPhone}
              </a>
            </div>
            <p className="text-xs text-muted-foreground">
              {project.areaSqm.toString()} m² · {PACKAGE_LABELS[project.packageType]} · prorab: {project.assignedForeman?.fullName ?? "təyin edilməyib"}
              {project.startDate || project.targetEndDate
                ? ` · ${formatDateAz(project.startDate)} → ${formatDateAz(project.targetEndDate)}`
                : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {can(ctx.role, "expense:create") ? (
              <Link href={`/projects/${project.id}?tab=expenses&new=1`} className={buttonVariants({ variant: "brand", className: "shine" })}>
                <Plus /> Xərc əlavə et
              </Link>
            ) : null}
            {finance ? (
              <a href={`/projects/${project.id}/estimate/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })}>
                <FileText /> PDF təklif
              </a>
            ) : null}
            {canManage ? (
              <Link href={`/projects/${project.id}?tab=reports`} className={buttonVariants({ variant: "outline" })}>
                <Link2 /> Müştəri portalı
              </Link>
            ) : null}
            {canManage ? (
              <>
                <ProjectFormDialog
                  foremen={foremen}
                  project={{
                    id: project.id,
                    name: project.name,
                    code: project.code,
                    address: project.address,
                    clientName: project.clientName,
                    clientPhone: project.clientPhone,
                    areaSqm: project.areaSqm.toString(),
                    packageType: project.packageType,
                    status: project.status,
                    startDate: toDateInput(project.startDate),
                    targetEndDate: toDateInput(project.targetEndDate),
                    assignedForemanId: project.assignedForemanId ?? "",
                    notes: project.notes ?? "",
                  }}
                  trigger={
                    <Button variant="outline">
                      <Pencil /> Redaktə
                    </Button>
                  }
                />
                <ProjectStatusMenu projectId={project.id} status={project.status} />
              </>
            ) : null}
          </div>
        </div>

        <div className={cn("stagger mt-6 grid gap-3", money ? "grid-cols-2 lg:grid-cols-5" : "grid-cols-1")}>
          <div className="hatch hatch-drift rounded-2xl bg-primary p-3.5 text-primary-foreground">
            <p className="text-xs opacity-85">İrəliləyiş</p>
            <p className="tabular mt-1 text-2xl leading-none font-semibold tracking-tight">{progressPct}%</p>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/25">
              <div className="bar-grow h-full rounded-full bg-white transition-[width] duration-700" style={{ width: `${Math.min(100, progressPct)}%` }} />
            </div>
          </div>
          {money ? (
            <>
              <Metric label="Müqavilə" value={<Money value={money.financials.contractValue} />} />
              <Metric
                label="Faktiki xərc"
                value={<Money value={money.financials.actualApprovedCost} />}
                sub={
                  <>
                    plan <Money value={money.financials.plannedInternalCost} />
                  </>
                }
              />
              <ProfitThermometer
                live={money.financials.liveEstimatedProfit}
                planned={money.financials.projectedGrossProfit}
                liveMargin={money.financials.liveMarginPct}
                health={money.health}
              />
              <Metric
                label="Müştəri borcu"
                value={<Money value={money.financials.clientReceivable} />}
                sub={
                  <>
                    ödənilib <Money value={money.financials.clientPaidTotal} />
                  </>
                }
              />
            </>
          ) : null}
        </div>
      </header>

      <nav className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:w-fit sm:rounded-full sm:bg-card sm:p-1 sm:shadow-card" aria-label="Obyekt bölmələri">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.key === "overview" ? `/projects/${project.id}` : `/projects/${project.id}?tab=${t.key}`}
            aria-current={t.key === tab ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              t.key === tab ? "bg-ink text-ink-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground sm:bg-transparent",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <div key={tab} className="page-enter">
        {tab === "overview" ? <OverviewTab ctx={ctx} project={project} financials={money?.financials ?? null} /> : null}
        {tab === "estimate" ? <EstimateTab ctx={ctx} project={project} /> : null}
        {tab === "expenses" ? <ExpensesTab ctx={ctx} project={project} searchParams={sp} /> : null}
        {tab === "workers" ? <WorkersTab ctx={ctx} project={project} /> : null}
        {tab === "payments" ? <PaymentsTab ctx={ctx} project={project} financials={money?.financials ?? null} /> : null}
        {tab === "reports" ? <ReportsTab ctx={ctx} project={project} /> : null}
      </div>
    </div>
  );
}

/**
 * Live profit thermometer: how much of the originally planned profit is still expected
 * after approved spending. 100% = on plan; it drains as overruns eat the margin.
 */
function ProfitThermometer({ live, planned, liveMargin, health }: { live: string; planned: string; liveMargin: string | null; health: ProjectHealth }) {
  const kept = percentOf(live, planned);
  const value = kept ? Math.max(0, kept.toNumber()) : 0;
  const tone = health === "LOSS" ? "danger" : health === "AT_RISK" ? "warning" : "success";
  return (
    <div className="min-w-0 rounded-2xl bg-muted/60 p-3.5">
      <p className="text-xs text-muted-foreground">Canlı mənfəət</p>
      <p className="mt-0.5 truncate text-base font-semibold">
        <Money value={live} signed /> <Pct value={liveMargin} className="text-xs font-normal text-muted-foreground" />
      </p>
      <Bar value={Math.min(value, 100)} tone={tone} className="mt-1.5" />
      <p className="mt-1 truncate text-xs text-muted-foreground">
        plan <Money value={planned} /> · {kept ? `${formatPct(kept, 0)} qorunur` : "—"}
      </p>
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl bg-muted/60 p-3.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tracking-tight">{value}</p>
      {sub ? <p className="truncate text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}
