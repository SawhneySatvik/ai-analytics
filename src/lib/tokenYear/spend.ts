// Two questions about money: where did it go, and what changed between two
// periods. Always at API list prices, and always without names unless asked.

import { dateKey } from "../aggregate";
import { dollars } from "../cards/parts";
import { identity, isEffort, NONE } from "../explore";
import { fmtCompact, fmtNum } from "../format";
import { sourceLabel } from "../models";
import { costByKind, KINDS, uncachedCost } from "../pricing";
import { projectDisplayName } from "../projectPath";
import type { Snapshot } from "../types";
import { publicModel } from "./build";
import { countedOnly } from "./counted";
import type { Period } from "./period";
import type { TokenYear } from "./types";
import { coverageDates, fmtDay, pct, plural } from "./words";

export interface Share {
  label: string;
  cost: number;
  /** Of the total, 0 to 1. */
  share: number;
}
export interface Named {
  rows: Share[];
  rest: Share | null;
}
export interface Spend {
  total: number;
  /** What caching took off the list price. */
  saved: number;
  models: Share[];
  tools: Share[];
  /** Fresh input, output, cache reads and writes, and web searches. */
  kinds: Share[];
  /** By subagent, skill, MCP server and effort. What has none of them is `rest`, and is in no list. */
  who: Named;
  skills: Named;
  servers: Named;
  efforts: Named;
  days: (Share & { date: string })[];
  /** Sessions that make up half the spend, of all sessions. */
  half: { sessions: number; of: number };
  projects: Share[];
  unpricedTokens: number;
}

export function spendIn(snap: Snapshot, period: Period): Spend {
  const groups = { models: new Map<string, number>(), tools: new Map<string, number>(), days: new Map<string, number>(), projects: new Map<string, number>(), sessions: new Map<string, number>() };
  const cuts = { who: new Map<string, Share>(), skill: new Map<string, Share>(), server: new Map<string, Share>(), effort: new Map<string, Share>() };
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
    for (const [by, map] of Object.entries(cuts) as [keyof typeof cuts, Map<string, Share>][]) {
      const { key, label } = identity[by](m);
      const row = map.get(key) ?? map.set(key, { label, cost: 0, share: 0 }).get(key)!;
      row.cost += m.cost;
    }
    add(groups.days, date, m.cost);
    add(groups.projects, projectDisplayName(m.projectPath), m.cost);
    add(groups.sessions, m.sessionId, m.cost);
    costByKind(m).forEach((c, i) => (kinds[i] += c));
  }
  const list = (map: Map<string, number>): Share[] =>
    [...map].map(([label, cost]) => ({ label, cost, share: total ? cost / total : 0 })).filter((x) => x.cost > 0).sort((a, b) => b.cost - a.cost);
  const cut = (map: Map<string, Share>, label = (l: string) => l): Named => {
    const all = [...map].map(([key, r]) => ({ key, label: key === NONE ? r.label : label(r.label), cost: r.cost, share: total ? r.cost / total : 0 })).filter((r) => r.cost > 0).sort((a, b) => b.cost - a.cost);
    const bare = ({ key: _key, ...r }: (typeof all)[number]): Share => r;
    const rest = all.find((r) => r.key === NONE);
    return { rows: all.filter((r) => r !== rest).map(bare), rest: rest ? bare(rest) : null };
  };
  const sessions = list(groups.sessions);
  let [sum, half] = [0, 0];
  while (sum < total / 2 && half < sessions.length) sum += sessions[half++].cost;
  return {
    total,
    saved,
    models: list(groups.models),
    tools: list(groups.tools),
    kinds: list(new Map(KINDS.map(({ label }, i) => [label, kinds[i]]))),
    who: cut(cuts.who),
    skills: cut(cuts.skill),
    servers: cut(cuts.server),
    // Any text can stand where a log keeps the effort, so only the levels we know are repeated.
    efforts: cut(cuts.effort, (l) => (isEffort(l) ? l : "Other")),
    days: list(groups.days).map((d) => ({ ...d, date: d.label, label: fmtDay(d.label) })),
    half: { sessions: half, of: sessions.length },
    projects: list(groups.projects),
    unpricedTokens,
  };
}

/** Names the person chose appear only when `names` is set; otherwise they are numbered. */
export function spendText(s: Spend, y: TokenYear, names = false): string {
  if (s.total < 0.005) return `No priced usage in ${y.period.label}.`;
  const rows = (title: string, items: Share[], most: number) => {
    const shown = items.slice(0, most);
    const rest = items.slice(most);
    if (rest.length) shown.push({ label: `${rest.length} more`, cost: rest.reduce((n, r) => n + r.cost, 0), share: rest.reduce((n, r) => n + r.share, 0) });
    return [title, ...shown.map((r) => `  ${r.label}: ${dollars(r.cost)} (${pct(r.share)})`)];
  };
  const numbered = (items: Share[], what: string) => (names ? items : items.map((r, i) => ({ ...r, label: `${what} ${i + 1}` })));
  const cut = (title: string, { rows: items, rest }: Named, what: string | null) =>
    items.length ? [...rows(title, what ? numbered(items, what) : items, 5), ...(rest ? rows("", [rest], 1).slice(1) : [])] : [];
  return [
    `${dollars(s.total)} at API list prices, ${coverageDates(countedOnly(y))}. This is not a bill: people on a plan pay the plan's price.`,
    ...(y.totals.reported ? [`It covers the ${fmtCompact(y.totals.counted)} tokens in logs. Claude Code reports another ${fmtCompact(y.totals.reported)} for days whose logs are gone, and those have no price.`] : []),
    "",
    ...rows("By model", s.models, 6),
    ...rows("By kind of use", s.kinds, 5),
    ...(s.tools.length > 1 ? rows("By tool", s.tools, 3) : []),
    ...cut("By subagent", s.who, "Subagent"),
    ...cut("By the skill that was running", s.skills, "Skill"),
    ...cut("By the MCP server whose answer was being read for the first time", s.servers, "Server"),
    ...cut("By the effort asked for", s.efforts, null),
    ...rows("Most expensive days", s.days.slice(0, 5), 5),
    ...rows("By project", numbered(s.projects, "Project"), 5),
    "",
    `Half of it came from ${plural(s.half.sessions, "session")} out of ${fmtNum(s.half.of)}.`,
    ...(s.saved > 0.005 ? [`Without prompt caching the same work would list at ${dollars(s.total + s.saved)}.`] : []),
    ...(s.unpricedTokens ? [`${fmtCompact(s.unpricedTokens)} tokens went to models with no public price and are not in these figures.`] : []),
    ...(names ? [] : ["The names of projects, skills, MCP servers and subagents are left out. Ask for them with names if the person wants them in this conversation."]),
  ].join("\n");
}

/** `a` is the earlier or base period, `b` the one compared with it. */
export function compareText(a: TokenYear, b: TokenYear): string {
  const change = (x: number, y: number) => (x > 0 ? (y === x ? "no change" : `${y > x ? "+" : "-"}${pct(Math.abs(y - x) / x)}`) : "");
  const perDay = (y: TokenYear, v: number) => v / Math.max(1, y.totals.activeDays);
  // Only days with logs have a price, and tokens without a date are of no day.
  const logged = (y: TokenYear) => Math.max(1, y.days.filter((d) => d.tokens > d.reported).length);
  const rows: [string, (y: TokenYear) => number, (v: number) => string][] = [
    ["Tokens", (y) => y.totals.tokens, fmtCompact],
    ["List price", (y) => y.totals.listPrice, dollars],
    ["Active days", (y) => y.totals.activeDays, fmtNum],
    ["Tokens per active day", (y) => perDay(y, y.totals.tokens - y.totals.undated), fmtCompact],
    [`List price per ${a.totals.reported || b.totals.reported ? "day with logs" : "active day"}`, (y) => y.totals.listPrice / logged(y), dollars],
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
    if (y.totals.reported) notes.push(`${y.period.label}: ${fmtCompact(y.totals.reported)} of the tokens are reported by Claude Code for days whose logs are gone. Prices, prompts, replies and cache use cover only the ${fmtCompact(y.totals.counted)} in logs.`);
    if (y.totals.activeDays && (!y.coverage.complete || y.coverage.gaps)) notes.push(`Logs for ${y.period.label} are not complete, so it was more than this.`);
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
