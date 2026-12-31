// Bridge to the shared data layer (src/lib, aliased as @core). The snapshot is
// loaded once; every view of it is worked out in memory, only when it is asked
// for, and kept until the filters change.

import { existsSync } from "node:fs";

import {
  applyFilters,
  modelBreakdown,
  projectBreakdown,
  sessionList,
  sourceBreakdown,
  subagentBreakdown,
  summarize,
  toolBreakdown,
  type SourceRecord,
  type SubagentStat,
  type Summary,
  type ToolStat,
} from "@core/aggregate";
import { getSnapshot } from "@core/cache";
import { daysOf, groupBy, habitsOf, type Days, type Group, type Grouping, type Habits } from "@core/explore";
import { ledgerStatus } from "@core/ledger/store";
import { setParseWorker } from "@core/sources/pool";
import type { Filters, MessageRecord, ModelRecord, ProjectRecord, SessionRecord, Snapshot } from "@core/types";

export type { Filters };

/** Total tokens for a usage bucket (matches the web's model/project totals). */
export const tok = (u: { input: number; output: number; cacheCreate: number; cacheRead: number }) => u.input + u.output + u.cacheCreate + u.cacheRead;

// Present in the published bundle; absent when running from source.
const worker = new URL("./worker.js", import.meta.url);
if (existsSync(worker)) setParseWorker(worker);

/** Build (or rebuild, when `force`) the snapshot from the enabled sources. */
export async function loadSnapshot(force = false): Promise<Snapshot> {
  return getSnapshot(force);
}

/** Said once, by the run that starts the ledger, because it is the first thing agentmon keeps. */
export function ledgerNotice(): string {
  const s = ledgerStatus();
  return s?.state === "on" && s.created
    ? "\nagentmon now keeps its own record in ~/.agentmon, so your totals still count after your\nagents delete old logs. It holds no prompts or code. To stop: npx agentmon ledger off\n"
    : "";
}
export const ledgerIsOn = () => ledgerStatus()?.state === "on";

/** The totals behind `--json` and the plain summary. */
export function derive(snap: Snapshot, filters: Filters) {
  const messages = applyFilters(snap.messages, filters);
  return { summary: summarize(messages), models: modelBreakdown(messages), projects: projectBreakdown(messages), sources: sourceBreakdown(messages) } satisfies {
    summary: Summary;
    models: ModelRecord[];
    projects: ProjectRecord[];
    sources: SourceRecord[];
  };
}

const once = <T>(work: () => T) => {
  let kept: { value: T } | null = null;
  return () => (kept ??= { value: work() }).value;
};
const byKey = <T>(work: (key: string) => T) => {
  const kept = new Map<string, T>();
  return (key: string) => {
    if (!kept.has(key)) kept.set(key, work(key));
    return kept.get(key)!;
  };
};

/** One set of replies and everything a screen may ask about it. */
export interface Cut {
  messages: MessageRecord[];
  summary: () => Summary;
  days: () => Days;
  groups: (by: Grouping) => Group[];
  projects: () => ProjectRecord[];
  sessions: () => SessionRecord[];
  tools: () => ToolStat[];
  subagents: () => SubagentStat[];
  habits: () => Habits;
  /** Tokens of each reply, in the order they came. */
  replies: () => number[];
}

function cut(messages: MessageRecord[], snap: Snapshot): Cut {
  return {
    messages,
    summary: once(() => summarize(messages)),
    days: once(() => daysOf(messages)),
    groups: byKey((by) => groupBy(messages, by as Grouping)),
    projects: once(() => projectBreakdown(messages)),
    sessions: once(() => sessionList(messages, snap.sessionMeta)),
    tools: once(() => toolBreakdown(messages).tools),
    subagents: once(() => subagentBreakdown(messages)),
    habits: once(() => habitsOf(messages)),
    replies: once(() => [...messages].sort((a, b) => a.ts - b.ts).map((m) => tok(m.usage))),
  };
}

export interface View extends Cut {
  from: number | undefined;
  /** The same stretch of time one period earlier; null for all time. */
  before: () => Summary | null;
  session: (id: string) => Cut;
  project: (path: string) => Cut;
  /** The replies behind one row of spending. Kinds of token split replies, so they have none. */
  group: (by: Exclude<Grouping, "kind">, key: string) => Cut;
}

const keyBy: Record<Exclude<Grouping, "kind">, (m: MessageRecord) => string> = {
  model: (m) => m.model,
  agent: (m) => m.source,
  who: (m) => (m.isSidechain ? "subagent" : "main"),
};

/** What the filters let through. `before` is the period to compare with. */
export function look(snap: Snapshot, filters: Filters, before: { from: number; to: number } | null): View {
  const messages = applyFilters(snap.messages, filters);
  const split = (of: (m: MessageRecord) => string) => once(() => Map.groupBy(messages, of));
  const parts = { session: split((m) => m.sessionId), project: split((m) => m.projectPath), model: split(keyBy.model), agent: split(keyBy.agent), who: split(keyBy.who) };
  const part = (of: keyof typeof parts) => byKey((key) => cut(parts[of]().get(key) ?? [], snap));
  const groups = { model: part("model"), agent: part("agent"), who: part("who") };
  return {
    ...cut(messages, snap),
    from: filters.from,
    before: once(() => (before ? summarize(applyFilters(snap.messages, { ...filters, ...before })) : null)),
    session: part("session"),
    project: part("project"),
    group: (by, key) => groups[by](key),
  };
}
