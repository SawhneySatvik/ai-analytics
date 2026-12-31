// One set of replies and every view of it, worked out in memory only when it is asked
// for and kept until the filters change. The terminal and the web page both look at a
// snapshot through this, so they show the same rows. No Node here.

import {
  applyFilters,
  dateKey,
  projectBreakdown,
  sessionList,
  subagentBreakdown,
  summarize,
  toolBreakdown,
  type SubagentStat,
  type Summary,
  type ToolStat,
} from "./aggregate";
import { daysOf, groupBy, groupingsIn, habitsOf, identity, type Days, type Group, type Grouping, type Habits } from "./explore";
import type { Filters, MessageRecord, ProjectRecord, SessionRecord, Snapshot } from "./types";
import { totalTokens } from "./usage";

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
    replies: once(() => [...messages].sort((a, b) => a.ts - b.ts).map((m) => totalTokens(m.usage))),
  };
}

export interface View extends Cut {
  from: number | undefined;
  to: number | undefined;
  /** The same stretch of time one period earlier; null for all time. */
  before: () => Summary | null;
  session: (id: string) => Cut;
  project: (path: string) => Cut;
  /** The replies behind one row of spending. Kinds of token split replies, so they have none. */
  group: (by: Exclude<Grouping, "kind">, key: string) => Cut;
  /** The ways to cut this history that say something, whatever the filters let through. */
  groupings: () => ReturnType<typeof groupingsIn>;
}

/** First and last day of a chart: the period asked for, or the days there are. It runs on to today, unless it was asked to end before. */
export function chartSpan(view: View, now = Date.now()): [first: string, last: string] | null {
  const dates = [...view.days().keys()].sort();
  if (!dates.length) return null;
  if (view.from && view.to) return [dateKey(view.from), dateKey(view.to)];
  const today = dateKey(now);
  return [view.from ? dateKey(view.from) : dates[0], today > dates.at(-1)! ? today : dates.at(-1)!];
}

/** What the filters let through. `before` is the period to compare with. */
export function look(snap: Snapshot, filters: Filters, before: { from: number; to: number } | null): View {
  const messages = applyFilters(snap.messages, filters);
  const split = (of: (m: MessageRecord) => string) => once(() => Map.groupBy(messages, of));
  const part = (of: (m: MessageRecord) => string) => {
    const parts = split(of);
    return byKey((key) => cut(parts().get(key) ?? [], snap));
  };
  const groups = Object.fromEntries(Object.entries(identity).map(([by, of]) => [by, part((m) => of(m).key)])) as Record<Exclude<Grouping, "kind">, (key: string) => Cut>;
  return {
    ...cut(messages, snap),
    from: filters.from,
    to: filters.to,
    before: once(() => (before ? summarize(applyFilters(snap.messages, { ...filters, ...before })) : null)),
    session: part((m) => m.sessionId),
    project: part((m) => m.projectPath),
    group: (by, key) => groups[by](key),
    groupings: once(() => groupingsIn(snap.messages)),
  };
}
