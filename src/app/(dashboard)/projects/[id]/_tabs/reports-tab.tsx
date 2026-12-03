import { DeleteSiteLogButton, PortalManager, SiteLogDialog, SiteLogVisibilitySwitch } from "@/components/projects/site-log-controls";
import { EmptyState, Panel, Pill } from "@/components/shared/primitives";
import { can } from "@/lib/auth/permissions";
import { serverEnv } from "@/lib/env";
import { getPortalSettings } from "@/lib/dal/projects";
import { listSiteLogs } from "@/lib/dal/site-logs";
import { formatDateAz } from "@/lib/labels";
import type { TabProps } from "./types";

export async function ReportsTab({ ctx, project }: TabProps) {
  const canPublish = can(ctx.role, "sitelog:publish");
  const canCreate = can(ctx.role, "sitelog:create");
  const canManagePortal = can(ctx.role, "project:manage");
  const [logs, portal] = await Promise.all([listSiteLogs(project.id), canManagePortal ? getPortalSettings(project.id) : Promise.resolve(null)]);
  const portalUrl = portal ? `${serverEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/portal/${portal.clientPortalToken}` : "";
  const pendingCount = logs.filter((l) => !l.visibleToClient).length;

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {logs.length} hesabat{pendingCount > 0 ? ` · ${pendingCount} müştəriyə göstərilmir` : ""}
          </p>
          {canCreate ? <SiteLogDialog projectId={project.id} stages={project.stages.map((s) => ({ id: s.id, name: s.name }))} /> : null}
        </div>
        {logs.length === 0 ? (
          <Panel>
            <EmptyState title="Hələ hesabat yoxdur" description="Prorab Telegram-da /hesabat əmri ilə və ya buradan şəkilli hesabat göndərə bilər." />
          </Panel>
        ) : (
          <ul className="space-y-3">
            {logs.map((log) => {
              const photos = Array.isArray(log.photoUrls) ? log.photoUrls.filter((u): u is string => typeof u === "string") : [];
              const canDelete = canPublish || (log.authorId === ctx.userId && !log.visibleToClient);
              return (
                <li key={log.id} className="rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">
                        {formatDateAz(log.logDate)} · {log.author.fullName}
                      </p>
                      {log.stage ? (
                        <Pill tone="neutral" className="mt-1">
                          {log.stage.name}
                        </Pill>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {canPublish ? (
                        <SiteLogVisibilitySwitch logId={log.id} visible={log.visibleToClient} />
                      ) : (
                        <Pill tone={log.visibleToClient ? "success" : "warning"}>{log.visibleToClient ? "Müştəriyə göstərilir" : "Təsdiq gözləyir"}</Pill>
                      )}
                      {canDelete ? <DeleteSiteLogButton logId={log.id} /> : null}
                    </div>
                  </div>
                  <p className="mt-2 text-sm whitespace-pre-line">{log.summary}</p>
                  {photos.length > 0 ? (
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {photos.map((src) => (
                        <a
                          key={src}
                          href={src}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block aspect-[4/3] overflow-hidden rounded-lg border bg-muted"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- user/Telegram photos from arbitrary storage hosts */}
                          <img src={src} alt="" loading="lazy" className="size-full object-cover transition-transform hover:scale-105" />
                        </a>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {portal ? (
        <Panel title="Müştəri portalı" className="h-fit">
          <PortalManager
            projectId={project.id}
            enabled={portal.clientPortalEnabled}
            url={portalUrl}
            clientName={portal.clientName}
            clientPhone={portal.clientPhone}
            projectName={portal.name}
          />
        </Panel>
      ) : null}
    </div>
  );
}
