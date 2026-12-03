"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { listCatalogItems } from "@/lib/dal/catalog";
import { bulkInsertEstimateItems, createEstimateItem, deleteEstimateItem, updateEstimateItem } from "@/lib/dal/estimates";
import { getProject } from "@/lib/dal/projects";
import { generateEstimate } from "@/lib/engines/estimate-generator";
import { EstimateItemInputSchema } from "@/lib/validation/domain";
import { zArea, zCheckbox } from "@/lib/validation/common";
import { formDataToObject, ok, toActionError, validationFail, type ActionResult, type FormState } from "./_result";

const revalidate = (projectId: string) => {
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
  revalidatePath("/dashboard");
};

export async function createEstimateItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get("projectId") ?? "");
  const parsed = EstimateItemInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await createEstimateItem(projectId, parsed.data);
    revalidate(projectId);
    return ok(undefined, "Smeta sətri əlavə edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateEstimateItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const itemId = String(formData.get("id") ?? "");
  const parsed = EstimateItemInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const { projectId } = await updateEstimateItem(itemId, parsed.data);
    revalidate(projectId);
    return ok(undefined, "Smeta sətri yeniləndi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteEstimateItemAction(itemId: string): Promise<ActionResult> {
  try {
    const { projectId } = await deleteEstimateItem(itemId);
    revalidate(projectId);
    return ok(undefined, "Smeta sətri silindi.");
  } catch (error) {
    return toActionError(error);
  }
}

const GenerateSchema = z.object({
  projectId: z.string().min(1),
  areaSqm: zArea("Sahə (m²)"),
  packageType: z.enum(["ECONOMY", "STANDARD", "PREMIUM"], { error: "Paket seçin." }),
  replaceExisting: zCheckbox,
});

/** 5-minute auto-estimate: area × catalog multipliers → estimate lines. */
export async function generateEstimateAction(_prev: FormState<{ count: number }>, formData: FormData): Promise<FormState<{ count: number }>> {
  const parsed = GenerateSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  const { projectId, areaSqm, packageType, replaceExisting } = parsed.data;
  try {
    const [project, catalog] = await Promise.all([getProject(projectId), listCatalogItems()]);
    const result = generateEstimate({ areaSqm, packageType, catalog, stages: project.stages });
    if (result.lines.length === 0) {
      return { ok: false, error: "Kataloqda bu paket üçün m² əmsalı olan element yoxdur." };
    }
    const { count } = await bulkInsertEstimateItems(projectId, result.lines, { replaceExisting });
    revalidate(projectId);
    return ok({ count }, `${count} smeta sətri yaradıldı.`);
  } catch (error) {
    return toActionError(error);
  }
}
