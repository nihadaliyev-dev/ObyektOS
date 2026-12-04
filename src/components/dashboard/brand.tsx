import { cn } from "@/lib/utils";

/** ObyektOS mark: three rising blocks (a structure going up) on an ember disc. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8 shrink-0", className)}>
      <circle cx="16" cy="16" r="16" fill="var(--primary)" />
      <rect x="8" y="17" width="4.5" height="7" rx="1.4" fill="#fff" opacity="0.7" />
      <rect x="13.75" y="12.5" width="4.5" height="11.5" rx="1.4" fill="#fff" opacity="0.85" />
      <rect x="19.5" y="8" width="4.5" height="16" rx="1.4" fill="#fff" />
    </svg>
  );
}

export function BrandLockup({ className, subtitle }: { className?: string; subtitle?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <BrandMark />
      <span className="min-w-0 leading-tight">
        <span className="block text-[0.95rem] font-semibold tracking-[-0.02em]">ObyektOS</span>
        {subtitle ? <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span> : null}
      </span>
    </span>
  );
}
