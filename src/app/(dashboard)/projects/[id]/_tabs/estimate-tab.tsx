import { FileSpreadsheet, FileText, Pencil, Plus } from "lucide-react";
import { DeleteEstimateItemButton, EstimateItemDialog, GenerateEstimateDialog, type CatalogOption } from "@/components/projects/estimate-dialogs";
import { DataTable, EmptyState, Money, Panel, Pct } from "@/components/shared/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { getApprovedSpendByEstimateItem } from "@/lib/dal/analytics";
import { listCatalogItems } from "@/lib/dal/catalog";
import { listEstimateItems } from "@/lib/dal/estimates";
import { CATEGORY_LABELS } from "@/lib/labels";
import { add, formatQty, lineTotal, percentOf, sub, toDecimal, toMoneyString, type Decimal } from "@/lib/money";
import { decimalString } from "@/lib/services/dto";
import { cn } from "@/lib/utils";
import type { TabProps } from "./types";

interface Totals {
  cost: Decimal;
  client: Decimal;
  fact: Decimal;
}

const zero = (): Totals => ({ cost: toDecimal(0), client: toDecimal(0), fact: toDecimal(0) });

export async function EstimateTab({ ctx, project }: TabProps) {
  const canManage = can(ctx.role, "estimate:manage");
  const [items, spend, catalogRows] = await Promise.all([
    listEstimateItems(project.id),
    getApprovedSpendByEstimateItem(project.id),
    canManage ? listCatalogItems() : Promise.resolve([]),
  ]);

  const stages = project.stages.map((s) => ({ id: s.id, name: s.name }));
  const catalog: CatalogOption[] = catalogRows.map((c) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    unit: c.unit,
    defaultCostPrice: decimalString(c.defaultCostPrice),
    defaultClientPrice: decimalString(c.defaultClientPrice),
    defaultStageName: c.defaultStageName,
  }));

  const rows = items.map((i) => {
    const cost = lineTotal(i.plannedQty, i.unitCostPrice);
    const client = lineTotal(i.plannedQty, i.unitClientPrice);
    const s = spend.get(i.id);
    const fact = toDecimal(s?.amount ?? 0);
    return { item: i, cost, client, margin: sub(client, cost), fact, factQty: toDecimal(s?.quantity ?? 0) };
  });

  // Group by stage in the project's stage order; lines without a stage go last.
  const groups = [...project.stages.map((s) => ({ key: s.id, name: s.name })), { key: "none", name: "Mərhələsiz" }]
    .map((g) => ({ ...g, rows: rows.filter((r) => (r.item.stageId ?? "none") === g.key) }))
    .filter((g) => g.rows.length > 0);

  const sumOf = (list: typeof rows): Totals =>
    list.reduce((t, r) => ({ cost: add(t.cost, r.cost), client: add(t.client, r.client), fact: add(t.fact, r.fact) }), zero());
  const grand = sumOf(rows);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-6 text-sm">
          <Summary label="Cəmi müştəri" value={<Money value={toMoneyString(grand.client)} />} />
          <Summary label="Cəmi maya" value={<Money value={toMoneyString(grand.cost)} />} />
          <Summary
            label="Plan marja"
            value={
              <>
                <Money value={toMoneyString(sub(grand.client, grand.cost))} />{" "}
                <Pct value={percentOf(sub(grand.client, grand.cost), grand.client)?.toFixed(2)} className="text-xs text-muted-foreground" />
              </>
            }
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {items.length > 0 ? (
            <>
              <a href={`/projects/${project.id}/estimate/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })}>
                <FileText /> PDF təklif
              </a>
              <a href={`/api/exports/project/${project.id}/excel`} download className={buttonVariants({ variant: "outline" })}>
                <FileSpreadsheet /> Excel
              </a>
            </>
          ) : null}
          {canManage ? (
            <>
              <GenerateEstimateDialog projectId={project.id} areaSqm={project.areaSqm.toString()} packageType={project.packageType} hasItems={items.length > 0} />
              <EstimateItemDialog
                projectId={project.id}
                stages={stages}
                catalog={catalog}
                trigger={
                  <Button>
                    <Plus /> Sətir əlavə et
                  </Button>
                }
              />
            </>
          ) : null}
        </div>
      </div>

      {rows.length === 0 ? (
        <Panel>
          <EmptyState
            title="Smeta boşdur"
            description={canManage ? "“Avtomatik smeta” ilə sahəyə görə bir kliklə yaradın və ya sətirləri əl ilə əlavə edin." : "Smeta hələ hazırlanmayıb."}
          />
        </Panel>
      ) : (
        <Panel bodyClassName="p-0">
          <DataTable>
            <thead>
              <tr>
                <th>İş/Material adı</th>
                <th>Kateqoriya</th>
                <th className="text-right">Plan miqdar</th>
                <th className="text-right">Maya qiyməti</th>
                <th className="text-right">Müştəri qiyməti</th>
                <th className="text-right">Cəmi maya</th>
                <th className="text-right">Cəmi müştəri</th>
                <th className="text-right">Marja</th>
                <th className="text-right">Faktiki xərc</th>
                {canManage ? <th aria-label="Əməliyyatlar" /> : null}
              </tr>
            </thead>
            {groups.map((g) => {
              const t = sumOf(g.rows);
              return (
                <tbody key={g.key}>
                  <tr className="bg-muted/30">
                    <td colSpan={5} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {g.name}
                    </td>
                    <td className="text-right text-xs font-semibold">
                      <Money value={toMoneyString(t.cost)} />
                    </td>
                    <td className="text-right text-xs font-semibold">
                      <Money value={toMoneyString(t.client)} />
                    </td>
                    <td className="text-right text-xs font-semibold">
                      <Money value={toMoneyString(sub(t.client, t.cost))} />
                    </td>
                    <td className="text-right text-xs font-semibold">
                      <Money value={toMoneyString(t.fact)} />
                    </td>
                    {canManage ? <td /> : null}
                  </tr>
                  {g.rows.map((r) => {
                    const used = percentOf(r.fact, r.cost);
                    const over = used !== null && used.greaterThan(100);
                    return (
                      <tr key={r.item.id}>
                        <td className="max-w-72">
                          <span className="block truncate font-medium">{r.item.name}</span>
                        </td>
                        <td className="text-muted-foreground">{CATEGORY_LABELS[r.item.category]}</td>
                        <td className="tabular text-right">
                          {formatQty(r.item.plannedQty)} <span className="text-muted-foreground">{r.item.unit}</span>
                        </td>
                        <td className="text-right text-muted-foreground">
                          <Money value={r.item.unitCostPrice.toString()} />
                        </td>
                        <td className="text-right">
                          <Money value={r.item.unitClientPrice.toString()} />
                        </td>
                        <td className="text-right text-muted-foreground">
                          <Money value={toMoneyString(r.cost)} />
                        </td>
                        <td className="text-right">
                          <Money value={toMoneyString(r.client)} />
                        </td>
                        <td className="text-right">
                          <Money value={toMoneyString(r.margin)} signed />
                          <div className="text-xs text-muted-foreground">
                            <Pct value={percentOf(r.margin, r.client)?.toFixed(2)} />
                          </div>
                        </td>
                        <td className="text-right">
                          <Money value={toMoneyString(r.fact)} className={cn(over && "font-medium text-danger")} />
                          <div className={cn("tabular text-xs", over ? "text-danger" : "text-muted-foreground")}>
                            {r.factQty.isZero() ? "—" : `${formatQty(r.factQty)} ${r.item.unit} · `}
                            {r.factQty.isZero() ? null : <Pct value={used?.toFixed(2)} />}
                          </div>
                        </td>
                        {canManage ? (
                          <td>
                            <div className="flex justify-end gap-0.5">
                              <EstimateItemDialog
                                projectId={project.id}
                                stages={stages}
                                catalog={catalog}
                                item={{
                                  id: r.item.id,
                                  stageId: r.item.stageId ?? "",
                                  catalogItemId: r.item.catalogItemId ?? "",
                                  name: r.item.name,
                                  category: r.item.category,
                                  unit: r.item.unit,
                                  plannedQty: toDecimal(r.item.plannedQty).toString(),
                                  unitCostPrice: decimalString(r.item.unitCostPrice),
                                  unitClientPrice: decimalString(r.item.unitClientPrice),
                                }}
                                trigger={
                                  <Button variant="ghost" size="icon-sm" aria-label={`${r.item.name} — redaktə`} className="text-muted-foreground">
                                    <Pencil />
                                  </Button>
                                }
                              />
                              <DeleteEstimateItemButton itemId={r.item.id} name={r.item.name} />
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </DataTable>
        </Panel>
      )}
    </div>
  );
}

function Summary({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}
