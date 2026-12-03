import { Check, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PhotoFeed, type FeedGroup } from "@/components/portal/photo-feed";
import { Bar } from "@/components/shared/primitives";
import { getPortalView, type PortalView } from "@/lib/dal/portal";
import { formatDateAz, PAYMENT_METHOD_LABELS, PROJECT_STATUS_LABELS } from "@/lib/labels";
import { formatAzn, formatNumber, percentOf } from "@/lib/money";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const loadView = cache((token: string) => getPortalView(token));

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await loadView((await params).token);
  return {
    title: view ? `${view.project.name} — ${view.organization.name}` : "Tapılmadı",
    // Replace the app-wide (internal-tool) description: the client sees only their project.
    description: view ? `${view.organization.name}: təmir işlərinin gedişatı, şəkillər və ödənişlər.` : undefined,
    // The URL is a bearer secret: never index it and never leak it to image hosts via Referer.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default async function PortalPage({ params }: Props) {
  const view = await loadView((await params).token);
  if (!view) notFound();
  const { organization: org, project, finance } = view;
  const paidPct = Number(percentOf(finance.paidTotal, finance.contractValue) ?? 0);

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4">
          {org.logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- token-scoped file route
            <img src={org.logoSrc} alt={org.name} referrerPolicy="no-referrer" className="h-10 w-auto max-w-32 object-contain" />
          ) : (
            <div className="flex size-10 items-center justify-center rounded-xl bg-sidebar text-sm font-bold text-white">{org.name.slice(0, 1)}</div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{org.name}</p>
            {org.phone ? (
              <a href={`tel:${org.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                <Phone className="size-3.5" /> {org.phone}
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <section className="flex items-center gap-5 rounded-2xl border bg-card p-5">
          <ProgressRing value={view.progressPct} />
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Hörmətli {project.clientName}</p>
            <h1 className="text-xl font-semibold leading-tight">{project.name}</h1>
            <p className="flex items-start gap-1 text-sm text-muted-foreground">
              <MapPin className="mt-0.5 size-3.5 shrink-0" /> {project.address}
            </p>
            <p className="text-sm text-muted-foreground">
              {formatNumber(project.areaSqm, 0)} m² · {PROJECT_STATUS_LABELS[project.status]}
              {project.targetEndDate ? ` · Təhvil: ${formatDateAz(project.targetEndDate)}` : ""}
            </p>
          </div>
        </section>

        <section aria-labelledby="stages-title" className="rounded-2xl border bg-card p-5">
          <h2 id="stages-title" className="mb-4 font-semibold">
            İş mərhələləri
          </h2>
          <StageTimeline stages={view.stages} />
        </section>

        <section aria-labelledby="feed-title">
          <h2 id="feed-title" className="mb-1 font-semibold">
            Obyektdən yeniliklər
          </h2>
          {view.logs.length > 0 ? (
            <PhotoFeed groups={groupLogs(view.logs)} />
          ) : (
            <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">Hələ paylaşılmış hesabat yoxdur. Yeniliklər burada görünəcək.</p>
          )}
        </section>

        <section aria-labelledby="finance-title" className="rounded-2xl border bg-card p-5">
          <h2 id="finance-title" className="mb-4 font-semibold">
            Ödənişlər
          </h2>
          <dl className="grid grid-cols-3 gap-3 text-center">
            <FinanceFigure label="Müqavilə məbləği" value={finance.contractValue} />
            <FinanceFigure label="Ödənilib" value={finance.paidTotal} tone="text-emerald-700 dark:text-emerald-400" />
            <FinanceFigure label="Qalıq borc" value={finance.remaining} tone={Number(finance.remaining) > 0 ? "text-amber-700 dark:text-amber-400" : undefined} />
          </dl>
          <Bar value={paidPct} tone="success" className="mt-4 h-2" />
          <p className="mt-1 text-right text-xs text-muted-foreground tabular">{formatNumber(paidPct, 0)}% ödənilib</p>
          {finance.payments.length > 0 ? (
            <ul className="mt-4 divide-y border-t text-sm">
              {finance.payments.map((p, i) => (
                <li key={`${p.date}-${i}`} className="flex items-center justify-between py-2.5">
                  <span>
                    {formatDateAz(p.date)} <span className="text-muted-foreground">· {PAYMENT_METHOD_LABELS[p.method]}</span>
                  </span>
                  <span className="tabular font-medium">{formatAzn(p.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">Hələ ödəniş qeydə alınmayıb.</p>
          )}
        </section>

        <footer className="pb-6 text-center text-xs text-muted-foreground">
          {org.name}
          {org.address ? ` · ${org.address}` : ""}
          <br />
          ObyektOS ilə hazırlanıb
        </footer>
      </main>
    </div>
  );
}

function groupLogs(logs: PortalView["logs"]): FeedGroup[] {
  const groups = new Map<string, FeedGroup>();
  for (const log of logs) {
    const label = formatDateAz(log.date);
    const group = groups.get(label) ?? { label, logs: [] };
    group.logs.push({ id: log.id, stageName: log.stageName, summary: log.summary, photos: log.photos.map((p) => p.src) });
    groups.set(label, group);
  }
  return [...groups.values()];
}

function ProgressRing({ value }: { value: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="relative size-24 shrink-0" role="img" aria-label={`Ümumi hazırlıq ${pct}%`}>
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" className="stroke-muted" />
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="stroke-emerald-500" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-xl font-semibold">{pct}%</span>
        <span className="text-[10px] text-muted-foreground">hazırdır</span>
      </div>
    </div>
  );
}

function StageTimeline({ stages }: { stages: PortalView["stages"] }) {
  return (
    <ol className="relative space-y-4">
      {stages.map((s, i) => {
        const done = s.status === "COMPLETED";
        const active = s.status === "IN_PROGRESS";
        return (
          <li key={`${s.name}-${i}`} className="relative flex gap-3">
            {i < stages.length - 1 ? <span aria-hidden className={cn("absolute left-3 top-7 h-[calc(100%-0.5rem)] w-px", done ? "bg-emerald-500/50" : "bg-border")} /> : null}
            <span
              className={cn(
                "relative z-[1] flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-semibold",
                done ? "border-emerald-500 bg-emerald-500 text-white" : active ? "border-primary bg-card text-primary" : "border-border bg-card text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className={cn("text-sm", active ? "font-semibold" : done ? "" : "text-muted-foreground")}>{s.name}</p>
                <span className={cn("tabular text-xs", done ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>{done ? "Tamamlandı" : `${s.progressPct}%`}</span>
              </div>
              {active ? <Bar value={s.progressPct} tone="info" className="mt-1.5" /> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function FinanceFigure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-muted/50 px-2 py-3">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={cn("tabular mt-1 text-sm font-semibold sm:text-base", tone)}>{formatAzn(value)}</dd>
    </div>
  );
}
