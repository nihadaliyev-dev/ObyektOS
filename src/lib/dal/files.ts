import "server-only";
import type { SniffedMedia } from "@/lib/media";
import { prisma } from "@/lib/prisma";
import { buildBrandingKey, buildStorageKey, fileUrl, keyFromFileUrl, parseStorageKey, storage, type ProjectFolder, type StoredObject } from "@/lib/storage";
import { getScope, getScopeWith } from "./context";
import { InvalidStateError, NotFoundError } from "./errors";
import { projectScope } from "./scope";

const FOLDER_PERMISSION = { receipts: "expense:create", "site-logs": "sitelog:create" } as const;

/**
 * Stores an upload for a project the caller can access and returns its app URL (`/api/files/…`).
 * The media type must already be sniffed from the bytes; the folder decides the required permission.
 */
export async function storeProjectFile(projectId: string, folder: ProjectFolder, body: Buffer, media: SniffedMedia): Promise<string> {
  const ctx = await getScopeWith(FOLDER_PERMISSION[folder]);
  if (folder === "site-logs" && media.kind !== "image") throw new InvalidStateError("Not an image", "Yalnız şəkil faylı yükləmək olar.");
  const project = await prisma.project.findFirst({ where: { id: projectId, ...projectScope(ctx) }, select: { id: true } });
  if (!project) throw new NotFoundError("Project");
  const key = buildStorageKey(ctx.organizationId, project.id, folder, media.ext);
  await storage().put(key, body, media.mime);
  return fileUrl(key);
}

/** Stores a new company logo (PNG/JPEG — the formats the PDF renderer supports) and returns its app URL. */
export async function storeBrandingFile(body: Buffer, media: SniffedMedia): Promise<string> {
  const ctx = await getScopeWith("settings:manage");
  if (media.mime !== "image/png" && media.mime !== "image/jpeg") throw new InvalidStateError("Logo format", "Loqo PNG və ya JPEG formatında olmalıdır.");
  const key = buildBrandingKey(ctx.organizationId, media.ext);
  await storage().put(key, body, media.mime);
  return fileUrl(key);
}

/**
 * Reads a stored file if the caller belongs to the owning organization AND (for project documents)
 * can see the project — foremen: assigned projects only. Branding is visible to every member.
 * Every mismatch is reported as "not found".
 */
export async function readProjectFile(key: string): Promise<StoredObject> {
  const ctx = await getScope();
  const parsed = parseStorageKey(key);
  if (!parsed || parsed.organizationId !== ctx.organizationId) throw new NotFoundError("File");
  if (parsed.projectId) {
    const project = await prisma.project.findFirst({ where: { id: parsed.projectId, ...projectScope(ctx) }, select: { id: true } });
    if (!project) throw new NotFoundError("File");
  }
  const object = await storage().get(key);
  if (!object) throw new NotFoundError("File");
  return object;
}

/**
 * Best-effort removal of files this app stored (e.g. after a failed save or a deleted log).
 * External URLs and keys of other organizations are ignored. Never throws: a leftover file is
 * preferable to failing the user's action after the database work succeeded.
 */
export async function discardStoredFiles(urls: readonly string[]): Promise<void> {
  const ctx = await getScope();
  await Promise.all(
    urls.map(async (url) => {
      const key = keyFromFileUrl(url);
      if (!key || parseStorageKey(key)?.organizationId !== ctx.organizationId) return;
      try {
        await storage().delete(key);
      } catch (error) {
        console.error("[storage] failed to delete", key, error);
      }
    }),
  );
}
