import { useEffect, useRef, useState } from "react";
import { formatBytes, shortHash } from "../lib/format";
import { isAndroid, isIOS } from "../lib/platform";
import { acquireWakeLock, uploadFile } from "../lib/upload";
import IosPhotoTip from "./IosPhotoTip";

interface QueueItem {
  key: string;
  file: File;
  status: "pending" | "uploading" | "done" | "error";
  sent: number;
  sha256?: string;
  verified?: boolean;
  error?: string;
}

export default function SendPanel() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const busyRef = useRef(false);

  const patch = (key: string, changes: Partial<QueueItem>) => {
    setQueue((q) => q.map((it) => (it.key === key ? { ...it, ...changes } : it)));
  };

  const enqueue = (files: FileList | null) => {
    if (!files?.length) return;
    const items: QueueItem[] = Array.from(files).map((file, i) => ({
      key: `${Date.now()}-${i}-${file.name}`,
      file,
      status: "pending",
      sent: 0,
    }));
    setQueue((q) => [...q, ...items]);
  };

  // Sequential worker: one file at a time uses the radio link best.
  useEffect(() => {
    const next = queue.find((it) => it.status === "pending");
    if (!next || busyRef.current) return;
    busyRef.current = true;
    const releaseWakeLock = acquireWakeLock();

    patch(next.key, { status: "uploading" });
    uploadFile(next.file, (p) => patch(next.key, { sent: p.sent }))
      .then((res) =>
        patch(next.key, {
          status: "done",
          sent: next.file.size,
          sha256: res.sha256,
          verified: res.verified,
        }),
      )
      .catch((err: unknown) =>
        patch(next.key, { status: "error", error: String(err) }),
      )
      .finally(() => {
        releaseWakeLock();
        busyRef.current = false;
        // Re-render so the effect picks up the next pending item.
        setQueue((q) => [...q]);
      });
  }, [queue]);

  const retry = (key: string) => patch(key, { status: "pending", sent: 0, error: undefined });

  const uploading = queue.some((it) => it.status === "uploading");

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-slate-900">
      <h2 className="mb-1 text-base font-semibold">Envoyer</h2>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
        Les fichiers sont transmis tels quels, octet pour octet, puis vérifiés
        par SHA-256.
      </p>

      {isIOS && <IosPhotoTip />}
      {isAndroid && (
        <p className="mb-3 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-200">
          Choisissez vos fichiers depuis le <strong>stockage local</strong>{" "}
          (app Fichiers), pas depuis Google Drive ou Photos « cloud » — sans
          Internet, ces sources échouent.
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          enqueue(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="w-full rounded-xl border-2 border-dashed border-slate-300 px-4 py-5 text-sm font-medium text-slate-600 active:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:active:bg-slate-800"
      >
        Choisir des fichiers…
      </button>

      {uploading && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          ⚠️ Gardez l'écran allumé et cette page ouverte pendant l'envoi —
          verrouiller le téléphone couperait le transfert.
        </p>
      )}

      {queue.length > 0 && (
        <ul className="mt-4 space-y-3">
          {queue.map((it) => (
            <li key={it.key} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-sm font-medium">
                  {it.file.name}
                </p>
                <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                  {formatBytes(it.file.size)}
                </span>
              </div>

              {it.status === "uploading" && (
                <div className="mt-2">
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full bg-slate-900 transition-all dark:bg-white"
                      style={{
                        width: `${it.file.size ? Math.round((it.sent / it.file.size) * 100) : 100}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {formatBytes(it.sent)} / {formatBytes(it.file.size)}
                  </p>
                </div>
              )}

              {it.status === "done" && it.verified === true && (
                <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                  ✓ Reçu et vérifié{" "}
                  {it.sha256 && (
                    <span className="font-mono text-[10px] text-slate-400">
                      {shortHash(it.sha256)}
                    </span>
                  )}
                </p>
              )}
              {it.status === "done" && it.verified !== true && (
                <div className="mt-1 flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-xs text-red-600 dark:text-red-400">
                    ⚠️ Vérification d'intégrité échouée — le fichier reçu est
                    suspect, renvoyez-le.
                  </p>
                  <button
                    type="button"
                    onClick={() => retry(it.key)}
                    className="shrink-0 rounded-lg bg-slate-900 px-3 py-1 text-xs text-white dark:bg-white dark:text-slate-900"
                  >
                    Réessayer
                  </button>
                </div>
              )}

              {it.status === "error" && (
                <div className="mt-1 flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-xs text-red-600 dark:text-red-400">
                    {it.error}
                  </p>
                  <button
                    type="button"
                    onClick={() => retry(it.key)}
                    className="shrink-0 rounded-lg bg-slate-900 px-3 py-1 text-xs text-white dark:bg-white dark:text-slate-900"
                  >
                    Réessayer
                  </button>
                </div>
              )}

              {it.status === "pending" && (
                <p className="mt-1 text-xs text-slate-400">En attente…</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
