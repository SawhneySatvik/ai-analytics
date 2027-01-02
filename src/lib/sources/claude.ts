import fsp from "node:fs/promises";
import path from "node:path";

import { PROJECTS_DIR, HISTORY_FILE, STATS_FILE } from "../paths";
import type { HistoryEntry } from "../types";
import { classifyClaudePath, parseAgentMeta, parseClaudeHistory } from "./claudeParse";
import { statAll, walk } from "./fsutil";
import { mergeFiles } from "./merge";
import type { ParseJob } from "./parseFile";
import { readLogs } from "../ledger/readLogs";
import { readReported } from "../ledger/readReported";
import type { DiscoverResult, LoaderResult, LogFile, SourceLoader } from "./types";

async function load(discovered?: DiscoverResult): Promise<LoaderResult> {
  const logs = discovered?.logs ?? (await listTranscripts());
  const jobFor = async ({ path: file }: LogFile): Promise<ParseJob> => {
    const rel = path.relative(PROJECTS_DIR, file);
    const where = classifyClaudePath(rel);
    return { kind: "claude", path: file, ctx: { file: rel, ...where, agentType: where.isSidechain ? await agentTypeOf(file) : null } };
  };
  const { files, unread, kept } = await readLogs("claude", PROJECTS_DIR, logs.map((l) => ({ ...l, key: path.relative(PROJECTS_DIR, l.path) })), jobFor);

  let history: HistoryEntry[] = [];
  try {
    history = parseClaudeHistory(await fsp.readFile(HISTORY_FILE, "utf8"));
  } catch {
    /* no history file: command counts stay empty */
  }
  return mergeFiles(files, { history, unread, kept, stats: await readReported() });
}

async function listTranscripts(): Promise<LogFile[]> {
  return statAll((await walk(PROJECTS_DIR)).filter((f) => f.endsWith(".jsonl")));
}

/** `agent-x.meta.json` names the subagent type for `agent-x.jsonl`. */
async function agentTypeOf(file: string): Promise<string | null> {
  try {
    return parseAgentMeta(await fsp.readFile(file.replace(/\.jsonl$/, ".meta.json"), "utf8"));
  } catch {
    return null; // most have none
  }
}

export const claudeLoader: SourceLoader = {
  source: "claude",
  async discover(): Promise<DiscoverResult> {
    return { source: "claude", logs: await listTranscripts(), extra: await statAll([HISTORY_FILE, STATS_FILE]) };
  },
  load,
};
