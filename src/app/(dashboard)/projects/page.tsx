import type { ProjectStatus } from "@prisma/client";
import { Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { HealthPill, ProjectStatusPill } from "@/components/projects/project-badges";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import { Bar, DataTable, EmptyState, Money, PageHeader, Panel, Pct } from "@/components/shared/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUserOrRedirect } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { listAssignableForemen } from "@/lib/dal/organization";
import { listProjects, suggestProjectCode } from "@/lib/dal/projects";
import { projectProgressPct } from "@/lib/engines/finance-engine";
import { PACKAGE_LABELS, formatDateAz } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getPortfolio } from "@/lib/services/metrics";

export const metadata: Metadata = { title: "Obyektlər" };

const FILTERS: { key: string; label: string; status: ProjectStatus[] }[] = [
  { key: "active", label: "Aktiv", status: ["ACTIVE"] },
  { key: "open", label: "Açıq", status: ["DRAFT", "ACTIVE", "PAUSED"] },
  { key: "completed", label: "Tamamlanmış", status: ["COMPLETED"] },
  { key: "all", label: "Hamısı", status: ["DRAFT", "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"] },
];

type SearchParams = Promise<{ status?: string; q?: string }>;

export default async function ProjectsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireUserOrRedirect();
  const params = await searchParams;
  const filter = FILTERS.find((f) => f.key === params.status) ?? FILTERS[1]!;
  const search = params.q?.trim() || undefined;
  const canManage = can(ctx.role, "project:manage");
  const finance = can(ctx.role, "finance:view");

  const [foremen, suggestedCode] = canManage ? await Promise.all([listAssignableForemen(), suggestProjectCode()]) : [[], ""];

  const hrefFor = (key: string) => {
    const qs = new URLSearchParams({ status: key, ...(search ? { q: search } : {}) });
    return `/projects?${qs.toString()}`;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Obyektlər"
        description="Hər obyektin smetası, xərcləri və mənfəəti bir yerdə."
        actions={
          canManage ? (
            <ProjectFormDialog
              foremen={foremen}
              suggestedCode={suggestedCode}
              trigger={
                <Button size="lg">
                  <Plus /> Yeni obyekt
                </Button>
              }
            />
          ) : null
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-card p-1 shadow-card" aria-label="Status filtri">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={hrefFor(f.key)}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                f.key === filter.key ? "bg-ink text-ink-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        <form className="relative w-full sm:w-72" action="/projects">
          <input type="hidden" name="status" value={filter.key} />
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={search} placeholder="Ad, kod, müştəri və ya ünvan" className="h-10 rounded-full pl-10 shadow-card" aria-label="Axtar" />
        </form>
      </div>

      {finance ? <FinanceTable status={filter.status} search={search} /> : <BasicList status={filter.status} search={search} />}
    </div>
  );
}

async function FinanceTable({ status, search }: { status: ProjectStatus[]; search?: string }) {
  const { projects } = await getPortfolio({ status, search });
  if (projects.length === 0) {
    return (
      <Panel>
        <EmptyState title="Obyekt tapılmadı" description="Filtri dəyişin və ya yeni obyekt yaradın." />
      </Panel>
    );
  }
  return (
    <Panel bodyClassName="p-0">
      <DataTable>
        <thead>
          <tr>
            <th>Obyekt</th>
            <th>Status</th>
            <th>İrəliləyiş</th>
            <th className="text-right">Müqavilə</th>
            <th className="text-right">Faktiki xərc</th>
            <th className="text-right">Büdcə</th>
            <th className="text-right">Canlı mənfəət</th>
            <th>Vəziyyət</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id} className="relative transition-colors hover:bg-muted/50">
              <td className="max-w-72">
                <Link href={`/projects/${p.id}`} className="block truncate font-medium after:absolute after:inset-0">
                  {p.name}
                </Link>
                <span className="block truncate text-xs text-muted-foreground">
                  {p.code} · {p.clientName}
                  {p.foremanName ? ` · ${p.foremanName}` : ""}
                </span>
              </td>
              <td>
                <ProjectStatusPill status={p.status} />
              </td>
              <td>
                <div className="flex items-center gap-2">
                  <Bar value={p.progressPct} className="w-20" />
                  <span className="tabular text-xs text-muted-foreground">{p.progressPct}%</span>
                </div>
              </td>
              <td className="text-right">
                <Money value={p.financials.contractValue} />
              </td>
              <td className="text-right">
                <Money value={p.financials.actualApprovedCost} />
              </td>
              <td className="text-right">
                <Pct value={p.financials.budgetUsedPct} className="text-muted-foreground" />
              </td>
              <td className="text-right">
                <Money value={p.financials.liveEstimatedProfit} signed className="font-medium" />
                <div className="text-xs text-muted-foreground">
                  marja <Pct value={p.financials.liveMarginPct} />
                </div>
              </td>
              <td>
                <HealthPill health={p.health} />
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </Panel>
  );
}

/** Foreman list: no money columns. */
async function BasicList({ status, search }: { status: ProjectStatus[]; search?: string }) {
  const projects = await listProjects({ status, search });
  if (projects.length === 0) {
    return (
      <Panel>
        <EmptyState title="Obyekt tapılmadı" description="Sizə təyin edilmiş obyektlər burada görünür." />
      </Panel>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {projects.map((p) => {
        const progress = projectProgressPct(p.stages);
        return (
          <Link key={p.id} href={`/projects/${p.id}`} className="surface flex flex-col p-5 transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs text-muted-foreground">{p.code}</span>
              <ProjectStatusPill status={p.status} />
            </div>
            <span className="mt-1 font-semibold">{p.name}</span>
            <span className="truncate text-sm text-muted-foreground">{p.address}</span>
            <span className="mt-1 text-xs text-muted-foreground">
              {PACKAGE_LABELS[p.packageType]} · təhvil {formatDateAz(p.targetEndDate)}
            </span>
            <span className="mt-4 flex items-center gap-2">
              <Bar value={progress} />
              <span className="tabular text-sm font-medium">{progress}%</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}
