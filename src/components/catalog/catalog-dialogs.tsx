"use client";

import type { CostCategory } from "@prisma/client";
import { Pencil, Plus, Trash2 } from "lucide-react";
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

function CatalogFields({ errors, item, stageNames }: { errors?: Record<string, string[]>; item?: CatalogItemValues; stageNames: readonly string[] }) {
  const unit = item?.unit ?? "ədəd";
  return (
    <>
      {item ? <input type="hidden" name="id" value={item.id} /> : null}
      <FormField name="name" label="Adı" placeholder="Norm Sement 400 (50 kq)" defaultValue={item?.name} errors={errors?.name} required />
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField name="category" label="Kateqoriya" defaultValue={item?.category ?? "MATERIAL"} errors={errors?.category}>
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
        <SelectField name="unit" label="Ölçü vahidi" defaultValue={unit} errors={errors?.unit}>
          {[...new Set([unit, ...UNIT_OPTIONS])].map((u) => (
            <option key={u}>{u}</option>
          ))}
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
        <legend className="text-sm font-medium">1 m² üçün miqdar (avtomatik smeta)</legend>
        <p className="text-xs text-muted-foreground">Boş saxlanılan paketdə bu element avtomatik smetaya düşmür.</p>
        <div className="grid grid-cols-3 gap-3">
          <FormField name="qtyPerSqmEconomy" label="Ekonom" inputMode="decimal" defaultValue={item?.qtyPerSqmEconomy} errors={errors?.qtyPerSqmEconomy} />
          <FormField name="qtyPerSqmStandard" label="Standart" inputMode="decimal" defaultValue={item?.qtyPerSqmStandard} errors={errors?.qtyPerSqmStandard} />
          <FormField name="qtyPerSqmPremium" label="Premium" inputMode="decimal" defaultValue={item?.qtyPerSqmPremium} errors={errors?.qtyPerSqmPremium} />
        </div>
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
