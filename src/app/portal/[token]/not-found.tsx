import type { Metadata } from "next";

export const metadata: Metadata = { title: "Link etibarsızdır", description: "Müştəri portalı", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Same page for unknown, regenerated and disabled links — never reveals which one it is. */
export default function PortalNotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6">
      <div className="max-w-sm text-center">
        <p className="text-4xl">🔒</p>
        <h1 className="mt-3 text-lg font-semibold">Bu link etibarlı deyil</h1>
        <p className="mt-2 text-sm text-muted-foreground">Link köhnəlib və ya portal müvəqqəti bağlanıb. Yeni link üçün təmir şirkətinizlə əlaqə saxlayın.</p>
      </div>
    </main>
  );
}
