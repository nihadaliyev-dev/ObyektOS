"use server";

import { revalidatePath } from "next/cache";
import { createCatalogItem, deleteCatalogItem, updateCatalogItem } from "@/lib/dal/catalog";
import { discardStoredFiles, storeProjectFile } from "@/lib/dal/files";
import { createClientPayment, deleteClientPayment } from "@/lib/dal/payments";
import { createSiteLog, deleteSiteLog, setSiteLogVisibility } from "@/lib/dal/site-logs";
import { addLedgerEntry, createWorker, deleteLedgerEntry, setWorkerActive, updateWorker } from "@/lib/dal/workers";
import {
  CatalogItemInputSchema,
  ClientPaymentInputSchema,
  SiteLogInputSchema,
  WorkerInputSchema,
  WorkerLedgerInputSchema,
} from "@/lib/validation/domain";
import { MAX_IMAGE_BYTES, sniffMedia, type SniffedMedia } from "@/lib/media";
import { fail, formDataToObject, ok, toActionError, validationFail, type ActionResult, type FormState } from "./_result";

const revalidateProject = (projectId: string) => {
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
  revalidatePath("/dashboard");
};

/* ---------- Client payments ---------- */

export async function createPaymentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ClientPaymentInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const payment = await createClientPayment(parsed.data);
    revalidateProject(payment.projectId);
    return ok(undefined, "Ödəniş qeyd edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function deletePaymentAction(paymentId: string): Promise<ActionResult> {
  try {
    const { projectId } = await deleteClientPayment(paymentId);
    revalidateProject(projectId);
    return ok(undefined, "Ödəniş silindi.");
  } catch (error) {
    return toActionError(error);
  }
}

/* ---------- Workers & ledger ---------- */

export async function createWorkerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = WorkerInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await createWorker(parsed.data);
    revalidatePath("/workers");
    return ok(undefined, "Usta əlavə edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateWorkerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const parsed = WorkerInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await updateWorker(id, parsed.data);
    revalidatePath("/workers");
    return ok(undefined, "Usta məlumatları yeniləndi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function setWorkerActiveAction(workerId: string, isActive: boolean): Promise<ActionResult> {
  try {
    await setWorkerActive(workerId, isActive);
    revalidatePath("/workers");
    return ok(undefined, isActive ? "Usta aktivləşdirildi." : "Usta deaktiv edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function addLedgerEntryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = WorkerLedgerInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const entry = await addLedgerEntry(parsed.data);
    revalidateProject(entry.projectId);
    revalidatePath("/workers");
    return ok(undefined, "Əməliyyat qeyd edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteLedgerEntryAction(entryId: string): Promise<ActionResult> {
  try {
    const { projectId } = await deleteLedgerEntry(entryId);
    revalidateProject(projectId);
    revalidatePath("/workers");
    return ok(undefined, "Əməliyyat silindi.");
  } catch (error) {
    return toActionError(error);
  }
}

/* ---------- Catalog ---------- */

export async function createCatalogItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = CatalogItemInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await createCatalogItem(parsed.data);
    revalidatePath("/catalog");
    return ok(undefined, "Kataloqa əlavə edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateCatalogItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const parsed = CatalogItemInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await updateCatalogItem(id, parsed.data);
    revalidatePath("/catalog");
    return ok(undefined, "Kataloq elementi yeniləndi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteCatalogItemAction(id: string): Promise<ActionResult> {
  try {
    await deleteCatalogItem(id);
    revalidatePath("/catalog");
    return ok(undefined, "Kataloq elementi silindi.");
  } catch (error) {
    return toActionError(error);
  }
}

/* ---------- Daily site logs ---------- */

const MAX_SITE_LOG_PHOTOS = 10;

/** Reads and sniffs uploaded site photos; returns a message instead of throwing. */
async function readSitePhotos(formData: FormData): Promise<{ files: { data: Buffer; media: SniffedMedia }[] } | { error: string }> {
  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_SITE_LOG_PHOTOS) return { error: `Ən çox ${MAX_SITE_LOG_PHOTOS} şəkil.` };
  const out: { data: Buffer; media: SniffedMedia }[] = [];
  for (const file of files) {
    if (file.size > MAX_IMAGE_BYTES) return { error: "Hər şəkil 8 MB-dan böyük olmamalıdır." };
    const data = Buffer.from(await file.arrayBuffer());
    const media = sniffMedia(data);
    if (!media || media.kind !== "image") return { error: "Yalnız JPEG, PNG və ya WebP şəkil qəbul olunur." };
    out.push({ data, media });
  }
  return { files: out };
}

export async function createSiteLogAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = SiteLogInputSchema.safeParse({ ...formDataToObject(formData), photoUrls: [] });
  if (!parsed.success) return validationFail(parsed.error);
  const photos = await readSitePhotos(formData);
  if ("error" in photos) return fail(photos.error, { photos: [photos.error] });

  const stored: string[] = [];
  try {
    for (const p of photos.files) stored.push(await storeProjectFile(parsed.data.projectId, "site-logs", p.data, p.media));
    const log = await createSiteLog({ ...parsed.data, photoUrls: stored });
    revalidateProject(log.projectId);
    return ok(undefined, "Hesabat əlavə edildi. Müştəriyə göstərmək üçün açarı aktivləşdirin.");
  } catch (error) {
    if (stored.length > 0) await discardStoredFiles(stored);
    return toActionError(error);
  }
}

export async function setSiteLogVisibilityAction(logId: string, visible: boolean): Promise<ActionResult> {
  try {
    const { projectId } = await setSiteLogVisibility(logId, visible);
    revalidateProject(projectId);
    return ok(undefined, visible ? "Hesabat müştəriyə göstərilir." : "Hesabat müştəridən gizlədildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteSiteLogAction(logId: string): Promise<ActionResult> {
  try {
    const { projectId, photoUrls } = await deleteSiteLog(logId);
    await discardStoredFiles(photoUrls);
    revalidateProject(projectId);
    return ok(undefined, "Hesabat silindi.");
  } catch (error) {
    return toActionError(error);
  }
}
