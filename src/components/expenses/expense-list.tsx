"use client";

import { Check, ChevronRight, ImageIcon, X } from "lucide-react";
import { useState } from "react";
import { approveExpenseAction } from "@/actions/expenses";
import { useAction } from "@/components/shared/form-dialog";
import { DataTable, EmptyState, Money } from "@/components/shared/primitives";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, formatDateAz, formatDateTimeAz } from "@/lib/labels";
import { formatNumber, formatQty } from "@/lib/money";
import type { ExpenseDTO } from "@/lib/services/dto";
import { cn } from "@/lib/utils";
import { AnomalyPills, ExpenseStatusPill, SourceLabel } from "./expense-badges";
import { ExpenseInspector } from "./expense-inspector";

interface Props {
  expenses: ExpenseDTO[];
  canApprove: boolean;
  currentUserId: string;
  showProject?: boolean;
  emptyTitle?: string;
}

/** Full expense table; clicking a row opens the Receipt Inspector. */
export function ExpenseTable({ expenses, canApprove, currentUserId, showProject = false, emptyTitle = "Xərc tapılmadı" }: Props) {
  // Track the id, not the object, so the drawer shows fresh data after server revalidation.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = expenses.find((e) => e.id === selectedId) ?? null;

  if (expenses.length === 0) return <EmptyState title={emptyTitle} description="Filtrləri dəyişin və ya yeni xərc əlavə edin." />;

  return (
    <>
      <DataTable>
        <thead>
          <tr>
            <th>Tarix</th>
            {showProject ? <th>Obyekt</th> : null}
            <th>Xərc</th>
            <th>Kateqoriya</th>
            <th className="text-right">Miqdar × qiymət</th>
            <th className="text-right">Məbləğ</th>
            <th>Mənbə</th>
            <th>Status</th>
            <th aria-label="Aç" />
          </tr>
        </thead>
        <tbody className="stagger">
          {expenses.map((e) => (
            <tr
              key={e.id}
              onClick={() => setSelectedId(e.id)}
              className={cn("cursor-pointer transition-colors hover:bg-muted/50", e.anomalySeverity === "CRITICAL" && e.status === "PENDING_APPROVAL" && "bg-danger/[0.03]")}
            >
              <td className="whitespace-nowrap text-muted-foreground">{formatDateAz(e.expenseDate)}</td>
              {showProject ? <td className="max-w-48 truncate">{e.projectName}</td> : null}
              <td className="max-w-80">
                <div className="flex items-center gap-1.5">
                  {e.receiptImageUrl ? <ImageIcon className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                  <span className="truncate font-medium">{e.itemName}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {e.vendorName ? <span className="truncate text-xs text-muted-foreground">{e.vendorName}</span> : null}
                  <AnomalyPills reasons={e.anomalyReasons} />
                </div>
              </td>
              <td className="text-muted-foreground">{CATEGORY_LABELS[e.category]}</td>
              <td className="tabular text-right text-muted-foreground">
                {formatQty(e.quantity)} {e.unit} × {formatNumber(e.unitPrice)}
              </td>
              <td className="text-right font-medium">
                <Money value={e.totalAmount} />
              </td>
              <td>
                <SourceLabel source={e.source} />
              </td>
              <td>
                <ExpenseStatusPill status={e.status} />
              </td>
              <td>
                <ChevronRight className="size-4 text-muted-foreground" />
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <ExpenseInspector
        expense={selected}
        canApprove={canApprove}
        canEdit={selected ? canApprove || selected.submittedById === currentUserId : false}
        onClose={() => setSelectedId(null)}
      />
    </>
  );
}

/** Compact queue with one-click approve (dashboard widget and approvals page). */
export function TriageList({ expenses, canApprove, currentUserId, emptyTitle = "Təsdiq gözləyən xərc yoxdur 🎉" }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = expenses.find((e) => e.id === selectedId) ?? null;
  const approve = useAction(approveExpenseAction);

  if (expenses.length === 0) return <EmptyState title={emptyTitle} />;

  return (
    <>
      <ul className="divide-y">
        {expenses.map((e) => (
          <li key={e.id} className="flex items-center gap-3 py-3">
            <button type="button" onClick={() => setSelectedId(e.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted">
                {e.receiptImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- thumbnails from storage
                  <img src={e.receiptImageUrl} alt="" className="size-full object-cover" />
                ) : (
                  <ImageIcon className="size-4 text-muted-foreground" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium">{e.itemName}</span>
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {e.projectName} · {formatDateTimeAz(e.expenseDate)}
                </span>
                <span className="mt-1 block">
                  <AnomalyPills reasons={e.anomalyReasons} max={2} />
                </span>
              </span>
              <Money value={e.totalAmount} className="text-sm font-semibold" />
            </button>
            {canApprove ? (
              <div className="flex shrink-0 gap-1">
                <Button size="icon" variant="outline" aria-label="Rədd et — səbəb yazmaq üçün aç" onClick={() => setSelectedId(e.id)} disabled={approve.pending}>
                  <X />
                </Button>
                <Button
                  size="icon"
                  className="bg-success text-white hover:bg-success/90"
                  aria-label="Təsdiqlə"
                  disabled={approve.pending}
                  onClick={() => (e.isAnomaly ? setSelectedId(e.id) : approve.run(e.id))}
                  title={e.isAnomaly ? "Anomaliya var — təsdiqdən əvvəl yoxlayın" : "Təsdiqlə"}
                >
                  <Check />
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <ExpenseInspector
        expense={selected}
        canApprove={canApprove}
        canEdit={selected ? canApprove || selected.submittedById === currentUserId : false}
        onClose={() => setSelectedId(null)}
      />
    </>
  );
}
