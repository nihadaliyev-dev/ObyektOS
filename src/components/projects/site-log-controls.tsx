"use client";

import { Copy, ImagePlus, Loader2, MessageCircle, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { createSiteLogAction, deleteSiteLogAction, setSiteLogVisibilityAction } from "@/actions/finance";
import { regeneratePortalTokenAction, setPortalEnabledAction } from "@/actions/projects";
import { FormField, SelectField, TextareaField } from "@/components/forms/form-field";
import { ConfirmDialog, FormDialog, useAction } from "@/components/shared/form-dialog";
import { prepareImage } from "@/components/shared/image-prep";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toDateInput } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function SiteLogDialog({ projectId, stages }: { projectId: string; stages: { id: string; name: string }[] }) {
  return (
    <FormDialog
      trigger={
        <Button>
          <Plus /> Hesabat əlavə et
        </Button>
      }
      title="Gündəlik hesabat"
      description="Hesabat əvvəlcə gizli saxlanılır. Müştəri portalında göstərmək üçün açarı aktivləşdirin."
      action={createSiteLogAction}
      submitLabel="Əlavə et"
    >
      {(errors) => (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField name="stageId" label="Mərhələ" defaultValue="" errors={errors?.stageId}>
              <option value="">— Ümumi —</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </SelectField>
            <FormField name="logDate" type="date" label="Tarix" defaultValue={toDateInput(new Date())} errors={errors?.logDate} />
          </div>
          <TextareaField
            name="summary"
            label="Görülən işlər"
            placeholder="Elektrik naqilləri çəkilib bitdi, qutular quraşdırıldı."
            errors={errors?.summary}
            required
          />
          <PhotoPicker name="photos" errors={errors?.photos} />
        </>
      )}
    </FormDialog>
  );
}

export const MAX_SITE_LOG_PHOTOS = 10;

/**
 * Photo selector for a native <form>: photos are downscaled in the browser, previewed, and placed
 * into a hidden <input type="file"> (via DataTransfer) so the surrounding Server Action form posts them.
 */
function PhotoPicker({ name, errors }: { name: string; errors?: string[] }) {
  const hidden = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hidden.current) return;
    const dt = new DataTransfer();
    photos.forEach((p) => dt.items.add(p.file));
    hidden.current.files = dt.files;
  }, [photos]);
  // Revoke previews on unmount.
  const latest = useRef(photos);
  latest.current = photos;
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const add = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    const room = MAX_SITE_LOG_PHOTOS - photos.length;
    const prepared = await Promise.all(
      files.slice(0, room).map(async (f, i) => {
        const blob = await prepareImage(f);
        const file = blob instanceof File ? blob : new File([blob], `photo-${Date.now()}-${i}.jpg`, { type: blob.type });
        return { file, url: URL.createObjectURL(file) };
      }),
    );
    setPhotos((prev) => [...prev, ...prepared]);
    setBusy(false);
  };

  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">Şəkillər</span>
      <input ref={hidden} type="file" name={name} multiple className="hidden" tabIndex={-1} aria-hidden />
      <div className="grid grid-cols-4 gap-2">
        {photos.map((p) => (
          <div key={p.url} className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
            <img src={p.url} alt="" className="size-full object-cover" />
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(p.url);
                setPhotos((prev) => prev.filter((x) => x !== p));
              }}
              className="absolute top-1 right-1 rounded-full bg-background/90 p-0.5 shadow"
              aria-label="Şəkli sil"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        {photos.length < MAX_SITE_LOG_PHOTOS ? (
          <label className="grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed text-muted-foreground transition-colors hover:border-primary hover:text-foreground">
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
            <span className="sr-only">Şəkil əlavə et</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              multiple
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const picked = [...(e.target.files ?? [])];
                e.target.value = "";
                void add(picked);
              }}
            />
          </label>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">Ən çox {MAX_SITE_LOG_PHOTOS} şəkil · JPEG, PNG, WebP</p>
      {errors?.length ? <p className="text-sm text-danger">{errors[0]}</p> : null}
    </div>
  );
}

export function SiteLogVisibilitySwitch({ logId, visible }: { logId: string; visible: boolean }) {
  const toggle = useAction(setSiteLogVisibilityAction);
  return (
    <label className="flex items-center gap-2 text-sm">
      <Switch checked={visible} disabled={toggle.pending} onCheckedChange={(next) => toggle.run(logId, next)} aria-label="Müştəriyə göstər" />
      <span className={visible ? "font-medium" : "text-muted-foreground"}>Müştəriyə göstər</span>
    </label>
  );
}

export function DeleteSiteLogButton({ logId }: { logId: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Hesabatı sil" className="text-muted-foreground hover:text-danger">
          <Trash2 />
        </Button>
      }
      title="Hesabat silinsin?"
      description="Hesabat və onun şəkilləri birdəfəlik silinəcək."
      confirmLabel="Sil"
      destructive
      onConfirm={() => deleteSiteLogAction(logId)}
    />
  );
}

interface PortalProps {
  projectId: string;
  enabled: boolean;
  url: string;
  clientName: string;
  clientPhone: string;
  projectName: string;
}

/** WhatsApp wants international digits only: "+994 50 123 45 67" → "994501234567"; local "050…" → "99450…". */
function waNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("994")) return digits;
  if (digits.startsWith("0")) return `994${digits.slice(1)}`;
  return digits;
}

export function PortalManager({ projectId, enabled, url, clientName, clientPhone, projectName }: PortalProps) {
  const toggle = useAction(setPortalEnabledAction);
  const [copied, setCopied] = useState(false);
  const message = `Hörmətli ${clientName}, "${projectName}" obyektinizdə görülən işləri, şəkilləri və ödəniş tarixçəsini bu keçiddən izləyə bilərsiniz: ${url}`;
  const waHref = `https://wa.me/${waNumber(clientPhone)}?text=${encodeURIComponent(message)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Keçid kopyalandı.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Kopyalamaq alınmadı — keçidi əl ilə seçin.");
    }
  };

  return (
    <div className="space-y-4">
      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-medium">Portal aktivdir</span>
          <span className="block text-xs text-muted-foreground">Bağlı olduqda keçid 404 qaytarır.</span>
        </span>
        <Switch checked={enabled} disabled={toggle.pending} onCheckedChange={(next) => toggle.run(projectId, next)} aria-label="Müştəri portalı" />
      </label>

      <div className="flex gap-2">
        <Input readOnly value={url} className="h-9 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Portal keçidi" />
        <Button variant="outline" size="icon-lg" onClick={copy} aria-label="Keçidi kopyala">
          <Copy className={copied ? "text-success" : undefined} />
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {enabled ? (
          <a href={waHref} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants(), "bg-[#1f8f4e] text-white hover:bg-[#1f8f4e]/90")}>
            <MessageCircle /> WhatsApp-da göndər
          </a>
        ) : (
          <Button disabled>
            <MessageCircle /> WhatsApp-da göndər
          </Button>
        )}
        <ConfirmDialog
          trigger={
            <Button variant="outline">
              <RefreshCw /> Yeni keçid yarat
            </Button>
          }
          title="Yeni keçid yaradılsın?"
          description="Köhnə keçid dərhal işləməyəcək. Yeni keçidi müştəriyə yenidən göndərməlisiniz."
          confirmLabel="Yenilə"
          onConfirm={() => regeneratePortalTokenAction(projectId)}
        />
      </div>
    </div>
  );
}
