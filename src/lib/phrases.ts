// What the terminal and the web page say about the same numbers, so that neither
// has its own version of a sentence. Plain text: each adds its own emphasis.

import { dateKey } from "./aggregate";
import type { Amount, Group, Grouping, Habits } from "./explore";
import { fmtCompact, fmtDuration, fmtNum, fmtPct, fmtUSD } from "./format";
import { fmtDay, pct, plural, weekdayOf } from "./tokenYear/words";
import type { ProjectRecord, SessionRecord } from "./types";
import type { View } from "./view";

export type Measure = "cost" | "tokens";
export const amountText = (m: Measure, a: Amount) => (m === "cost" ? fmtUSD(a.cost) : `${fmtCompact(a.tokens)} tokens`);

/** What a row of spending is called, one and many. */
export const NOUNS: Record<Grouping, [one: string, many: string]> = {
  model: ["model", "models"],
  agent: ["agent", "agents"],
  kind: ["kind of token", "kinds of token"],
  who: ["subagent", "subagents"],
  skill: ["skill", "skills"],
  server: ["MCP server", "MCP servers"],
  effort: ["effort", "efforts"],
};

/** "By kind of token", and "By MCP server" with its capitals. */
export const byName = (name: string) => `By ${name.startsWith("MCP") ? name : name.toLowerCase()}`;

/** What a row counts, where its name does not say. */
export function groupNote(by: Grouping, g: Pick<Group, "key" | "rest">): string | null {
  switch (by) {
    case "kind":
      return KIND_WORDS[g.key] ?? null;
    case "who":
      return g.rest ? "Every reply outside a subagent, reading what they send back included." : "Every reply this kind of subagent made. Reading what it sends back counts for the main agent.";
    case "skill":
      return g.rest ? "Replies with no skill running, and logs that do not say. Only Claude Code's do." : "Every reply made while this skill was running, whatever it was doing. Only Claude Code's logs say so.";
    case "server":
      return g.rest ? "Replies that did not come right after a call to a server. OpenCode's logs do not tell such calls apart." : "The replies that came right after a call to this server, which are the first to read its answer. Later replies read it again, and that is not counted here.";
    case "effort":
      return g.rest ? "Logs that do not say how hard the model was asked to think." : "How hard the model was asked to think, as the agent wrote it down.";
    default:
      return null;
  }
}

const KIND_WORDS: Record<string, string> = {
  output: "What the models wrote, thinking included. The dearest kind.",
  cacheRead: "Text a model had already been sent, read again for about a tenth of the price of fresh input.",
  cacheWrite: "Text kept so that it can be read again cheaply. Codex does not record these.",
  input: "Text sent for the first time and not kept.",
  search: "Searches are billed one by one, not by token.",
  whole: "OpenCode recorded these costs itself, for models with no public price to split them by.",
};

/** The order of a list in words, by the id of its sort. */
export const ORDER: Record<string, string> = { cost: "highest list price first", tokens: "most tokens first", recent: "most recent first", length: "longest first", name: "by name" };

/** "2 Dec", with the year when it is not this one. */
export function shortDay(ts: number, now = Date.now()): string {
  if (!ts) return "";
  const key = dateKey(ts);
  return fmtDay(key) + (key.slice(0, 4) === dateKey(now).slice(0, 4) ? "" : ` ${key.slice(2, 4)}`);
}
export const clock = (ts: number) => new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A price for the whole of something, honest about the tokens it leaves out. */
export function price(o: { cost: number; unpriced: number }, tokens: number): string {
  if (o.unpriced > 0 && o.unpriced >= tokens) return "no price";
  return o.unpriced > 0 ? `${fmtUSD(o.cost)}+` : fmtUSD(o.cost);
}
/** The same as a sentence, in the part to stress and the rest. */
export function priceWords(o: { cost: number; unpriced: number }, tokens: number, of?: number): [strong: string, rest: string, share: string] {
  if (o.unpriced > 0 && o.unpriced >= tokens) return ["No known price", " for any of its tokens", ""];
  return [`${o.unpriced ? "At least " : ""}${fmtUSD(o.cost)}`, " at API list prices", of ? `, ${pct(o.cost / of)} of the total` : ""];
}
export const unpricedWords = (tokens: number) => `${fmtCompact(tokens)} tokens have no known price, so no dollar figure includes them.`;

/** The top of Spend. `period` is its name, such as "Last 30 days". */
export function spendWords(view: View, period: string): { cost: string; note: string; facts: string[]; uncached: string | null; unpriced: number } {
  const s = view.summary();
  const before = view.before();
  const change = before && before.cost > 0 ? s.cost / before.cost - 1 : null;
  const unpriced = view.groups("agent").reduce((n, g) => n + g.unpriced, 0);
  return {
    cost: `${unpriced ? "At least " : ""}${fmtUSD(s.cost)}`,
    note: "at API list prices, not your bill",
    facts: [
      `${fmtCompact(s.totalTokens)} tokens`,
      plural(s.activeDays, "active day"),
      ...(change !== null && Math.abs(change) >= 0.005 ? [`${change > 0 ? "up" : "down"} ${fmtPct(Math.abs(change))} on the ${period === "Today" ? "same time yesterday" : `${period.replace("Last ", "")} before`}`] : []),
    ],
    uncached: s.cacheSavings >= 1 ? `would be ${fmtUSD(s.uncachedCost)} without prompt caching` : null,
    unpriced,
  };
}

/** The top of Habits: sentences in parts, every other one stressed. */
export function habitWords(h: Habits, measure: Measure): string[][] {
  const { longest } = h;
  const [top, day] = [...h.days].reduce((a, b) => (b[1][measure] > a[1][measure] ? b : a));
  return [
    longest.days > 1
      ? ["", plural(longest.days, "day"), ` in a row, the longest streak: ${fmtDay(longest.from!)} to ${fmtDay(longest.to!)}.${h.current > 1 ? ` The current one is at ${fmtNum(h.current)}.` : ""}`]
      : ["No two days in a row yet."],
    ["", `${weekdayOf(top)} ${fmtDay(top)}`, measure === "cost" && day.cost ? ` was the costliest day: ${fmtUSD(day.cost)}.` : ` was the busiest day: ${fmtCompact(day.tokens)} tokens.`],
    ["", pct(h.late), " of tokens between 8pm and 5am, ", pct(h.weekend), " at weekends."],
  ];
}

/** Some sessions have no title, so they go by when they started. */
export const sessionName = (s: SessionRecord) => s.title || `Untitled, ${clock(s.firstTs)}`;
/** From the minute it started to the minute it ended, as both are shown next to it. */
export const sessionLength = (s: Pick<SessionRecord, "firstTs" | "lastTs">) => fmtDuration((Math.floor(s.lastTs / 60_000) - Math.floor(s.firstTs / 60_000)) * 60_000);

export function sessionTimes(s: SessionRecord): string {
  const [from, to] = [shortDay(s.firstTs), shortDay(s.lastTs)];
  return from === to ? `${from}, ${clock(s.firstTs)} to ${clock(s.lastTs)}` : `${from}, ${clock(s.firstTs)} to ${to}, ${clock(s.lastTs)}`;
}

/** Two folders called "app" are told apart by the folder they are in. */
export function projectNames(rows: Pick<ProjectRecord, "projectName" | "projectPath">[]): Map<string, string> {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.projectName, (seen.get(r.projectName) ?? 0) + 1);
  return new Map(
    rows.map((r) => {
      const parts = r.projectPath.split(/[\\/]/).filter(Boolean);
      return [r.projectPath, seen.get(r.projectName)! > 1 && parts.length > 1 ? parts.slice(-2).join("/") : r.projectName];
    }),
  );
}

/** The largest rows, and one for all the others, so that a list always adds up. */
export function capped<T extends { cost: number; tokens: number; unpriced: number }>(rows: (T & { name: string })[], most: number): { name: string; cost: number; tokens: number; unpriced: number; rest: boolean }[] {
  const plain = rows.map((r) => ({ name: r.name, cost: r.cost, tokens: r.tokens, unpriced: r.unpriced, rest: false }));
  if (rows.length <= most) return plain;
  const others = rows.slice(most - 1);
  const sum = (of: "cost" | "tokens" | "unpriced") => others.reduce((n, r) => n + r[of], 0);
  return [...plain.slice(0, most - 1), { name: `${others.length} more`, cost: sum("cost"), tokens: sum("tokens"), unpriced: sum("unpriced"), rest: true }];
}
