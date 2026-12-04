"use server";

import { Prisma } from "@prisma/client";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { completeOnboarding } from "@/lib/dal/organization";
import { demoLoginEmail } from "@/lib/demo";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, consumeRateLimit, recordFailure, resetRateLimit } from "@/lib/rate-limit";
import { LoginSchema, OnboardingSchema, RegisterSchema } from "@/lib/validation/auth";
import { fail, formDataToObject, toActionError, validationFail, type FormState } from "./_result";

const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const REGISTER_LIMIT = 5;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const DEMO_LIMIT = 20;
const DEMO_WINDOW_MS = 60 * 60 * 1000;

/** Best-effort client IP (first X-Forwarded-For hop set by the reverse proxy). */
async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
}

/** Only allow same-site relative redirects after login (prevents open redirects). */
function safeNextPath(value: FormDataEntryValue | null): string {
  if (typeof value !== "string") return "/dashboard";
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/dashboard";
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = LoginSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  const { email, password } = parsed.data;

  const limitKey = `login:${email}`;
  const limit = await checkRateLimit(limitKey, LOGIN_LIMIT);
  if (!limit.allowed) {
    return fail(`Çox sayda uğursuz cəhd. ${Math.ceil(limit.retryAfterSeconds / 60)} dəqiqə sonra yenidən yoxlayın.`);
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, organizationId: true, passwordHash: true, isActive: true },
  });
  const passwordOk = await verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !passwordOk) {
    await recordFailure(limitKey, LOGIN_WINDOW_MS);
    return fail("E-poçt və ya şifrə yanlışdır.");
  }
  if (!user.isActive) return fail("Hesabınız deaktiv edilib. Şirkət rəhbərinə müraciət edin.");

  await resetRateLimit(limitKey);
  await createSession(user);
  redirect(safeNextPath(formData.get("next")));
}

/** One-click sign-in to the seeded demo company (see src/lib/demo.ts for when it is enabled). */
export async function demoLoginAction(_prev: FormState): Promise<FormState> {
  const email = demoLoginEmail();
  if (!email) return fail("Demo hesab hazırda aktiv deyil.");

  const quota = await consumeRateLimit(`demo:${await clientIp()}`, DEMO_LIMIT, DEMO_WINDOW_MS);
  if (!quota.allowed) return fail(`Çox sayda cəhd. ${Math.ceil(quota.retryAfterSeconds / 60)} dəqiqə sonra yenidən yoxlayın.`);

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, organizationId: true, isActive: true },
  });
  if (!user || !user.isActive) return fail("Demo hesab hələ hazır deyil. Demo məlumatları yükləmək üçün `npm run db:seed` işlədin.");

  await createSession(user);
  redirect("/dashboard");
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = RegisterSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  const { companyName, fullName, email, password } = parsed.data;

  // Every sign-up creates a tenant: cap automated mass registration per client IP.
  const quota = await consumeRateLimit(`register:${await clientIp()}`, REGISTER_LIMIT, REGISTER_WINDOW_MS);
  if (!quota.allowed) return fail(`Çox sayda qeydiyyat cəhdi. ${Math.ceil(quota.retryAfterSeconds / 60)} dəqiqə sonra yenidən yoxlayın.`);

  const passwordHash = await hashPassword(password);
  let user: { id: string; organizationId: string };
  try {
    user = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({ data: { name: companyName }, select: { id: true } });
      return tx.user.create({
        data: { organizationId: org.id, email, passwordHash, fullName, role: "OWNER" },
        select: { id: true, organizationId: true },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return fail("Bu e-poçt artıq qeydiyyatdan keçib.", { email: ["Bu e-poçt artıq qeydiyyatdan keçib."] });
    }
    return toActionError(error);
  }

  await createSession(user);
  redirect("/onboarding");
}

export async function completeOnboardingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = OnboardingSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await completeOnboarding(parsed.data);
  } catch (error) {
    return toActionError(error);
  }
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}
