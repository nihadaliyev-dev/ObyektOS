"use client";

import { BookOpen, ClipboardCheck, FolderKanban, HardHat, LayoutDashboard, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Permission } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  icon: "dashboard" | "approvals" | "projects" | "catalog" | "workers" | "settings";
  permission?: Permission;
  badge?: number;
}

const ICONS = {
  dashboard: LayoutDashboard,
  approvals: ClipboardCheck,
  projects: FolderKanban,
  catalog: BookOpen,
  workers: Users,
  settings: Settings,
} as const;

export function SidebarNav({ items, organizationName }: { items: NavItem[]; organizationName: string }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-white">
          <HardHat className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">ObyektOS</p>
          <p className="truncate text-xs text-sidebar-foreground/70">{organizationName}</p>
        </div>
      </div>
      <nav className="grid gap-0.5 px-2">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                active ? "bg-sidebar-accent text-white" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-white",
              )}
            >
              <Icon className="size-4" />
              <span className="flex-1">{item.label}</span>
              {item.badge ? (
                <span className="tabular rounded-full bg-danger px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">{item.badge}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** Horizontal, scrollable nav for small screens (the sidebar is hidden below `md`). */
export function MobileNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b bg-card px-2 py-1.5 md:hidden" aria-label="Əsas menyu">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors",
              active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {item.label}
            {item.badge ? <span className="tabular rounded-full bg-danger px-1.5 text-[11px] font-semibold text-white">{item.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
