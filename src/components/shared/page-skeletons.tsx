import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Instant placeholders shown by `loading.tsx` while a page's data streams in. */

function HeaderSkeleton({ action = true }: { action?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-2.5">
        <Skeleton className="h-3 w-28 rounded-full" />
        <Skeleton className="h-9 w-64 max-w-[70vw]" />
        <Skeleton className="h-4 w-80 max-w-[80vw] rounded-full" />
      </div>
      {action ? <Skeleton className="h-11 w-44 rounded-full" /> : null}
    </div>
  );
}

function CardSkeleton({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div className={cn("surface space-y-3 p-5", className)}>
      <Skeleton className="h-4 w-32 rounded-full" />
      <Skeleton className="h-8 w-40" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-3 rounded-full", i % 2 ? "w-3/5" : "w-4/5")} />
      ))}
    </div>
  );
}

function RowsSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("surface p-5", className)}>
      <Skeleton className="mb-4 h-4 w-40 rounded-full" />
      <div className="space-y-2.5">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/5 rounded-full" />
              <Skeleton className="h-3 w-1/4 rounded-full" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Yüklənir" className="space-y-5">
      <HeaderSkeleton />
      <div className="grid gap-4 xl:grid-cols-12">
        <CardSkeleton className="xl:col-span-4" lines={5} />
        <div className="grid grid-cols-2 gap-4 xl:col-span-4">
          <Skeleton className="h-40 rounded-3xl bg-primary/20" />
          <CardSkeleton lines={1} />
          <CardSkeleton lines={1} />
          <CardSkeleton lines={1} />
        </div>
        <div className="surface flex items-end gap-3 p-5 xl:col-span-4">
          {[40, 65, 50, 80, 55, 90, 70].map((h, i) => (
            <Skeleton key={i} className="flex-1 rounded-t-lg rounded-b-none" style={{ height: `${h * 2.4}px` }} />
          ))}
        </div>
        <CardSkeleton className="xl:col-span-4" lines={4} />
        <RowsSkeleton className="xl:col-span-8" rows={5} />
      </div>
    </div>
  );
}

export function ListPageSkeleton({ cards = false }: { cards?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Yüklənir" className="space-y-5">
      <HeaderSkeleton />
      <div className="flex gap-2">
        {[88, 72, 96, 80].map((w, i) => (
          <Skeleton key={i} className="h-9 rounded-full" style={{ width: w }} />
        ))}
      </div>
      {cards ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <CardSkeleton key={i} lines={3} />
          ))}
        </div>
      ) : (
        <RowsSkeleton rows={8} />
      )}
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Yüklənir" className="space-y-5">
      <Skeleton className="h-8 w-28 rounded-full" />
      <div className="surface space-y-4 p-6">
        <Skeleton className="h-4 w-40 rounded-full" />
        <Skeleton className="h-9 w-80 max-w-[80vw]" />
        <Skeleton className="h-3.5 w-96 max-w-[85vw] rounded-full" />
        <div className="grid grid-cols-2 gap-3 pt-2 lg:grid-cols-5">
          <Skeleton className="h-24 rounded-2xl bg-primary/20" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      </div>
      <Skeleton className="h-11 w-full max-w-xl rounded-full" />
      <RowsSkeleton rows={6} />
    </div>
  );
}
