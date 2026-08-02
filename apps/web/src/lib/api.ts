export interface FileMeta {
  id: string;
  name: string;
  size: number;
  sha256: string | null;
}

export interface SessionInfo {
  device: string;
  version: string;
  port: number;
  files: FileMeta[];
}

async function asJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => "")}`);
  }
  return res.json() as Promise<T>;
}

export function fetchSession(): Promise<SessionInfo> {
  return fetch("/api/session").then((r) => asJson<SessionInfo>(r));
}

export function createUpload(
  name: string,
  size: number,
): Promise<{ id: string; received: number }> {
  return fetch("/api/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, size }),
  }).then((r) => asJson(r));
}

export function uploadStatus(
  id: string,
): Promise<{ received: number; completed: boolean }> {
  return fetch(`/api/uploads/${id}`).then((r) => asJson(r));
}

/** Sends one chunk. Returns the server-side received count, or the
 *  authoritative offset when the server answers 409 (resume point). */
export async function patchChunk(
  id: string,
  offset: number,
  chunk: Uint8Array,
): Promise<{ received: number; conflict: boolean }> {
  const res = await fetch(`/api/uploads/${id}`, {
    method: "PATCH",
    headers: { "X-Upload-Offset": String(offset) },
    body: chunk as unknown as BodyInit,
  });
  if (res.status === 409) {
    const body = (await res.json()) as { received: number };
    return { received: body.received, conflict: true };
  }
  const body = await asJson<{ received: number }>(res);
  return { received: body.received, conflict: false };
}

export interface CompletedUpload {
  id: string;
  name: string;
  size: number;
  sha256: string;
  verified: boolean | null;
}

export function completeUpload(
  id: string,
  sha256: string,
): Promise<CompletedUpload> {
  return fetch(`/api/uploads/${id}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sha256 }),
  }).then((r) => asJson(r));
}
