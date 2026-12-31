// Two questions about money: where did it go, and what changed between two
// periods. Always at API list prices, and always without names unless asked.

import { dateKey } from "../aggregate";
import { dollars } from "../cards/parts";
import { fmtCompact, fmtNum } from "../format";
import { sourceLabel } from "../models";
import { callCost, uncachedCost } from "../pricing";
import { projectDisplayName } from "../projectPath";
import type { MessageRecord, Snapshot, TokenUsage } from "../types";
import { publicModel } from "./build";
import type { Period } from "./period";
import type { TokenYear } from "./types";
import { coverageDates, fmtDay, pct, plural } from "./words";

export interface Share {
  label: string;
  cost: number;
  /** Of the total, 0 to 1. */
  share: number;
}
export interface Spend {
  total: number;
  /** What caching took off the list price. */
  saved: number;
  models: Share[];
  tools: Share[];
  /** Fresh input, output, cache reads and writes, and web searches. */
  kinds: Share[];
  who: Share[];
  days: (Share & { date: string })[];
  /** Sessions that make up half the spend, of all sessions. */
  half: { sessions: number; of: number };
  projects: Share[];
  unpricedTokens: number;
}

const NONE: TokenUsage = { input: 0, output: 0, cacheCreate: 0, cacheCreate5m: 0, cacheCreate1h: 0, cacheRead: 0, reasoning: 0, webSearch: 0, webFetch: 0 };
const KINDS: [string, (u: TokenUsage) => Partial<TokenUsage>][] = [
  ["Output", (u) => ({ output: u.output })],
  ["Cache reads", (u) => ({ cacheRead: u.cacheRead })],
  ["Cache writes", (u) => ({ cacheCreate: u.cacheCreate, cacheCreate5m: u.cacheCreate5m, cacheCreate1h: u.cacheCreate1h })],
  ["Uncached input", (u) => ({ input: u.input })],
  ["Web searches", (u) => ({ webSearch: u.webSearch })],
];

/** One response's cost by kind of token, adding up to what it was priced at. */
function byKind(m: MessageRecord): number[] {
  const promptTokens = m.promptTokens ?? m.usage.input + m.usage.cacheRead + m.usage.cacheCreate;
  const parts = KINDS.map(([, only]) => callCost({ ...NONE, ...only(m.usage) }, { ...m, promptTokens }) ?? 0);
  const sum = parts.reduce((a, b) => a + b, 0);
  return sum > 0 ? parts.map((p) => (p * m.cost) / sum) : parts;
}

export function spendIn(snap: Snapshot, period: Period): Spend {
  const groups = { models: new Map<string, number>(), tools: new Map<string, number>(), who: new Map<string, number>(), days: new Map<string, number>(), projects: new Map<string, number>(), sessions: new Map<string, number>() };
  const kinds = KINDS.map(() => 0);
  let [total, saved, unpricedTokens] = [0, 0, 0];
  const add = (map: Map<string, number>, key: string, cost: number) => map.set(key, (map.get(key) ?? 0) + cost);
  for (const m of snap.messages) {
    const date = m.ts > 0 ? dateKey(m.ts) : "";
    if (date < period.from || date > period.to) continue;
    if (!m.priced) {
      unpricedTokens += m.usage.input + m.usage.output + m.usage.cacheRead + m.usage.cacheCreate;
      continue;
    }
    total += m.cost;
    saved += uncachedCost(m.usage, m) - m.cost;
    add(groups.models, publicModel(m).label, m.cost);
    add(groups.tools, sourceLabel(m.source), m.cost);
    add(groups.who, m.isSidechain ? "Subagents" : "Main agent", m.cost);
    add(groups.days, date, m.cost);
    add(groups.projects, projectDisplayName(m.projectPath), m.cost);
    add(groups.sessions, m.sessionId, m.cost);
    byKind(m).forEach((c, i) => (kinds[i] += c));
  }
  const list = (map: Map<string, number>): Share[] =>
    [...map].map(([label, cost]) => ({ label, cost, share: total ? cost / total : 0 })).filter((x) => x.cost > 0).sort((a, b) => b.cost - a.cost);
  const sessions = list(groups.sessions);
  let [sum, half] = [0, 0];
  while (sum < total / 2 && half < sessions.length) sum += sessions[half++].cost;
  return {
    total,
    saved,
    models: list(groups.models),
    tools: list(groups.tools),
    kinds: list(new Map(KINDS.map(([label], i) => [label, kinds[i]]))),
    who: list(groups.who),
    days: list(groups.days).map((d) => ({ ...d, date: d.label, label: fmtDay(d.label) })),
    half: { sessions: half, of: sessions.length },
    projects: list(groups.projects),
    unpricedTokens,
  };
}

/** Project names appear only when `names` is set; otherwise they are numbered. */
export function spendText(s: Spend, y: TokenYear, names = false): string {
  if (s.total < 0.005) return `No priced usage in ${y.period.label}.`;
  const rows = (title: string, items: Share[], most: number) => {
    const shown = items.slice(0, most);
    const rest = items.slice(most);
    if (rest.length) shown.push({ label: `${rest.length} more`, cost: rest.reduce((n, r) => n + r.cost, 0), share: rest.reduce((n, r) => n + r.share, 0) });
    return [title, ...shown.map((r) => `  ${r.label}: ${dollars(r.cost)} (${pct(r.share)})`)];
  };
  return [
    `${dollars(s.total)} at API list prices, ${coverageDates(y)}. This is not a bill: people on a plan pay the plan's price.`,
    "",
    ...rows("By model", s.models, 6),
    ...rows("By kind of use", s.kinds, 5),
    ...(s.tools.length > 1 ? rows("By tool", s.tools, 3) : []),
    ...(s.who.length > 1 ? rows("By who did the work", s.who, 2) : []),
    ...rows("Most expensive days", s.days.slice(0, 5), 5),
    ...rows("By project", names ? s.projects : s.projects.map((p, i) => ({ ...p, label: `Project ${i + 1}` })), 5),
    "",
    `Half of it came from ${plural(s.half.sessions, "session")} out of ${fmtNum(s.half.of)}.`,
    ...(s.saved > 0.005 ? [`Without prompt caching the same work would list at ${dollars(s.total + s.saved)}.`] : []),
    ...(s.unpricedTokens ? [`${fmtCompact(s.unpricedTokens)} tokens went to models with no public price and are not in these figures.`] : []),
    ...(names ? [] : ["Project names are left out. Ask for them with project_names if the person wants them in this conversation."]),
  ].join("\n");
}

/** `a` is the earlier or base period, `b` the one compared with it. */
export function compareText(a: TokenYear, b: TokenYear): string {
  const change = (x: number, y: number) => (x > 0 ? (y === x ? "no change" : `${y > x ? "+" : "-"}${pct(Math.abs(y - x) / x)}`) : "");
  const perDay = (y: TokenYear, v: number) => v / Math.max(1, y.totals.activeDays);
  const rows: [string, (y: TokenYear) => number, (v: number) => string][] = [
    ["Tokens", (y) => y.totals.tokens, fmtCompact],
    ["List price", (y) => y.totals.listPrice, dollars],
    ["Active days", (y) => y.totals.activeDays, fmtNum],
    ["Tokens per active day", (y) => perDay(y, y.totals.tokens), fmtCompact],
    ["List price per active day", (y) => perDay(y, y.totals.listPrice), dollars],
    ["Prompts", (y) => y.totals.prompts, fmtNum],
    ["Replies per prompt", (y) => (y.totals.prompts ? y.totals.replies / y.totals.prompts : 0), (v) => v.toFixed(1)],
    ["Models", (y) => y.models.length, fmtNum],
  ];
  const share = (y: TokenYear) => pct(y.totals.cacheHitRate);
  const top = (y: TokenYear) => (y.models[0] ? `${y.models[0].label} (${pct(y.models[0].share)} of tokens)` : "none");
  const notes: string[] = [];
  // A month is a month; only a real difference in length needs saying.
  if (Math.abs(a.period.days - b.period.days) > 3) notes.push(`The periods differ in length (${plural(a.period.days, "day")} and ${plural(b.period.days, "day")}), so the per-day rows compare more fairly.`);
  for (const y of [a, b]) {
    if (!y.totals.activeDays) notes.push(`There is no activity in ${y.period.label}.`);
    else if (!y.coverage.complete || y.coverage.gaps) notes.push(`Logs for ${y.period.label} are not complete, so it was more than this.`);
  }
  return [
    `${a.period.label} (${coverageDates(a)}) compared with ${b.period.label} (${coverageDates(b)})`,
    "",
    ...rows.map(([label, of, print]) => `${label}: ${print(of(a))} then ${print(of(b))}${change(of(a), of(b)) ? ` (${change(of(a), of(b))})` : ""}`),
    `Read from cache: ${share(a)} then ${share(b)}`,
    `Top model: ${top(a)} then ${top(b)}`,
    ...(notes.length ? ["", ...notes] : []),
  ].join("\n");
}
