import fsp from "node:fs/promises";
import path from "node:path";

import { CODEX_ARCHIVE_DIR, CODEX_HISTORY_FILE, CODEX_SESSIONS_DIR } from "../paths";
import type { HistoryEntry } from "../types";
import { parseCodexHistory } from "./codexParse";
import { walk } from "./fsutil";
import { mergeFiles } from "./merge";
import type { ParseJob } from "./parseFile";
import { parseAll } from "./pool";
import type { DiscoverResult, LoaderResult, SourceLoader } from "./types";

// Codex writes sessions/YYYY/MM/DD/rollout-<time>-<thread>.jsonl, compresses old
// ones to .jsonl.zst, and moves archived threads to archived_sessions/.
const ROLLOUT = /^rollout-.*\.jsonl(\.zst)?$/;

/** One path per rollout: a file caught mid-compression or mid-archive exists twice. */
export function uniqueRollouts(paths: string[]): string[] {
  const byName = new Map<string, string>();
  for (const p of [...paths].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const name = path.basename(p);
    if (!ROLLOUT.test(name)) continue;
    const stem = name.replace(/\.zst$/, "");
    if (!byName.has(stem)) byName.set(stem, p);
  }
  return [...byName.values()].sort();
}

async function listRollouts(): Promise<string[]> {
  return uniqueRollouts([...(await walk(CODEX_SESSIONS_DIR)), ...(await walk(CODEX_ARCHIVE_DIR))]);
}

async function load(discovered?: DiscoverResult): Promise<LoaderResult> {
  const paths = discovered?.sigPaths ?? (await listRollouts());
  const { files, unread } = await parseAll(
    "codex",
    paths.map((p): ParseJob => ({ kind: "codex", path: p, name: path.basename(p) })),
  );

  let history: HistoryEntry[] = [];
  try {
    history = parseCodexHistory(await fsp.readFile(CODEX_HISTORY_FILE, "utf8"));
  } catch {
    /* no history file: command counts stay empty */
  }
  return mergeFiles(files, { history, unread });
}

export const codexLoader: SourceLoader = {
  source: "codex",
  async discover(): Promise<DiscoverResult> {
    const sigPaths = await listRollouts();
    return { source: "codex", present: sigPaths.length > 0, sigPaths, historyPaths: [CODEX_HISTORY_FILE] };
  },
  load,
};
