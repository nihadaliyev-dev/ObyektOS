"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "@/actions/auth";
import { FormError, FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, null);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <FormError message={state && !state.ok && !fieldErrors ? state.error : null} />
      <FormField name="email" type="email" label="E-poçt" autoComplete="email" placeholder="ad@sirket.az" required errors={fieldErrors?.email} />
      <FormField name="password" type="password" label="Şifrə" autoComplete="current-password" required errors={fieldErrors?.password} />
      <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
        {pending ? "Daxil olunur..." : "Daxil ol"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Hesabınız yoxdur?{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          Şirkəti qeydiyyatdan keçirin
        </Link>
      </p>
    </form>
  );
}
