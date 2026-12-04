import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { redirect } from "next/navigation";
import { BotConnectForm, BotDisconnectButton, ProfileForm, ThresholdsForm } from "@/components/settings/settings-forms";
import { AddMemberDialog, MemberActiveSwitch, RoleSelect, TelegramCell } from "@/components/settings/team-controls";
import { DataTable, PageHeader, Panel, Pill } from "@/components/shared/primitives";
import { isSuperAdmin, requireUserOrRedirect } from "@/lib/auth";
import { can, ROLE_LABELS_AZ } from "@/lib/auth/permissions";
import { getOrganization, listTeam } from "@/lib/dal/organization";
import { getOrganizationBotToken } from "@/lib/dal/telegram";
import { serverEnv, telegramEnv } from "@/lib/env";
import { decimalString } from "@/lib/services/dto";
import { systemStatus, type CheckState } from "@/lib/services/system-status";
import { botUsername } from "@/lib/services/telegram-bot-info";
import { TelegramClient } from "@/lib/telegram/api";

export const metadata: Metadata = { title: "Tənzimləmələr" };

const STATUS_TONE = { ok: "success", warning: "warning", off: "neutral", error: "danger" } as const satisfies Record<CheckState, string>;
const STATUS_LABEL: Record<CheckState, string> = { ok: "Aktiv", warning: "Diqqət", off: "Söndürülüb", error: "Xəta" };

async function ownBotStatus(token: string | null) {
  if (!token) return null;
  const client = new TelegramClient(token);
  const [username, webhook] = await Promise.all([botUsername(token, client), client.getWebhookInfo().catch(() => null)]);
  return { username, webhook };
}

export default async function SettingsPage() {
  const ctx = await requireUserOrRedirect();
  if (!can(ctx.role, "settings:manage")) redirect("/dashboard");

  const env = telegramEnv();
  const [org, team, ownToken] = await Promise.all([getOrganization(), listTeam(), getOrganizationBotToken()]);
  const [own, globalUsername] = await Promise.all([ownBotStatus(ownToken), env.TELEGRAM_BOT_TOKEN ? botUsername(env.TELEGRAM_BOT_TOKEN) : Promise.resolve(null)]);
  const activeBotUsername = ownToken ? (own?.username ?? null) : globalUsername;
  const botAvailable = Boolean(ownToken || env.TELEGRAM_BOT_TOKEN);
  const httpsApp = serverEnv().NEXT_PUBLIC_APP_URL.startsWith("https://");
  const canManageTeam = can(ctx.role, "team:manage");

  return (
    <div className="space-y-5">
      <PageHeader title="Tənzimləmələr" description="Şirkət profili, anomaliya hədləri, komanda və bildiriş kanalları" />

      {isSuperAdmin(ctx) ? (
        <Panel title="Sistem vəziyyəti" bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {systemStatus().map((c) => (
              <li key={c.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                <div className="flex w-52 shrink-0 items-center gap-2">
                  <Pill tone={STATUS_TONE[c.state]}>{STATUS_LABEL[c.state]}</Pill>
                  <span className="font-medium">{c.label}</span>
                </div>
                <p className="min-w-0 whitespace-pre-line break-words text-muted-foreground">{c.detail}</p>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Şirkət profili">
          <ProfileForm
            values={{
              name: org.name,
              voen: org.voen ?? "",
              phone: org.phone ?? "",
              address: org.address ?? "",
              bankDetails: org.bankDetails ?? "",
              proposalTerms: org.proposalTerms ?? "",
              logoUrl: org.logoUrl,
            }}
          />
        </Panel>

        <div className="space-y-5">
          <Panel title="Anomaliya hədləri">
            <p className="mb-4 text-sm text-muted-foreground">Bu hədləri aşan xərclər təsdiq növbəsində və Telegram bildirişində 🚨 kimi işarələnir.</p>
            <ThresholdsForm
              values={{
                priceAnomalyPct: decimalString(org.priceAnomalyPct),
                qtyAnomalyPct: decimalString(org.qtyAnomalyPct),
                unbudgetedLimitAzn: decimalString(org.unbudgetedLimitAzn),
              }}
            />
          </Panel>

          <Panel
            title="Telegram Prorab Bot"
            action={ownToken ? <Pill tone="success">Şirkət botu</Pill> : env.TELEGRAM_BOT_TOKEN ? <Pill tone="info">Ümumi bot</Pill> : <Pill tone="warning">Qoşulmayıb</Pill>}
          >
            <div className="space-y-4 text-sm">
              {ownToken ? (
                <>
                  <p>
                    Şirkət botu: <b>{own?.username ? `@${own.username}` : "—"}</b>
                    {own?.username ? null : <span className="text-muted-foreground"> (Telegram cavab vermədi)</span>}
                  </p>
                  {own?.webhook ? (
                    <div className="rounded-2xl bg-muted/60 p-3.5 text-xs">
                      <p>
                        Webhook: <span className="break-all font-mono">{own.webhook.url || "qeydiyyatda deyil"}</span>
                      </p>
                      <p>Gözləyən yeniləmələr: {own.webhook.pending_update_count}</p>
                      {own.webhook.last_error_message ? <p className="text-danger">Son xəta: {own.webhook.last_error_message}</p> : null}
                    </div>
                  ) : null}
                  <BotDisconnectButton username={own?.username ?? null} />
                </>
              ) : (
                <>
                  <p className="text-muted-foreground">
                    {env.TELEGRAM_BOT_TOKEN
                      ? `İstifadəçiləriniz ümumi ${globalUsername ? `@${globalUsername}` : "ObyektOS"} botundan istifadə edir. İstəsəniz öz brendinizlə bot qoşa bilərsiniz.`
                      : "Bot qoşulmayıb. @BotFather-də bot yaradın və tokeni aşağıya daxil edin."}
                  </p>
                  {httpsApp ? (
                    <BotConnectForm />
                  ) : (
                    <p className="rounded-2xl border border-warning/30 bg-warning/5 p-3.5 text-xs">
                      Şirkət botu üçün tətbiq https ünvanında işləməlidir (NEXT_PUBLIC_APP_URL). Lokal mühitdə ümumi botu <code>npm run telegram:poll</code> ilə yoxlayın.
                    </p>
                  )}
                </>
              )}
              <p className="text-xs text-muted-foreground">
                Bağlanma: komandada istifadəçi üçün kod yaradın, istifadəçi bota <code>/start KOD</code> göndərir. Qaimə bildirişləri Telegram-ı bağlı direktorlara gedir.
              </p>
            </div>
          </Panel>

          <Panel title="WhatsApp bildirişləri" action={<Pill tone="neutral">Tezliklə</Pill>}>
            <div aria-disabled="true" className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#25D366]/12 text-[#128C7E]">
                  <MessageCircle className="size-5" />
                </span>
                <p className="text-muted-foreground">
                  Prorablar qəbzi WhatsApp-dan göndərəcək, direktor isə anomaliya, təsdiq və gündəlik hesabatları şirkətin rəsmi WhatsApp nömrəsindən
                  avtomatik alacaq. Qoşulma heç bir kod tələb etməyəcək — istifadəçi profildəki telefon nömrəsi ilə tanınacaq.
                </p>
              </div>
              <ul className="grid gap-2 opacity-60 sm:grid-cols-2">
                {["Anomaliya xəbərdarlığı", "Təsdiq / rədd bildirişi", "Gündəlik hesabat", "Müştəriyə irəliləyiş xəbəri"].map((label) => (
                  <li key={label} className="flex items-center justify-between gap-2 rounded-2xl bg-muted/60 px-3.5 py-2.5">
                    <span>{label}</span>
                    <span aria-hidden className="h-5 w-9 rounded-full bg-input p-0.5">
                      <span className="block size-4 rounded-full bg-card shadow-sm" />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">WhatsApp Business hesabı təsdiqləndikdən sonra aktivləşdiriləcək. Hələlik bildirişlər Telegram ilə gedir.</p>
            </div>
          </Panel>
        </div>
      </div>

      <Panel title="Komanda" action={canManageTeam ? <AddMemberDialog /> : null} bodyClassName="p-0">
        <DataTable>
          <thead>
            <tr>
              <th>Ad</th>
              <th>E-poçt</th>
              <th>Rol</th>
              <th>Telegram</th>
              <th>Aktiv</th>
            </tr>
          </thead>
          <tbody>
            {team.map((m) => {
              const self = m.id === ctx.userId;
              return (
                <tr key={m.id} className={m.isActive ? undefined : "text-muted-foreground"}>
                  <td className="font-medium">
                    {m.fullName}
                    {self ? <span className="ml-1 text-xs text-muted-foreground">(siz)</span> : null}
                  </td>
                  <td>{m.email}</td>
                  <td>{canManageTeam && !self ? <RoleSelect userId={m.id} role={m.role} name={m.fullName} /> : ROLE_LABELS_AZ[m.role]}</td>
                  <td>
                    {canManageTeam && botAvailable ? (
                      <TelegramCell
                        userId={m.id}
                        name={m.fullName}
                        active={m.isActive}
                        linked={Boolean(m.telegramUserId)}
                        username={m.telegramUsername}
                        code={m.telegramLinkCode}
                        botUsername={activeBotUsername}
                      />
                    ) : m.telegramUserId ? (
                      m.telegramUsername ? `@${m.telegramUsername}` : "Bağlıdır"
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{canManageTeam && !self ? <MemberActiveSwitch userId={m.id} active={m.isActive} name={m.fullName} /> : m.isActive ? "Bəli" : "Xeyr"}</td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      </Panel>
    </div>
  );
}
