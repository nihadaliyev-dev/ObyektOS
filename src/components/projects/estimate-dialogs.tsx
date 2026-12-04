"use client";

import type { CostCategory, PackageType } from "@prisma/client";
import { Trash2, Wand2 } from "lucide-react";
import { useState, type ReactElement } from "react";
import { createEstimateItemAction, deleteEstimateItemAction, generateEstimateAction, updateEstimateItemAction } from "@/actions/estimates";
import { FormField, SelectField } from "@/components/forms/form-field";
import { ConfirmDialog, FormDialog } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, PACKAGE_LABELS, UNIT_OPTIONS } from "@/lib/labels";
import { formatAzn, lineTotal, sub, toDecimal } from "@/lib/money";

export interface CatalogOption {
  id: string;
  name: string;
  category: CostCategory;
  unit: string;
  defaultCostPrice: string;
  defaultClientPrice: string;
  defaultStageName: string | null;
}

export interface StageOption {
  id: string;
  name: string;
}

export interface EstimateItemValues {
  id: string;
  stageId: string;
  catalogItemId: string;
  name: string;
  category: CostCategory;
  unit: string;
  plannedQty: string;
  unitCostPrice: string;
  unitClientPrice: string;
}

interface ItemDialogProps {
  trigger: ReactElement;
  projectId: string;
  stages: StageOption[];
  catalog: CatalogOption[];
  item?: EstimateItemValues;
}

type Errors = Record<string, string[]> | undefined;

/** Controlled fields so picking a catalog item pre-fills name, unit, prices and stage. */
function EstimateItemFields({ errors, stages, catalog, item }: Omit<ItemDialogProps, "trigger" | "projectId"> & { errors: Errors }) {
  const [v, setV] = useState({
    stageId: item?.stageId ?? "",
    catalogItemId: item?.catalogItemId ?? "",
    name: item?.name ?? "",
    category: item?.category ?? ("MATERIAL" as CostCategory),
    unit: item?.unit ?? "ədəd",
    plannedQty: item?.plannedQty ?? "",
    unitCostPrice: item?.unitCostPrice ?? "",
    unitClientPrice: item?.unitClientPrice ?? "",
  });
  const set = (patch: Partial<typeof v>) => setV((prev) => ({ ...prev, ...patch }));

  const pickCatalog = (id: string) => {
    const c = catalog.find((x) => x.id === id);
    if (!c) return set({ catalogItemId: "" });
    const stage = c.defaultStageName ? stages.find((s) => s.name === c.defaultStageName) : undefined;
    set({
      catalogItemId: c.id,
      name: c.name,
      category: c.category,
      unit: c.unit,
      unitCostPrice: c.defaultCostPrice,
      unitClientPrice: c.defaultClientPrice,
      ...(stage && !v.stageId ? { stageId: stage.id } : {}),
    });
  };

  // Live preview of the line — informational only; the server recomputes with Decimal.
  const preview = (() => {
    try {
      const cost = lineTotal(v.plannedQty || "0", v.unitCostPrice || "0");
      const client = lineTotal(v.plannedQty || "0", v.unitClientPrice || "0");
      return { cost, client, margin: sub(client, cost) };
    } catch {
      return null;
    }
  })();

  return (
    <>
      <SelectField
        name="catalogItemId"
        label="Kataloqdan seç (istəyə görə)"
        value={v.catalogItemId}
        onChange={(e) => pickCatalog(e.target.value)}
        errors={errors?.catalogItemId}
      >
        <option value="">— Əl ilə daxil et —</option>
        {catalog.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} · {c.unit}
          </option>
        ))}
      </SelectField>
      <FormField name="name" label="İş/Material adı" value={v.name} onChange={(e) => set({ name: e.target.value })} errors={errors?.name} required />
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField name="stageId" label="Mərhələ" value={v.stageId} onChange={(e) => set({ stageId: e.target.value })} errors={errors?.stageId}>
          <option value="">— Mərhələsiz —</option>
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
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
        <SelectField name="unit" label="Ölçü vahidi" value={v.unit} onChange={(e) => set({ unit: e.target.value })} errors={errors?.unit}>
          {[...new Set([v.unit, ...UNIT_OPTIONS])].map((u) => (
            <option key={u}>{u}</option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          name="plannedQty"
          label="Plan miqdar"
          inputMode="decimal"
          value={v.plannedQty}
          onChange={(e) => set({ plannedQty: e.target.value })}
          errors={errors?.plannedQty}
          required
        />
        <FormField
          name="unitCostPrice"
          label="Maya qiyməti (₼)"
          hint="Müştəriyə göstərilmir"
          inputMode="decimal"
          value={v.unitCostPrice}
          onChange={(e) => set({ unitCostPrice: e.target.value })}
          errors={errors?.unitCostPrice}
          required
        />
        <FormField
          name="unitClientPrice"
          label="Müştəri qiyməti (₼)"
          inputMode="decimal"
          value={v.unitClientPrice}
          onChange={(e) => set({ unitClientPrice: e.target.value })}
          errors={errors?.unitClientPrice}
          required
        />
      </div>
      {preview ? (
        <p className="tabular rounded-xl bg-muted px-3.5 py-2.5 text-xs text-muted-foreground">
          Cəmi maya {formatAzn(preview.cost)} · Cəmi müştəri {formatAzn(preview.client)} · Marja{" "}
          <span className={toDecimal(preview.margin).isNegative() ? "font-medium text-danger" : "font-medium text-foreground"}>
            {formatAzn(preview.margin)}
          </span>
        </p>
      ) : null}
    </>
  );
}

export function EstimateItemDialog({ trigger, projectId, stages, catalog, item }: ItemDialogProps) {
  if (item) {
    return (
      <FormDialog trigger={trigger} title="Smeta sətrini redaktə et" action={updateEstimateItemAction} className="sm:max-w-2xl">
        {(errors) => (
          <>
            <input type="hidden" name="id" value={item.id} />
            <EstimateItemFields errors={errors} stages={stages} catalog={catalog} item={item} />
          </>
        )}
      </FormDialog>
    );
  }
  return (
    <FormDialog trigger={trigger} title="Smetaya sətir əlavə et" action={createEstimateItemAction} submitLabel="Əlavə et" className="sm:max-w-2xl">
      {(errors) => (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <EstimateItemFields errors={errors} stages={stages} catalog={catalog} />
        </>
      )}
    </FormDialog>
  );
}

export function GenerateEstimateDialog({
  projectId,
  areaSqm,
  packageType,
  hasItems,
}: {
  projectId: string;
  areaSqm: string;
  packageType: PackageType;
  hasItems: boolean;
}) {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <Wand2 /> Avtomatik smeta
        </Button>
      }
      title="5 dəqiqəlik avtomatik smeta"
      description="Sahə və paketə görə kataloqdakı m² əmsallarından smeta sətirləri yaradılır. Sonra hər sətri redaktə edə bilərsiniz."
      action={generateEstimateAction}
      submitLabel="Smetanı yarat"
    >
      {(errors) => (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="areaSqm" label="Sahə (m²)" inputMode="decimal" defaultValue={areaSqm} errors={errors?.areaSqm} required />
            <SelectField name="packageType" label="Paket" defaultValue={packageType === "CUSTOM" ? "STANDARD" : packageType} errors={errors?.packageType}>
              {(["ECONOMY", "STANDARD", "PREMIUM"] as const).map((p) => (
                <option key={p} value={p}>
                  {PACKAGE_LABELS[p]}
                </option>
              ))}
            </SelectField>
          </div>
          {hasItems ? (
            <label className="flex items-start gap-2 rounded-2xl border p-3 text-sm">
              <input type="checkbox" name="replaceExisting" className="mt-0.5 size-4 accent-[var(--primary)]" />
              <span>
                <span className="font-medium">Mövcud smetanı əvəz et</span>
                <span className="block text-xs text-muted-foreground">
                  İşarələnməsə, yeni sətirlər mövcudların üzərinə əlavə olunur. Əvəz edildikdə xərclər qalır, lakin smeta bağlantısı silinir.
                </span>
              </span>
            </label>
          ) : null}
        </>
      )}
    </FormDialog>
  );
}

export function DeleteEstimateItemButton({ itemId, name }: { itemId: string; name: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`${name} — sil`} className="text-muted-foreground hover:text-danger">
          <Trash2 />
        </Button>
      }
      title="Smeta sətri silinsin?"
      description={`“${name}” smetadan silinəcək. Bu sətrə bağlı xərclər smetasız qalacaq.`}
      confirmLabel="Sil"
      destructive
      onConfirm={() => deleteEstimateItemAction(itemId)}
    />
  );
}
