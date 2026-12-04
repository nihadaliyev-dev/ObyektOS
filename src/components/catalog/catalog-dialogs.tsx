"use client";

import type { CostCategory } from "@prisma/client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { createCatalogItemAction, deleteCatalogItemAction, updateCatalogItemAction } from "@/actions/finance";
import { FormField, SelectField } from "@/components/forms/form-field";
import { ConfirmDialog, FormDialog } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, UNIT_OPTIONS } from "@/lib/labels";

export interface CatalogItemValues {
  id: string;
  name: string;
  category: CostCategory;
  unit: string;
  defaultCostPrice: string;
  defaultClientPrice: string;
  defaultStageName: string;
  qtyPerSqmEconomy: string;
  qtyPerSqmStandard: string;
  qtyPerSqmPremium: string;
}

/** Units that fit each category, shown first; the first one is the default for a new item. */
const SUGGESTED_UNITS: Record<CostCategory, readonly string[]> = {
  MATERIAL: ["ədəd", "kisə", "m²", "metr", "kq", "litr", "vedrə", "ton"],
  LABOR: ["m²", "metr", "ədəd", "gün", "komplekt"],
  LOGISTICS: ["reys", "ton", "gün"],
  SUBCONTRACTOR: ["komplekt", "m²", "gün"],
  OTHER: ["ədəd", "komplekt"],
};

const defaultUnit = (category: CostCategory) => SUGGESTED_UNITS[category][0] ?? "ədəd";

function CatalogFields({ errors, item, stageNames }: { errors?: Record<string, string[]>; item?: CatalogItemValues; stageNames: readonly string[] }) {
  const [category, setCategory] = useState<CostCategory>(item?.category ?? "MATERIAL");
  const [unit, setUnit] = useState(item?.unit ?? defaultUnit(item?.category ?? "MATERIAL"));
  // Until the user picks a unit themselves, follow the category's default (e.g. "ədəd" for materials),
  // so an area-based unit like m² is never left over by accident.
  const [unitTouched, setUnitTouched] = useState(Boolean(item));
  const suggested = SUGGESTED_UNITS[category];
  const others = [...new Set([unit, ...UNIT_OPTIONS])].filter((u) => !suggested.includes(u));
  return (
    <>
      {item ? <input type="hidden" name="id" value={item.id} /> : null}
      <FormField name="name" label="Adı" placeholder="Norm Sement 400 (50 kq)" defaultValue={item?.name} errors={errors?.name} required />
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          name="category"
          label="Kateqoriya"
          value={category}
          onChange={(e) => {
            const next = e.target.value as CostCategory;
            setCategory(next);
            if (!unitTouched) setUnit(defaultUnit(next));
          }}
          errors={errors?.category}
        >
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="unit"
          label="Ölçü vahidi"
          value={unit}
          onChange={(e) => {
            setUnit(e.target.value);
            setUnitTouched(true);
          }}
          errors={errors?.unit}
        >
          <optgroup label={`${CATEGORY_LABELS[category]} üçün`}>
            {suggested.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </optgroup>
          <optgroup label="Digər">
            {others.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </optgroup>
        </SelectField>
        <SelectField name="defaultStageName" label="Mərhələ" defaultValue={item?.defaultStageName ?? ""} errors={errors?.defaultStageName}>
          <option value="">— Yoxdur —</option>
          {[...new Set([...(item?.defaultStageName ? [item.defaultStageName] : []), ...stageNames])].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          name="defaultCostPrice"
          label="Maya qiyməti (₼)"
          hint="Daxili — müştəriyə göstərilmir"
          inputMode="decimal"
          defaultValue={item?.defaultCostPrice}
          errors={errors?.defaultCostPrice}
          required
        />
        <FormField name="defaultClientPrice" label="Müştəri qiyməti (₼)" inputMode="decimal" defaultValue={item?.defaultClientPrice} errors={errors?.defaultClientPrice} required />
      </div>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">Əmsal (E / S / P) — avtomatik smeta</legend>
        <div className="grid grid-cols-3 gap-3">
          <FormField name="qtyPerSqmEconomy" label="Ekonom" inputMode="decimal" defaultValue={item?.qtyPerSqmEconomy} errors={errors?.qtyPerSqmEconomy} />
          <FormField name="qtyPerSqmStandard" label="Standart" inputMode="decimal" defaultValue={item?.qtyPerSqmStandard} errors={errors?.qtyPerSqmStandard} />
          <FormField name="qtyPerSqmPremium" label="Premium" inputMode="decimal" defaultValue={item?.qtyPerSqmPremium} errors={errors?.qtyPerSqmPremium} />
        </div>
        <p className="text-xs text-muted-foreground">
          1 m² sahəyə düşən sərfiyyat əmsalı, {unit} ilə (məs: 0.35 / 0.45 / 0.60). Boş saxlanılan paketdə bu element avtomatik smetaya düşmür.
        </p>
      </fieldset>
    </>
  );
}

export function CatalogItemDialog({ item, stageNames }: { item?: CatalogItemValues; stageNames: readonly string[] }) {
  if (item) {
    return (
      <FormDialog
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label={`${item.name} — redaktə`} className="text-muted-foreground">
            <Pencil />
          </Button>
        }
        title="Kataloq elementini redaktə et"
        description="Dəyişiklik yalnız yeni smeta sətirlərinə təsir edir — mövcud smetalar öz qiymətlərini saxlayır."
        action={updateCatalogItemAction}
        className="sm:max-w-2xl"
      >
        {(errors) => <CatalogFields errors={errors} item={item} stageNames={stageNames} />}
      </FormDialog>
    );
  }
  return (
    <FormDialog
      trigger={
        <Button size="lg">
          <Plus /> Yeni element
        </Button>
      }
      title="Kataloqa element əlavə et"
      action={createCatalogItemAction}
      submitLabel="Əlavə et"
      className="sm:max-w-2xl"
    >
      {(errors) => <CatalogFields errors={errors} stageNames={stageNames} />}
    </FormDialog>
  );
}

export function DeleteCatalogItemButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`${name} — sil`} className="text-muted-foreground hover:text-danger">
          <Trash2 />
        </Button>
      }
      title="Kataloq elementi silinsin?"
      description={`“${name}” kataloqdan silinəcək. Mövcud smeta sətirləri öz qiymətləri ilə qalır.`}
      confirmLabel="Sil"
      destructive
      onConfirm={() => deleteCatalogItemAction(id)}
    />
  );
}
