"use client";

import type { WorkerLedgerType } from "@prisma/client";
import { Plus, Trash2 } from "lucide-react";
import { addLedgerEntryAction, createPaymentAction, deleteLedgerEntryAction, deletePaymentAction } from "@/actions/finance";
import { FormField, SelectField } from "@/components/forms/form-field";
import { ConfirmDialog, FormDialog } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { PAYMENT_METHOD_LABELS, toDateInput } from "@/lib/labels";

/** Action-oriented labels for the ledger modal (spec: Avans ver / Görülən iş yaz / Ödəniş bağla). */
const LEDGER_ACTIONS: { type: WorkerLedgerType; label: string; hint: string }[] = [
  { type: "ADVANCE", label: "Avans ver", hint: "Ustaya iş görülməmişdən əvvəl verilən pul" },
  { type: "WORK_COMPLETED", label: "Görülən iş yaz", hint: "Ustanın qazandığı məbləğ (borcumuz artır)" },
  { type: "PAYOUT", label: "Ödəniş bağla", hint: "Görülən iş üçün yekun ödəniş" },
  { type: "DEDUCTION", label: "Tutulma", hint: "Cərimə, zədələnmiş material və s." },
];

export function LedgerEntryDialog({
  projectId,
  workers,
  defaultWorkerId,
  defaultType = "ADVANCE",
  trigger,
}: {
  projectId: string;
  workers: { id: string; fullName: string; specialty: string }[];
  defaultWorkerId?: string;
  defaultType?: WorkerLedgerType;
  trigger?: React.ReactElement;
}) {
  return (
    <FormDialog
      trigger={
        trigger ?? (
          <Button>
            <Plus /> Əməliyyat yaz
          </Button>
        )
      }
      title="Usta kassası — əməliyyat"
      action={addLedgerEntryAction}
      submitLabel="Qeyd et"
    >
      {(errors) => (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <SelectField name="workerId" label="Usta" defaultValue={defaultWorkerId ?? ""} errors={errors?.workerId}>
            <option value="" disabled>
              — Usta seçin —
            </option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.fullName} · {w.specialty}
              </option>
            ))}
          </SelectField>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-1.5 text-sm font-medium">Əməliyyat</legend>
            {LEDGER_ACTIONS.map((a) => (
              <label
                key={a.type}
                className="flex cursor-pointer items-start gap-2 rounded-2xl border p-2.5 text-sm has-checked:border-primary has-checked:bg-primary/5"
              >
                <input type="radio" name="type" value={a.type} defaultChecked={a.type === defaultType} className="mt-0.5 accent-[var(--primary)]" />
                <span>
                  <span className="font-medium">{a.label}</span>
                  <span className="block text-xs text-muted-foreground">{a.hint}</span>
                </span>
              </label>
            ))}
            {errors?.type ? <p className="text-xs text-danger sm:col-span-2">{errors.type[0]}</p> : null}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="amount" label="Məbləğ (₼)" inputMode="decimal" errors={errors?.amount} required />
            <FormField name="entryDate" type="date" label="Tarix" defaultValue={toDateInput(new Date())} errors={errors?.entryDate} />
          </div>
          <FormField name="description" label="Təsvir" placeholder="Hörgü işi, 2-ci mərtəbə" errors={errors?.description} required />
        </>
      )}
    </FormDialog>
  );
}

export function PaymentDialog({ projectId, suggestedAmount }: { projectId: string; suggestedAmount?: string }) {
  return (
    <FormDialog
      trigger={
        <Button>
          <Plus /> Ödəniş qeyd et
        </Button>
      }
      title="Müştəri ödənişi"
      action={createPaymentAction}
      submitLabel="Qeyd et"
    >
      {(errors) => (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="amount" label="Məbləğ (₼)" inputMode="decimal" placeholder={suggestedAmount} errors={errors?.amount} required />
            <SelectField name="paymentMethod" label="Üsul" defaultValue="CASH" errors={errors?.paymentMethod}>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="paidAt" type="date" label="Tarix" defaultValue={toDateInput(new Date())} errors={errors?.paidAt} required />
            <FormField name="referenceNo" label="Qəbz / sənəd №" errors={errors?.referenceNo} />
          </div>
          <FormField name="note" label="Qeyd" placeholder="2-ci mərhələ ödənişi" errors={errors?.note} />
        </>
      )}
    </FormDialog>
  );
}

export function DeleteRowButton({ kind, id, label }: { kind: "ledger" | "payment"; id: string; label: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`${label} — sil`} className="text-muted-foreground hover:text-danger">
          <Trash2 />
        </Button>
      }
      title={kind === "ledger" ? "Əməliyyat silinsin?" : "Ödəniş silinsin?"}
      description={`${label} silinəcək və balanslar yenidən hesablanacaq. Silinmə audit jurnalında qeyd olunur.`}
      confirmLabel="Sil"
      destructive
      onConfirm={() => (kind === "ledger" ? deleteLedgerEntryAction(id) : deletePaymentAction(id))}
    />
  );
}
