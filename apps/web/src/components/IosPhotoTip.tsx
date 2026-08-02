/**
 * iOS converts HEIC photos to lossy JPEG when picked from the photo library
 * in Safari — a system behavior with no setting to disable it. Going through
 * the Files app is the only path that preserves the original bytes.
 */
export default function IosPhotoTip() {
  return (
    <details className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 open:pb-3 dark:bg-amber-950 dark:text-amber-200">
      <summary className="cursor-pointer font-semibold">
        📸 Photos iPhone : pour une qualité 100 % originale, lisez ceci
      </summary>
      <div className="mt-2 space-y-1.5">
        <p>
          Si vous choisissez une photo via « Photothèque », iOS la convertit
          en JPEG (perte de qualité). Pour envoyer l'original exact :
        </p>
        <ol className="list-decimal space-y-1 pl-4">
          <li>
            Ouvrez <strong>Photos</strong>, sélectionnez vos photos, touchez{" "}
            <strong>Partager</strong>
          </li>
          <li>
            Choisissez <strong>« Enregistrer dans Fichiers »</strong> (pas de
            copier-coller : il convertit aussi)
          </li>
          <li>
            Revenez ici, touchez « Choisir des fichiers… » puis{" "}
            <strong>« Choisir un fichier » → app Fichiers</strong>
          </li>
        </ol>
        <p className="text-[11px] opacity-80">
          Les vidéos, elles, partent en qualité originale directement.
        </p>
      </div>
    </details>
  );
}
