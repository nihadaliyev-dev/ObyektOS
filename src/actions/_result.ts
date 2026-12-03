import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { isDalError } from "@/lib/dal/errors";

/** Uniform return shape for Server Actions used with `useActionState`. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type FormState<T = undefined> = ActionResult<T> | null;

export function ok<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message };
}

export function fail(error: string, fieldErrors?: Record<string, string[]>): { ok: false; error: string; fieldErrors?: Record<string, string[]> } {
  return { ok: false, error, fieldErrors };
}

export function validationFail(error: z.ZodError): { ok: false; error: string; fieldErrors: Record<string, string[]> } {
  const flat = z.flattenError(error);
  const fieldErrors: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(flat.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) fieldErrors[key] = messages as string[];
  }
  const first = flat.formErrors[0] ?? Object.values(fieldErrors)[0]?.[0] ?? "Məlumatları yoxlayın.";
  return { ok: false, error: first, fieldErrors };
}

/**
 * Converts any thrown error into a user-facing Azerbaijani message.
 * Unknown errors are logged server-side and never leak internals to the client.
 */
export function toActionError(error: unknown): { ok: false; error: string } {
  if (isDalError(error)) return { ok: false, error: error.messageAz };
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return { ok: false, error: "Bu məlumat artıq mövcuddur." };
    if (error.code === "P2025") return { ok: false, error: "Məlumat tapılmadı." };
  }
  console.error("[action] unexpected error", error);
  return { ok: false, error: "Gözlənilməz xəta baş verdi. Zəhmət olmasa yenidən cəhd edin." };
}

export function formDataToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}
