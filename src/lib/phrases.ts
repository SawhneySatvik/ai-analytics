// What the terminal and the web page say about the same numbers, so that neither
// has its own version of a sentence. Plain text: each adds its own emphasis.

import { dateKey } from "./aggregate";
import type { Amount, Group, Grouping, Habits } from "./explore";
import { fmtCompact, fmtDuration, fmtNum, fmtPct, fmtUSD } from "./format";
import { fmtDay, includesLine, pct, plural, undatedLine, weekdayOf } from "./tokenYear/words";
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

interface Costs {
  cost: number;
  unpriced: number;
  reported?: number;
}
const without = (o: Costs) => o.unpriced + (o.reported ?? 0);
/** A price for the whole of something, honest about the tokens it leaves out. */
export function price(o: Costs, tokens: number): string {
  if (without(o) > 0 && without(o) >= tokens) return "no price";
  return without(o) > 0 ? `${fmtUSD(o.cost)}+` : fmtUSD(o.cost);
}
/** The same as a sentence, in the part to stress and the rest. */
export function priceWords(o: Costs, tokens: number, of?: number): [strong: string, rest: string, share: string] {
  if (without(o) > 0 && without(o) >= tokens) return o.reported ? ["No price", ", because its logs are gone", ""] : ["No known price", " for any of its tokens", ""];
  return [`${without(o) ? "At least " : ""}${fmtUSD(o.cost)}`, " at API list prices", of ? `, ${pct(o.cost / of)} of the total` : ""];
}
export const unpricedWords = (tokens: number) => `${fmtCompact(tokens)} tokens have no known price, so no dollar figure includes them.`;

// ── what only Claude Code reports ────────────────────────────────────────────

/** Rows of models and of agents hold it too. Nothing else can: it comes with a model and a day, and no more. */
export const holdsReported = (by: Grouping) => by === "model" || by === "agent";
export const rowsNote = (view: View, by: Grouping) => {
  if (!view.reported().tokens || !view.summary().totalTokens) return null;
  if (!holdsReported(by)) return `These rows are of the ${fmtCompact(view.summary().totalTokens)} tokens in logs. The rest can only be told apart by model and by day.`;
  return "Tokens include what Claude Code reports. Replies and prices are from logs alone, and a + means that some of the row’s tokens have no price.";
};
/** Over what can only be told from logs: sessions, projects and habits. */
export const logsOnly = (view: View) => (view.reported().tokens ? `Only from logs, which hold ${fmtCompact(view.summary().totalTokens)} of the ${fmtCompact(view.tokens())} tokens` : null);
/** What a chart of days cannot show. */
export function chartNote(view: View, measure: Measure): string | null {
  const r = view.reported();
  if (measure === "cost") return r.days.length ? "Tokens whose logs are gone have no price, so they are not in these bars." : null;
  return undatedLine(r.undated);
}
/** Mostly reported, so drawn apart from what was counted. */
export const mostlyReported = (a: Amount) => (a.reported ?? 0) * 2 > a.tokens;
export const reportedPart = (a: Amount) => (!a.reported ? "" : a.reported >= a.tokens ? "reported by Claude Code" : `${fmtCompact(a.reported)} reported by Claude Code`);

/** How much a row of spending is, in tokens, replies and sessions. */
export function groupSize(g: Group): string {
  const held = `${plural(g.replies, "reply", "replies")} and ${plural(g.sessions, "session")}`;
  if (!g.reported) return `${fmtCompact(g.tokens)} tokens in ${held}`;
  if (g.reported >= g.tokens) return `${fmtCompact(g.tokens)} tokens, all reported by Claude Code for days whose logs are gone`;
  return `${fmtCompact(g.tokens)} tokens, ${fmtCompact(g.reported)} of them reported by Claude Code. The logs hold ${held}, and what follows is from those.`;
}

/** Why a page made from logs is empty when something was used. */
export const LOGS_GONE = "The logs for these days are gone";
export const goneWords = (view: View) => `Claude Code reports ${fmtCompact(view.reported().tokens)} tokens, but not what they were for. Spend shows them by model and by day.`;

/**
 * The top of Spend: the measure that is on, large, and the other one after it. `period` is
 * its name, such as "Last 30 days".
 */
export function spendWords(view: View, period: string, measure: Measure = "cost"): { lead: string; cost: string; note: string; facts: string[]; includes: string | null; uncached: string | null; unpriced: number } {
  const s = view.summary();
  const before = view.before();
  const [now, then] = measure === "cost" ? [s.cost, before?.cost] : [s.totalTokens, before?.totalTokens];
  const change = then ? now / then - 1 : null;
  const unpriced = view.groups("agent").reduce((n, g) => n + g.unpriced, 0);
  const r = view.reported();
  const days = [...view.days().values()].filter((d) => d.tokens > 0).length;
  const cost = !s.totalTokens && r.tokens ? "No price" : `${unpriced ? "At least " : ""}${fmtUSD(s.cost)}`;
  const priced = !r.tokens ? "at API list prices, not your bill" : s.totalTokens ? `at API list prices for the ${fmtCompact(s.totalTokens)} tokens in logs, not your bill` : "is known, because the logs are gone";
  const tokens = `${fmtCompact(view.tokens())} tokens`;
  const active = `${r.undated ? "at least " : ""}${plural(days, "active day")}`;
  return {
    cost,
    lead: measure === "cost" ? cost : tokens,
    note: measure === "cost" ? priced : `on ${active}`,
    facts: [
      ...(measure === "cost" ? [tokens, active] : [`${cost} ${priced}`]),
      ...(change !== null && Math.abs(change) >= 0.005 ? [`${change > 0 ? "up" : "down"} ${fmtPct(Math.abs(change))} on the ${period === "Today" ? "same time yesterday" : `${period.replace("Last ", "")} before`}`] : []),
    ],
    // Under a price, it has to say which figure it is about.
    includes: measure === "cost" && r.tokens ? `The ${tokens} include ${fmtCompact(r.tokens)} reported by Claude Code for days whose logs are gone.` : includesLine({ reported: r.tokens }),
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
export function capped<T extends Costs & { tokens: number }>(rows: (T & { name: string })[], most: number): (Required<Costs> & { name: string; tokens: number; rest: boolean })[] {
  const plain = rows.map((r) => ({ name: r.name, cost: r.cost, tokens: r.tokens, unpriced: r.unpriced, reported: r.reported ?? 0, rest: false }));
  if (rows.length <= most) return plain;
  const others = rows.slice(most - 1);
  const sum = (of: "cost" | "tokens" | "unpriced" | "reported") => others.reduce((n, r) => n + (r[of] ?? 0), 0);
  return [...plain.slice(0, most - 1), { name: `${others.length} more`, cost: sum("cost"), tokens: sum("tokens"), unpriced: sum("unpriced"), reported: sum("reported"), rest: true }];
}
