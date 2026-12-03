import type { ComponentProps, ReactNode } from "react";
import { formatAzn, formatPct, toDecimal } from "@/lib/money";
import { cn } from "@/lib/utils";

/** AZN amount with tabular digits; optional sign colouring. */
export function Money({ value, className, signed = false }: { value: string | null | undefined; className?: string; signed?: boolean }) {
  const d = toDecimal(value ?? "0");
  const tone = signed ? (d.isNegative() ? "text-danger" : d.isZero() ? "" : "text-success") : "";
  return <span className={cn("tabular whitespace-nowrap", tone, className)}>{formatAzn(d)}</span>;
}

export function Pct({ value, className }: { value: string | null | undefined; className?: string }) {
  return <span className={cn("tabular", className)}>{formatPct(value ?? null)}</span>;
}

type Tone = "neutral" | "success" | "warning" | "danger" | "info";

const TONES: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground ring-border",
  success: "bg-success/10 text-emerald-700 ring-success/25 dark:text-emerald-300",
  warning: "bg-warning/10 text-amber-700 ring-warning/30 dark:text-amber-300",
  danger: "bg-danger/10 text-red-700 ring-danger/25 dark:text-red-300",
  info: "bg-primary/10 text-primary ring-primary/20",
};

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone], className)}>
      {children}
    </span>
  );
}

/** Horizontal bar 0–100+ ; turns amber/red when over `warnAt` / 100. */
export function Bar({ value, tone, className, warnAt }: { value: number; tone?: Tone; className?: string; warnAt?: number }) {
  const clamped = Math.max(0, Math.min(100, value));
  const auto: Tone = value > 100 ? "danger" : warnAt !== undefined && value >= warnAt ? "warning" : "info";
  const color = { neutral: "bg-muted-foreground", success: "bg-success", warning: "bg-warning", danger: "bg-danger", info: "bg-primary" }[tone ?? auto];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-[width]", color)} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <div className="mt-1 text-sm text-muted-foreground">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ title, action, children, className, bodyClassName }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      {title ? (
        <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </header>
      ) : null}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Styled native <select> — submits with FormData and works well on mobile. */
export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

/** Simple data table shell with sticky header and horizontal scroll on small screens. */
export function DataTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-max border-collapse text-sm [&_td]:border-b [&_td]:px-3 [&_td]:py-2.5 [&_th]:border-b [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_tr:last-child_td]:border-b-0">
        {children}
      </table>
    </div>
  );
}
