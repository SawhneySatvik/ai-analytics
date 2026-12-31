import fsp from "node:fs/promises";
import path from "node:path";

import { readLogs } from "../ledger/readLogs";
import { CODEX_ARCHIVE_DIR, CODEX_HISTORY_FILE, CODEX_HOME, CODEX_NAMES_FILE, CODEX_SESSIONS_DIR } from "../paths";
import { parseCodexHistory, parseCodexNames } from "./codexParse";
import { statAll, walk } from "./fsutil";
import { mergeFiles } from "./merge";
import type { DiscoverResult, LoaderResult, LogFile, SourceLoader } from "./types";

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

async function listRollouts(): Promise<LogFile[]> {
  return statAll(uniqueRollouts([...(await walk(CODEX_SESSIONS_DIR)), ...(await walk(CODEX_ARCHIVE_DIR))]));
}

/** The same name before and after a rollout is compressed or archived. */
const keyOf = (l: LogFile) => path.basename(l.path).replace(/\.zst$/, "");

async function load(discovered?: DiscoverResult): Promise<LoaderResult> {
  const logs = discovered?.logs ?? (await listRollouts());
  const { files, unread, kept } = await readLogs("codex", CODEX_HOME, logs.map((l) => ({ ...l, key: keyOf(l) })), ({ path: p }) => ({ kind: "codex", path: p, name: path.basename(p) }));

  // Without them, command counts and names stay empty.
  const [history, names] = await Promise.all([CODEX_HISTORY_FILE, CODEX_NAMES_FILE].map((f) => fsp.readFile(f, "utf8").catch(() => "")));
  return mergeFiles(files, { history: parseCodexHistory(history), names: parseCodexNames(names), unread, kept });
}

export const codexLoader: SourceLoader = {
  source: "codex",
  async discover(): Promise<DiscoverResult> {
    return { source: "codex", logs: await listRollouts(), extra: await statAll([CODEX_HISTORY_FILE, CODEX_NAMES_FILE]) };
  },
  load,
};
