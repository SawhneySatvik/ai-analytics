// Combine per-file results into one loader result, counting everything once.
// The same response can sit in several files: resuming or forking a session
// copies earlier lines into the new transcript.

import { decodeProjectDir, projectRoot } from "../projectPath";
import type { StatsRecord } from "../reported";
import { totalTokens } from "../usage";
import type { HistoryEntry, KeptLogs, SessionMeta } from "../types";
import {
  emptyDiagnostics,
  type LoaderResult,
  type ParsedFile,
  type ParsedMessage,
  type TitleRank,
  type UnreadFile,
} from "./types";

/** Person-started files first, then by age, so a copy never displaces its original. */
function inOrder(files: ParsedFile[]): ParsedFile[] {
  return [...files].sort(
    (a, b) => Number(a.isSidechain) - Number(b.isSidechain) || a.firstTs - b.firstTs || a.file.localeCompare(b.file),
  );
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Name the MCP server whose answer each reply is the first to read: the last one the
 * reply before it called. Worked out from the calls, so it means the same in every log.
 * Claude Code writes a server down itself, but only in newer logs, and before 2.1.222
 * it kept naming a server long after the call. Its spelling is kept when it agrees.
 */
function nameServers(f: ParsedFile): void {
  let [called, reading]: (string | null)[] = [null, null];
  for (const m of f.messages) {
    if (m.isAdvisor || m.model === "synthetic") {
      m.mcpServer = m.isAdvisor ? reading : null; // an advisor is part of the reply it was asked in
      continue;
    }
    const written = m.mcpServer;
    m.mcpServer = reading = called && written && letters(written) === letters(called) ? written : called;
    called = m.toolCalls.findLast((t) => t.startsWith("mcp__"))?.match(/^mcp__(.+?)(?:__|\.|$)/)?.[1] ?? null;
  }
}

export function mergeFiles(
  files: ParsedFile[],
  extra: { history?: HistoryEntry[]; names?: Map<string, string>; unread?: UnreadFile[]; kept?: KeptLogs | null; stats?: StatsRecord | null } = {},
): LoaderResult {
  const diagnostics = emptyDiagnostics();
  const ordered = inOrder(files);

  // Any file that proves a project's real folder settles it for the whole project.
  const roots = new Map<string, string>();
  for (const f of ordered) if (f.projectKey && f.root && !roots.has(f.projectKey)) roots.set(f.projectKey, f.root);
  const pathOf = (f: ParsedFile) =>
    projectRoot(roots.get(f.projectKey) || f.root || f.cwd || (f.projectKey ? decodeProjectDir(f.projectKey) : ""));

  const sessions = new Map<string, SessionMeta & { rank: TitleRank }>();
  const byId = new Map<string, ParsedMessage>();
  const toolsSeen = new Set<string>();
  const promptsSeen = new Set<string>();
  const prompts: LoaderResult["prompts"] = [];

  for (const f of ordered) {
    diagnostics.fileCount++;
    diagnostics.lineCount += f.lines;
    diagnostics.assistantLineCount += f.assistantLines;
    diagnostics.duplicateLineCount += f.duplicateLines;
    diagnostics.malformedLineCount += f.malformedLines;
    if (!f.messages.length && !f.prompts.length) continue;
    nameServers(f);

    let s = sessions.get(f.sessionId);
    if (!s) {
      s = {
        sessionId: f.sessionId,
        source: f.source,
        projectPath: pathOf(f),
        firstTs: f.firstTs,
        lastTs: f.lastTs,
        userPromptCount: 0,
        title: null,
        fileCount: 0,
        rank: 0,
      };
      sessions.set(f.sessionId, s);
    }
    if (f.firstTs < s.firstTs) s.firstTs = f.firstTs;
    if (f.lastTs > s.lastTs) s.lastTs = f.lastTs;
    if (!f.isSidechain) s.fileCount++;
    if (f.title && f.titleRank >= s.rank) {
      s.title = f.title;
      s.rank = f.titleRank;
    }

    for (const p of f.prompts) {
      if (promptsSeen.has(p.id)) continue;
      promptsSeen.add(p.id);
      if (!p.answer) s.userPromptCount++;
      if (p.ts > 0) prompts.push({ ts: p.ts, ...(p.answer && { answer: true }), sessionId: f.sessionId, source: f.source, projectPath: s.projectPath });
    }

    for (const m of f.messages) {
      const calls = m.toolIds.map((id, i) => ({ id, name: m.toolCalls[i] })).filter((c) => !toolsSeen.has(c.id));
      for (const c of calls) toolsSeen.add(c.id);
      const known = byId.get(m.messageId);
      if (known) {
        diagnostics.duplicateLineCount++;
        // A copy cut short mid-response has the smaller count.
        if (totalTokens(m.usage) > totalTokens(known.usage)) known.usage = m.usage;
        known.toolCalls.push(...calls.map((c) => c.name));
        continue;
      }
      m.projectPath = s.projectPath;
      m.toolCalls = calls.map((c) => c.name);
      byId.set(m.messageId, m);
    }
  }

  const sessionMeta = new Map<string, SessionMeta>();
  for (const [id, { rank: _rank, ...meta }] of sessions) sessionMeta.set(id, { ...meta, title: extra.names?.get(id) ?? meta.title });

  return {
    messages: [...byId.values()].map(({ toolIds: _ids, ...m }) => m),
    prompts,
    sessionMeta,
    history: extra.history ?? [],
    unread: extra.unread ?? [],
    kept: extra.kept ?? null,
    stats: extra.stats ?? null,
    diagnostics,
  };
}
