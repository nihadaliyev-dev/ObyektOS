import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { CategoryDonut } from "@/components/dashboard/charts";
import { StageProgressList } from "@/components/projects/stage-progress";
import { EmptyState, Money, Panel } from "@/components/shared/primitives";
import { can } from "@/lib/auth/permissions";
import { listExpenses } from "@/lib/dal/expenses";
import { listSiteLogs } from "@/lib/dal/site-logs";
import { formatDateAz } from "@/lib/labels";
import { getCategoryBreakdown } from "@/lib/services/dashboard";
import type { FinancialsDTO } from "@/lib/services/metrics";
import type { TabProps } from "./types";

export async function OverviewTab({ ctx, project, financials }: TabProps & { financials: FinancialsDTO | null }) {
  const finance = can(ctx.role, "finance:view");
  const [categories, logs, anomalies] = await Promise.all([
    finance ? getCategoryBreakdown({ projectId: project.id }) : Promise.resolve(null),
    listSiteLogs(project.id),
    listExpenses({ projectId: project.id, status: "PENDING_APPROVAL", anomaliesOnly: true, take: 100 }),
  ]);
  const critical = anomalies.filter((e) => e.anomalySeverity === "CRITICAL").length;
  const recentLogs = logs.slice(0, 3);

  return (
    <div className="space-y-4">
      {anomalies.length > 0 ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3">
          <p className="flex items-center gap-2 text-sm">
            <AlertTriangle className="size-4 text-danger" />
            <span>
              <span className="font-semibold">{anomalies.length} anomaliyalı xərc</span> təsdiq gözləyir{critical > 0 ? ` (${critical} kritik)` : ""}.
            </span>
          </p>
          <Link href={`/projects/${project.id}?tab=expenses&status=pending&anomalies=1`} className="text-sm font-medium text-danger hover:underline">
            Yoxla →
          </Link>
        </div>
      ) : null}

      {financials ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <SummaryCard label="Müqavilə" value={financials.contractValue} />
          <SummaryCard label="Plan maya" value={financials.plannedInternalCost} />
          <SummaryCard label="Faktiki xərc" value={financials.actualApprovedCost} />
          <SummaryCard label="Təsdiq gözləyən" value={financials.pendingCost} />
          <SummaryCard label="Canlı mənfəət" value={financials.liveEstimatedProfit} signed />
          <SummaryCard label="Pul axını" value={financials.projectCashflow} signed hint="Ödənişlər − xərclər" />
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Mərhələlər" className="xl:col-span-2" bodyClassName="py-1">
          <StageProgressList
            editable={can(ctx.role, "stage:update")}
            stages={project.stages.map((s) => ({ id: s.id, name: s.name, progressPct: s.progressPct, status: s.status }))}
          />
        </Panel>

        <div className="space-y-4">
          {categories ? (
            <Panel title="Xərc strukturu">
              {categories.length === 0 ? <EmptyState title="Hələ təsdiqlənmiş xərc yoxdur" /> : <CategoryDonut data={categories} />}
            </Panel>
          ) : null}

          <Panel
            title="Son hesabatlar"
            action={
              <Link href={`/projects/${project.id}?tab=reports`} className="text-xs font-medium text-primary hover:underline">
                Hamısı
              </Link>
            }
          >
            {recentLogs.length === 0 ? (
              <EmptyState title="Hələ hesabat yoxdur" />
            ) : (
              <ul className="space-y-3">
                {recentLogs.map((log) => (
                  <li key={log.id} className="text-sm">
                    <p className="text-xs text-muted-foreground">
                      {formatDateAz(log.logDate)} · {log.author.fullName}
                      {log.stage ? ` · ${log.stage.name}` : ""}
                    </p>
                    <p className="line-clamp-2">{log.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {project.notes ? (
            <Panel title="Qeydlər">
              <p className="text-sm whitespace-pre-line text-muted-foreground">{project.notes}</p>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, signed, hint }: { label: string; value: string; signed?: boolean; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5" title={hint}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-semibold">
        <Money value={value} signed={signed} />
      </p>
    </div>
  );
}
