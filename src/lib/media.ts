/**
 * Upload type detection from file content (magic bytes), never from the client-supplied
 * name or MIME type. Pure — safe to unit test and to share with the storage layer.
 */

export type MediaKind = "image" | "audio";

export interface SniffedMedia {
  kind: MediaKind;
  mime: string;
  ext: string;
}

/** Hard caps per upload. Phone photos are downscaled in the browser; these only bound abuse. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const ascii = (buf: Uint8Array, start: number, end: number) => String.fromCharCode(...buf.subarray(start, end));

export function sniffMedia(buf: Uint8Array): SniffedMedia | null {
  if (buf.length < 12) return null;
  // Images
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: "image", mime: "image/jpeg", ext: "jpg" };
  if (buf[0] === 0x89 && ascii(buf, 1, 4) === "PNG") return { kind: "image", mime: "image/png", ext: "png" };
  if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 12) === "WEBP") return { kind: "image", mime: "image/webp", ext: "webp" };
  // Audio
  if (ascii(buf, 0, 4) === "OggS") return { kind: "audio", mime: "audio/ogg", ext: "ogg" };
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { kind: "audio", mime: "audio/webm", ext: "webm" };
  if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 12) === "WAVE") return { kind: "audio", mime: "audio/wav", ext: "wav" };
  if (ascii(buf, 0, 3) === "ID3" || (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0)) return { kind: "audio", mime: "audio/mpeg", ext: "mp3" };
  // ISO base media (m4a / mp4 audio from iOS and Safari's MediaRecorder): "ftyp" box at offset 4.
  if (ascii(buf, 4, 8) === "ftyp") return { kind: "audio", mime: "audio/mp4", ext: "m4a" };
  return null;
}

export function maxBytesFor(kind: MediaKind): number {
  return kind === "image" ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES;
}
