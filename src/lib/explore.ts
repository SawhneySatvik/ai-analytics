// What the terminal and the web dashboards share: their sections, the periods they
// offer, and the ways the same replies can be cut into rows, searched and sorted.
// No Node here, so it runs in a browser too.

import { dateKey, dateRange } from "./aggregate";
import { modelColor, sourceColor, sourceLabel } from "./models";
import { costByKind, KINDS } from "./pricing";
import type { Taken } from "./reported";
import { isLate, longestStreak } from "./tokenYear/build";
import type { MessageRecord, ProjectRecord, ReportedModel, SessionRecord, TokenUsage } from "./types";
import { addUsage, emptyUsage, totalTokens } from "./usage";

export const SECTIONS = [
  { id: "year", name: "Year", about: "Your year as cards to post" },
  { id: "spend", name: "Spend", about: "Where the tokens and the money went" },
  { id: "sessions", name: "Sessions", about: "What happened in each session" },
  { id: "projects", name: "Projects", about: "Which work cost what" },
  { id: "habits", name: "Habits", about: "When and how you work" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

// ── periods ──────────────────────────────────────────────────────────────────

export const RANGES = [
  { id: "1d", label: "Today", days: 1 },
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "30d", label: "Last 30 days", days: 30 },
  { id: "90d", label: "Last 90 days", days: 90 },
  { id: "all", label: "All time", days: null },
] as const;
export type RangeId = (typeof RANGES)[number]["id"];
export const isRange = (id: string | null | undefined): id is RangeId => RANGES.some((r) => r.id === id);
const daysIn = (id: RangeId) => RANGES.find((r) => r.id === id)!.days;

/** Midnight at the start of a period of whole days that ends today. */
export function rangeFrom(id: RangeId, now = Date.now()): number | undefined {
  const days = daysIn(id);
  if (days == null) return undefined;
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days + 1).getTime();
}

/** The same stretch one period earlier, up to the same time of day, so an unfinished today is compared fairly. */
export function rangeBefore(id: RangeId, now = Date.now()): { from: number; to: number } | null {
  const days = daysIn(id);
  if (days == null) return null;
  const from = new Date(rangeFrom(id, now)!);
  const to = new Date(now);
  from.setDate(from.getDate() - days);
  to.setDate(to.getDate() - days);
  return { from: from.getTime(), to: to.getTime() };
}

// ── amounts by day ───────────────────────────────────────────────────────────

export interface Amount {
  cost: number;
  tokens: number;
  /** The part of the tokens that is only reported, and so in no cost. */
  reported?: number;
}
export type Days = Map<string, Amount>;

function addDay(days: Days, ts: number, cost: number, tokens: number): void {
  if (ts <= 0) return;
  const date = dateKey(ts);
  const d = days.get(date);
  if (d) {
    d.cost += cost;
    d.tokens += tokens;
  } else days.set(date, { cost, tokens });
}

export function daysOf(messages: MessageRecord[]): Days {
  const days: Days = new Map();
  for (const m of messages) addDay(days, m.ts, m.cost, totalTokens(m.usage));
  return days;
}

/** Days per bar. Past a day, only lengths that have a name. */
const RUNS = [1, 7, 14, 28, 91];
export const runName = (each: number) => ({ 1: "a day", 7: "a week", 14: "two weeks", 28: "four weeks" })[each] ?? `${each} days`;

/**
 * The run of days from `first` to `last` as at most `most` bars of equal length,
 * quiet days included. The last bar always ends on `last`, so it is the first bar
 * that may be short.
 */
export function barsOf(first: string, last: string, most: number): { each: number; bars: { from: string; to: string; dates: string[] }[] } {
  const dates = dateRange(first, last);
  const each = RUNS.find((n) => Math.ceil(dates.length / n) <= most) ?? Math.ceil(dates.length / Math.max(1, most));
  const bars: { from: string; to: string; dates: string[] }[] = [];
  for (let end = dates.length; end > 0; end -= each) {
    const run = dates.slice(Math.max(0, end - each), end);
    bars.unshift({ from: run[0], to: run.at(-1)!, dates: run });
  }
  return { each, bars };
}

export function sumDays(days: Days | undefined, dates: string[]): Amount {
  const sum: Amount = { cost: 0, tokens: 0 };
  for (const date of dates) {
    const d = days?.get(date);
    if (d) {
      sum.cost += d.cost;
      sum.tokens += d.tokens;
      if (d.reported) sum.reported = (sum.reported ?? 0) + d.reported;
    }
  }
  return sum;
}

/** 0 for nothing, then 1 to 4. The square root keeps a light day apart from an empty one next to a huge one. */
export const heatLevel = (v: number, top: number) => (v > 0 && top > 0 ? 1 + Math.min(3, Math.floor(Math.sqrt(v / top) * 3.999)) : 0);

// ── rows of spending ─────────────────────────────────────────────────────────

export const GROUPINGS = [
  { id: "model", name: "Model" },
  { id: "agent", name: "Agent" },
  { id: "kind", name: "Kind of token" },
  { id: "who", name: "Subagent" },
  { id: "skill", name: "Skill" },
  { id: "server", name: "MCP server" },
  { id: "effort", name: "Effort" },
] as const;
export type Grouping = (typeof GROUPINGS)[number]["id"];

/** Rows named by the person, who may not want them in an address or an answer. */
export const PRIVATE_NAMES: ReadonlySet<Grouping> = new Set<Grouping>(["who", "skill", "server"]);

/** Ways to cut that this history has something for. Not every log names a skill, a server or an effort. */
export const groupingsIn = (messages: MessageRecord[]) =>
  GROUPINGS.filter(({ id }) => id === "kind" || messages.some((m) => identity[id](m).key !== NONE));

export interface Group extends Amount {
  key: string;
  label: string;
  /** Only where the dashboards already give this thing a color. */
  color: string | null;
  replies: number;
  sessions: number;
  /** Tokens in here that no price is known for; their cost is not in `cost`. */
  unpriced: number;
  /** Tokens in here that only Claude Code reports. They have no price, reply or session. */
  reported: number;
  usage: TokenUsage;
  days: Days;
  /** Everything that is none of these: no skill, no server, the main agent. It comes last, whatever its size. */
  rest: boolean;
}

/** No skill, server or agent can be called this. */
export const NONE = "\u0000";
const EFFORTS: Record<string, string> = { none: "None", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max", ultra: "Ultra" };
/** False for a level we have not heard of, which is shown as the log has it. */
export const isEffort = (label: string) => Object.values(EFFORTS).includes(label);

type Identity = { key: string; label: string; color: string | null };
const named = (name: string | null | undefined, none: string, label = name): Identity => (name ? { key: name.toLowerCase(), label: label ?? name, color: null } : { key: NONE, label: none, color: null });

/** Which row a reply belongs to. */
export const identity: Record<Exclude<Grouping, "kind">, (m: MessageRecord) => Identity> = {
  model: (m) => ({ key: m.model, label: m.modelLabel, color: modelColor(m.model) }),
  agent: (m) => ({ key: m.source, label: sourceLabel(m.source), color: sourceColor(m.source) }),
  who: (m) => (m.isSidechain ? named(m.agentType ?? "subagent", "") : { key: NONE, label: "Main agent", color: null }),
  skill: (m) => named(m.skill, "No skill recorded"),
  // One server is spelled "claude.ai Gmail" in one log and "claude_ai_Gmail" in another.
  server: (m) => (m.mcpServer ? { ...named(m.mcpServer, ""), key: m.mcpServer.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-") } : named(null, "No MCP server")),
  effort: (m) => named(m.effort, "Not recorded", m.effort && (Object.hasOwn(EFFORTS, m.effort) ? EFFORTS[m.effort] : m.effort)),
};

/** Every reply lands in exactly one group, except by kind, where each is split into its parts. */
export function groupBy(messages: MessageRecord[], by: Grouping): Group[] {
  const groups = new Map<string, Group & { seen: Set<string> }>();
  const group = (key: string, label: string, color: string | null) => {
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, label, color, cost: 0, tokens: 0, replies: 0, sessions: 0, unpriced: 0, reported: 0, usage: emptyUsage(), days: new Map(), rest: key === NONE, seen: new Set() }));
    return g;
  };
  const put = (g: ReturnType<typeof group>, m: MessageRecord, usage: TokenUsage, cost: number) => {
    const tokens = totalTokens(usage);
    g.cost += cost;
    g.tokens += tokens;
    if (!m.isAdvisor) g.replies++;
    if (!m.priced) g.unpriced += tokens;
    addUsage(g.usage, usage);
    g.seen.add(m.sessionId);
    addDay(g.days, m.ts, cost, tokens);
  };
  for (const m of messages) {
    if (by === "kind") {
      const costs = costByKind(m);
      KINDS.forEach((k, i) => {
        const usage = { ...emptyUsage(), ...k.only(m.usage) };
        if (totalTokens(usage) || costs[i]) put(group(k.id, k.label, null), m, usage, costs[i]);
      });
      // OpenCode can record a cost for a model we have no price for, so there are no parts to split it into.
      const whole = m.cost - costs.reduce((a, b) => a + b, 0);
      if (whole > 1e-9) put(group("whole", "Not split by kind", null), m, emptyUsage(), whole);
    } else {
      const { key, label, color } = identity[by](m);
      put(group(key, label, color), m, m.usage, m.cost);
    }
  }
  return [...groups.values()].map(({ seen, ...g }) => ({ ...g, sessions: seen.size }));
}

/** Add what Claude Code reports to rows of models or agents. Nothing else is known about those tokens. */
export function withReported(groups: Group[], by: Grouping, extra: Pick<Taken, "days" | "models">): Group[] {
  if (!extra.models.length || (by !== "model" && by !== "agent")) return groups;
  const out = new Map(groups.map((g) => [g.key, { ...g, days: new Map(g.days) }]));
  const row = (m: ReportedModel) => {
    const [key, label, color] = by === "model" ? [m.model, m.label, modelColor(m.model)] : ["claude", sourceLabel("claude"), sourceColor("claude")];
    return out.get(key) ?? out.set(key, { key, label, color, cost: 0, tokens: 0, replies: 0, sessions: 0, unpriced: 0, reported: 0, usage: emptyUsage(), days: new Map(), rest: false }).get(key)!;
  };
  for (const m of extra.models) {
    const g = row(m);
    g.tokens += m.tokens;
    g.reported += m.tokens;
  }
  for (const d of extra.days) addReported(row(d).days, d.date, d.tokens);
  return [...out.values()];
}

/** On a day of its own amount, so that no other list of days changes with it. */
export function addReported(days: Days, date: string, tokens: number): void {
  const d = days.get(date) ?? { cost: 0, tokens: 0 };
  days.set(date, { cost: d.cost, tokens: d.tokens + tokens, reported: (d.reported ?? 0) + tokens });
}

// ── search and sort ──────────────────────────────────────────────────────────

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** True for rows that hold every word typed, in any order and any case. */
export function finder(query: string): (...fields: (string | null | undefined)[]) => boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return (...fields) => {
    if (!words.length) return true;
    const text = fold(fields.filter(Boolean).join(" "));
    return words.every((w) => text.includes(w));
  };
}

export interface Sort<T> {
  id: string;
  label: string;
  compare: (a: T, b: T) => number;
}
const most = <T>(id: string, label: string, of: (x: T) => number): Sort<T> => ({ id, label, compare: (a, b) => of(b) - of(a) });
const alphabetical = <T>(of: (x: T) => string): Sort<T> => ({ id: "name", label: "Name", compare: (a, b) => of(a).localeCompare(of(b)) });

const restLast = (sort: Sort<Group>): Sort<Group> => ({ ...sort, compare: (a, b) => Number(a.rest) - Number(b.rest) || sort.compare(a, b) });
export const GROUP_SORTS: Sort<Group>[] = [
  // Tokens settle a tie, so models with no price keep a sensible order among themselves.
  { id: "cost", label: "List price", compare: (a: Group, b: Group) => b.cost - a.cost || b.tokens - a.tokens },
  most<Group>("tokens", "Tokens", (g) => g.tokens),
  alphabetical<Group>((g) => g.label),
].map(restLast);
export const SESSION_SORTS: Sort<SessionRecord>[] = [
  most("recent", "Most recent", (s) => s.lastTs),
  most("cost", "List price", (s) => s.cost),
  most("tokens", "Tokens", (s) => totalTokens(s.usage)),
  most("length", "Length", (s) => s.durationMs),
];
export const PROJECT_SORTS: Sort<ProjectRecord>[] = [
  most("cost", "List price", (p) => p.cost),
  most("tokens", "Tokens", (p) => totalTokens(p.usage)),
  most("recent", "Most recent", (p) => p.lastTs),
  alphabetical((p) => p.projectName),
];

// ── habits ───────────────────────────────────────────────────────────────────

export interface Streak {
  days: number;
  from: string | null;
  to: string | null;
}
export interface Habits {
  days: Days;
  first: string | null;
  last: string | null;
  longest: Streak;
  /** Days in a row up to today, or up to yesterday when today has nothing yet. */
  current: number;
  busiest: (Amount & { date: string }) | null;
  /** Shares of all tokens, 0 to 1. Late is 8pm to 5am. */
  late: number;
  weekend: number;
  /** Tokens and list price by weekday (Sunday first) and local hour. */
  grid: Record<"cost" | "tokens", number[][]>;
}

export function habitsOf(messages: MessageRecord[], now = Date.now()): Habits {
  const days = daysOf(messages);
  const week = () => Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const grid = { tokens: week(), cost: week() };
  let [all, late, weekend] = [0, 0, 0];
  for (const m of messages) {
    if (m.ts <= 0) continue;
    const at = new Date(m.ts);
    const tokens = totalTokens(m.usage);
    all += tokens;
    if (isLate(at.getHours())) late += tokens;
    if (at.getDay() % 6 === 0) weekend += tokens;
    grid.tokens[at.getDay()][at.getHours()] += tokens;
    grid.cost[at.getDay()][at.getHours()] += m.cost;
  }
  const used = (date: string) => (days.get(date)?.tokens ?? 0) > 0;
  const dates = [...days.keys()].filter(used).sort();
  const [first, last] = [dates[0] ?? null, dates.at(-1) ?? null];
  let current = 0;
  const day = new Date(now);
  if (!used(dateKey(day.getTime()))) day.setDate(day.getDate() - 1);
  while (used(dateKey(day.getTime()))) {
    current++;
    day.setDate(day.getDate() - 1);
  }
  const busiest = dates.reduce<string | null>((a, d) => (a == null || days.get(d)!.tokens > days.get(a)!.tokens ? d : a), null);
  return {
    days,
    first,
    last,
    longest: longestStreak(first && last ? dateRange(first, last).map((date) => ({ date, tokens: days.get(date)?.tokens ?? 0 })) : []),
    current,
    busiest: busiest ? { date: busiest, ...days.get(busiest)! } : null,
    late: all ? late / all : 0,
    weekend: all ? weekend / all : 0,
    grid,
  };
}
