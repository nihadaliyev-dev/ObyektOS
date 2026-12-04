"use client";

/**
 * Dashboard charts (Recharts). Follows the dataviz method:
 *  - "Plan" marks carry a 135° hatch texture (secondary encoding: planned ≠ real money)
 *  - categorical colours from the validated palette tokens (--series-1..5), fixed order per entity
 *  - thin bars with 4px rounded data-ends and a 2px gap, recessive horizontal grid, one y-axis
 *  - a legend for ≥ 2 series, a hover tooltip on every mark, and a table view (light-mode contrast relief)
 */
import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAzn, formatNumber, toDecimal } from "@/lib/money";

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)"] as const;

/** Compact axis ticks: 74 000 → "74k". */
function compactAzn(value: number): string {
  if (Math.abs(value) >= 1000) return `${formatNumber(toDecimal(String(value)).dividedBy(1000), 0)}k`;
  return formatNumber(String(value), 0);
}

interface TooltipEntry {
  name?: string | number;
  value?: number | string;
  color?: string;
  payload?: { fill?: string };
}

/** Full manat axis ticks: 1000 → "1 000 ₼". */
function aznAxis(value: number): string {
  return `${formatNumber(String(value), 0)} ₼`;
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipEntry[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl bg-popover px-3.5 py-2.5 text-xs shadow-pop ring-1 ring-foreground/5">
      {label !== undefined ? <p className="mb-1 font-medium text-popover-foreground">{label}</p> : null}
      <ul className="space-y-0.5">
        {payload.map((p) => (
          <li key={String(p.name)} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} />
            <span className="text-muted-foreground">{p.name}</span>
            <span className="tabular ml-auto pl-4 font-medium text-popover-foreground">{formatAzn(String(p.value ?? 0))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Wraps a chart with a "show as table" toggle — the accessible alternative view. */
function ChartFrame({ chart, table, height = 260 }: { chart: ReactNode; table: ReactNode; height?: number }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button type="button" onClick={() => setAsTable((v) => !v)} className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          {asTable ? "Qrafik kimi göstər" : "Cədvəl kimi göstər"}
        </button>
      </div>
      {asTable ? table : <div style={{ height }}>{chart}</div>}
    </div>
  );
}

/** 135° hatch over a series colour, used for planned (not yet real) amounts. */
function HatchPattern({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(135)">
        <rect width="6" height="6" fill={color} />
        <rect width="2" height="6" fill="var(--card)" opacity="0.45" />
      </pattern>
    </defs>
  );
}

const axisProps = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: "var(--muted-foreground)" } } as const;

/* ---------- Plan vs Fact by project (clustered bars) ---------- */

export interface PlanFactRow {
  name: string;
  contract: number;
  plan: number;
  fact: number;
}

const PLAN_FACT_SERIES = [
  { key: "contract", label: "Müqavilə", color: SERIES[0] },
  { key: "plan", label: "Plan maya", color: SERIES[1] },
  { key: "fact", label: "Faktiki xərc", color: SERIES[2] },
] as const;

export function PlanFactChart({ data }: { data: PlanFactRow[] }) {
  return (
    <ChartFrame
      chart={
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <HatchPattern id="hatch-plan" color={SERIES[1]} />
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
            <XAxis dataKey="name" {...axisProps} interval={0} tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)} />
            <YAxis {...axisProps} width={44} tickFormatter={compactAzn} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
            {PLAN_FACT_SERIES.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.key === "plan" ? "url(#hatch-plan)" : s.color} radius={[4, 4, 0, 0]} maxBarSize={22} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      }
      table={
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 text-left font-medium">Obyekt</th>
              {PLAN_FACT_SERIES.map((s) => (
                <th key={s.key} className="py-1 text-right font-medium">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.name} className="border-t">
                <td className="py-1.5">{r.name}</td>
                <td className="tabular py-1.5 text-right">{formatAzn(String(r.contract))}</td>
                <td className="tabular py-1.5 text-right">{formatAzn(String(r.plan))}</td>
                <td className="tabular py-1.5 text-right">{formatAzn(String(r.fact))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}

/* ---------- Cost by category (donut) ---------- */

export interface CategorySlice {
  key: string;
  label: string;
  value: number;
}

/** Category colour follows the entity (fixed slot per category), never its rank. */
const CATEGORY_COLOR: Record<string, string> = {
  MATERIAL: SERIES[0],
  LABOR: SERIES[1],
  LOGISTICS: SERIES[2],
  SUBCONTRACTOR: SERIES[3],
  OTHER: SERIES[4],
};

export function CategoryDonut({ data }: { data: CategorySlice[] }) {
  const total = data.reduce((acc, d) => acc + d.value, 0);
  const share = (v: number) => (total > 0 ? `${formatNumber(String((v / total) * 100), 1)}%` : "—");
  return (
    <ChartFrame
      height={240}
      chart={
        <div className="grid h-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip content={<ChartTooltip />} />
              <Pie data={data} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="92%" paddingAngle={1.5} stroke="var(--card)" strokeWidth={2}>
                {data.map((d) => (
                  <Cell key={d.key} fill={CATEGORY_COLOR[d.key] ?? SERIES[4]} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <ul className="space-y-2 text-sm">
            {data.map((d) => (
              <li key={d.key} className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: CATEGORY_COLOR[d.key] ?? SERIES[4] }} />
                <span className="text-muted-foreground">{d.label}</span>
                <span className="tabular ml-auto pl-3 font-medium">{share(d.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      }
      table={
        <table className="w-full text-sm">
          <tbody>
            {data.map((d) => (
              <tr key={d.key} className="border-t first:border-t-0">
                <td className="py-1.5">{d.label}</td>
                <td className="tabular py-1.5 text-right">{formatAzn(String(d.value))}</td>
                <td className="tabular py-1.5 text-right text-muted-foreground">{share(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}

/* ---------- Monthly cashflow (inflow vs outflow) ---------- */

export interface CashflowRow {
  month: string;
  inflow: number;
  outflow: number;
}

export function CashflowChart({ data }: { data: CashflowRow[] }) {
  return (
    <ChartFrame
      height={220}
      chart={
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="30%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
            <XAxis dataKey="month" {...axisProps} />
            <YAxis {...axisProps} width={72} tickFormatter={aznAxis} allowDecimals={false} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
            <Bar dataKey="inflow" name="Daxilolma" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={18} />
            <Bar dataKey="outflow" name="Xərclər" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      }
      table={
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 text-left font-medium">Ay</th>
              <th className="py-1 text-right font-medium">Daxilolma</th>
              <th className="py-1 text-right font-medium">Xərc</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.month} className="border-t">
                <td className="py-1.5">{r.month}</td>
                <td className="tabular py-1.5 text-right">{formatAzn(String(r.inflow))}</td>
                <td className="tabular py-1.5 text-right">{formatAzn(String(r.outflow))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}
