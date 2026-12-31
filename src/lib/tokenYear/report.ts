// A Token Year in plain text, for a terminal, a pipe or an agent.

import { dollars, factsLine, totalLine } from "../cards/parts";
import { toShared } from "../cards/shared";
import { fmtCompact, fmtNum } from "../format";
import { placeholders, STORY_LIMITS, AUTHORS } from "./story";
import type { TokenYear } from "./types";
import { axisWords, busiestLine, coverageDates, coverageNotes, fmtDay, keepHistoryTip, pct, plural, TYPE_WORDS, twistWords } from "./words";

export interface Highlight {
  label: string;
  text: string;
  /** Said more quietly. */
  detail?: string;
}

/** Null when the period has no activity. */
export function highlights(y: TokenYear): { title: string; facts: string; rows: Highlight[] } | null {
  const s = toShared(y);
  if (!s || !y.type || !y.busiest) return null;
  const { totals: t, models, streak, longestRun } = y;
  const type = TYPE_WORDS[y.type.id];
  const twist = twistWords(y.twists[0]);
  const saved = t.listPriceUncached - t.listPrice;
  const rows: Highlight[] = [
    { label: "Agent type", text: `${type.name}. ${type.line}`, detail: y.type.axes.map((a) => axisWords(a).measured).join(", ") },
    { label: "Plot twist", text: twist.headline, detail: twist.detail },
    { label: "Busiest day", text: busiestLine(y.busiest).replace("Busiest day: ", "") },
  ];
  if (streak.days > 1 && streak.from && streak.to) rows.push({ label: "Longest streak", text: plural(streak.days, "day"), detail: `${fmtDay(streak.from)} to ${fmtDay(streak.to)}` });
  if (longestRun && longestRun.replies > 1) rows.push({ label: "Longest run", text: `${fmtNum(longestRun.replies)} replies to one prompt`, detail: `on ${fmtDay(longestRun.date)}` });
  if (models[0]) rows.push({ label: "Top model", text: models[0].label, detail: models.length > 1 ? `${pct(models[0].share)} of tokens, of ${fmtNum(models.length)} models` : undefined });
  if (t.listPrice >= 0.005) {
    const some = models.some((m) => m.listPrice == null);
    rows.push({ label: "List price", text: `${some ? "at least " : ""}${dollars(t.listPrice)} at API prices, not your bill`, detail: saved > 1 ? `caching saved ${dollars(saved)}` : undefined });
  }
  return { title: totalLine(s), facts: factsLine(s), rows };
}

/** What to know before trusting the total. The history tip only when it would help; `remembers` when the ledger is on. */
export function caveats(y: TokenYear, remembers = false): string[] {
  const notes = coverageNotes(y);
  const claude = y.tools.some((t) => t.source === "claude");
  return claude && (!y.coverage.complete || y.coverage.gaps) ? [...notes, keepHistoryTip(remembers)] : notes;
}

export function reportText(y: TokenYear, remembers = false): string {
  const h = highlights(y);
  if (!h) return `No activity in ${y.period.label}.`;
  const width = Math.max(...h.rows.map((r) => r.label.length)) + 2;
  const lines = [h.title, h.facts, "", ...h.rows.map((r) => `${r.label.padEnd(width)}${r.text}${r.detail ? ` (${r.detail.replace(/\.$/, "")})` : ""}`)];
  const notes = caveats(y, remembers);
  if (notes.length) lines.push("", "Before you trust the total:", ...notes.map((n) => `- ${n}`));
  return lines.join("\n");
}

/** Totals for any period, without the parts that only make sense for a recap. */
export function usageText(y: TokenYear): string {
  const { totals: t } = y;
  if (!t.activeDays) return `No activity in ${y.period.label}.`;
  const unpriced = y.models.some((m) => m.listPrice == null);
  const list = (title: string, items: { label: string; tokens: number; share: number; listPrice: number | null }[]) => [
    title,
    ...items.slice(0, 8).map((i) => `  ${i.label}: ${fmtCompact(i.tokens)} tokens (${pct(i.share)}), ${i.listPrice == null ? "no public price" : dollars(i.listPrice)}`),
    ...(items.length > 8 ? [`  and ${items.length - 8} more`] : []),
  ];
  const notes = caveats(y);
  return [
    `${y.period.label}: ${fmtCompact(t.tokens)} tokens on ${plural(t.activeDays, "day")}, ${coverageDates(y)}`,
    `${unpriced ? "At least " : ""}${dollars(t.listPrice)} at API list prices. This is not a bill: people on a plan pay the plan's price.`,
    `${plural(t.prompts, "prompt")}, ${plural(t.replies, "reply", "replies")}, ${plural(t.sessions, "session")}, ${plural(t.projects, "project")}`,
    `Output ${fmtCompact(t.output)}, uncached input ${fmtCompact(t.input)}, cache reads ${fmtCompact(t.cacheRead)}, cache writes ${fmtCompact(t.cacheWrite)}`,
    `${pct(t.cacheHitRate)} of what went in was read from cache`,
    "",
    ...list("By model", y.models),
    ...(y.tools.length > 1 ? list("By tool", y.tools) : []),
    ...(notes.length ? ["", "Before you trust the total:", ...notes.map((n) => `- ${n}`)] : []),
  ].join("\n");
}

/** What a placeholder stands for, where its name does not say. */
const MEANS: Record<string, string> = {
  repliesPerPrompt: "yours, before they typed again",
  listPrice: "at API prices, not a bill",
  cacheHitRate: "of what went in was read again from cache",
  helperShare: "of tokens went to subagents",
  topModelShare: "of tokens",
  busiestDay: "the day with the most tokens",
  busiestWeekday: "the weekday of that day",
  busiestHour: "the hour with the most prompts",
  nightShare: "of prompts were typed from 8pm to 5am",
  topDaysShare: "of tokens fell on the busiest tenth of days",
  longestRunReplies: "to one prompt, subagents included",
  longestRunTime: "of work on that prompt",
};

/** The figures behind the agent type, in the order of its axes. */
const TYPE_FIGURES = ["repliesPerPrompt", "topDaysShare", "nightShare"];

/** How an agent adds its own words, with every figure it may use. */
export function storyGuide(y: TokenYear): string {
  // A roast must not call someone hands off when the card next to it says hands on.
  const means = (k: string) => {
    const axis = y.type?.axes[TYPE_FIGURES.indexOf(k)];
    return [MEANS[k], axis && `the Type card says "${axisWords(axis).verdict}"`].filter(Boolean).join("; ");
  };
  const L = STORY_LIMITS;
  const example = { by: "claude", type: "...", twist: "...", roast: ["...", "..."], summary: "..." };
  return [
    "A story is JSON. Every part is optional:",
    `  ${JSON.stringify(example)}`,
    `  by       who is writing: ${Object.keys(AUTHORS).join(", ")}`,
    `  type     under the agent type's name, up to ${L.type} characters`,
    `  twist    their comeback under the plot twist, which the card already states, up to ${L.twist}`,
    `  roast    one to three lines, up to ${L.roast} each; the first is set largest`,
    `  summary  a few sentences for this person, not on any card, up to ${L.summary}`,
    "",
    "Write figures only as these placeholders. Digits, spelled-out numbers, links, emoji and",
    "project names are refused, because cards are public and must be right.",
    ...Object.entries(placeholders(y)).map(([k, v]) => `  {{${k}}}${" ".repeat(Math.max(1, 20 - k.length))}${v}${means(k) && `  (${means(k)})`}`),
    "",
    "Say only what these figures show, and be specific to this person. Be kind: tease habits,","never skill, money, sleep or health.",
    "On a card, type and twist are read as the person speaking (I, my); the roast is you speaking to them.",
  ].join("\n");
}
