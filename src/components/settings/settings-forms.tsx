"use client";

import { Unplug } from "lucide-react";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { connectBotAction, disconnectBotAction, updateProfileAction, updateThresholdsAction } from "@/actions/settings";
import { FormError, FormField, TextareaField } from "@/components/forms/form-field";
import { ConfirmDialog, type ClientActionResult, type FormAction } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

/** Inline (non-dialog) Server Action form: field errors inline, toast on success. */
function InlineForm<S extends ClientActionResult>({
  action,
  submitLabel = "Yadda saxla",
  children,
  resetOnSuccess = false,
}: {
  action: FormAction<S>;
  submitLabel?: string;
  children: (errors: Record<string, string[]> | undefined) => ReactNode;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState<S | null, FormData>(action, null);
  const handled = useRef<S | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && handled.current !== state) {
      handled.current = state;
      toast.success(state.message ?? "Yadda saxlanıldı.");
      if (resetOnSuccess) formRef.current?.reset();
    }
  }, [state, resetOnSuccess]);
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <form ref={formRef} action={formAction} className="grid gap-4" noValidate>
      <FormError message={state && !state.ok ? state.error : null} />
      {children(errors)}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Gözləyin..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export interface ProfileValues {
  name: string;
  voen: string;
  phone: string;
  address: string;
  bankDetails: string;
  proposalTerms: string;
  logoUrl: string | null;
}

export function ProfileForm({ values }: { values: ProfileValues }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const shown = preview ?? values.logoUrl;
  return (
    <InlineForm action={updateProfileAction}>
      {(errors) => (
        <>
          <FormField name="name" label="Şirkətin adı" defaultValue={values.name} errors={errors?.name} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="voen" label="VÖEN" inputMode="numeric" placeholder="10 rəqəm" defaultValue={values.voen} errors={errors?.voen} />
            <FormField name="phone" label="Telefon" type="tel" placeholder="+994 12 555 00 00" defaultValue={values.phone} errors={errors?.phone} />
          </div>
          <FormField name="address" label="Ünvan" defaultValue={values.address} errors={errors?.address} />
          <TextareaField name="bankDetails" label="Bank rekvizitləri" placeholder="Bank adı, H/h (IBAN), bank kodu, SWIFT" defaultValue={values.bankDetails} errors={errors?.bankDetails} />
          <TextareaField
            name="proposalTerms"
            label="Kommersiya təklifinin şərtləri"
            rows={4}
            placeholder={"Hər sətirdə bir şərt, məs.:\n30% avans, qalan məbləğ mərhələlər üzrə ödənilir.\nMateriallara 12 ay zəmanət verilir."}
            defaultValue={values.proposalTerms}
            errors={errors?.proposalTerms}
          />
          <p className="-mt-2 text-xs text-muted-foreground">Boş saxlasanız standart şərtlər çap olunur. Təklifin qüvvədə olma tarixi hər zaman əlavə edilir.</p>
          <div className="grid gap-2">
            <Label htmlFor="field-logo">Loqo (PDF kommersiya təklifində)</Label>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-16 w-32 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
                {shown ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private /api/files URL or a local blob preview
                  <img src={shown} alt="Şirkət loqosu" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-xs text-muted-foreground">Loqo yoxdur</span>
                )}
              </div>
              <div className="grid gap-1.5">
                <input
                  id="field-logo"
                  name="logo"
                  type="file"
                  accept="image/png,image/jpeg"
                  className="text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-3 file:py-1.5 file:text-sm file:font-medium"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    setPreview(file ? URL.createObjectURL(file) : null);
                  }}
                />
                {values.logoUrl ? (
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <input type="checkbox" name="removeLogo" className="size-4" /> Loqonu sil
                  </label>
                ) : null}
                {errors?.logo ? <p className="text-xs text-danger">{errors.logo[0]}</p> : <p className="text-xs text-muted-foreground">PNG və ya JPEG, ən çox 2 MB.</p>}
              </div>
            </div>
          </div>
        </>
      )}
    </InlineForm>
  );
}

export function ThresholdsForm({ values }: { values: { priceAnomalyPct: string; qtyAnomalyPct: string; unbudgetedLimitAzn: string } }) {
  return (
    <InlineForm action={updateThresholdsAction}>
      {(errors) => (
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField
            name="priceAnomalyPct"
            label="Qiymət kənarlaşması (%)"
            hint="Vahid qiymət smetadan bu qədər bahadırsa"
            inputMode="decimal"
            defaultValue={values.priceAnomalyPct}
            errors={errors?.priceAnomalyPct}
          />
          <FormField name="qtyAnomalyPct" label="Miqdar kənarlaşması (%)" hint="Ümumi miqdar planı bu qədər aşırsa" inputMode="decimal" defaultValue={values.qtyAnomalyPct} errors={errors?.qtyAnomalyPct} />
          <FormField
            name="unbudgetedLimitAzn"
            label="Smetadan kənar limit (₼)"
            hint="Bu məbləğdən böyük plansız xərc kritikdir"
            inputMode="decimal"
            defaultValue={values.unbudgetedLimitAzn}
            errors={errors?.unbudgetedLimitAzn}
          />
        </div>
      )}
    </InlineForm>
  );
}

export function BotConnectForm() {
  return (
    <InlineForm action={connectBotAction} submitLabel="Botu qoş" resetOnSuccess>
      {(errors) => (
        <FormField
          name="token"
          label="Bot tokeni"
          placeholder="123456789:AA…"
          autoComplete="off"
          spellCheck={false}
          hint="@BotFather → /newbot. Token şifrələnmiş saxlanılır və bir daha göstərilmir."
          errors={errors?.token}
        />
      )}
    </InlineForm>
  );
}

export function BotDisconnectButton({ username }: { username: string | null }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline">
          <Unplug /> Botu ayır
        </Button>
      }
      title="Şirkət botu ayrılsın?"
      description={`${username ? `@${username}` : "Bot"} artıq mesaj qəbul etməyəcək. Bağlı istifadəçilər ümumi ObyektOS botu ilə yenidən /start KOD etməlidir.`}
      confirmLabel="Ayır"
      destructive
      onConfirm={disconnectBotAction}
    />
  );
}
