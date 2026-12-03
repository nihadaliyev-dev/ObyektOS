"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getScopeWith } from "@/lib/dal/context";
import { discardStoredFiles, storeBrandingFile } from "@/lib/dal/files";
import {
  createTeamMember,
  generateTelegramLinkCode,
  getOrganization,
  setTeamMemberActive,
  unlinkTelegram,
  updateAnomalyThresholds,
  updateOrganizationProfile,
  updateTeamMemberRole,
} from "@/lib/dal/organization";
import { clearOrganizationBot, getOrganizationBotToken, newWebhookKey, saveOrganizationBot } from "@/lib/dal/telegram";
import { serverEnv } from "@/lib/env";
import { sniffMedia } from "@/lib/media";
import { TelegramApiError, TelegramClient } from "@/lib/telegram/api";
import { zId } from "@/lib/validation/common";
import { AnomalyThresholdsSchema, OrganizationProfileSchema, TeamMemberInputSchema, UserRoleEnum } from "@/lib/validation/domain";
import { fail, formDataToObject, ok, toActionError, validationFail, type ActionResult, type FormState } from "./_result";

const revalidateSettings = () => revalidatePath("/settings");
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/* ---------- Company profile & logo ---------- */

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const fields = formDataToObject(formData);
  let current: Awaited<ReturnType<typeof getOrganization>>;
  try {
    await getScopeWith("settings:manage");
    current = await getOrganization();
  } catch (error) {
    return toActionError(error);
  }

  const file = formData.get("logo");
  let newLogoUrl: string | null = null;
  if (file instanceof File && file.size > 0) {
    const logoError = "Loqo PNG və ya JPEG olmalıdır (ən çox 2 MB).";
    if (file.size > MAX_LOGO_BYTES) return fail(logoError, { logo: [logoError] });
    const data = Buffer.from(await file.arrayBuffer());
    const media = sniffMedia(data);
    if (!media || (media.mime !== "image/png" && media.mime !== "image/jpeg")) return fail(logoError, { logo: [logoError] });
    try {
      newLogoUrl = await storeBrandingFile(data, media);
    } catch (error) {
      return toActionError(error);
    }
  }

  const logoUrl = newLogoUrl ?? (fields.removeLogo === "on" ? "" : (current.logoUrl ?? ""));
  const parsed = OrganizationProfileSchema.safeParse({ ...fields, logoUrl });
  if (!parsed.success) {
    if (newLogoUrl) await discardStoredFiles([newLogoUrl]);
    return validationFail(parsed.error);
  }
  try {
    await updateOrganizationProfile(parsed.data);
  } catch (error) {
    if (newLogoUrl) await discardStoredFiles([newLogoUrl]);
    return toActionError(error);
  }
  // The replaced logo is no longer referenced anywhere (proposals render the current one).
  if (current.logoUrl && current.logoUrl !== (parsed.data.logoUrl || null)) await discardStoredFiles([current.logoUrl]);
  revalidatePath("/", "layout");
  return ok(undefined, "Şirkət məlumatları yeniləndi.");
}

export async function updateThresholdsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = AnomalyThresholdsSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await updateAnomalyThresholds(parsed.data);
    revalidateSettings();
    return ok(undefined, "Anomaliya hədləri yeniləndi. Yeni xərclərə tətbiq olunacaq.");
  } catch (error) {
    return toActionError(error);
  }
}

/* ---------- Team ---------- */

export async function createTeamMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = TeamMemberInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await createTeamMember(parsed.data);
    revalidateSettings();
    return ok(undefined, "İstifadəçi əlavə edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateTeamRoleAction(userId: string, role: string): Promise<ActionResult> {
  const parsed = z.object({ userId: zId, role: UserRoleEnum }).safeParse({ userId, role });
  if (!parsed.success) return fail("Rol yanlışdır.");
  try {
    await updateTeamMemberRole(parsed.data.userId, parsed.data.role);
    revalidateSettings();
    return ok(undefined, "Rol dəyişdirildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function setTeamActiveAction(userId: string, isActive: boolean): Promise<ActionResult> {
  const parsed = z.object({ userId: zId, isActive: z.boolean() }).safeParse({ userId, isActive });
  if (!parsed.success) return fail("Məlumat yanlışdır.");
  try {
    await setTeamMemberActive(parsed.data.userId, parsed.data.isActive);
    revalidateSettings();
    return ok(undefined, parsed.data.isActive ? "İstifadəçi aktivləşdirildi." : "İstifadəçi deaktiv edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function generateLinkCodeAction(userId: string): Promise<ActionResult<{ code: string }>> {
  if (!zId.safeParse(userId).success) return fail("İstifadəçi tapılmadı.");
  try {
    const code = await generateTelegramLinkCode(userId);
    revalidateSettings();
    return ok({ code }, `Bağlantı kodu yaradıldı: ${code}`);
  } catch (error) {
    return toActionError(error);
  }
}

export async function unlinkTelegramAction(userId: string): Promise<ActionResult> {
  if (!zId.safeParse(userId).success) return fail("İstifadəçi tapılmadı.");
  try {
    await unlinkTelegram(userId);
    revalidateSettings();
    return ok(undefined, "Telegram bağlantısı silindi.");
  } catch (error) {
    return toActionError(error);
  }
}

/* ---------- Organization's own Telegram bot ---------- */

const BotTokenSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^\d{5,15}:[A-Za-z0-9_-]{30,64}$/, { error: "Token formatı yanlışdır (BotFather-dən alınan “123456:ABC…” tokeni)." }),
});

function telegramFailure(error: unknown): { ok: false; error: string } {
  if (error instanceof TelegramApiError) {
    if (error.status === 401 || error.status === 404) return fail("Telegram tokeni qəbul etmədi. BotFather-dən tokeni yenidən kopyalayın.");
    return fail(`Telegram xətası: ${error.description}`);
  }
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return fail("Telegram cavab vermədi. Bir az sonra yenidən cəhd edin.");
  return toActionError(error);
}

/** Validates the token with getMe, registers our webhook with a fresh secret, then stores both. */
export async function connectBotAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = BotTokenSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await getScopeWith("settings:manage");
  } catch (error) {
    return toActionError(error);
  }
  const url = `${serverEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/webhooks/telegram`;
  if (!url.startsWith("https://")) {
    return fail("Webhook üçün NEXT_PUBLIC_APP_URL https ünvanı olmalıdır. Lokal mühitdə ümumi bot və “npm run telegram:poll” istifadə edin.");
  }
  const client = new TelegramClient(parsed.data.token);
  const key = newWebhookKey();
  try {
    const me = await client.getMe();
    await client.setWebhook(url, key);
    await saveOrganizationBot(parsed.data.token, key, me.username);
    revalidateSettings();
    return ok(undefined, `@${me.username} qoşuldu.`);
  } catch (error) {
    return telegramFailure(error);
  }
}

export async function disconnectBotAction(): Promise<ActionResult> {
  try {
    const token = await getOrganizationBotToken();
    if (token) await new TelegramClient(token).deleteWebhook().catch((error) => console.error("[telegram] deleteWebhook failed", error));
    await clearOrganizationBot();
    revalidateSettings();
    return ok(undefined, "Şirkət botu ayrıldı. İstifadəçilər ümumi botdan istifadə edə bilər.");
  } catch (error) {
    return toActionError(error);
  }
}
