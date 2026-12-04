"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Recharts is the heaviest client dependency; load it after the page shell so numbers and tables
 * appear first and the charts fade in behind a placeholder.
 */
const placeholder = (height: number) =>
  function ChartPlaceholder() {
    return (
      <div className="flex items-end gap-2 pt-8" style={{ height: height + 28 }} aria-busy="true">
        {[45, 70, 55, 85, 60, 95, 75, 50].map((h, i) => (
          <Skeleton key={i} className="flex-1 rounded-b-none rounded-t-lg" style={{ height: `${h}%` }} />
        ))}
      </div>
    );
  };

export const PlanFactChart = dynamic(() => import("./charts").then((m) => m.PlanFactChart), { ssr: false, loading: placeholder(260) });
export const CashflowChart = dynamic(() => import("./charts").then((m) => m.CashflowChart), { ssr: false, loading: placeholder(220) });
export const CategoryDonut = dynamic(() => import("./charts").then((m) => m.CategoryDonut), { ssr: false, loading: placeholder(240) });
