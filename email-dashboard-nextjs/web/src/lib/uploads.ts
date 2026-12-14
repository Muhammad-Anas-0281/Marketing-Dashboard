import "server-only";
import path from "node:path";

/** Absolute path of an archived upload, refusing anything outside UPLOAD_DIR. */
export function resolveStored(stored: string | null): string | null {
  if (!stored) return null;
  const root = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "/data/uploads");
  const full = path.resolve(/*turbopackIgnore: true*/ root, stored);
  return full.startsWith(root + path.sep) ? full : null;
}

export function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
