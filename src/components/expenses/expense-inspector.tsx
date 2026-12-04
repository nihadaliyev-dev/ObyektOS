"use client";

import { Check, ExternalLink, FileAudio, ImageOff, Link2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  approveExpenseAction,
  getEstimateOptionsAction,
  linkExpenseToEstimateAction,
  rejectExpenseAction,
  updateExpenseAction,
} from "@/actions/expenses";
import { FormError, FormField } from "@/components/forms/form-field";
import { useAction } from "@/components/shared/form-dialog";
import { Money, NativeSelect, Pill } from "@/components/shared/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CATEGORY_LABELS, UNIT_OPTIONS, formatDateTimeAz, toDateInput } from "@/lib/labels";
import { formatNumber, formatQty, toDecimal } from "@/lib/money";
import type { EstimateOptionDTO, ExpenseDTO } from "@/lib/services/dto";
import { AnomalyPills, ExpenseStatusPill, SourceLabel } from "./expense-badges";

interface Props {
  expense: ExpenseDTO | null;
  canApprove: boolean;
  /** Current user may edit this pending expense (approver, or the submitter). */
  canEdit: boolean;
  onClose: () => void;
}

/**
 * Side-by-side Receipt Inspector: receipt photo / voice transcript on the left;
 * editable fields, anomaly breakdown and approve / reject / link controls on the right.
 */
export function ExpenseInspector({ expense, canApprove, canEdit, onClose }: Props) {
  return (
    <Sheet open={expense !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 data-[side=right]:sm:max-w-4xl">
        {expense ? <InspectorBody key={expense.id} expense={expense} canApprove={canApprove} canEdit={canEdit} onClose={onClose} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function InspectorBody({ expense, canApprove, canEdit, onClose }: Props & { expense: ExpenseDTO }) {
  const pending = expense.status === "PENDING_APPROVAL";
  const [options, setOptions] = useState<EstimateOptionDTO[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getEstimateOptionsAction(expense.projectId).then((r) => {
      if (!cancelled && r.ok) setOptions(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [expense.projectId]);

  return (
    <>
      <SheetHeader className="border-b p-4">
        <div className="flex flex-wrap items-center gap-2">
          <ExpenseStatusPill status={expense.status} />
          <SourceLabel source={expense.source} />
          {expense.aiConfidence ? (
            <Pill tone={toDecimal(expense.aiConfidence).lt("0.75") ? "warning" : "neutral"}>
              AI: {formatNumber(toDecimal(expense.aiConfidence).times(100), 0)}%
            </Pill>
          ) : null}
        </div>
        <SheetTitle className="text-lg">{expense.itemName}</SheetTitle>
        <SheetDescription>
          {expense.projectName} · {formatDateTimeAz(expense.expenseDate)} · {expense.submittedByName}
        </SheetDescription>
      </SheetHeader>

      <div className="grid flex-1 lg:grid-cols-2">
        <ReceiptPane expense={expense} />

        <div className="space-y-5 p-4">
          {expense.anomalyReasons.length > 0 ? (
            <section className={`rounded-2xl border p-3 ${expense.anomalySeverity === "CRITICAL" ? "border-danger/40 bg-danger/5" : "border-warning/40 bg-warning/5"}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">🚨 Anomaliya</p>
                <AnomalyPills reasons={expense.anomalyReasons} />
              </div>
              <ul className="space-y-1.5 text-sm">
                {expense.anomalyReasons.map((r) => (
                  <li key={r.code}>{r.messageAz}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="grid grid-cols-2 gap-3 text-sm">
            <Fact label="Məbləğ" value={<Money value={expense.totalAmount} className="text-base font-semibold" />} />
            <Fact label="Miqdar × qiymət" value={<span className="tabular">{formatQty(expense.quantity)} {expense.unit} × {formatNumber(expense.unitPrice)} ₼</span>} />
            <Fact label="Satıcı" value={expense.vendorName ?? "—"} />
            <Fact label="Kateqoriya" value={CATEGORY_LABELS[expense.category]} />
            {expense.estimateItem ? (
              <Fact
                label="Smeta sətri"
                value={
                  <span>
                    {expense.estimateItem.name}
                    {expense.estimateItem.plannedQty && expense.estimateItem.unitCostPrice ? (
                      <span className="block text-xs text-muted-foreground tabular">
                        Plan: {formatQty(expense.estimateItem.plannedQty)} {expense.estimateItem.unit} × {formatNumber(expense.estimateItem.unitCostPrice)} ₼
                      </span>
                    ) : null}
                  </span>
                }
              />
            ) : (
              <Fact label="Smeta sətri" value={<span className="text-warning">Bağlanmayıb</span>} />
            )}
            {expense.status !== "PENDING_APPROVAL" ? (
              <Fact label={expense.status === "APPROVED" ? "Təsdiqləyən" : "Rədd edən"} value={`${expense.approvedByName ?? "—"}${expense.approvedAt ? ` · ${formatDateTimeAz(expense.approvedAt)}` : ""}`} />
            ) : null}
            {expense.rejectionReason ? <Fact label="İmtina səbəbi" value={expense.rejectionReason} /> : null}
          </section>

          {canApprove ? <LinkControl expense={expense} options={options} /> : null}
          {pending && canEdit ? <EditForm expense={expense} /> : null}
          {pending && canApprove ? <DecisionControls expense={expense} onDone={onClose} /> : null}
        </div>
      </div>
    </>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-0.5">{value}</div>
    </div>
  );
}

function ReceiptPane({ expense }: { expense: ExpenseDTO }) {
  const [zoom, setZoom] = useState(1);
  return (
    <div className="flex flex-col gap-3 border-b bg-muted/30 p-4 lg:border-r lg:border-b-0">
      {expense.receiptImageUrl ? (
        <>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">Qaimə şəkli</p>
            <div className="flex gap-1">
              <Button size="icon-sm" variant="outline" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Kiçilt">
                <ZoomOut />
              </Button>
              <Button size="icon-sm" variant="outline" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Böyüt">
                <ZoomIn />
              </Button>
              <a href={expense.receiptImageUrl} target="_blank" rel="noreferrer" aria-label="Yeni pəncərədə aç" className={buttonVariants({ size: "icon-sm", variant: "outline" })}>
                <ExternalLink />
              </a>
            </div>
          </div>
          <div className="max-h-[60dvh] overflow-auto rounded-2xl border bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element -- receipts come from arbitrary storage hosts */}
            <img src={expense.receiptImageUrl} alt="Qaimə" className="origin-top-left transition-transform" style={{ width: `${zoom * 100}%`, maxWidth: "none" }} />
          </div>
        </>
      ) : (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          <ImageOff className="size-6" />
          Qaimə şəkli yoxdur
        </div>
      )}
      {expense.rawTranscript ? (
        <div className="rounded-2xl border bg-card p-3">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <FileAudio className="size-3.5" />{" "}
            {expense.source === "TELEGRAM_VOICE" ? "Səsli mesajın mətni" : expense.receiptImageUrl ? "Qaimənin AI xülasəsi" : "Səsli mesaj / mətn"}
          </p>
          <p className="text-sm leading-relaxed">{expense.rawTranscript}</p>
        </div>
      ) : null}
    </div>
  );
}

function LinkControl({ expense, options }: { expense: ExpenseDTO; options: EstimateOptionDTO[] | null }) {
  const [value, setValue] = useState(expense.estimateItem?.id ?? "");
  const { run, pending } = useAction(linkExpenseToEstimateAction);
  const changed = value !== (expense.estimateItem?.id ?? "");
  return (
    <section className="grid gap-1.5">
      <Label htmlFor="link-estimate">Smeta sətrinə bağla</Label>
      <div className="flex gap-2">
        <NativeSelect id="link-estimate" value={value} onChange={(e) => setValue(e.target.value)} disabled={!options || pending}>
          <option value="">— Smetadan kənar —</option>
          {(options ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.stageName ? `${o.stageName} · ` : ""}
              {o.name} ({o.unit})
            </option>
          ))}
        </NativeSelect>
        <Button variant="outline" size="lg" disabled={!changed || pending} onClick={() => run(expense.id, value || null)}>
          <Link2 /> Bağla
        </Button>
      </div>
    </section>
  );
}

function EditForm({ expense }: { expense: ExpenseDTO }) {
  const [state, formAction, pending] = useActionState(updateExpenseAction, null);
  const handled = useRef<typeof state>(null);
  useEffect(() => {
    if (state?.ok && handled.current !== state) {
      handled.current = state;
      toast.success(state.message ?? "Yeniləndi.");
    }
  }, [state]);
  const fe = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <details className="rounded-2xl border">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium">Rəqəmləri düzəlt</summary>
      <form action={formAction} className="grid gap-3 border-t p-3" noValidate>
        <input type="hidden" name="id" value={expense.id} />
        <FormError message={state && !state.ok && !fe ? state.error : null} />
        <FormField name="itemName" label="Adı" defaultValue={expense.itemName} errors={fe?.itemName} />
        <div className="grid grid-cols-3 gap-2">
          <FormField name="quantity" label="Miqdar" inputMode="decimal" defaultValue={formatQty(expense.quantity)} errors={fe?.quantity} />
          <div className="grid gap-1.5">
            <Label htmlFor={`unit-${expense.id}`}>Vahid</Label>
            <NativeSelect id={`unit-${expense.id}`} name="unit" defaultValue={expense.unit}>
              {[...new Set([expense.unit, ...UNIT_OPTIONS])].map((u) => (
                <option key={u}>{u}</option>
              ))}
            </NativeSelect>
          </div>
          <FormField name="unitPrice" label="Qiymət (₼)" inputMode="decimal" defaultValue={expense.unitPrice} errors={fe?.unitPrice} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`cat-${expense.id}`}>Kateqoriya</Label>
            <NativeSelect id={`cat-${expense.id}`} name="category" defaultValue={expense.category}>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </NativeSelect>
          </div>
          <FormField name="expenseDate" type="date" label="Tarix" defaultValue={toDateInput(expense.expenseDate)} errors={fe?.expenseDate} />
        </div>
        <FormField name="vendorName" label="Satıcı" defaultValue={expense.vendorName ?? ""} errors={fe?.vendorName} />
        <input type="hidden" name="estimateItemId" value={expense.estimateItem?.id ?? ""} />
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Yoxlanılır..." : "Yadda saxla və anomaliyaları yenidən yoxla"}
        </Button>
      </form>
    </details>
  );
}

function DecisionControls({ expense, onDone }: { expense: ExpenseDTO; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const approve = useAction(approveExpenseAction);
  const reject = useAction(rejectExpenseAction);
  const busy = approve.pending || reject.pending;

  return (
    <section className="sticky bottom-0 -mx-4 border-t bg-popover/95 px-4 py-3 backdrop-blur">
      {rejecting ? (
        <div className="grid gap-2">
          <Label htmlFor="reject-reason">İmtina səbəbi</Label>
          <textarea
            id="reject-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Məs. qiymət bazar qiymətindən bahadır, qaimə təkrardır…"
            className="min-h-16 rounded-2xl border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setRejecting(false)} disabled={busy}>
              Geri
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              disabled={busy || reason.trim().length === 0}
              onClick={async () => {
                const r = await reject.run(expense.id, reason);
                if (r.ok) onDone();
              }}
            >
              <X /> Rədd et
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button variant="outline" size="lg" className="flex-1" onClick={() => setRejecting(true)} disabled={busy}>
            <X /> Rədd et
          </Button>
          <Button
            size="lg"
            className="flex-1 bg-success text-white hover:bg-success/90"
            disabled={busy}
            onClick={async () => {
              const r = await approve.run(expense.id);
              if (r.ok) onDone();
            }}
          >
            <Check /> {expense.isAnomaly ? "Anomaliyaya baxmayaraq təsdiqlə" : "Təsdiqlə"}
          </Button>
        </div>
      )}
    </section>
  );
}
