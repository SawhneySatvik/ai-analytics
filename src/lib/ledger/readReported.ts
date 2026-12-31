// Claude Code's own count, through the ledger: each reading is saved, so a day it drops
// later, or the whole file, still counts. The file itself is only ever read.

import { readFile } from "node:fs/promises";

import { CLAUDE_HOME, STATS_FILE } from "../paths";
import { readStats, recordOf, rowsOf, type StatsRecord } from "../reported";
import { rootName } from "./readLogs";
import { withLedger } from "./store";

export async function readReported(): Promise<StatsRecord | null> {
  let problem: string | null = null;
  const text = await readFile(STATS_FILE, "utf8").catch((e: NodeJS.ErrnoException) => {
    problem = e.code === "ENOENT" ? "is gone" : "could not be opened";
    return null;
  });
  const read = text == null ? null : readStats(text, Date.now());
  if (read && "problem" in read) problem = read.problem;
  const now = read && "days" in read ? rowsOf(read) : [];
  const root = rootName(CLAUDE_HOME);
  const known = await withLedger((l) => {
    if (now.length) l.report("claude", root, now);
    return l.reported("claude", root);
  });
  // Without a ledger there is only what the file says today.
  const rows = known ?? now;
  // Most people who never had the file are not missing anything.
  return rows.length || problem !== "is gone" ? recordOf(rows, problem) : null;
}
