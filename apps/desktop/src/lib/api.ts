import { invoke } from "@tauri-apps/api/core";

export interface AddressInfo {
  ip: string;
  url: string;
}

export interface ServerInfo {
  device: string;
  port: number;
  inbox: string;
  addresses: AddressInfo[];
}

export interface FileMeta {
  id: string;
  name: string;
  size: number;
  sha256: string | null;
}

export interface ReceivedFile {
  id: string;
  name: string;
  path: string;
  size: number;
  sha256: string;
  verified: boolean | null;
}

export interface SessionInfo {
  device: string;
  version: string;
  port: number;
  files: FileMeta[];
  received: ReceivedFile[];
}

export const serverInfo = () => invoke<ServerInfo>("server_info");
export const pickAndShare = () => invoke<number>("pick_and_share");
export const sharePaths = (paths: string[]) =>
  invoke<number>("share_paths", { paths });
export const unshare = (id: string) => invoke<boolean>("unshare", { id });
export const reveal = (path: string) => invoke<void>("reveal", { path });

export function apiBase(port: number): string {
  return `http://127.0.0.1:${port}`;
}

export async function fetchSession(port: number): Promise<SessionInfo> {
  const res = await fetch(`${apiBase(port)}/api/session`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<SessionInfo>;
}
