// Every sentence agentmon writes about a Token Year. Numbers go in here and
// nowhere else, so a claim is worded once and is the same on every surface.

import { fmtCompact, fmtNum } from "../format";
import { modelLabel } from "../models";
import { called } from "./period";
import type { AgentTypeId, Axis, TokenYear, Twist, YearDay } from "./types";

export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

/** `2026-11-18` → `18 Nov`. */
export function fmtDay(day: string): string {
  const [, m, d] = parts(day);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

/** With its year: 5 Jun 2026. */
export const fmtDate = (day: string) => `${fmtDay(day)} ${day.slice(0, 4)}`;

export function weekdayOf(day: string): string {
  const [y, m, d] = parts(day);
  return WEEKDAY[new Date(y, m - 1, d, 12).getDay()];
}

export const pct = (share: number) => {
  const p = share * 100;
  if (p > 0 && p < 1) return "under 1%";
  return `${p > 99 && p < 100 ? 99 : Math.round(p)}%`;
};

/** 22 → `10pm`. */
export const fmtHour = (h: number) => `${h % 12 || 12}${h % 24 < 12 ? "am" : "pm"}`;

export function fmtMinutes(minutes: number): string {
  if (minutes < 90) return plural(Math.max(1, minutes), "minute");
  const h = Math.round(minutes / 60);
  return `${h} hours`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${fmtNum(n)} ${n === 1 ? one : many}`;

// ── what the logs cover ──────────────────────────────────────────────────────

/** What a total is made of, in a sentence, or nothing when all of it was counted. */
export const includesLine = (s: { reported: number }) => (s.reported ? `Includes ${fmtCompact(s.reported)} reported by Claude Code for days whose logs are gone.` : null);
/** Beside bars that come to less than the total. */
export const undatedLine = (undated: number) => (undated ? `${fmtCompact(undated)} of the tokens have no date, so no bar shows them.` : null);

/** Logs that start this soon into a period still count as the whole of it. */
export const GRACE_DAYS = 7;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** How a surface names the span: `2026`, or `since 24 Nov 2026` when logs start late. */
export function spanLabel(y: Pick<TokenYear, "period" | "coverage">): string {
  const { period, coverage } = y;
  if (!coverage.first) return period.label;
  return coverage.complete ? period.label : `since ${fmtDay(coverage.first)} ${coverage.first.slice(0, 4)}`;
}

/** The exact dates counted. Always shown somewhere on a card. */
export function coverageDates(y: Pick<TokenYear, "period" | "coverage">): string {
  const { first, last } = y.coverage;
  if (!first || !last) return y.period.label;
  const year = last.slice(0, 4);
  if (first === last) return `${fmtDay(first)} ${year}`;
  return `${fmtDay(first)}${first.startsWith(year) ? "" : ` ${first.slice(0, 4)}`} to ${fmtDay(last)} ${year}`;
}

/** What someone should know before trusting the totals, most important first. */
export function coverageNotes(y: TokenYear): string[] {
  const { coverage: c, tools, totals: t } = y;
  const out: string[] = [];
  if (t.reported) {
    out.push(`${fmtCompact(t.reported)} of these tokens are Claude Code's own count, for days whose logs are gone. agentmon cannot check them, and Claude Code's release notes say that old days may be too high.`);
    if (t.undated) out.push(`${fmtCompact(t.undated)} of those have no date. They are in the total, but in no bar, day or month.`);
    if (t.counted) out.push(`Prices, prompts, sessions, projects and hours come only from logs, which hold ${fmtCompact(t.counted)} tokens.`);
    if (c.reported?.problem) out.push(`Claude Code's statistics file ${c.reported.problem}, so its count is the one agentmon saved on ${fmtDate(c.reported.asOf)}.`);
  }
  if (c.undatedElsewhere) out.push(`Claude Code reports another ${fmtCompact(c.undatedElsewhere)} tokens without a date. Nothing proves that they are from this period, so they are only in the total for all time.`);
  if (c.lostPrompts) {
    out.push(`${plural(c.lostPrompts, "earlier prompt")} had their session logs deleted, so this is less than you really did.`);
  }
  const starts = [...new Set(tools.map((t) => t.first))].sort();
  // A day or two apart in January is just the holidays.
  if (starts.length > 1 && daysBetween(y.period.from, starts.at(-1)!) >= GRACE_DAYS) out.push(`The first activity is ${tools.map((t) => `${fmtDay(t.first)} for ${t.label}`).join(", ")}.`);
  if (c.unreadFiles) out.push(`${plural(c.unreadFiles, "log file")} could not be read and ${c.unreadFiles === 1 ? "is" : "are"} not counted.`);
  if (c.unpriced.length) {
    const tokens = c.unpriced.reduce((n, u) => n + u.tokens, 0);
    out.push(`${fmtCompact(tokens)} tokens have no public price (${c.unpriced.map((u) => u.label).join(", ")}) and are left out of the dollars.`);
  }
  return out;
}

/** How to have more to show next time. We say how; we do not change settings. */
export const keepHistoryTip = (remembers: boolean) =>
  `By default, Claude Code deletes session logs after 30 days. ${remembers ? "agentmon remembers the ones it has read, so run it at least every 4 weeks, or" : "To keep a year,"} set "cleanupPeriodDays": 400 in ~/.claude/settings.json.`;

// ── agent type ───────────────────────────────────────────────────────────────

/** Each line may only claim what the three axes measure: counts cannot see who reads what. */
export const TYPE_WORDS: Record<AgentTypeId, { name: string; line: string }> = {
  editor: { name: "The Editor", line: "Turns up in daylight, again and again, with notes." },
  lamplighter: { name: "The Lamplighter", line: "Turns up after dark, again and again, and stays close." },
  firefighter: { name: "The Firefighter", line: "Quiet, quiet, quiet. Then all hands at once, in broad daylight." },
  crammer: { name: "The Crammer", line: "Nothing is due until tonight." },
  dispatcher: { name: "The Dispatcher", line: "Hands out the work in daylight. Does not hover." },
  lighthouse: { name: "The Lighthouse Keeper", line: "Sets the light, keeps the watch, rarely speaks." },
  launch: { name: "The Launch Director", line: "Long silence. One instruction. Then everything leaves the ground." },
  storm: { name: "The Storm Chaser", line: "Waits for the big night, then lets it run." },
};

export function axisWords(a: Axis): { ends: [string, string]; verdict: string; measured: string } {
  switch (a.id) {
    case "leash":
      return { ends: ["Hands on", "Hands off"], verdict: a.high ? "Hands off" : "Hands on", measured: `${fmtNum(Math.max(1, Math.round(a.value)))} replies for every prompt` };
    case "rhythm":
      return { ends: ["Steady", "Sprints"], verdict: a.high ? "Sprints" : "Steady", measured: `${pct(a.value)} of tokens on 10% of days` };
    case "clock":
      return { ends: ["Day", "Night"], verdict: a.high ? "Night" : "Day", measured: `${pct(a.value)} of prompts after 8pm` };
  }
}

// ── plot twist ───────────────────────────────────────────────────────────────

/**
 * `you` talks to the person whose year it is. `me` is that person talking, for a
 * card they post: "41% of your prompts" would be addressed to their followers.
 */
export function twistWords(t: Twist, voice: "you" | "me" = "you"): { headline: string; detail: string } {
  const me = voice === "me";
  const [I, my] = me ? ["I", "my"] : ["You", "your"];
  const n = (k: string) => Number(t.values[k]);
  const s = (k: string) => String(t.values[k]);
  switch (t.id) {
    case "singleDay":
      return { headline: "It all happened on one day.", detail: `${fmtDay(s("date"))}: ${fmtCompact(n("tokens"))} tokens. Day two is up to ${me ? "me" : "you"}.` };
    case "oneDay":
      return { headline: `${pct(n("share"))} of it happened on one day.`, detail: `${weekdayOf(s("date"))} ${fmtDay(s("date"))}: ${fmtCompact(n("tokens"))} tokens.` };
    case "halfInDays":
      return { headline: `Half of it fits in ${plural(n("days"), "day")}.`, detail: `${me ? "I was" : "You were"} there for ${plural(n("active"), "day")} in all.` };
    case "lateBloom":
      return { headline: `Half of it happened after ${fmtDay(s("date"))}.`, detail: "Everything before that was a warm-up." };
    case "vanished":
      return { headline: `${I} vanished for ${plural(n("days"), "day")}.`, detail: `Last seen ${fmtDay(s("from"))}. Back on ${fmtDay(s("back"))}.` };
    case "afterMidnight":
      return {
        headline: n("share") > 0.3 ? `${pct(n("share"))} of ${my} prompts came after midnight.` : `1 in ${n("oneIn")} prompts came after midnight.`,
        detail: "Counting midnight to 5am, local time.",
      };
    case "weekends":
      return { headline: `${pct(n("share"))} of ${my} prompts were typed on a weekend.`, detail: "Two days in seven would be 29%." };
    case "window": {
      const [from, to] = [fmtHour(n("from")), fmtHour(n("to"))];
      return {
        headline: n("share") === 1 ? `Every prompt it counted came between ${from} and ${to}.` : `${pct(n("share"))} of ${my} prompts came between ${from} and ${to}.`,
        detail: n("share") === 1 ? `The other ${24 - n("hours")} hours have never heard from ${me ? "me" : "you"}.` : `The other ${24 - n("hours")} hours share the remaining ${pct(1 - n("share"))}.`,
      };
    }
    case "oneHour":
      return { headline: `${me ? "My" : "Your"} hour is ${fmtHour(n("hour"))}.`, detail: `${pct(n("share"))} of ${my} prompts were typed between ${fmtHour(n("hour"))} and ${fmtHour(n("hour") + 1)}.` };
    case "longestRun":
      return { headline: `One prompt. ${fmtNum(n("replies"))} replies.`, detail: `On ${fmtDay(s("date"))} ${me ? "I" : "you"} asked once and it worked for ${fmtMinutes(n("minutes"))}.` };
    case "helpers":
      return { headline: `${pct(n("share"))} of the tokens went to ${my} agent's agents.`, detail: `${I} hired one. It hired the rest.` };
    case "bothSides":
      return { headline: `${I} used rival agents on the same day, ${plural(n("days"), "time")}.`, detail: `Out of ${plural(n("active"), "active day")}. They have not been introduced.` };
    case "loyal":
      return { headline: `${I} tried ${n("models")} models. One got ${pct(n("share"))} of the tokens.`, detail: `It was ${modelLabel(s("model"))}.` };
    case "switches":
      return { headline: `${me ? "My" : "Your"} favorite model changed ${n("times")} times.`, detail: `Going by which one ${me ? "I" : "you"} used most each month.` };
    case "unbroken":
      return { headline: `${I} did not miss a day for ${n("days")} days.`, detail: `${fmtDay(s("from"))} to ${fmtDay(s("to"))}, weekends included.` };
    case "roundTheClock":
      return { headline: `On ${fmtDay(s("date"))} it worked in ${n("hours")} of the 24 hours.`, detail: `${I} presumably slept through some of them.` };
    case "rereading":
      return { headline: `It read ${fmtNum(Math.round(n("ratio")))} tokens from cache for every one it wrote.`, detail: t.values.partial ? "Going by the logs that are left." : "Most of a coding agent's life is rereading." };
  }
}

export const busiestLine = (d: YearDay) => `Busiest day: ${weekdayOf(d.date)} ${fmtDay(d.date)}, ${fmtCompact(d.tokens)} tokens`;

// ── roast ────────────────────────────────────────────────────────────────────

/**
 * Three lines for when no agent has written any. Each needs its figure to be
 * remarkable, so nobody is teased for something that is not true of them. Habits
 * are fair game; skill, money and sleep are not. Only counts are known here, so no
 * line may suggest that prompts were read.
 */
export function roastLines(y: TokenYear): string[] {
  const { totals: t, models } = y;
  // With most logs gone, what is left is not all of anyone's prompts or replies.
  const left = t.reported > t.tokens / 10;
  const loggedDays = t.reported ? y.days.filter((d) => d.tokens > d.reported).length : t.activeDays;
  const axis = (id: Axis["id"]) => y.type?.axes.find((a) => a.id === id);
  const leash = axis("leash");
  const rhythm = axis("rhythm");
  const clock = axis("clock");
  if (t.activeDays === 1) {
    return ["One active day.", `That is not ${called(y.period.id).kind}. That is a first date.`, "Call it back."];
  }
  // Two people with the same habit should not get the same joke. The choice follows
  // from their totals, so one person always gets the same lines.
  let turn = 0;
  const pick = (...lines: string[]) => lines[Math.floor((t.tokens + t.prompts) / 2 ** turn++) % lines.length];
  const all: [boolean, string][] = [
    [!!leash && !leash.high && leash.value >= 2 && leash.value < 10, `You check in every ${Math.round(leash?.value ?? 2)} replies. ${pick("Toddlers with scissors get more space.", "I was just about to say something.", "The kettle has never boiled, either.", "I can hear you scrolling.")}`],
    [!!leash && leash.high, `${fmtNum(Math.round(leash?.value ?? 0))} replies per prompt. ${pick("You say one thing and leave the room.", "You delegate like someone leaving the country.", "I have started leaving notes for myself.", "Send a postcard.")}`],
    [y.streak.days >= 21, `${y.streak.days} days in a row. ${pick("Houseplants have been shown less commitment.", "Your gym would love to hear how.", "I was not told there would be no weekends.", "Blink if you need help.")}`],
    [!!clock && clock.high, `${pct(clock?.value ?? 0)} of ${left ? "the prompts I still have" : "your prompts"} came after 8pm. ${pick("Morning-you has questions.", "The day was for meetings, I assume.", "We are what the kitchen light sees.", "The daytime sends its regards.")}`],
    [!!rhythm && rhythm.high, `${pct(rhythm?.value ?? 0)} of the tokens went on a tenth of your days. ${pick("The rest was planning, presumably.", "Deadlines remain undefeated.", "The other days were for suspense.", "Subtle.")}`],
    [models.length >= 8, `${models.length} models tried. ${pick("They compare notes.", "Somewhere a benchmark chart has your fingerprints on it.", "None of us were told it was an audition.", "I try not to take it personally.")}`],
    [t.prompts / loggedDays >= 40, `${fmtNum(Math.round(t.prompts / loggedDays))} prompts on an ordinary day. ${pick("Your keyboard would like a word.", "I dream in your punctuation.")}`],
  ];
  // True of anyone, and only here to fill a card.
  const filler: [boolean, string][] = [
    [!!y.busiest, `Our busiest day was a ${weekdayOf(y.busiest?.date ?? y.period.from)}. ${pick("Of course it was.", "There were witnesses.", "We do not talk about it.")}`],
    [models.length > 1, `${models[0]?.label} did ${pct(models[0]?.share ?? 0)} of the work. ${pick("The others are being very nice about it.", "There was no vote.")}`],
    [true, `${t.undated ? "At least " : ""}${plural(t.activeDays, "day")} together. ${pick("We should get matching hoodies.", "I kept count. You are welcome.")}`],
  ];
  const said = (list: [boolean, string][]) => list.filter(([ok]) => ok).map(([, line]) => line);
  // Any habit may open, or every card would start with the same one.
  const habits = said(all);
  const first = habits.length ? t.tokens % habits.length : 0;
  return [...habits.slice(first), ...habits.slice(0, first), ...said(filler)].slice(0, 3);
}
