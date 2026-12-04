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
  info: "bg-accent text-accent-foreground ring-primary/20",
};

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone], className)}>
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
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("bar-grow h-full rounded-full transition-[width] duration-700 ease-out", color)} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{eyebrow}</div> : null}
        <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.03em] sm:text-[2.125rem]">{title}</h1>
        {description ? <div className="mt-1.5 text-sm text-muted-foreground">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ title, action, children, className, bodyClassName }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("surface min-w-0", className)}>
      {title ? (
        <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-1">
          <h2 className="text-[0.95rem] font-semibold tracking-[-0.01em]">{title}</h2>
          {action}
        </header>
      ) : null}
      <div className={cn("p-5", title ? "pt-3" : "", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <span aria-hidden className="mb-1 grid size-12 place-items-center rounded-2xl bg-muted">
        <span className="size-3 rounded-full bg-primary/70 ring-4 ring-primary/15" />
      </span>
      <p className="text-sm font-semibold">{title}</p>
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
        "h-10 w-full rounded-xl border border-input bg-card px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/15 aria-invalid:border-destructive dark:bg-input/30",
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
      <table className="w-full min-w-max border-collapse text-sm [&_td]:border-b [&_td]:border-border/70 [&_td]:px-4 [&_td]:py-3 [&_th]:bg-muted/60 [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th:first-child]:rounded-l-xl [&_th:last-child]:rounded-r-xl [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted/40 [&_tr:last-child_td]:border-b-0">
        {children}
      </table>
    </div>
  );
}

type StatTone = "default" | "brand" | "ink";

/**
 * KPI tile. `brand` is the single highlighted tile per row (ember, hatched); `ink` is the dark
 * variant. Values are text-ink, never series colours.
 */
export function StatTile({
  label,
  value,
  sub,
  footer,
  icon,
  tone = "default",
  danger = false,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  footer?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
  danger?: boolean;
  className?: string;
}) {
  const toneClass =
    tone === "brand"
      ? "hatch hatch-drift bg-primary text-primary-foreground shadow-[0_18px_40px_-18px_var(--primary)]"
      : tone === "ink"
        ? "bg-ink text-ink-foreground"
        : "surface";
  const subtle = tone === "default" ? "text-muted-foreground" : "opacity-80";
  return (
    <section className={cn("relative flex min-w-0 flex-col rounded-3xl p-5", toneClass, className)}>
      <div className="flex items-start justify-between gap-3">
        <p className={cn("text-sm font-medium", subtle)}>{label}</p>
        {icon ? (
          <span
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-4",
              tone === "default" ? "bg-muted text-foreground" : "bg-white/15 text-current ring-1 ring-white/25",
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className={cn("tabular mt-4 text-[1.75rem] leading-none font-semibold tracking-[-0.03em]", danger && tone === "default" ? "text-danger" : "")}>{value}</p>
      {sub ? <div className={cn("mt-2.5 text-xs", subtle)}>{sub}</div> : null}
      {footer ? <div className="mt-auto pt-4">{footer}</div> : null}
    </section>
  );
}

/** Small up/down chip next to a KPI ("↑ 5% bu ay"). */
export function Delta({ value, inverse = false, onBrand = false }: { value: number | null; inverse?: boolean; onBrand?: boolean }) {
  if (value === null || !Number.isFinite(value)) return null;
  const good = inverse ? value <= 0 : value >= 0;
  const arrow = value >= 0 ? "↑" : "↓";
  return (
    <span
      className={cn(
        "tabular inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold",
        onBrand ? "bg-white/20 text-white" : good ? "bg-success/12 text-emerald-700 dark:text-emerald-300" : "bg-danger/10 text-red-700 dark:text-red-300",
      )}
    >
      {arrow} {Math.abs(value).toFixed(Math.abs(value) < 10 ? 1 : 0)}%
    </span>
  );
}
