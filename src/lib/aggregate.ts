import { projectDisplayName } from "./projectPath";
import { SOURCE_ORDER, compareModelKeys, modelColor, sourceColor, sourceLabel } from "./models";
import { uncachedCost } from "./pricing";
import {
  addUsage,
  billableExCacheRead,
  cacheHitRate,
  emptyUsage,
  totalTokens,
} from "./usage";
import type {
  Filters,
  MessageRecord,
  ModelRecord,
  ModelTag,
  ProjectRecord,
  SessionMeta,
  SessionRecord,
  Source,
  TokenUsage,
} from "./types";

function tagOf(m: MessageRecord): ModelTag {
  return { key: m.model, label: m.modelLabel, color: modelColor(m.model) };
}

/** Advisor calls are billed but happen inside another response, so they are not turns. */
const turns = (m: MessageRecord) => (m.isAdvisor ? 0 : 1);

const two = (n: number) => (n < 10 ? `0${n}` : String(n));

/** No time zone starts a day off a quarter hour, and most replies share theirs with another. */
const QUARTER = 900_000;
const dates = new Map<number, string>();

/** YYYY-MM-DD in the machine's local timezone (matches user intuition). */
export function dateKey(ts: number): string {
  const quarter = Math.floor(ts / QUARTER);
  let key = dates.get(quarter);
  if (!key) {
    const d = new Date(quarter * QUARTER);
    dates.set(quarter, (key = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`));
  }
  return key;
}

/** Every date from `first` to `last`, inclusive, as local YYYY-MM-DD keys. */
export function dateRange(first: string, last: string): string[] {
  const out: string[] = [];
  const [y, m, d] = first.split("-").map(Number);
  const day = new Date(y, m - 1, d, 12); // noon: immune to daylight-saving shifts
  while (dateKey(day.getTime()) <= last) {
    out.push(dateKey(day.getTime()));
    day.setDate(day.getDate() + 1);
  }
  return out;
}

// ── filtering ────────────────────────────────────────────────────────────────

export function applyFilters(messages: MessageRecord[], f: Filters): MessageRecord[] {
  return messages.filter((m) => {
    if (f.from != null && m.ts < f.from) return false;
    if (f.to != null && m.ts > f.to) return false;
    if (f.project && m.projectPath !== f.project) return false;
    if (f.source && m.source !== f.source) return false;
    if (f.model && m.model !== f.model) return false;
    if (f.scope === "main" && m.isSidechain) return false;
    if (f.scope === "subagent" && !m.isSidechain) return false;
    return true;
  });
}

// ── headline summary ─────────────────────────────────────────────────────────

export interface Summary {
  usage: TokenUsage;
  totalTokens: number;
  billableTokens: number; // excludes cache reads
  cost: number;
  uncachedCost: number; // hypothetical cost with no caching
  cacheSavings: number;
  cacheHitRate: number;
  messageCount: number;
  toolCallCount: number;
  sessionCount: number;
  projectCount: number;
  activeDays: number;
  firstTs: number | null;
  lastTs: number | null;
  mainTokens: number;
  subagentTokens: number;
  subagentMessageCount: number;
  webSearch: number;
  webFetch: number;
}

export function summarize(messages: MessageRecord[]): Summary {
  const usage = emptyUsage();
  let cost = 0;
  let uncached = 0;
  let toolCallCount = 0;
  let mainTokens = 0;
  let subagentTokens = 0;
  let subagentMessageCount = 0;
  let messageCount = 0;
  const sessions = new Set<string>();
  const projects = new Set<string>();
  const days = new Set<string>();
  let firstTs: number | null = null;
  let lastTs: number | null = null;

  for (const m of messages) {
    addUsage(usage, m.usage);
    cost += m.cost;
    uncached += m.priced ? uncachedCost(m.usage, m) : 0;
    messageCount += turns(m);
    toolCallCount += m.toolCalls.length;
    const tt = totalTokens(m.usage);
    if (m.isSidechain) {
      subagentTokens += tt;
      subagentMessageCount += turns(m);
    } else {
      mainTokens += tt;
    }
    sessions.add(m.sessionId);
    projects.add(m.projectPath);
    if (m.ts > 0) {
      days.add(dateKey(m.ts));
      if (firstTs == null || m.ts < firstTs) firstTs = m.ts;
      if (lastTs == null || m.ts > lastTs) lastTs = m.ts;
    }
  }

  return {
    usage,
    totalTokens: totalTokens(usage),
    billableTokens: billableExCacheRead(usage),
    cost,
    uncachedCost: uncached,
    cacheSavings: Math.max(0, uncached - cost),
    cacheHitRate: cacheHitRate(usage),
    messageCount,
    toolCallCount,
    sessionCount: sessions.size,
    projectCount: projects.size,
    activeDays: days.size,
    firstTs,
    lastTs,
    mainTokens,
    subagentTokens,
    subagentMessageCount,
    webSearch: usage.webSearch,
    webFetch: usage.webFetch,
  };
}

// ── breakdowns ───────────────────────────────────────────────────────────────

export function modelBreakdown(messages: MessageRecord[]): ModelRecord[] {
  const map = new Map<string, ModelRecord>();
  for (const m of messages) {
    let r = map.get(m.model);
    if (!r) {
      r = {
        key: m.model,
        label: m.modelLabel,
        color: modelColor(m.model),
        sources: [],
        vendor: m.vendor,
        messageCount: 0,
        usage: emptyUsage(),
        cost: 0,
        priced: true,
      };
      map.set(m.model, r);
    }
    r.messageCount++; // for a model, an advisor call is a call like any other
    if (!r.sources.includes(m.source)) r.sources.push(m.source);
    if (!m.priced) r.priced = false;
    addUsage(r.usage, m.usage);
    r.cost += m.cost;
  }
  return [...map.values()].sort((a, b) => compareModelKeys(a.key, b.key));
}

// ── source (CLI tool) breakdown ──────────────────────────────────────────────

export interface SourceRecord {
  source: Source;
  label: string;
  color: string;
  messageCount: number;
  sessionCount: number;
  usage: TokenUsage;
  cost: number;
}

export function sourceBreakdown(messages: MessageRecord[]): SourceRecord[] {
  const map = new Map<Source, SourceRecord & { _sessions: Set<string> }>();
  for (const m of messages) {
    let r = map.get(m.source);
    if (!r) {
      r = {
        source: m.source,
        label: sourceLabel(m.source),
        color: sourceColor(m.source),
        messageCount: 0,
        sessionCount: 0,
        usage: emptyUsage(),
        cost: 0,
        _sessions: new Set<string>(),
      };
      map.set(m.source, r);
    }
    r.messageCount += turns(m);
    addUsage(r.usage, m.usage);
    r.cost += m.cost;
    r._sessions.add(m.sessionId);
  }
  const out = [...map.values()].map((r) => {
    r.sessionCount = r._sessions.size;
    const { _sessions, ...rest } = r;
    void _sessions;
    return rest;
  });
  out.sort((a, b) => SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source));
  return out;
}

export function projectBreakdown(messages: MessageRecord[]): ProjectRecord[] {
  const map = new Map<string, ProjectRecord & { _sessions: Set<string> }>();
  for (const m of messages) {
    let p = map.get(m.projectPath);
    if (!p) {
      p = {
        projectPath: m.projectPath,
        projectName: projectDisplayName(m.projectPath),
        sessionCount: 0,
        messageCount: 0,
        toolCallCount: 0,
        usage: emptyUsage(),
        cost: 0,
        unpriced: 0,
        firstTs: m.ts || Infinity,
        lastTs: m.ts || -Infinity,
        _sessions: new Set<string>(),
      };
      map.set(m.projectPath, p);
    }
    p.messageCount += turns(m);
    p.toolCallCount += m.toolCalls.length;
    addUsage(p.usage, m.usage);
    p.cost += m.cost;
    if (!m.priced) p.unpriced += totalTokens(m.usage);
    p._sessions.add(m.sessionId);
    if (m.ts > 0) {
      if (m.ts < p.firstTs) p.firstTs = m.ts;
      if (m.ts > p.lastTs) p.lastTs = m.ts;
    }
  }
  const out = [...map.values()].map((p) => {
    p.sessionCount = p._sessions.size;
    if (!Number.isFinite(p.firstTs)) p.firstTs = 0;
    if (!Number.isFinite(p.lastTs)) p.lastTs = 0;
    const { _sessions, ...rest } = p;
    void _sessions;
    return rest;
  });
  out.sort((a, b) => totalTokens(b.usage) - totalTokens(a.usage));
  return out;
}

export function sessionList(
  messages: MessageRecord[],
  sessionMeta: Record<string, SessionMeta>,
): SessionRecord[] {
  const map = new Map<
    string,
    SessionRecord & { _models: Map<string, ModelTag> }
  >();
  for (const m of messages) {
    let s = map.get(m.sessionId);
    if (!s) {
      const meta = sessionMeta[m.sessionId];
      const projectPath = meta?.projectPath || m.projectPath;
      s = {
        sessionId: m.sessionId,
        source: meta?.source ?? m.source,
        projectPath,
        projectName: projectDisplayName(projectPath),
        firstTs: meta?.firstTs || (m.ts || 0),
        lastTs: meta?.lastTs || (m.ts || 0),
        durationMs: 0,
        messageCount: 0,
        toolCallCount: 0,
        userPromptCount: meta?.userPromptCount ?? 0,
        models: [],
        usage: emptyUsage(),
        cost: 0,
        unpriced: 0,
        subagentMessageCount: 0,
        isResumed: (meta?.fileCount ?? 1) > 1,
        title: meta?.title ?? null,
        _models: new Map<string, ModelTag>(),
      };
      map.set(m.sessionId, s);
    }
    s.messageCount += turns(m);
    s.toolCallCount += m.toolCalls.length;
    addUsage(s.usage, m.usage);
    s.cost += m.cost;
    if (!m.priced) s.unpriced += totalTokens(m.usage);
    const tag = tagOf(m);
    if (!s._models.has(tag.key)) s._models.set(tag.key, tag);
    if (m.isSidechain) s.subagentMessageCount += turns(m);
    if (m.ts > 0) {
      if (!s.firstTs || m.ts < s.firstTs) s.firstTs = m.ts;
      if (m.ts > s.lastTs) s.lastTs = m.ts;
    }
  }
  const out = [...map.values()].map((s) => {
    s.durationMs = s.lastTs && s.firstTs ? Math.max(0, s.lastTs - s.firstTs) : 0;
    s.models = [...s._models.values()].sort((a, b) => compareModelKeys(a.key, b.key));
    const { _models, ...rest } = s;
    void _models;
    return rest;
  });
  out.sort((a, b) => b.lastTs - a.lastTs);
  return out;
}

// ── tools and subagents ──────────────────────────────────────────────────────

export interface ToolStat {
  name: string;
  count: number;
}

export function toolBreakdown(messages: MessageRecord[]): {
  tools: ToolStat[];
  totalToolCalls: number;
  webSearch: number;
  webFetch: number;
} {
  const counts = new Map<string, number>();
  let total = 0;
  let webSearch = 0;
  let webFetch = 0;
  for (const m of messages) {
    for (const name of m.toolCalls) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      total++;
    }
    webSearch += m.usage.webSearch;
    webFetch += m.usage.webFetch;
  }
  const tools = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  return { tools, totalToolCalls: total, webSearch, webFetch };
}

export interface SubagentStat {
  agentType: string;
  messageCount: number;
  tokens: number;
  cost: number;
}

export function subagentBreakdown(messages: MessageRecord[]): SubagentStat[] {
  const map = new Map<string, SubagentStat>();
  for (const m of messages) {
    if (!m.isSidechain) continue;
    const key = m.agentType || "unknown";
    let s = map.get(key);
    if (!s) {
      s = { agentType: key, messageCount: 0, tokens: 0, cost: 0 };
      map.set(key, s);
    }
    s.messageCount += turns(m);
    s.tokens += totalTokens(m.usage);
    s.cost += m.cost;
  }
  return [...map.values()].sort((a, b) => b.tokens - a.tokens);
}
