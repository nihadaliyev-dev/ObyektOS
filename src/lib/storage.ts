import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from "@aws-sdk/client-s3";
import { storageEnv, type StorageEnv } from "@/lib/env";

/**
 * Pluggable private file storage: S3 / Cloudflare R2 in production, a local folder in development.
 *
 * Receipts and site photos are business documents, so nothing is served from a public bucket or
 * `public/`. Every object lives under `org/<organizationId>/projects/<projectId>/…` and is read back
 * through `/api/files/<key>`, which re-checks the session and project access on every request.
 */
export interface StoredObject {
  body: Buffer;
  contentType: string;
}

export interface StorageAdapter {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

export type ProjectFolder = "receipts" | "site-logs";
export type FileFolder = ProjectFolder | "branding";

/**
 * The only key shapes the file route accepts:
 *   org/<cuid>/projects/<cuid>/(receipts|site-logs)/<yyyy>/<mm>/<uuid>.<ext>   — project documents
 *   org/<cuid>/branding/<yyyy>/<mm>/<uuid>.<ext>                               — company logo
 */
const PROJECT_KEY = /^org\/([a-z0-9]{20,40})\/projects\/([a-z0-9]{20,40})\/(receipts|site-logs)\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp|ogg|webm|wav|mp3|m4a)$/;
const BRANDING_KEY = /^org\/([a-z0-9]{20,40})\/branding\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export const FILE_ROUTE_PREFIX = "/api/files/";

export type ParsedKey =
  | { organizationId: string; projectId: string; folder: ProjectFolder }
  | { organizationId: string; projectId: null; folder: "branding" };

export function parseStorageKey(key: string): ParsedKey | null {
  const p = PROJECT_KEY.exec(key);
  if (p) return { organizationId: p[1]!, projectId: p[2]!, folder: p[3] as ProjectFolder };
  const b = BRANDING_KEY.exec(key);
  if (b) return { organizationId: b[1]!, projectId: null, folder: "branding" };
  return null;
}

function datedName(ext: string, now: Date): string {
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${yyyy}/${mm}/${randomUUID()}.${ext}`;
}

export function buildStorageKey(organizationId: string, projectId: string, folder: ProjectFolder, ext: string, now = new Date()): string {
  const key = `org/${organizationId}/projects/${projectId}/${folder}/${datedName(ext, now)}`;
  if (!parseStorageKey(key)) throw new Error("Invalid storage key components");
  return key;
}

export function buildBrandingKey(organizationId: string, ext: string, now = new Date()): string {
  const key = `org/${organizationId}/branding/${datedName(ext, now)}`;
  if (!parseStorageKey(key)) throw new Error("Invalid storage key components");
  return key;
}

export const fileUrl = (key: string) => `${FILE_ROUTE_PREFIX}${key}`;

/** Inverse of `fileUrl` for URLs this app produced; anything else (external links) returns null. */
export function keyFromFileUrl(url: string): string | null {
  if (!url.startsWith(FILE_ROUTE_PREFIX)) return null;
  const key = url.slice(FILE_ROUTE_PREFIX.length);
  return parseStorageKey(key) ? key : null;
}

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  ogg: "audio/ogg",
  webm: "audio/webm",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
};

export function contentTypeForKey(key: string): string {
  return CONTENT_TYPES[key.slice(key.lastIndexOf(".") + 1)] ?? "application/octet-stream";
}

export class LocalStorage implements StorageAdapter {
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  /** Keys are validated before they reach the filesystem; the resolve check is a second fence. */
  private resolve(key: string): string {
    if (!parseStorageKey(key)) throw new Error("Invalid storage key");
    const full = path.resolve(this.root, ...key.split("/"));
    if (!full.startsWith(this.root + path.sep)) throw new Error("Invalid storage key");
    return full;
  }

  /** The content type is derived from the key's extension on read, so it is not persisted here. */
  async put(key: string, body: Buffer, _contentType?: string): Promise<void> {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body, { flag: "wx" });
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      return { body: await readFile(this.resolve(key)), contentType: contentTypeForKey(key) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }
}

/** Minimal surface of S3Client used here, so tests can pass a fake. */
export interface S3Like {
  send: S3Client["send"];
}

export class S3Storage implements StorageAdapter {
  constructor(
    private readonly client: S3Like,
    private readonly bucket: string,
  ) {}

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (!parseStorageKey(key)) throw new Error("Invalid storage key");
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }

  async get(key: string): Promise<StoredObject | null> {
    if (!parseStorageKey(key)) throw new Error("Invalid storage key");
    try {
      const out = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!out.Body) return null;
      return { body: Buffer.from(await out.Body.transformToByteArray()), contentType: out.ContentType ?? contentTypeForKey(key) };
    } catch (error) {
      if (error instanceof S3ServiceException && (error.name === "NoSuchKey" || error.$metadata.httpStatusCode === 404)) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    if (!parseStorageKey(key)) throw new Error("Invalid storage key");
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

export function createStorage(env: StorageEnv): StorageAdapter {
  if (env.STORAGE_PROVIDER === "s3") {
    const client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      // R2 / MinIO style endpoints need path-style addressing.
      forcePathStyle: Boolean(env.S3_ENDPOINT),
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
    });
    return new S3Storage(client, env.S3_BUCKET!);
  }
  return new LocalStorage(env.LOCAL_STORAGE_DIR);
}

let instance: StorageAdapter | null = null;

export function storage(): StorageAdapter {
  instance ??= createStorage(storageEnv());
  return instance;
}
