import { useState } from "react";
import { pickAndShare, unshare, type FileMeta } from "../lib/api";
import { formatBytes, shortHash } from "../lib/format";

interface Props {
  files: FileMeta[];
  onChanged: () => void;
}

/** Files this computer offers to the phones (the outbox). */
export default function SharePanel({ files, onChanged }: Props) {
  const [picking, setPicking] = useState(false);

  const pick = async () => {
    setPicking(true);
    try {
      await pickAndShare();
      onChanged();
    } finally {
      setPicking(false);
    }
  };

  const remove = async (id: string) => {
    await unshare(id);
    onChanged();
  };

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Partager depuis cet ordinateur</h2>
        <button
          type="button"
          onClick={() => void pick()}
          disabled={picking}
          className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white active:opacity-80 disabled:opacity-50 dark:bg-white dark:text-slate-900"
        >
          {picking ? "Sélection…" : "Ajouter des fichiers"}
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Glissez-déposez n'importe où dans la fenêtre, ou choisissez des
        fichiers. Le téléphone les verra instantanément dans « Recevoir ».
      </p>

      {files.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-400 dark:border-slate-700">
          Aucun fichier partagé
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatBytes(f.size)}
                  {f.sha256 ? (
                    <span className="ml-2 font-mono text-[10px] text-slate-400">
                      {shortHash(f.sha256)}
                    </span>
                  ) : (
                    <span className="ml-2 text-[10px] text-slate-400">
                      calcul du hash…
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void remove(f.id)}
                title="Ne plus partager"
                className="shrink-0 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
