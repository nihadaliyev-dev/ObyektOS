"use client";

import { Copy, KeyRound, Link2Off, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { createTeamMemberAction, generateLinkCodeAction, setTeamActiveAction, unlinkTelegramAction, updateTeamRoleAction } from "@/actions/settings";
import { FormField, SelectField } from "@/components/forms/form-field";
import { ConfirmDialog, FormDialog, useAction } from "@/components/shared/form-dialog";
import { NativeSelect } from "@/components/shared/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

const ROLES = [
  { value: "OWNER", label: "Direktor" },
  { value: "ACCOUNTANT", label: "Mühasib" },
  { value: "FOREMAN", label: "Prorab" },
] as const;

export function AddMemberDialog() {
  return (
    <FormDialog
      trigger={
        <Button>
          <Plus /> Yeni istifadəçi
        </Button>
      }
      title="Yeni istifadəçi"
      description="Prorab, mühasib və ya direktor hesabı. İlkin şifrəni istifadəçiyə özünüz çatdırın."
      action={createTeamMemberAction}
      submitLabel="Əlavə et"
    >
      {(errors) => (
        <>
          <FormField name="fullName" label="Ad və soyad" errors={errors?.fullName} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="email" label="E-poçt" type="email" autoComplete="off" errors={errors?.email} required />
            <FormField name="phone" label="Telefon" type="tel" placeholder="+994 55 123 45 67" errors={errors?.phone} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField name="role" label="Rol" defaultValue="FOREMAN" errors={errors?.role}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </SelectField>
            <FormField name="password" label="İlkin şifrə" type="password" autoComplete="new-password" errors={errors?.password} required />
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function RoleSelect({ userId, role, name, disabled }: { userId: string; role: string; name: string; disabled?: boolean }) {
  const change = useAction(updateTeamRoleAction);
  return (
    <NativeSelect
      aria-label={`${name} — rol`}
      className="h-8 w-32"
      defaultValue={role}
      disabled={disabled || change.pending}
      onChange={async (e) => {
        const select = e.currentTarget;
        const result = await change.run(userId, select.value);
        if (!result.ok) select.value = role;
      }}
    >
      {ROLES.map((r) => (
        <option key={r.value} value={r.value}>
          {r.label}
        </option>
      ))}
    </NativeSelect>
  );
}

export function MemberActiveSwitch({ userId, active, name, disabled }: { userId: string; active: boolean; name: string; disabled?: boolean }) {
  const toggle = useAction(setTeamActiveAction);
  return <Switch checked={active} disabled={disabled || toggle.pending} onCheckedChange={(next) => toggle.run(userId, next)} aria-label={`${name} — aktiv`} />;
}

/**
 * Telegram status per member: linked (@username + unlink), pending code (code + t.me deep link),
 * or nothing yet (generate code).
 */
export function TelegramCell({
  userId,
  name,
  active,
  linked,
  username,
  code,
  botUsername,
}: {
  userId: string;
  name: string;
  active: boolean;
  linked: boolean;
  username: string | null;
  code: string | null;
  botUsername: string | null;
}) {
  const generate = useAction(generateLinkCodeAction);
  if (linked) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm">{username ? `@${username}` : "Bağlıdır"}</span>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={`${name} — Telegram bağlantısını sil`} className="text-muted-foreground">
              <Link2Off />
            </Button>
          }
          title="Telegram bağlantısı silinsin?"
          description={`${name} bot vasitəsilə qaimə göndərə bilməyəcək, yeni kodla yenidən bağlana bilər.`}
          confirmLabel="Sil"
          destructive
          onConfirm={() => unlinkTelegramAction(userId)}
        />
      </div>
    );
  }
  if (!active) return <span className="text-sm text-muted-foreground">—</span>;
  const deepLink = code && botUsername ? `https://t.me/${encodeURIComponent(botUsername)}?start=${encodeURIComponent(code)}` : null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {code ? (
        <>
          <code className="rounded bg-muted px-1.5 py-0.5 text-sm font-semibold tracking-wider">{code}</code>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Əmri kopyala"
            className="text-muted-foreground"
            onClick={() =>
              navigator.clipboard.writeText(deepLink ?? `/start ${code}`).then(
                () => toast.success(deepLink ? "Link kopyalandı." : "Əmr kopyalandı."),
                () => toast.error("Kopyalamaq alınmadı."),
              )
            }
          >
            <Copy />
          </Button>
          {deepLink ? (
            <a href={deepLink} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost", size: "icon-sm", className: "text-muted-foreground" })} aria-label="Telegram-da aç">
              <Send />
            </a>
          ) : null}
        </>
      ) : null}
      <Button variant="outline" size="sm" disabled={generate.pending} onClick={() => generate.run(userId)}>
        <KeyRound /> {code ? "Yeni kod" : "Kod yarat"}
      </Button>
    </div>
  );
}
