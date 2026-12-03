"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_TEXT_LENGTH, MIN_TEXT_LENGTH } from "@/lib/ai/extractor";
import { AiProviderError } from "@/lib/ai/providers";
import { maxBytesFor, sniffMedia, type MediaKind } from "@/lib/media";
import { can } from "@/lib/auth/permissions";
import { getScope } from "@/lib/dal/context";
import { intakeExpenses, redactIntakeResult, type IntakeInput, type IntakeResultDTO } from "@/lib/services/receipt-intake";
import { zId } from "@/lib/validation/common";
import { fail, ok, toActionError, type ActionResult } from "./_result";

const IntakeFieldsSchema = z.object({
  projectId: zId,
  mode: z.enum(["image", "audio", "text"]),
});

const KIND_LABEL: Record<MediaKind, string> = { image: "Şəkil", audio: "Səs faylı" };

async function readUpload(formData: FormData, expected: MediaKind): Promise<IntakeInput | { error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: expected === "image" ? "Qaimə şəklini seçin." : "Səsli mesajı yazın və ya fayl seçin." };
  const max = maxBytesFor(expected);
  if (file.size > max) return { error: `${KIND_LABEL[expected]} ${Math.round(max / 1024 / 1024)} MB-dan böyük olmamalıdır.` };
  const data = Buffer.from(await file.arrayBuffer());
  const media = sniffMedia(data);
  if (!media || media.kind !== expected) {
    return { error: expected === "image" ? "Yalnız JPEG, PNG və ya WebP şəkil qəbul olunur." : "Səs formatı tanınmadı (OGG, WebM, MP3, M4A, WAV)." };
  }
  return { kind: expected, data, media };
}

/**
 * "AI Qaimə / Səs Yüklə": analyses a receipt photo, voice note or typed text and files every line
 * as a pending expense of one batch. Returns the itemized result for the uploader to show.
 */
export async function analyzeExpensesAction(formData: FormData): Promise<ActionResult<IntakeResultDTO>> {
  const fields = IntakeFieldsSchema.safeParse({ projectId: formData.get("projectId"), mode: formData.get("mode") });
  if (!fields.success) return fail("Obyekt seçilməyib.");
  const { projectId, mode } = fields.data;

  let input: IntakeInput;
  if (mode === "text") {
    const text = String(formData.get("text") ?? "").trim();
    if (text.length < MIN_TEXT_LENGTH || text.length > MAX_TEXT_LENGTH) return fail(`Mətn ${MIN_TEXT_LENGTH}–${MAX_TEXT_LENGTH} simvol olmalıdır.`);
    input = { kind: "text", text };
  } else {
    const upload = await readUpload(formData, mode);
    if ("error" in upload) return fail(upload.error);
    input = upload;
  }

  try {
    const ctx = await getScope();
    const full = await intakeExpenses(projectId, input, "WEB");
    const result = can(ctx.role, "finance:view") ? full : redactIntakeResult(full);
    revalidatePath("/dashboard");
    revalidatePath("/approvals");
    revalidatePath(`/projects/${projectId}`);
    const count = result.lines.length;
    return ok(result, `${count} xərc sətri təsdiqə göndərildi.`);
  } catch (error) {
    if (error instanceof AiProviderError) return fail(error.messageAz);
    return toActionError(error);
  }
}
