// Where the numbers come from. `agentmon web` asks the command that is running on
// this computer; the hosted site has only what this browser is shown (hosted.ts).
// Either way the page ends up with one snapshot and works out the rest itself.

import { useSyncExternalStore } from "react";

import type { CardWords } from "../lib/cards";
import type { Finding } from "../lib/browser/finding";
import type { Checkup } from "../lib/doctor";
import type { Snapshot } from "../lib/types";
import { fromWire, type Wire } from "../lib/wire";

/** A folder being read in this browser. */
export interface Reading {
  name: string;
  /** Logs come across while still looking through it. */
  found: number;
  /** Bytes read of those there are, and logs. `total` is 0 until they are all found. */
  bytes: number;
  total: number;
  files: number;
  of: number;
  /** The days counted so far, for the page to draw. */
  days: Map<string, [tokens: number, late: number]>;
}

export interface Data {
  /** opening: before the first numbers. connect: the hosted site has nothing to count yet. */
  state: "opening" | "connect" | "ready";
  snap: Snapshot | null;
  from: "computer" | "folder" | "files" | "demo";
  /** When the logs were last read. */
  readAt: number;
  busy: boolean;
  progress: { done: number; total: number } | null;
  /** The two below are the hosted site's: how far a folder has got, and what the last try came to when not to numbers. */
  reading: Reading | null;
  finding: Finding | null;
  error: string | null;
  /** The ledger is on, so deleted logs still count. */
  remembers: boolean;
}

const EMPTY: Data = { state: "opening", snap: null, from: "computer", readAt: 0, busy: false, progress: null, reading: null, finding: null, error: null, remembers: false };
let data = EMPTY;
const listeners = new Set<() => void>();

export const current = () => data;
export function set(change: Partial<Data>): void {
  data = { ...data, ...change };
  for (const tell of listeners) tell();
}
const subscribe = (tell: () => void) => (listeners.add(tell), () => void listeners.delete(tell));
export const useData = () => useSyncExternalStore(subscribe, current);

// ── this computer ────────────────────────────────────────────────────────────

const STOPPED = "agentmon is no longer running. Start it again with npx agentmon@latest web, then read again.";
let etag = "";

async function ask(path: string, headers: Record<string, string> = {}): Promise<Response> {
  const res = await fetch(path, { headers, cache: "no-store" }).catch(() => {
    throw new Error(STOPPED);
  });
  if (!res.ok && res.status !== 304) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `agentmon answered with error ${res.status}`);
  return res;
}

/** Read again. The server looks at which logs changed, so asking when none did costs little. */
export async function readComputer(): Promise<void> {
  if (data.busy) return;
  set({ busy: true });
  // A first run reads every log there is, which can take a while.
  const watch = data.snap ? 0 : window.setInterval(() => void ask("/api/progress").then(async (r) => data.busy && set({ progress: await r.json() })).catch(() => {}), 400);
  try {
    const res = await ask("/api/snapshot", etag ? { "if-none-match": etag } : {});
    if (res.status !== 304) {
      const wire = (await res.json()) as Wire;
      set({ snap: fromWire(wire), remembers: res.headers.get("x-agentmon-ledger") === "on" });
      etag = res.headers.get("etag") ?? "";
    }
    set({ state: "ready", readAt: Date.now(), error: null });
  } catch (e) {
    set({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    window.clearInterval(watch);
    set({ busy: false, progress: null });
  }
}

export const readCheckup = async (): Promise<Checkup> => (await ask("/api/coverage")).json();
/** What this person's agent wrote for the cards of a period, or null. */
export const readWords = (period: string): Promise<CardWords | null> => ask(`/api/words?period=${encodeURIComponent(period)}`).then((r) => r.json(), () => null);
