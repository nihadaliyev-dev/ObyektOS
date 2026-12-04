import Link from "next/link";
import { AiIntakeDialog } from "@/components/expenses/ai-intake-dialog";
import { ExpenseCreateDialog } from "@/components/expenses/expense-create-dialog";
import { ExpenseTable } from "@/components/expenses/expense-list";
import { Panel } from "@/components/shared/primitives";
import { aiStatus } from "@/lib/ai/config";
import { can } from "@/lib/auth/permissions";
import { listEstimateItemsForLinking } from "@/lib/dal/estimates";
import { listExpenses } from "@/lib/dal/expenses";
import { toEstimateOption, toExpenseDTO } from "@/lib/services/dto";
import { cn } from "@/lib/utils";
import type { TabProps } from "./types";

const STATUS_FILTERS = [
  { key: "all", label: "Hamısı" },
  { key: "pending", label: "Gözləyir" },
  { key: "approved", label: "Təsdiqlənib" },
  { key: "rejected", label: "Rədd edilib" },
] as const;
const STATUS_VALUE = { pending: "PENDING_APPROVAL", approved: "APPROVED", rejected: "REJECTED" } as const;

const SOURCE_FILTERS = [
  { key: "all", label: "Bütün mənbələr" },
  { key: "telegram", label: "Telegram" },
  { key: "web", label: "Web" },
] as const;

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function ExpensesTab({ ctx, project, searchParams }: TabProps & { searchParams: SP }) {
  const status = STATUS_FILTERS.find((f) => f.key === one(searchParams.status))?.key ?? "all";
  const source = SOURCE_FILTERS.find((f) => f.key === one(searchParams.source))?.key ?? "all";
  const anomalies = one(searchParams.anomalies) === "1";
  const canCreate = can(ctx.role, "expense:create");
  const audience = { finance: can(ctx.role, "finance:view") };

  const [expenses, options] = await Promise.all([
    listExpenses({
      projectId: project.id,
      status: status === "all" ? undefined : STATUS_VALUE[status],
      source: source === "telegram" ? "TELEGRAM" : source === "web" ? "WEB" : undefined,
      anomaliesOnly: anomalies || undefined,
      take: 500,
    }),
    canCreate ? listEstimateItemsForLinking(project.id) : Promise.resolve([]),
  ]);

  const href = (patch: Partial<{ status: string; source: string; anomalies: boolean }>) => {
    const next = { status, source, anomalies, ...patch };
    const qs = new URLSearchParams({ tab: "expenses" });
    if (next.status !== "all") qs.set("status", next.status);
    if (next.source !== "all") qs.set("source", next.source);
    if (next.anomalies) qs.set("anomalies", "1");
    return `/projects/${project.id}?${qs.toString()}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented items={STATUS_FILTERS.map((f) => ({ label: f.label, href: href({ status: f.key }), active: f.key === status }))} label="Status" />
          <Segmented items={SOURCE_FILTERS.map((f) => ({ label: f.label, href: href({ source: f.key }), active: f.key === source }))} label="Mənbə" />
          <Link
            href={href({ anomalies: !anomalies })}
            aria-pressed={anomalies}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
              anomalies ? "border-danger/40 bg-danger/10 text-red-700 dark:text-red-300" : "text-muted-foreground hover:text-foreground",
            )}
          >
            Yalnız anomaliyalar
          </Link>
        </div>
        {canCreate ? (
          <div className="flex flex-wrap gap-2">
            <AiIntakeDialog
              projects={[{ id: project.id, name: project.name, code: project.code }]}
              projectId={project.id}
              aiReady={aiStatus().configured}
              canApprove={can(ctx.role, "expense:approve")}
            />
            <ExpenseCreateDialog projectId={project.id} options={options.map((o) => toEstimateOption(o, audience))} defaultOpen={one(searchParams.new) === "1"} />
          </div>
        ) : null}
      </div>
      <Panel bodyClassName="p-0">
        <ExpenseTable expenses={expenses.map((e) => toExpenseDTO(e, audience))} canApprove={can(ctx.role, "expense:approve")} currentUserId={ctx.userId} />
      </Panel>
    </div>
  );
}

function Segmented({ items, label }: { items: { label: string; href: string; active: boolean }[]; label: string }) {
  return (
    <nav className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-card p-1 shadow-card" aria-label={label}>
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "true" : undefined}
          className={cn(
            "rounded-full px-3.5 py-1 text-sm font-medium whitespace-nowrap transition-colors",
            i.active ? "bg-ink text-ink-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
