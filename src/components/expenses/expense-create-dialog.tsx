"use client";

import type { CostCategory } from "@prisma/client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { createExpenseAction } from "@/actions/expenses";
import { FormField, SelectField } from "@/components/forms/form-field";
import { FormDialog } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, UNIT_OPTIONS, toDateInput } from "@/lib/labels";
import { formatAzn, lineTotal } from "@/lib/money";
import type { EstimateOptionDTO } from "@/lib/services/dto";

type Errors = Record<string, string[]> | undefined;

function ExpenseFields({ errors, options }: { errors: Errors; options: EstimateOptionDTO[] }) {
  const [v, setV] = useState({
    estimateItemId: "",
    itemName: "",
    category: "MATERIAL" as CostCategory,
    unit: "ədəd",
    quantity: "",
    unitPrice: "",
  });
  const set = (patch: Partial<typeof v>) => setV((prev) => ({ ...prev, ...patch }));

  const pick = (id: string) => {
    const o = options.find((x) => x.id === id);
    if (!o) return set({ estimateItemId: "" });
    // Pre-fill from the estimate; the planned cost price is a starting point the user corrects to the receipt.
    set({ estimateItemId: o.id, itemName: v.itemName || o.name, category: o.category, unit: o.unit, unitPrice: v.unitPrice || (o.unitCostPrice ?? "") });
  };

  const total = (() => {
    try {
      return v.quantity && v.unitPrice ? formatAzn(lineTotal(v.quantity, v.unitPrice)) : null;
    } catch {
      return null;
    }
  })();

  return (
    <>
      <SelectField name="estimateItemId" label="Smeta sətri" value={v.estimateItemId} onChange={(e) => pick(e.target.value)} errors={errors?.estimateItemId}>
        <option value="">— Smetada yoxdur (plandan kənar) —</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.stageName ? `${o.stageName} · ` : ""}
            {o.name} ({o.unit})
          </option>
        ))}
      </SelectField>
      <FormField
        name="itemName"
        label="Xərcin adı"
        placeholder="Norm Sement 400, 50 kq"
        value={v.itemName}
        onChange={(e) => set({ itemName: e.target.value })}
        errors={errors?.itemName}
        required
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          name="quantity"
          label="Miqdar"
          inputMode="decimal"
          value={v.quantity}
          onChange={(e) => set({ quantity: e.target.value })}
          errors={errors?.quantity}
          required
        />
        <SelectField name="unit" label="Vahid" value={v.unit} onChange={(e) => set({ unit: e.target.value })} errors={errors?.unit}>
          {[...new Set([v.unit, ...UNIT_OPTIONS])].map((u) => (
            <option key={u}>{u}</option>
          ))}
        </SelectField>
        <FormField
          name="unitPrice"
          label="Vahid qiyməti (₼)"
          inputMode="decimal"
          value={v.unitPrice}
          onChange={(e) => set({ unitPrice: e.target.value })}
          errors={errors?.unitPrice}
          required
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          name="category"
          label="Kateqoriya"
          value={v.category}
          onChange={(e) => set({ category: e.target.value as CostCategory })}
          errors={errors?.category}
        >
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </SelectField>
        <FormField name="vendorName" label="Satıcı" placeholder="Bakı Tikinti Bazarı" errors={errors?.vendorName} />
        <FormField name="expenseDate" type="date" label="Tarix" defaultValue={toDateInput(new Date())} errors={errors?.expenseDate} />
      </div>
      {total ? <p className="tabular rounded-xl bg-muted px-3.5 py-2.5 text-sm">Cəmi: {total}</p> : null}
    </>
  );
}

export function ExpenseCreateDialog({ projectId, options, defaultOpen }: { projectId: string; options: EstimateOptionDTO[]; defaultOpen?: boolean }) {
  return (
    <FormDialog
      trigger={
        <Button>
          <Plus /> Xərc əlavə et
        </Button>
      }
      title="Yeni xərc"
      description="Xərc təsdiq növbəsinə düşür və anomaliyalar avtomatik yoxlanılır."
      action={createExpenseAction}
      submitLabel="Təsdiqə göndər"
      className="sm:max-w-2xl"
      defaultOpen={defaultOpen}
    >
      {(errors) => (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <ExpenseFields errors={errors} options={options} />
        </>
      )}
    </FormDialog>
  );
}
