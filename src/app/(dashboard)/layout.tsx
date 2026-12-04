import Link from "next/link";
import { BrandLockup } from "@/components/dashboard/brand";
import { ApprovalsBell, MobileBrand, MobileTabBar, RouteProgress, ThemeToggle, TopNav, UserMenu, type NavItem } from "@/components/dashboard/sidebar-nav";
import { requireUserOrRedirect } from "@/lib/auth";
import { can, ROLE_LABELS_AZ } from "@/lib/auth/permissions";
import { countPendingExpenses } from "@/lib/dal/expenses";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireUserOrRedirect();
  const counts = can(ctx.role, "expense:approve") ? await countPendingExpenses() : null;

  const items: NavItem[] = [
    { href: "/dashboard", label: "İcmal", icon: "dashboard" },
    ...(counts ? [{ href: "/approvals", label: "Təsdiqlər", icon: "approvals" as const, badge: counts.pending }] : []),
    { href: "/projects", label: "Obyektlər", icon: "projects" },
    { href: "/workers", label: "Ustalar", icon: "workers" },
    ...(can(ctx.role, "finance:view") ? [{ href: "/catalog", label: "Kataloq", icon: "catalog" as const, secondary: true }] : []),
    ...(can(ctx.role, "settings:manage") ? [{ href: "/settings", label: "Tənzimləmələr", short: "Ayarlar", icon: "settings" as const, secondary: true }] : []),
  ];
  const secondary = items.filter((i) => i.secondary);

  return (
    <div className="min-h-dvh lg:p-3">
      <RouteProgress />
      <div className="flex min-h-dvh flex-col bg-background lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-[2rem]">
        <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-xl lg:static lg:rounded-t-[2rem] lg:bg-transparent lg:backdrop-blur-none">
          <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8 lg:py-5">
            <div className="xl:hidden">
              <MobileBrand organizationName={ctx.organizationName} />
            </div>
            <Link href="/dashboard" className="hidden rounded-full bg-card py-1 pr-5 pl-1 shadow-card xl:flex">
              <BrandLockup subtitle={ctx.organizationName} />
            </Link>
            <TopNav items={items} />
            <div className="flex items-center gap-2">
              <ThemeToggle className="hidden sm:grid" />
              {counts ? <ApprovalsBell count={counts.pending} /> : null}
              <UserMenu
                fullName={ctx.fullName}
                email={ctx.email}
                roleLabel={ROLE_LABELS_AZ[ctx.role]}
                organizationName={ctx.organizationName}
                extraItems={secondary}
              />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-2 pb-32 sm:px-6 lg:px-8 xl:pb-10">{children}</main>
      </div>
      <MobileTabBar items={items} />
    </div>
  );
}
