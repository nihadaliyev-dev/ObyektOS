import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { requireUserOrRedirect } from "@/lib/auth";
import { getOrganization } from "@/lib/dal/organization";

export const metadata: Metadata = { title: "Şirkət profili" };

export default async function OnboardingPage() {
  const ctx = await requireUserOrRedirect();
  if (ctx.role !== "OWNER") redirect("/dashboard");
  const org = await getOrganization();

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Addım 2 / 2</p>
      <h2 className="mt-2 text-[2rem] leading-tight font-semibold tracking-[-0.035em]">{org.name}</h2>
      <p className="mt-1 mb-8 text-sm text-muted-foreground">Şirkət rekvizitlərini əlavə edin.</p>
      <OnboardingForm defaults={{ voen: org.voen, phone: org.phone, address: org.address, bankDetails: org.bankDetails }} />
    </div>
  );
}
