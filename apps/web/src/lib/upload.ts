import { createSHA256 } from "hash-wasm";
import { completeUpload, createUpload, patchChunk, uploadStatus } from "./api";

const CHUNK_SIZE = 8 * 1024 * 1024;
const MAX_RETRIES = 6;

export interface UploadProgress {
  sent: number;
  total: number;
}

export interface UploadResult {
  name: string;
  sha256: string;
  /** true = the server recomputed the hash and it matches ours. */
  verified: boolean;
}

/**
 * Chunked, resumable upload.
 *
 * Each chunk is read from storage once; the SHA-256 folds in exactly the
 * bytes that were sent, and only once the server acknowledged them —
 * retrying a failed chunk therefore never corrupts the digest. On a network
 * cut (or Safari suspending the page) we probe the server for its
 * authoritative offset and resume from there.
 */
export async function uploadFile(
  file: File,
  onProgress: (p: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<UploadResult> {
  const { id } = await createUpload(file.name, file.size);
  const hasher = await createSHA256();
  hasher.init();

  let offset = 0;
  while (offset < file.size) {
    signal?.throwIfAborted();
    const end = Math.min(offset + CHUNK_SIZE, file.size);
    const buf = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    const acked = await sendChunkWithRetry(id, offset, buf);

    if (acked === end) {
      hasher.update(buf);
      offset = end;
    } else {
      // The server is ahead or behind what this page ever sent: another
      // client touched the upload, or state diverged beyond repair.
      throw new Error(
        "Le serveur et la page ne sont plus synchronisés. Relancez l'envoi.",
      );
    }
    onProgress({ sent: offset, total: file.size });
  }

  const digest = hasher.digest("hex");
  const done = await completeWithRetry(id, digest);
  return {
    name: done.name,
    sha256: digest,
    verified: done.verified === true,
  };
}

/** Returns the server-side received count once it advanced past `offset`.
 *  Every non-advancing outcome (error, 409 at the same offset) backs off and
 *  retries — never a hot loop — and gives up after MAX_RETRIES. */
async function sendChunkWithRetry(
  id: string,
  offset: number,
  buf: Uint8Array,
): Promise<number> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await sleep(Math.min(1000 * 2 ** (attempt - 1), 8000));
    }
    try {
      const { received, conflict } = await patchChunk(id, offset, buf);
      if (!conflict || received > offset) return received;
      // 409 at our own offset: a previous attempt still holds the write
      // reservation server-side; back off and retry.
      lastError = new Error("le serveur n'a pas accepté le morceau");
    } catch (err) {
      // Network cut or page suspension: ask the server where it stands.
      lastError = err;
      try {
        const { received } = await uploadStatus(id);
        if (received > offset) return received;
      } catch {
        // Server unreachable right now; keep backing off.
      }
    }
  }
  throw new Error(
    `Envoi interrompu (réseau instable ?) : ${String(lastError ?? "erreur inconnue")}`,
  );
}

/** Finalization is idempotent server-side, so retrying a lost response is
 *  safe and never duplicates the file. */
async function completeWithRetry(id: string, sha256: string) {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await sleep(Math.min(1000 * 2 ** (attempt - 1), 8000));
    }
    try {
      return await completeUpload(id, sha256);
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(
    `Finalisation impossible : ${String(lastError ?? "erreur inconnue")}`,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Keeps the screen on during an upload — iOS suspends the page JS a few
 *  seconds after the screen locks, which would kill the transfer.
 *  NOTE: the Wake Lock API needs a secure context; served over http:// on a
 *  LAN IP it is unavailable, which is why the UI banner telling the user to
 *  keep the screen on is always shown and remains the primary defense. */
export function acquireWakeLock(): () => void {
  let lock: WakeLockSentinel | null = null;
  let released = false;

  const request = async () => {
    try {
      const sentinel = (await navigator.wakeLock?.request("screen")) ?? null;
      if (released) {
        void sentinel?.release().catch(() => {});
        return;
      }
      lock = sentinel;
    } catch {
      // Not supported (http://) or denied: the UI warning still tells the user.
    }
  };
  const onVisible = () => {
    if (!released && document.visibilityState === "visible") void request();
  };

  void request();
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    released = true;
    document.removeEventListener("visibilitychange", onVisible);
    void lock?.release().catch(() => {});
  };
}
