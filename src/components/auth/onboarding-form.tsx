"use client";

import Link from "next/link";
import { useActionState } from "react";
import { completeOnboardingAction } from "@/actions/auth";
import { FormError, FormField, TextareaField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";

interface OnboardingDefaults {
  voen: string | null;
  phone: string | null;
  address: string | null;
  bankDetails: string | null;
}

export function OnboardingForm({ defaults }: { defaults: OnboardingDefaults }) {
  const [state, formAction, pending] = useActionState(completeOnboardingAction, null);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormError message={state && !state.ok && !fieldErrors ? state.error : null} />
      <FormField name="voen" label="VÖEN" inputMode="numeric" placeholder="10 rəqəm" defaultValue={defaults.voen ?? ""} errors={fieldErrors?.voen} />
      <FormField name="phone" type="tel" label="Telefon" placeholder="+994 12 555 00 00" defaultValue={defaults.phone ?? ""} errors={fieldErrors?.phone} />
      <FormField name="address" label="Ünvan" placeholder="Bakı ş., ..." defaultValue={defaults.address ?? ""} errors={fieldErrors?.address} />
      <TextareaField
        name="bankDetails"
        label="Bank rekvizitləri"
        placeholder="Bank adı, H/h (IBAN), bank kodu, SWIFT"
        defaultValue={defaults.bankDetails ?? ""}
        errors={fieldErrors?.bankDetails}
      />
      <p className="text-xs text-muted-foreground">Bu məlumatlar PDF kommersiya təkliflərində göstəriləcək. Sonradan Tənzimləmələr bölməsindən dəyişə bilərsiniz.</p>
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" className="h-10 flex-1" disabled={pending}>
          {pending ? "Yadda saxlanılır..." : "Davam et"}
        </Button>
        <Link href="/dashboard" className="text-sm font-medium text-muted-foreground hover:text-foreground">
          Keç
        </Link>
      </div>
    </form>
  );
}
