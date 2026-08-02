import type { FileMeta } from "../lib/api";
import { formatBytes, shortHash } from "../lib/format";

interface Props {
  files: FileMeta[];
}

/** Files offered by the host. Downloads are plain HTTP links: Safari's
 *  download manager keeps them running even when the screen locks. */
export default function ReceivePanel({ files }: Props) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-slate-900">
      <h2 className="mb-1 text-base font-semibold">Recevoir</h2>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
        Fichiers proposés par la borne. Sur iPhone, ils arrivent dans
        Fichiers &gt; Téléchargements.
      </p>

      {files.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-400 dark:border-slate-700">
          Aucun fichier proposé pour l'instant
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatBytes(f.size)}
                  {f.sha256 && (
                    <span className="ml-2 font-mono text-[10px] text-slate-400">
                      {shortHash(f.sha256)}
                    </span>
                  )}
                </p>
              </div>
              <a
                href={`/api/files/${f.id}`}
                download={f.name}
                className="shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white active:opacity-80 dark:bg-white dark:text-slate-900"
              >
                Télécharger
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
