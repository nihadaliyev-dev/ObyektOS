"use client";

import { ArrowRight, Loader2, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "@/actions/auth";
import { PasswordField } from "@/components/auth/password-field";
import { FormError, FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, null);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <div className="stagger grid gap-5">
      <form action={formAction} className="grid gap-4" noValidate>
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <FormError message={state && !state.ok && !fieldErrors ? state.error : null} />
        <FormField
          name="email"
          type="email"
          inputMode="email"
          label="E-poçt"
          autoComplete="email"
          autoCapitalize="none"
          placeholder="ad@sirket.az"
          autoFocus
          required
          errors={fieldErrors?.email}
          className="[&_input]:h-12"
        />
        <PasswordField name="password" label="Şifrə" autoComplete="current-password" required errors={fieldErrors?.password} />
        <Button type="submit" size="lg" className="shine mt-1 h-12 w-full text-[0.95rem]" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="animate-spin" /> Daxil olunur...
            </>
          ) : (
            <>
              Daxil ol <ArrowRight />
            </>
          )}
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> və ya <span className="h-px flex-1 bg-border" />
      </div>

      <Button type="button" variant="outline" size="lg" className="h-12 w-full justify-between" disabled aria-describedby="wa-soon">
        <span className="flex items-center gap-2">
          <MessageCircle className="text-[#25D366]" /> WhatsApp kodu ilə daxil ol
        </span>
        <span id="wa-soon" className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          tezliklə
        </span>
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Hesabınız yoxdur?{" "}
        <Link href="/register" className="font-semibold text-foreground underline-offset-4 hover:underline">
          Şirkəti qeydiyyatdan keçirin
        </Link>
      </p>
    </div>
  );
}
