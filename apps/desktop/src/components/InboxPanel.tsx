import type { InboxProgress } from "../App";
import { reveal, type ReceivedFile } from "../lib/api";
import { formatBytes, shortHash } from "../lib/format";

interface Props {
  inbox: string;
  received: ReceivedFile[];
  progress: InboxProgress[];
}

/** Files arriving from phones, with live progress and integrity status. */
export default function InboxPanel({ inbox, received, progress }: Props) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Reçus</h2>
        {inbox && (
          <button
            type="button"
            onClick={() => void reveal(inbox)}
            className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            title={inbox}
          >
            Ouvrir le dossier
          </button>
        )}
      </div>

      {progress.length === 0 && received.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-400 dark:border-slate-700">
          Les fichiers envoyés par les téléphones apparaîtront ici
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {progress.map((p) => (
            <li key={p.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div className="flex items-center gap-2 text-sm">
                <p className="min-w-0 flex-1 truncate font-medium">{p.name}</p>
                <span className="shrink-0 text-xs text-slate-500">
                  {formatBytes(p.received)} / {formatBytes(p.size)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-slate-900 transition-all dark:bg-white"
                  style={{
                    width: `${p.size ? Math.round((p.received / p.size) * 100) : 0}%`,
                  }}
                />
              </div>
            </li>
          ))}
          {[...received].reverse().map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    {formatBytes(f.size)}
                  </span>
                  {f.verified === true && (
                    <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                      ✓ intégrité vérifiée
                    </span>
                  )}
                  {f.verified === false && (
                    <span className="ml-2 text-red-600 dark:text-red-400">
                      ⚠️ hash divergent
                    </span>
                  )}
                  <span className="ml-2 font-mono text-[10px] text-slate-400">
                    {shortHash(f.sha256)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void reveal(f.path)}
                className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white active:opacity-80 dark:bg-white dark:text-slate-900"
              >
                Afficher
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
