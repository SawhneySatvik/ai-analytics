import fsp from "node:fs/promises";
import path from "node:path";

import { PROJECTS_DIR, HISTORY_FILE } from "../paths";
import type { HistoryEntry } from "../types";
import { classifyClaudePath, parseAgentMeta, parseClaudeHistory } from "./claudeParse";
import { walk } from "./fsutil";
import { mergeFiles } from "./merge";
import type { ParseJob } from "./parseFile";
import { parseAll } from "./pool";
import type { DiscoverResult, LoaderResult, SourceLoader } from "./types";

async function load(discovered?: DiscoverResult): Promise<LoaderResult> {
  const all = discovered?.sigPaths ?? (await listTranscripts());
  const agentTypes = await readAgentTypes(all);
  const jobs = all.map((file): ParseJob => {
    const rel = path.relative(PROJECTS_DIR, file);
    return {
      kind: "claude",
      path: file,
      ctx: { file: rel, ...classifyClaudePath(rel), agentType: agentTypes.get(file) ?? null },
    };
  });
  const { files, unread } = await parseAll("claude", jobs);

  let history: HistoryEntry[] = [];
  try {
    history = parseClaudeHistory(await fsp.readFile(HISTORY_FILE, "utf8"));
  } catch {
    /* no history file: command counts stay empty */
  }
  return mergeFiles(files, { history, unread });
}

async function listTranscripts(): Promise<string[]> {
  return (await walk(PROJECTS_DIR)).filter((f) => f.endsWith(".jsonl"));
}

/** `agent-x.meta.json` names the subagent type for `agent-x.jsonl`. */
async function readAgentTypes(transcripts: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(
    transcripts.map(async (file) => {
      if (path.relative(PROJECTS_DIR, file).split(path.sep).length === 2) return;
      try {
        const type = parseAgentMeta(await fsp.readFile(file.replace(/\.jsonl$/, ".meta.json"), "utf8"));
        if (type) out.set(file, type);
      } catch {
        /* most sidechains have no meta file */
      }
    }),
  );
  return out;
}

export const claudeLoader: SourceLoader = {
  source: "claude",
  async discover(): Promise<DiscoverResult> {
    const sigPaths = await listTranscripts();
    return { source: "claude", present: sigPaths.length > 0, sigPaths, historyPaths: [HISTORY_FILE] };
  },
  load,
};
