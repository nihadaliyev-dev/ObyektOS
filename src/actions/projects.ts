"use server";

import type { ProjectStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createProject,
  deleteProject,
  regeneratePortalToken,
  setPortalEnabled,
  setProjectStatus,
  updateProject,
  updateStageProgress,
} from "@/lib/dal/projects";
import { ProjectInputSchema, ProjectStatusEnum, StageProgressSchema } from "@/lib/validation/domain";
import { formDataToObject, ok, toActionError, validationFail, type ActionResult, type FormState } from "./_result";

const revalidateProject = (id?: string) => {
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/projects/${id}`);
};

export async function createProjectAction(_prev: FormState<{ id: string }>, formData: FormData): Promise<FormState<{ id: string }>> {
  const parsed = ProjectInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const project = await createProject(parsed.data);
    revalidateProject(project.id);
    return ok({ id: project.id }, "Obyekt yaradıldı.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateProjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = z.string().min(1).safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: "Obyekt tapılmadı." };
  const parsed = ProjectInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    await updateProject(id.data, parsed.data);
    revalidateProject(id.data);
    return ok(undefined, "Obyekt yeniləndi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function setProjectStatusAction(projectId: string, status: ProjectStatus): Promise<ActionResult> {
  const parsed = ProjectStatusEnum.safeParse(status);
  if (!parsed.success) return { ok: false, error: "Status yanlışdır." };
  try {
    await setProjectStatus(projectId, parsed.data);
    revalidateProject(projectId);
    return ok(undefined, "Status yeniləndi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteProjectAction(projectId: string): Promise<ActionResult> {
  try {
    await deleteProject(projectId);
    revalidateProject();
    return ok(undefined, "Obyekt silindi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateStageProgressAction(stageId: string, progressPct: number): Promise<ActionResult> {
  const parsed = StageProgressSchema.safeParse({ stageId, progressPct });
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const { projectId } = await updateStageProgress(parsed.data.stageId, parsed.data.progressPct);
    revalidateProject(projectId);
    return ok(undefined, "Mərhələ yeniləndi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function setPortalEnabledAction(projectId: string, enabled: boolean): Promise<ActionResult> {
  try {
    await setPortalEnabled(projectId, enabled);
    revalidateProject(projectId);
    return ok(undefined, enabled ? "Müştəri portalı aktivdir." : "Müştəri portalı bağlandı.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function regeneratePortalTokenAction(projectId: string): Promise<ActionResult<{ token: string }>> {
  try {
    const token = await regeneratePortalToken(projectId);
    revalidateProject(projectId);
    return ok({ token }, "Yeni keçid yaradıldı. Köhnə keçid artıq işləmir.");
  } catch (error) {
    return toActionError(error);
  }
}
