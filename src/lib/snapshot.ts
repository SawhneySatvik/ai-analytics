// Pure snapshot assembly: combine loader results, price every call, and record
// what could not be read or priced. No fs, so the browser uses it as well.

import { callCost } from "./pricing";
import { isDetachedWorktree, projectDisplayName } from "./projectPath";
import { beyond } from "./reported";
import { totalTokens } from "./usage";
import { sourceLabel } from "./models";
import type { DataHealth, HistoryEntry, MessageRecord, PromptRecord, SessionMeta, Snapshot, Source } from "./types";
import type { LoaderResult, UnreadFile } from "./sources/types";

const finite = (n: number) => (Number.isFinite(n) ? n : 0);

function groupUnread(files: UnreadFile[]): DataHealth["unread"] {
  const groups = new Map<string, DataHealth["unread"][number]>();
  for (const f of files) {
    const key = `${f.source}:${f.reason}`;
    const g = groups.get(key) ?? { source: f.source, count: 0, bytes: 0, reason: f.reason };
    g.count++;
    g.bytes += f.bytes;
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** Plain sentences for every surface: what is missing from the numbers, and why. */
export function healthWarnings(h: DataHealth): string[] {
  const out: string[] = [];
  for (const u of h.unread) {
    const files = u.count === 1 ? "1 file" : `${u.count.toLocaleString("en-US")} files`;
    out.push(`${files} from ${sourceLabel(u.source)} could not be read (${u.reason}). Totals leave them out.`);
  }
  if (h.unpriced.length) {
    const tokens = h.unpriced.reduce((n, m) => n + m.tokens, 0);
    const names = h.unpriced.map((m) => m.label).join(", ");
    out.push(
      `No list price on file for ${names}: ${tokens.toLocaleString("en-US")} tokens are counted but left out of the dollar total.`,
    );
  }
  if (h.malformedLines) {
    out.push(`${h.malformedLines.toLocaleString("en-US")} damaged log lines were skipped.`);
  }
  return out;
}

/**
 * A Codex worktree keeps the repository name but not where it lives. When
 * exactly one known project has that name, the work belongs to it.
 */
function adoptWorktrees(paths: Iterable<string>): Map<string, string> {
  const homes = new Map<string, Set<string>>();
  const detached: string[] = [];
  for (const p of new Set(paths)) {
    if (isDetachedWorktree(p)) detached.push(p);
    else {
      const name = projectDisplayName(p);
      homes.set(name, (homes.get(name) ?? new Set()).add(p));
    }
  }
  const out = new Map<string, string>();
  for (const p of detached) {
    const match = homes.get(projectDisplayName(p));
    if (match?.size === 1) out.set(p, [...match][0]);
  }
  return out;
}

/** Models with no price on file, the largest first. */
function unpricedIn(messages: MessageRecord[]): DataHealth["unpriced"] {
  const out = new Map<string, DataHealth["unpriced"][number]>();
  for (const m of messages) {
    const tokens = m.priced ? 0 : totalTokens(m.usage);
    if (!tokens) continue;
    const e = out.get(m.model) ?? { key: m.model, label: m.modelLabel, calls: 0, tokens: 0 };
    e.calls++;
    e.tokens += tokens;
    out.set(m.model, e);
  }
  return [...out.values()].sort((a, b) => b.tokens - a.tokens);
}

/** Snapshots of different tools as one, the same as if they had been read together. */
export function joinSnapshots(parts: Snapshot[]): Snapshot {
  if (parts.length === 1) return parts[0];
  const sum = (of: (s: Snapshot) => number) => parts.reduce((n, s) => n + of(s), 0);
  const moved = adoptWorktrees(parts.flatMap((s) => Object.values(s.sessionMeta).map((m) => m.projectPath)));
  const home = <T extends { projectPath: string }>(x: T): T => (moved.has(x.projectPath) ? { ...x, projectPath: moved.get(x.projectPath)! } : x);
  const messages = parts.flatMap((s) => s.messages.map(home)).sort((a, b) => a.ts - b.ts);
  const health: DataHealth = {
    unread: parts.flatMap((s) => s.health.unread),
    unpriced: unpricedIn(messages),
    malformedLines: sum((s) => s.health.malformedLines),
    kept: parts.flatMap((s) => s.health.kept),
  };
  return {
    builtAt: Math.max(...parts.map((s) => s.builtAt)),
    buildMs: sum((s) => s.buildMs),
    messages,
    prompts: parts.flatMap((s) => s.prompts.map(home)).sort((a, b) => a.ts - b.ts),
    health,
    sessionMeta: Object.fromEntries(parts.flatMap((s) => Object.entries(s.sessionMeta).map(([id, m]) => [id, home(m)]))),
    lostPrompts: parts.flatMap((s) => s.lostPrompts),
    reported: parts.find((s) => s.reported)?.reported ?? null,
    fileCount: sum((s) => s.fileCount),
    lineCount: sum((s) => s.lineCount),
    assistantLineCount: sum((s) => s.assistantLineCount),
    duplicateLineCount: sum((s) => s.duplicateLineCount),
    malformedLineCount: sum((s) => s.malformedLineCount),
    distinctMessageCount: sum((s) => s.distinctMessageCount),
    warnings: healthWarnings(health),
    timezone: parts[0].timezone,
  };
}

/** Only what one tool did. Its counts of log lines stay those of the whole. */
export function onlySource(s: Snapshot, source: Source): Snapshot {
  const messages = s.messages.filter((m) => m.source === source);
  const health: DataHealth = { ...s.health, unread: s.health.unread.filter((u) => u.source === source), unpriced: unpricedIn(messages), kept: s.health.kept.filter((k) => k.source === source) };
  return {
    ...s,
    messages,
    prompts: s.prompts.filter((p) => p.source === source),
    health,
    sessionMeta: Object.fromEntries(Object.entries(s.sessionMeta).filter(([, m]) => m.source === source)),
    // Only Claude Code keeps the files that these come from.
    lostPrompts: source === "claude" ? s.lostPrompts : [],
    reported: source === "claude" ? s.reported : null,
    warnings: healthWarnings(health),
  };
}

export function finalizeSnapshot(
  results: LoaderResult[],
  opts?: { startedAt?: number; extraWarnings?: string[] },
): Snapshot {
  const started = opts?.startedAt ?? Date.now();
  const messages: MessageRecord[] = [];
  const prompts: PromptRecord[] = [];
  const sessionMeta: Record<string, SessionMeta> = {};
  const history: HistoryEntry[] = []; // holds what was typed, so it goes no further than this function
  const unread: UnreadFile[] = [];
  const kept: DataHealth["kept"] = [];
  const stats = results.find((r) => r.stats)?.stats;
  const d = { fileCount: 0, lineCount: 0, assistantLineCount: 0, duplicateLineCount: 0, malformedLineCount: 0 };

  const moved = adoptWorktrees(
    (function* () {
      for (const r of results) for (const s of r.sessionMeta.values()) yield s.projectPath;
    })(),
  );
  const home = (p: string) => moved.get(p) ?? p;

  // One push per item: spreading a large array into push() overflows the stack
  // somewhere past 100,000 messages.
  for (const res of results) {
    for (const g of res.messages) {
      const { recordedCost, ...rest } = g;
      const listed = recordedCost ?? callCost(rest.usage, rest);
      const priced = listed != null || rest.model === "synthetic";
      messages.push({ ...rest, projectPath: home(rest.projectPath), cost: listed ?? 0, priced });
    }
    for (const p of res.prompts) prompts.push({ ...p, projectPath: home(p.projectPath) });
    for (const h of res.history) history.push(h);
    for (const u of res.unread) unread.push(u);
    if (res.kept?.files) kept.push(res.kept);
    for (const [id, s] of res.sessionMeta) {
      sessionMeta[id] = {
        ...s,
        projectPath: home(s.projectPath),
        firstTs: finite(s.firstTs),
        lastTs: finite(s.lastTs),
      };
    }
    d.fileCount += res.diagnostics.fileCount;
    d.lineCount += res.diagnostics.lineCount;
    d.assistantLineCount += res.diagnostics.assistantLineCount;
    d.duplicateLineCount += res.diagnostics.duplicateLineCount;
    d.malformedLineCount += res.diagnostics.malformedLineCount;
  }
  messages.sort((a, b) => a.ts - b.ts);
  prompts.sort((a, b) => a.ts - b.ts);

  const health: DataHealth = {
    unread: groupUnread(unread),
    unpriced: unpricedIn(messages),
    malformedLines: d.malformedLineCount,
    kept,
  };

  return {
    builtAt: Date.now(),
    buildMs: Date.now() - started,
    messages,
    prompts,
    health,
    sessionMeta,
    // Claude Code deletes session logs after a while but keeps its list of typed prompts.
    // Prompts whose session is gone show that there was more.
    lostPrompts: history.filter((h) => h.source === "claude" && h.sessionId && !sessionMeta[h.sessionId] && !h.display.startsWith("/")).map((h) => h.timestamp),
    reported: stats ? beyond(stats, messages) : null,
    ...d,
    distinctMessageCount: messages.reduce((n, m) => n + (m.isAdvisor ? 0 : 1), 0),
    warnings: [...(opts?.extraWarnings ?? []), ...healthWarnings(health)],
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
