import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useCallback, useEffect, useState } from "react";
import ConnectCard from "./components/ConnectCard";
import InboxPanel from "./components/InboxPanel";
import SharePanel from "./components/SharePanel";
import {
  apiBase,
  fetchSession,
  serverInfo,
  sharePaths,
  type ServerInfo,
  type SessionInfo,
} from "./lib/api";

export interface InboxProgress {
  id: string;
  name: string;
  received: number;
  size: number;
}

export default function App() {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [progress, setProgress] = useState<Map<string, InboxProgress>>(new Map());

  const refresh = useCallback((port: number) => {
    fetchSession(port)
      .then(setSession)
      .catch(() => {});
  }, []);

  // The embedded server needs a moment to bind at startup (it also retries a
  // random port when 17777 is taken); past ~5 s, report the failure.
  useEffect(() => {
    let cancelled = false;
    const tryInfo = (attempt: number) => {
      serverInfo()
        .then((i) => {
          if (cancelled) return;
          if (i.port === 0) {
            if (attempt < 20) {
              setTimeout(() => tryInfo(attempt + 1), 250);
            } else {
              setFailed(true);
            }
            return;
          }
          setInfo(i);
          refresh(i.port);
        })
        .catch(() => {
          if (cancelled) return;
          if (attempt < 20) {
            setTimeout(() => tryInfo(attempt + 1), 250);
          } else {
            setFailed(true);
          }
        });
    };
    tryInfo(0);
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  // Live events: refresh lists, track inbox progress bars.
  useEffect(() => {
    if (!info) return;
    const events = new EventSource(`${apiBase(info.port)}/api/events`);
    events.onmessage = (msg) => {
      try {
        const ev = JSON.parse(msg.data as string) as Record<string, unknown>;
        if (ev.type === "inbox-progress" || ev.type === "inbox-started") {
          const p: InboxProgress = {
            id: String(ev.id),
            name: String(ev.name),
            received: Number(ev.received ?? 0),
            size: Number(ev.size ?? 0),
          };
          setProgress((m) => new Map(m).set(p.id, p));
          return;
        }
        if (ev.type === "inbox-complete") {
          const file = ev.file as { id?: string } | undefined;
          setProgress((m) => {
            const next = new Map(m);
            if (file?.id) next.delete(file.id);
            return next;
          });
        }
        refresh(info.port);
      } catch {
        refresh(info.port);
      }
    };
    return () => events.close();
  }, [info, refresh]);

  // Files dropped anywhere on the window are shared.
  useEffect(() => {
    if (!info) return;
    const webview = getCurrentWebview();
    const unlisten = webview.onDragDropEvent((event) => {
      if (event.payload.type === "drop" && event.payload.paths.length > 0) {
        void sharePaths(event.payload.paths).then(() => refresh(info.port));
      }
    });
    return () => {
      void unlisten.then((f) => f());
    };
  }, [info, refresh]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-5xl px-6 py-6">
        <header className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-xl text-white dark:bg-white dark:text-slate-900">
            ⇄
          </div>
          <div>
            <h1 className="text-xl font-bold leading-tight">Borne</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Transfert local — sans Internet, sans Bluetooth, sans routeur
            </p>
          </div>
          <span
            className={`ml-auto flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${
              info
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                : failed
                  ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                  : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                info ? "bg-emerald-500" : failed ? "bg-red-500" : "bg-amber-500"
              }`}
            />
            {info
              ? `Borne active — port ${info.port}`
              : failed
                ? "Serveur non démarré — relancez l'app"
                : "Démarrage…"}
          </span>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <ConnectCard info={info} />
          </div>
          <div className="space-y-6 lg:col-span-3">
            <SharePanel
              files={session?.files ?? []}
              onChanged={() => info && refresh(info.port)}
            />
            <InboxPanel
              inbox={info?.inbox ?? ""}
              received={session?.received ?? []}
              progress={[...progress.values()]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
