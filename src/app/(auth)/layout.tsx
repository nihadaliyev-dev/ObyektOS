import { AlertTriangle, CheckCircle2, Mic, ReceiptText } from "lucide-react";
import { BrandLockup } from "@/components/dashboard/brand";

/**
 * Sign-in / sign-up frame. Left: the form on the app surface. Right: an ember showcase built from
 * the product's own UI pieces (an anomaly alert, a KPI tile, a voice receipt), not stock imagery.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh p-0 lg:p-3">
      <div className="grid min-h-dvh bg-background lg:min-h-[calc(100dvh-1.5rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:rounded-[2rem]">
        <main className="flex flex-col px-5 py-6 sm:px-10 lg:px-14 lg:py-10">
          <BrandLockup />
          <div className="flex flex-1 items-center justify-center py-10">
            <div className="page-enter w-full max-w-[400px]">{children}</div>
          </div>
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} ObyektOS · Bakı</p>
        </main>

        <aside className="relative m-3 hidden overflow-hidden rounded-[1.75rem] bg-primary text-white lg:flex lg:flex-col lg:justify-between">
          <div aria-hidden className="hatch hatch-drift absolute inset-0 opacity-60 [animation-duration:5s]" />
          <div aria-hidden className="float-c absolute -top-32 -right-24 size-[28rem] rounded-full bg-white/10 blur-2xl" />
          <div aria-hidden className="absolute -bottom-40 -left-20 size-[26rem] rounded-full bg-black/15 blur-3xl" />

          <div className="stagger relative p-10 xl:p-14">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium ring-1 ring-white/25 backdrop-blur">
              <span className="size-1.5 rounded-full bg-white" /> Obyekt maliyyəsi — real vaxtda
            </p>
            <h1 className="mt-6 max-w-lg text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.04em] xl:text-[3.25rem]">Obyektdə itən hər manatı görün.</h1>
            <p className="mt-4 max-w-md text-[0.95rem] leading-relaxed text-white/80">
              Prorab qəbzin şəklini və ya səsli mesajı göndərir. AI rəqəmləri çıxarır, şişirdilmiş qiyməti və təkrar qəbzi dərhal tutur.
            </p>
          </div>

          {/* Product vignette */}
          <div className="relative grid gap-3 px-10 pb-10 xl:px-14 xl:pb-14">
            <div className="float-a ml-auto w-[min(100%,22rem)] rotate-[-1.5deg] rounded-3xl bg-white p-4 text-[#17140f] shadow-[0_30px_60px_-25px_rgb(0_0_0/0.5)]">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-red-50 text-red-600">
                  <AlertTriangle className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Qiymət smetadan 32% bahadır</p>
                  <p className="mt-0.5 text-xs text-[#736c63]">Sement M500 · plan 7.50 ₼ → fakt 9.90 ₼</p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <span className="flex-1 rounded-full bg-[#17140f] py-2 text-center text-xs font-semibold text-white">Rədd et</span>
                <span className="flex-1 rounded-full bg-[#efede8] py-2 text-center text-xs font-semibold">Bax</span>
              </div>
            </div>

            <div className="flex items-end gap-3">
              <div className="float-b w-48 rotate-[2deg] rounded-3xl bg-[#17140f] p-4 shadow-[0_30px_60px_-25px_rgb(0_0_0/0.6)]">
                <p className="text-xs text-white/60">Canlı mənfəət</p>
                <p className="tabular mt-2 text-2xl font-semibold tracking-tight">18 420 ₼</p>
                <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <CheckCircle2 className="size-3" /> plan daxilində
                </p>
              </div>
              <div className="stagger flex-1 space-y-2">
                <div className="flex items-center gap-2.5 rounded-full bg-white/15 py-2 pr-4 pl-2 ring-1 ring-white/25 backdrop-blur">
                  <span className="grid size-7 place-items-center rounded-full bg-white text-primary">
                    <Mic className="size-3.5" />
                  </span>
                  <span className="flex h-4 flex-1 items-center gap-[3px]" aria-hidden>
                    {[6, 12, 8, 14, 10, 4, 12, 16, 9, 5, 11, 7, 13, 6, 9].map((h, i) => (
                      <span key={i} className="w-[3px] animate-pulse rounded-full bg-white/80" style={{ height: h, animationDelay: `${i * 90}ms`, animationDuration: "1.2s" }} />
                    ))}
                  </span>
                  <span className="text-xs text-white/80">0:07</span>
                </div>
                <div className="flex items-center gap-2.5 rounded-full bg-white/15 py-2 pr-4 pl-2 ring-1 ring-white/25 backdrop-blur">
                  <span className="grid size-7 place-items-center rounded-full bg-white text-primary">
                    <ReceiptText className="size-3.5" />
                  </span>
                  <span className="text-xs">3 sətir oxundu · 248.60 ₼</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
