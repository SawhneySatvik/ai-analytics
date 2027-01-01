// Where the numbers come from. `agentmon web` asks the command that is running on
// this computer; the hosted site has only what this browser is shown (hosted.ts).
// Either way the page ends up with one snapshot and works out the rest itself.

import { useSyncExternalStore } from "react";

import type { CardWords } from "../lib/cards";
import type { Checkup } from "../lib/doctor";
import { fromWire, type Wire } from "../lib/wire";
import { current, set, subscribe } from "./state";

export { current, set, type Data, type Reading } from "./state";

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
  if (current().busy) return;
  set({ busy: true });
  // A first run reads every log there is, which can take a while.
  const watch = current().snap ? 0 : window.setInterval(() => void ask("/api/progress").then(async (r) => current().busy && set({ progress: await r.json() })).catch(() => {}), 400);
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
