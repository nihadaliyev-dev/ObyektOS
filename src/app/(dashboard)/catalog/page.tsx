import type { CostCategory } from "@prisma/client";
import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CatalogItemDialog, DeleteCatalogItemButton } from "@/components/catalog/catalog-dialogs";
import { DataTable, EmptyState, Money, PageHeader, Panel, Pct } from "@/components/shared/primitives";
import { Input } from "@/components/ui/input";
import { requirePermissionOrRedirect } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { listCatalogItems } from "@/lib/dal/catalog";
import { DEFAULT_STAGES } from "@/lib/dal/projects";
import { CATEGORY_LABELS } from "@/lib/labels";
import { percentOf, sub, toDecimal } from "@/lib/money";
import { decimalString } from "@/lib/services/dto";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Qiymət kataloqu" };

type SearchParams = Promise<{ category?: string; q?: string }>;

const CATEGORIES = Object.keys(CATEGORY_LABELS) as CostCategory[];

/** Multiplier for display: "0.3500" → "0.35"; null → "—". */
const mult = (v: { toString(): string } | null) => (v ? toDecimal(v).toString() : "—");
const multInput = (v: { toString(): string } | null) => (v ? toDecimal(v).toString() : "");

export default async function CatalogPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermissionOrRedirect("finance:view");
  const params = await searchParams;
  const category = CATEGORIES.find((c) => c === params.category);
  const search = params.q?.trim() || undefined;
  const canManage = can(ctx.role, "catalog:manage");
  const items = await listCatalogItems({ category, search });

  const href = (c?: CostCategory) => {
    const qs = new URLSearchParams({ ...(c ? { category: c } : {}), ...(search ? { q: search } : {}) });
    const s = qs.toString();
    return s ? `/catalog?${s}` : "/catalog";
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Qiymət kataloqu"
        description="Material və iş qiymətləri. Avtomatik smeta 1 m² əmsallarından istifadə edir."
        actions={canManage ? <CatalogItemDialog stageNames={DEFAULT_STAGES} /> : null}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-card p-1 shadow-card" aria-label="Kateqoriya">
          {[undefined, ...CATEGORIES].map((c) => (
            <Link
              key={c ?? "all"}
              href={href(c)}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                c === category ? "bg-ink text-ink-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {c ? CATEGORY_LABELS[c] : "Hamısı"}
            </Link>
          ))}
        </nav>
        <form className="relative w-full sm:w-72" action="/catalog">
          {category ? <input type="hidden" name="category" value={category} /> : null}
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={search} placeholder="Ada görə axtar" className="h-9 pl-8" aria-label="Axtar" />
        </form>
      </div>

      <Panel bodyClassName="p-0">
        {items.length === 0 ? (
          <EmptyState title="Element tapılmadı" description={canManage ? "Yeni element əlavə edin və ya filtri dəyişin." : undefined} />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th>Adı</th>
                <th>Kateqoriya</th>
                <th>Vahid</th>
                <th className="text-right">Maya</th>
                <th className="text-right">Müştəri</th>
                <th className="text-right">Marja</th>
                <th className="text-right" title="1 m² üçün miqdar: Ekonom / Standart / Premium">
                  Əmsal (E / S / P)
                </th>
                <th>Mərhələ</th>
                {canManage ? <th aria-label="Əməliyyatlar" /> : null}
              </tr>
            </thead>
            <tbody className="stagger">
              {items.map((i) => {
                const margin = sub(i.defaultClientPrice, i.defaultCostPrice);
                return (
                  <tr key={i.id}>
                    <td className="max-w-80 truncate font-medium">{i.name}</td>
                    <td className="text-muted-foreground">{CATEGORY_LABELS[i.category]}</td>
                    <td className="text-muted-foreground">{i.unit}</td>
                    <td className="text-right text-muted-foreground">
                      <Money value={i.defaultCostPrice.toString()} />
                    </td>
                    <td className="text-right">
                      <Money value={i.defaultClientPrice.toString()} />
                    </td>
                    <td className="text-right">
                      <Pct value={percentOf(margin, i.defaultClientPrice)?.toFixed(2)} className={margin.isNegative() ? "text-danger" : undefined} />
                    </td>
                    <td className="tabular text-right text-muted-foreground">
                      {mult(i.qtyPerSqmEconomy)} / {mult(i.qtyPerSqmStandard)} / {mult(i.qtyPerSqmPremium)}
                    </td>
                    <td className="text-muted-foreground">{i.defaultStageName ?? "—"}</td>
                    {canManage ? (
                      <td>
                        <div className="flex justify-end gap-0.5">
                          <CatalogItemDialog
                            stageNames={DEFAULT_STAGES}
                            item={{
                              id: i.id,
                              name: i.name,
                              category: i.category,
                              unit: i.unit,
                              defaultCostPrice: decimalString(i.defaultCostPrice),
                              defaultClientPrice: decimalString(i.defaultClientPrice),
                              defaultStageName: i.defaultStageName ?? "",
                              qtyPerSqmEconomy: multInput(i.qtyPerSqmEconomy),
                              qtyPerSqmStandard: multInput(i.qtyPerSqmStandard),
                              qtyPerSqmPremium: multInput(i.qtyPerSqmPremium),
                            }}
                          />
                          <DeleteCatalogItemButton id={i.id} name={i.name} />
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </Panel>
    </div>
  );
}
