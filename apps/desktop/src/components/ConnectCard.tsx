import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import type { ServerInfo } from "../lib/api";
import NetworkGuide from "./NetworkGuide";

interface Props {
  info: ServerInfo | null;
}

/** Network step + the URL QR the phone scans once both devices share a network. */
export default function ConnectCard({ info }: Props) {
  const addresses = useMemo(() => info?.addresses ?? [], [info]);
  const [selectedIp, setSelectedIp] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const current =
    addresses.find((a) => a.ip === selectedIp) ?? addresses[0] ?? null;

  useEffect(() => {
    if (!current) {
      setQr(null);
      return;
    }
    QRCode.toDataURL(current.url, { width: 480, margin: 1 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [current]);

  const copy = () => {
    if (!current) return;
    void navigator.clipboard.writeText(current.url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-900">
      <h2 className="text-base font-semibold">
        <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs text-white dark:bg-white dark:text-slate-900">
          1
        </span>
        Même réseau local
      </h2>
      <NetworkGuide />

      <h2 className="mt-5 text-base font-semibold">
        <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs text-white dark:bg-white dark:text-slate-900">
          2
        </span>
        Le téléphone scanne ce QR
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Appareil photo → la page de la borne s'ouvre dans le navigateur.
        Aucune app à installer sur le téléphone.
      </p>

      {addresses.length === 0 && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Aucune adresse réseau détectée. Connectez d'abord cet ordinateur au
          réseau local (étape 1), le QR apparaîtra ici.
        </p>
      )}

      {qr && current && (
        <div className="mt-3">
          <div className="mx-auto w-fit rounded-2xl bg-white p-3 shadow-inner dark:shadow-none">
            <img src={qr} alt={`QR vers ${current.url}`} className="h-52 w-52" />
          </div>
          <div className="mt-2 flex items-center justify-center gap-2">
            <code className="rounded-lg bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800">
              {current.url}
            </code>
            <button
              type="button"
              onClick={copy}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs text-white active:opacity-80 dark:bg-white dark:text-slate-900"
            >
              {copied ? "Copié ✓" : "Copier"}
            </button>
          </div>
          {addresses.length > 1 && (
            <div className="mt-2 text-center">
              <select
                value={current.ip}
                onChange={(e) => setSelectedIp(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {addresses.map((a) => (
                  <option key={a.ip} value={a.ip}>
                    Interface {a.ip}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-400">
                Plusieurs réseaux détectés — choisissez celui du téléphone.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
