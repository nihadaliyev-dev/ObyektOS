"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { registerAction } from "@/actions/auth";
import { FormError, FormField } from "@/components/forms/form-field";
import { PasswordField } from "@/components/auth/password-field";
import { Button } from "@/components/ui/button";

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(registerAction, null);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="stagger grid gap-4" noValidate>
      <FormError message={state && !state.ok && !fieldErrors ? state.error : null} />
      <FormField name="companyName" label="Şirkətin adı" placeholder="Məs. Bakı Təmir & Dizayn MMC" required errors={fieldErrors?.companyName} />
      <FormField name="fullName" label="Ad və soyad" autoComplete="name" required errors={fieldErrors?.fullName} />
      <FormField name="email" type="email" label="E-poçt" autoComplete="email" required errors={fieldErrors?.email} />
      <PasswordField
        name="password"
        label="Şifrə"
        autoComplete="new-password"
        hint="Ən azı 8 simvol, bir hərf və bir rəqəm."
        required
        errors={fieldErrors?.password}
      />
      <PasswordField name="passwordConfirm" label="Şifrəni təkrarlayın" autoComplete="new-password" required errors={fieldErrors?.passwordConfirm} />
      <Button type="submit" size="lg" className="shine mt-1 h-12 w-full text-[0.95rem]" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="animate-spin" /> Hesab yaradılır...
          </>
        ) : (
          <>
            Hesab yarat <ArrowRight />
          </>
        )}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Artıq hesabınız var?{" "}
        <Link href="/login" className="font-semibold text-foreground underline-offset-4 hover:underline">
          Daxil olun
        </Link>
      </p>
    </form>
  );
}
