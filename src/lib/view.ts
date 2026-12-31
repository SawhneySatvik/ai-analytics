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
import { addReported, daysOf, groupBy, groupingsIn, habitsOf, identity, withReported, type Days, type Group, type Grouping, type Habits } from "./explore";
import { take, type Taken } from "./reported";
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
  /**
   * What Claude Code reports beyond the logs, for these filters. It is in `tokens`, `days`
   * and the groups by model and agent. Everything else here is counted from logs alone.
   */
  reported: () => Taken;
  /** Counted and reported together. */
  tokens: () => number;
  /** The same stretch of time one period earlier; null for all time, and when too many logs of either are gone to compare them. */
  before: () => Summary | null;
  session: (id: string) => Cut;
  project: (path: string) => Cut;
  /** The replies behind one row of spending. Kinds of token split replies, so they have none. */
  group: (by: Exclude<Grouping, "kind">, key: string) => Cut;
  /** The ways to cut this history that say something, whatever the filters let through. */
  groupings: () => ReturnType<typeof groupingsIn>;
}

/** Something was used, by the logs or by Claude Code's own count. */
export const hasUse = (snap: Snapshot) => snap.messages.length > 0 || !!snap.reported?.days.length;

/** First and last day of a chart: the period asked for, or the days there are. It runs on to today, unless it was asked to end before. */
export function chartSpan(view: View, now = Date.now(), days = view.days()): [first: string, last: string] | null {
  const dates = [...days.keys()].sort();
  if (!dates.length) return null;
  if (view.from && view.to) return [dateKey(view.from), dateKey(view.to)];
  const today = dateKey(now);
  return [view.from ? dateKey(view.from) : dates[0], today > dates.at(-1)! ? today : dates.at(-1)!];
}

const NONE_REPORTED = take(null, { whole: false });
const midnight = (ts: number, days = 0) => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
};
/** Reported tokens have a model and a day. A filter on anything else leaves them out, and so does part of a day. */
function reportedIn(snap: Snapshot, f: Filters): Taken {
  if (!snap.reported || f.project || (f.source && f.source !== "claude") || (f.scope && f.scope !== "all")) return NONE_REPORTED;
  const from = f.from == null ? undefined : dateKey(f.from === midnight(f.from) ? f.from : midnight(f.from, 1));
  const to = f.to == null ? undefined : dateKey(f.to >= midnight(f.to, 1) - 1000 ? f.to : midnight(f.to) - 1);
  const long = f.from == null || (f.to ?? Date.now()) - f.from >= 364.9 * 86_400_000;
  return take(snap.reported, { from, to, model: f.model, whole: long });
}

/** What the filters let through. `before` is the period to compare with. */
export function look(snap: Snapshot, filters: Filters, before: { from: number; to: number } | null): View {
  const messages = applyFilters(snap.messages, filters);
  const counted = cut(messages, snap);
  const reported = once(() => reportedIn(snap, filters));
  const split = (of: (m: MessageRecord) => string) => once(() => Map.groupBy(messages, of));
  const part = (of: (m: MessageRecord) => string) => {
    const parts = split(of);
    return byKey((key) => cut(parts().get(key) ?? [], snap));
  };
  const groups = Object.fromEntries(Object.entries(identity).map(([by, of]) => [by, part((m) => of(m).key)])) as Record<Exclude<Grouping, "kind">, (key: string) => Cut>;
  return {
    ...counted,
    days: once(() => {
      const days: Days = new Map(counted.days());
      for (const d of reported().days) addReported(days, d.date, d.tokens);
      return days;
    }),
    groups: byKey((by) => withReported(counted.groups(by as Grouping), by as Grouping, reported())),
    reported,
    tokens: once(() => counted.summary().totalTokens + reported().tokens),
    from: filters.from,
    to: filters.to,
    before: once(() => {
      if (!before) return null;
      const then = { ...filters, ...before };
      const was = summarize(applyFilters(snap.messages, then));
      const lost = (r: Taken, logged: number) => r.tokens * 9 > logged; // a tenth of all
      return lost(reported(), counted.summary().totalTokens) || lost(reportedIn(snap, then), was.totalTokens) ? null : was;
    }),
    session: part((m) => m.sessionId),
    project: part((m) => m.projectPath),
    group: (by, key) => groups[by](key),
    groupings: once(() => groupingsIn(snap.messages)),
  };
}
