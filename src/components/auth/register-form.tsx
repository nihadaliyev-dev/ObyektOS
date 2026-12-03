"use client";

import Link from "next/link";
import { useActionState } from "react";
import { registerAction } from "@/actions/auth";
import { FormError, FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(registerAction, null);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormError message={state && !state.ok && !fieldErrors ? state.error : null} />
      <FormField name="companyName" label="Şirkətin adı" placeholder="Məs. Bakı Təmir & Dizayn MMC" required errors={fieldErrors?.companyName} />
      <FormField name="fullName" label="Ad və soyad" autoComplete="name" required errors={fieldErrors?.fullName} />
      <FormField name="email" type="email" label="E-poçt" autoComplete="email" required errors={fieldErrors?.email} />
      <FormField
        name="password"
        type="password"
        label="Şifrə"
        autoComplete="new-password"
        hint="Ən azı 8 simvol, bir hərf və bir rəqəm."
        required
        errors={fieldErrors?.password}
      />
      <FormField name="passwordConfirm" type="password" label="Şifrəni təkrarlayın" autoComplete="new-password" required errors={fieldErrors?.passwordConfirm} />
      <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
        {pending ? "Hesab yaradılır..." : "Hesab yarat"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Artıq hesabınız var?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Daxil olun
        </Link>
      </p>
    </form>
  );
}
