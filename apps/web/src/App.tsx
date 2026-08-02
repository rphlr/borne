import { useCallback, useEffect, useState } from "react";
import ReceivePanel from "./components/ReceivePanel";
import SendPanel from "./components/SendPanel";
import { fetchSession, type SessionInfo } from "./lib/api";

export default function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState(false);

  const refresh = useCallback(() => {
    fetchSession()
      .then((s) => {
        setSession(s);
        setError(false);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    refresh();
    // Live refresh when the host adds/removes files; EventSource reconnects
    // by itself after a network hiccup. Progress events (one per 8 MiB chunk,
    // broadcast to everyone) must NOT trigger a refetch storm.
    const events = new EventSource("/api/events");
    events.onmessage = (msg) => {
      try {
        const type = (JSON.parse(msg.data as string) as { type?: string }).type;
        if (type === "outbox-changed") refresh();
      } catch {
        refresh();
      }
    };
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    const poll = setInterval(refresh, 15000);
    return () => {
      events.close();
      window.removeEventListener("focus", onFocus);
      clearInterval(poll);
    };
  }, [refresh]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
        <header className="mb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-xl text-white dark:bg-white dark:text-slate-900">
              ⇄
            </div>
            <div>
              <h1 className="text-xl font-bold leading-tight">Borne</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {session
                  ? `Connecté à « ${session.device} »`
                  : error
                    ? "Borne injoignable — vérifiez le Wi-Fi"
                    : "Connexion…"}
              </p>
            </div>
            <span
              className={`ml-auto h-2.5 w-2.5 rounded-full ${
                session && !error ? "bg-emerald-500" : "bg-amber-500"
              }`}
              aria-hidden
            />
          </div>
          <p className="mt-3 rounded-xl bg-slate-200/70 px-3 py-2 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-400">
            « Pas de connexion Internet » est normal : le transfert est 100 %
            local. Restez sur ce réseau Wi-Fi pendant l'échange.
          </p>
        </header>

        <main className="space-y-6">
          <ReceivePanel files={session?.files ?? []} />
          <SendPanel />
        </main>

        <footer className="mt-10 text-center text-xs text-slate-400 dark:text-slate-600">
          Borne v{session?.version ?? "…"} — transfert sans Internet, sans
          compression, vérifié par SHA-256
        </footer>
      </div>
    </div>
  );
}
