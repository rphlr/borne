import { useState } from "react";

type Scenario = "phone" | "windows" | "mac";

const IS_MAC = navigator.userAgent.includes("Mac");

/**
 * Who creates the Wi-Fi network. Verified constraints drive the order:
 * a phone hotspot needs zero exotic APIs (recommended), Windows can host a
 * soft-AP, macOS cannot create a clean AP anymore (guided/expert only).
 */
export default function NetworkGuide() {
  const [scenario, setScenario] = useState<Scenario>("phone");

  return (
    <div className="mt-2">
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800">
        {(
          [
            ["phone", "Le téléphone crée le réseau"],
            ["windows", "Borne Windows"],
            ["mac", "Mac"],
          ] as [Scenario, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setScenario(key)}
            className={`flex-1 rounded-lg px-2 py-1.5 font-medium transition ${
              scenario === key
                ? "bg-white shadow-sm dark:bg-slate-700"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-2 space-y-1.5 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        {scenario === "phone" && (
          <>
            <p className="font-medium text-slate-800 dark:text-slate-200">
              Recommandé — aucune configuration sur l'ordinateur.
            </p>
            <ol className="list-decimal space-y-1 pl-4">
              <li>
                <strong>Android</strong> : Paramètres → Point d'accès mobile
                (ou l'app compagnon Borne, sans carte SIM) —{" "}
                <strong>iPhone</strong> : Réglages → Partage de connexion
                (nécessite une SIM active ; aucune donnée mobile n'est
                consommée, le transfert reste local).
              </li>
              <li>Connectez cet ordinateur au Wi-Fi du téléphone.</li>
              <li>Le QR ci-dessous apparaît → scannez-le avec le téléphone.</li>
            </ol>
          </>
        )}
        {scenario === "windows" && (
          <>
            <p className="font-medium text-slate-800 dark:text-slate-200">
              Le PC Windows diffuse son propre Wi-Fi local (sans Internet).
            </p>
            <ol className="list-decimal space-y-1 pl-4">
              <li>
                Paramètres → Réseau → <strong>Point d'accès mobile</strong>{" "}
                (si Windows refuse sans Internet, la création automatique
                arrive dans une prochaine version de Borne).
              </li>
              <li>Le téléphone rejoint ce réseau (QR Wi-Fi ou mot de passe).</li>
              <li>Puis scannez le QR de la borne ci-dessous.</li>
            </ol>
          </>
        )}
        {scenario === "mac" && (
          <>
            <p className="font-medium text-slate-800 dark:text-slate-200">
              {IS_MAC
                ? "Ce Mac ne peut pas créer de réseau fiable (limitation macOS)."
                : "macOS ne peut pas créer de réseau fiable."}
            </p>
            <p>
              Apple a retiré les réseaux « d'ordinateur à ordinateur », et le
              Partage Internet sans Internet est fragile (bug connu : mot de
              passe ignoré). Utilisez plutôt le hotspot du téléphone (onglet
              1) — le Mac s'y connecte, tout le reste est identique.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
