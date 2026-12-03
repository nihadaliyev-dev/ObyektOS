import { LogOut } from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { MobileNav, SidebarNav, type NavItem } from "@/components/dashboard/sidebar-nav";
import { Button } from "@/components/ui/button";
import { requireUserOrRedirect } from "@/lib/auth";
import { can, ROLE_LABELS_AZ } from "@/lib/auth/permissions";
import { countPendingExpenses } from "@/lib/dal/expenses";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireUserOrRedirect();
  const counts = can(ctx.role, "expense:approve") ? await countPendingExpenses() : null;

  const items: NavItem[] = [
    { href: "/dashboard", label: "İdarə paneli", icon: "dashboard" as const },
    ...(counts ? [{ href: "/approvals", label: "Təsdiqlər", icon: "approvals" as const, badge: counts.pending }] : []),
    { href: "/projects", label: "Obyektlər", icon: "projects" as const },
    ...(can(ctx.role, "finance:view") ? [{ href: "/catalog", label: "Qiymət kataloqu", icon: "catalog" as const }] : []),
    { href: "/workers", label: "Ustalar", icon: "workers" as const },
    ...(can(ctx.role, "settings:manage") ? [{ href: "/settings", label: "Tənzimləmələr", icon: "settings" as const }] : []),
  ];

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col justify-between bg-sidebar md:flex">
        <SidebarNav items={items} organizationName={ctx.organizationName} />
        <div className="border-t border-sidebar-border p-3">
          <p className="truncate text-sm font-medium text-white">{ctx.fullName}</p>
          <p className="text-xs text-sidebar-foreground/70">{ROLE_LABELS_AZ[ctx.role]}</p>
          <form action={logoutAction} className="mt-2">
            <Button type="submit" variant="ghost" size="sm" className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-white">
              <LogOut /> Çıxış
            </Button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between border-b bg-card px-4 py-3 md:hidden">
          <span className="text-sm font-semibold">ObyektOS</span>
          <form action={logoutAction}>
            <Button type="submit" variant="ghost" size="sm">
              <LogOut /> Çıxış
            </Button>
          </form>
        </header>
        <MobileNav items={items} />
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
