// What each answer used, one line per request, in a file for each run. The source "serve"
// reads it back. No prompt, no answer, and nothing about the app that asked.

import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";

import { SERVE_DIR } from "@core/paths";
import type { Served } from "@core/sources/serve";

/** Starts a file with the first request, so that a run without any leaves nothing. */
export function counts(started: Date, pid: number): (s: Served) => void {
  const file = path.join(SERVE_DIR, `${started.toISOString().replace(/[:.]/g, "-")}-${pid}.jsonl`);
  return (s) => {
    try {
      mkdirSync(SERVE_DIR, { recursive: true, mode: 0o700 });
      appendFileSync(file, `${JSON.stringify(s)}\n`, { mode: 0o600 });
    } catch {
      /* the answer matters more than its count */
    }
  };
}
