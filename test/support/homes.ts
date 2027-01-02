// A home folder of its own, read by a fresh copy of the loaders.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, vi } from "vitest";

const homes: string[] = [];
afterAll(() => homes.forEach((h) => rmSync(h, { recursive: true, force: true, maxRetries: 3 })));

export function newHome(): string {
  vi.unstubAllEnvs();
  const home = mkdtempSync(join(tmpdir(), "agentmon-home-"));
  homes.push(home);
  pointAt(home);
  return home;
}

export function pointAt(home: string): void {
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  vi.stubEnv("CLAUDE_HOME", join(home, ".claude"));
  vi.stubEnv("CODEX_HOME", join(home, ".codex"));
  vi.stubEnv("OPENCODE_HOME", join(home, ".local/share/opencode"));
  vi.stubEnv("AGENTMON_HOME", join(home, ".agentmon"));
}

/** What a new run would see. */
export async function readHome() {
  vi.resetModules();
  const snap = await (await import("@/lib/cache")).getSnapshot();
  const store = await import("@/lib/ledger/store");
  return { snap, store };
}
