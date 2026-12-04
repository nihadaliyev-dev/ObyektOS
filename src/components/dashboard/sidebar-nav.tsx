"use client";

import {
  Bell,
  BookOpen,
  ClipboardCheck,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { Suspense, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { logoutAction } from "@/actions/auth";
import { BrandMark } from "@/components/dashboard/brand";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Permission } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the mobile tab bar. */
  short?: string;
  icon: "dashboard" | "approvals" | "projects" | "catalog" | "workers" | "settings";
  permission?: Permission;
  badge?: number;
  /** Shown in the user menu instead of the mobile tab bar. */
  secondary?: boolean;
}

const ICONS = {
  dashboard: LayoutDashboard,
  approvals: ClipboardCheck,
  projects: FolderKanban,
  catalog: BookOpen,
  workers: Users,
  settings: Settings,
} as const;

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** Spinner shown inside a link while its navigation is in flight. */
function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "size-3 rounded-full border-2 border-current border-t-transparent transition-opacity",
        pending ? "animate-spin opacity-70" : "hidden opacity-0",
        className,
      )}
    />
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase("az"))
    .join("");
}

/* ---------- Desktop: pill navigation in the top bar ---------- */

export function TopNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const activeHref = items.find((i) => isActive(pathname, i.href))?.href ?? null;

  // A single ink pill slides under the active item instead of each link painting its own.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const el = activeHref ? nav.querySelector<HTMLElement>(`[data-href="${activeHref}"]`) : null;
      setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [activeHref]);

  return (
    <nav ref={navRef} aria-label="Əsas menyu" className="relative hidden items-center gap-0.5 rounded-full bg-card p-1 shadow-card xl:flex">
      <span
        aria-hidden
        className={cn("absolute top-1 bottom-1 rounded-full bg-ink transition-[left,width,opacity] duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)]", pill ? "opacity-100" : "opacity-0")}
        style={pill ? { left: pill.left, width: pill.width } : undefined}
      />
      {items.map((item) => {
        const active = item.href === activeHref;
        return (
          <Link
            key={item.href}
            href={item.href}
            data-href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative z-10 flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-300",
              active ? "text-ink-foreground" : "text-muted-foreground hover:text-foreground",
              active && !pill && "bg-ink",
            )}
          >
            {item.label}
            <LinkPending />
            {item.badge ? (
              <span className="tabular grid h-4.5 min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

/* ---------- Mobile: bottom tab bar ---------- */

export function MobileTabBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const primary = items.filter((i) => !i.secondary).slice(0, 5);
  return (
    <nav
      aria-label="Əsas menyu"
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex items-stretch justify-around rounded-[1.75rem] bg-ink/95 p-1.5 text-ink-foreground shadow-pop backdrop-blur-md xl:hidden"
    >
      {primary.map((item) => {
        const Icon = ICONS[item.icon];
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-[1.25rem] px-1 py-2 text-[10.5px] font-medium transition-all duration-300 active:scale-95",
              active ? "bg-primary text-white shadow-[0_8px_20px_-8px_var(--primary)]" : "opacity-65 hover:opacity-100",
            )}
          >
            <span className="relative">
              <Icon className="size-5" />
              {item.badge ? (
                <span className="tabular absolute -top-1.5 -right-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-bold text-white ring-2 ring-ink">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
            </span>
            <span className="max-w-full truncate">{item.short ?? item.label}</span>
            <LinkPending className="absolute top-1.5 right-2 size-2.5" />
          </Link>
        );
      })}
    </nav>
  );
}

/* ---------- Top-right actions ---------- */

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "İşıqlı rejim" : "Qaranlıq rejim"}
      className={cn("grid size-10 place-items-center rounded-full bg-card text-foreground shadow-card transition-colors hover:bg-muted", className)}
    >
      {dark ? <Sun className="size-[1.1rem]" /> : <Moon className="size-[1.1rem]" />}
    </button>
  );
}

export function ApprovalsBell({ count }: { count: number }) {
  return (
    <Link
      href="/approvals"
      aria-label={count > 0 ? `${count} xərc təsdiq gözləyir` : "Təsdiqlər"}
      className="relative grid size-10 place-items-center rounded-full bg-card text-foreground shadow-card transition-colors hover:bg-muted"
    >
      <Bell className="size-[1.1rem]" />
      {count > 0 ? (
        <span className="absolute top-2 right-2.5 grid size-2.5 place-items-center">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60 [animation-duration:2s]" />
          <span className="relative size-2.5 rounded-full bg-primary ring-2 ring-card" />
        </span>
      ) : null}
    </Link>
  );
}

export function UserMenu({
  fullName,
  email,
  roleLabel,
  organizationName,
  extraItems,
}: {
  fullName: string;
  email: string;
  roleLabel: string;
  organizationName: string;
  extraItems: NavItem[];
}) {
  const [pending, startTransition] = useTransition();
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex items-center gap-2.5 rounded-full bg-card py-1 pr-1 pl-1 shadow-card transition-colors hover:bg-muted sm:pr-4"
            aria-label="Hesab menyusu"
          >
            <span className="grid size-8 place-items-center rounded-full bg-ink text-xs font-semibold text-ink-foreground">{initials(fullName)}</span>
            <span className="hidden min-w-0 text-left leading-tight sm:block">
              <span className="block max-w-36 truncate text-sm font-semibold">{fullName}</span>
              <span className="block max-w-36 truncate text-[11px] text-muted-foreground">{roleLabel}</span>
            </span>
          </button>
        }
      />
      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <span className="block truncate text-sm font-semibold text-foreground">{fullName}</span>
            <span className="block truncate font-normal">{email}</span>
            <span className="mt-1 block truncate font-normal">{organizationName}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {extraItems.map((item) => {
          const Icon = ICONS[item.icon];
          return (
            <DropdownMenuItem key={item.href} render={<Link href={item.href} />}>
              <Icon /> {item.label}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuItem onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} closeOnClick={false}>
          {resolvedTheme === "dark" ? <Sun /> : <Moon />} {resolvedTheme === "dark" ? "İşıqlı rejim" : "Qaranlıq rejim"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" disabled={pending} onClick={() => startTransition(() => logoutAction())}>
          <LogOut /> {pending ? "Çıxılır..." : "Çıxış"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MobileBrand({ organizationName }: { organizationName: string }) {
  return (
    <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 rounded-full bg-card py-1 pr-4 pl-1 shadow-card">
      <BrandMark />
      <span className="min-w-0 leading-tight">
        <span className="block text-sm font-semibold tracking-[-0.02em]">ObyektOS</span>
        <span className="block max-w-40 truncate text-[11px] text-muted-foreground">{organizationName}</span>
      </span>
    </Link>
  );
}

/* ---------- Route progress bar ---------- */

function RouteProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");

  // Navigation finished: the URL changed.
  useEffect(() => {
    setState((s) => (s === "loading" ? "done" : s));
    const t = setTimeout(() => setState((s) => (s === "done" ? "idle" : s)), 350);
    return () => clearTimeout(t);
  }, [pathname, searchParams]);

  // Navigation started: an internal link to another URL was clicked.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      setState("loading");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]">
      <div
        className={cn(
          "h-full origin-left bg-primary shadow-[0_0_12px_var(--primary)]",
          state === "loading" && "animate-[route-progress_8s_cubic-bezier(0.1,0.7,0.2,1)_forwards]",
          state === "done" && "scale-x-100 opacity-0 transition-[transform,opacity] duration-300",
          state === "idle" && "scale-x-0 opacity-0",
        )}
      />
    </div>
  );
}

export function RouteProgress() {
  return (
    <Suspense fallback={null}>
      <RouteProgressInner />
    </Suspense>
  );
}
