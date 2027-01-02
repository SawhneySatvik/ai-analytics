// Build a Token Year from a snapshot. Pure: same snapshot, period and clock, same
// object. Every field is written out by hand from an allow-list; nothing is
// copied over from a log record as a whole.

import { dateKey, dateRange } from "../aggregate";
import { isAgent, SOURCE_ORDER, sourceLabel } from "../models";
import { isPriced, uncachedCost } from "../pricing";
import { take } from "../reported";
import type { MessageRecord, Snapshot, Source } from "../types";
import { cacheHitRate, emptyUsage, addUsage, totalTokens } from "../usage";
import { agentType, peakShare } from "./agentType";
import { defaultPeriod, isWhole, parsePeriod, type Period } from "./period";
import { findTwists } from "./twists";
import { GRACE_DAYS } from "./words";
import { TOKEN_YEAR_VERSION, type TokenYear, type YearDay, type YearModel, type YearTool } from "./types";

/** 8pm to 5am. */
export const isLate = (hour: number) => hour >= 20 || hour < 5;

const PUBLIC_FAMILY = /^(opus|sonnet|haiku|fable|mythos)-\d+(-\d+)?$|^gpt-\d+(\.\d+)?(-(astra|sol|terra|luna|mini|nano|pro|codex))*$|^codex-auto-review$/;

/** A model whose name is public knowledge. Anything else may name a client or a private endpoint. */
const isPublicModel = (key: string) => PUBLIC_FAMILY.test(key) || isPriced(key);
const OTHER = { key: "other", label: "Other models" };
export const publicModel = (m: Pick<MessageRecord, "model" | "modelLabel">) => (isPublicModel(m.model) ? { key: m.model, label: m.modelLabel } : OTHER);

/** Missing prompts, as a share of all, from which the logs count as patchy. */
const PATCHY = 0.05;
/** Up to this share of reported tokens, what the logs say about habits still holds for the whole. */
const NEARLY_ALL = 0.1;
/** A pause longer than this ends a run: the agent was waiting, not working. */
const PAUSE_MS = 10 * 60_000;

export function buildTokenYear(snap: Snapshot, period: Period): TokenYear {
  const inPeriod = (day: string) => day >= period.from && day <= period.to;
  const days = new Map<string, YearDay>();
  if (period.days) {
    for (const date of dateRange(period.from, period.to)) days.set(date, { date, tokens: 0, reported: 0, late: 0, replies: 0, prompts: 0, tools: 0 });
  }

  const usage = emptyUsage();
  let listPrice = 0;
  let listPriceUncached = 0;
  let replies = 0;
  let served = 0; // replies to apps, which say nothing about how this person works
  let toolCalls = 0;
  let helperTokens = 0;
  const sessions = new Set<string>();
  const projects = new Set<string>();
  const models = new Map<string, YearModel>();
  const tools = new Map<Source, YearTool>();
  const unpriced = new Map<string, { label: string; tokens: number }>();
  const replyHours = new Array<number>(24).fill(0);
  const replyWeekdays = new Array<number>(7).fill(0);
  const hoursOfDay = new Map<string, Set<number>>();
  const toolsOfDay = new Map<string, Set<Source>>();
  const monthModels = new Map<string, Map<string, number>>();
  const own = new Map<string, number[]>(); // reply times by session, for the longest run

  for (const m of snap.messages) {
    const at = new Date(m.ts);
    const date = dateKey(m.ts);
    const day = m.ts > 0 && inPeriod(date) ? days.get(date) : undefined;
    if (!day) continue;
    const tokens = totalTokens(m.usage);
    if (!tokens) continue; // placeholders, not replies
    const hour = at.getHours();
    const reply = m.isAdvisor ? 0 : 1;

    day.tokens += tokens;
    day.replies += reply;
    if (isLate(hour)) day.late += tokens;
    addUsage(usage, m.usage);
    listPrice += m.cost;
    listPriceUncached += m.priced ? uncachedCost(m.usage, m) : 0;
    replies += reply;
    if (!isAgent(m.source)) served += reply;
    toolCalls += m.toolCalls.length;
    if (m.isSidechain) helperTokens += tokens;
    sessions.add(m.sessionId);
    projects.add(m.projectPath);
    replyHours[hour] += reply;
    replyWeekdays[at.getDay()] += reply;
    (hoursOfDay.get(date) ?? hoursOfDay.set(date, new Set()).get(date)!).add(hour);
    if (isAgent(m.source)) day.tools = (toolsOfDay.get(date) ?? toolsOfDay.set(date, new Set()).get(date)!).add(m.source).size;
    if (reply) (own.get(m.sessionId) ?? own.set(m.sessionId, []).get(m.sessionId)!).push(m.ts);

    const name = publicModel(m);
    const model = models.get(name.key) ?? { ...name, tokens: 0, reported: 0, replies: 0, listPrice: 0, share: 0 };
    model.tokens += tokens;
    model.replies += 1;
    model.listPrice = m.priced && model.listPrice != null ? model.listPrice + m.cost : null;
    models.set(name.key, model);
    if (!m.priced) {
      const u = unpriced.get(name.key) ?? { label: name.label, tokens: 0 };
      u.tokens += tokens;
      unpriced.set(name.key, u);
    }
    const month = monthModels.get(date.slice(0, 7)) ?? new Map<string, number>();
    month.set(name.key, (month.get(name.key) ?? 0) + tokens);
    monthModels.set(date.slice(0, 7), month);

    const tool = tools.get(m.source) ?? { source: m.source, label: sourceLabel(m.source), tokens: 0, reported: 0, replies: 0, listPrice: 0, share: 0, first: date, last: date };
    tool.tokens += tokens;
    tool.replies += reply;
    tool.listPrice += m.cost;
    if (date < tool.first) tool.first = date;
    if (date > tool.last) tool.last = date;
    tools.set(m.source, tool);
  }

  // What Claude Code reports on top of that. Its tokens have a model and mostly a day, and nothing else.
  const extra = take(snap.reported, { from: period.from, to: period.to, whole: isWhole(period) });
  for (const d of extra.days) {
    const day = days.get(d.date);
    if (!day) continue;
    day.tokens += d.tokens;
    day.reported += d.tokens;
    day.tools = (toolsOfDay.get(d.date) ?? toolsOfDay.set(d.date, new Set()).get(d.date)!).add("claude").size;
    const { key } = publicModel({ model: d.model, modelLabel: d.label });
    const month = monthModels.get(d.date.slice(0, 7)) ?? new Map<string, number>();
    month.set(key, (month.get(key) ?? 0) + d.tokens);
    monthModels.set(d.date.slice(0, 7), month);
  }
  for (const m of extra.models) {
    const name = publicModel({ model: m.model, modelLabel: m.label });
    const model = models.get(name.key) ?? { ...name, tokens: 0, reported: 0, replies: 0, listPrice: isPriced(m.model) ? 0 : null, share: 0 };
    model.tokens += m.tokens;
    model.reported += m.tokens;
    models.set(name.key, model);
  }
  if (extra.tokens) {
    const known = [...extra.days.map((d) => d.date), ...(extra.since ? [extra.since] : [])].sort();
    const tool = tools.get("claude") ?? { source: "claude" as const, label: sourceLabel("claude"), tokens: 0, reported: 0, replies: 0, listPrice: 0, share: 0, first: known[0], last: known.at(-1)! };
    tool.tokens += extra.tokens;
    tool.reported += extra.tokens;
    if (known[0] < tool.first) tool.first = known[0];
    if (known.at(-1)! > tool.last) tool.last = known.at(-1)!;
    tools.set("claude", tool);
  }

  const promptHours = new Array<number>(24).fill(0);
  const promptWeekdays = new Array<number>(7).fill(0);
  const promptTimes = new Map<string, number[]>();
  let prompts = 0;
  for (const p of snap.prompts) {
    const day = days.get(dateKey(p.ts));
    if (!day) continue;
    // An answer to a question ends a run, because the agent was waiting for a person.
    (promptTimes.get(p.sessionId) ?? promptTimes.set(p.sessionId, []).get(p.sessionId)!).push(p.ts);
    if (p.answer) continue;
    prompts++;
    day.prompts++;
    const at = new Date(p.ts);
    promptHours[at.getHours()]++;
    promptWeekdays[at.getDay()]++;
  }

  const counted = totalTokens(usage);
  const tokens = counted + extra.tokens;
  const list = [...days.values()];
  const active = list.filter((d) => d.tokens > 0);
  // Tokens without a date are from the first day Claude Code knows of, or later.
  const first = active.length && extra.since && extra.since < active[0].date ? extra.since : (active[0]?.date ?? null);
  const share = <T extends { tokens: number; share: number }>(items: T[]) =>
    items.map((i) => ({ ...i, share: tokens ? i.tokens / tokens : 0 })).sort((a, b) => b.tokens - a.tokens);
  const yearModels = share([...models.values()]);
  const busiest = active.reduce<YearDay | null>((a, d) => (!a || d.tokens > a.tokens ? d : a), null);
  const hours = prompts ? promptHours : replyHours;
  const weekdays = prompts ? promptWeekdays : replyWeekdays;
  const typed = lostPromptDays(snap).filter(inPeriod);
  // A prompt whose log is gone is not missing from the total when Claude Code still reports what its day used.
  const known = new Set(snap.reported?.known);
  const lost = typed.filter((d) => !known.has(d) && !(extra.since && d >= extra.since && d <= extra.upto!));
  const blank = new Set((snap.reported?.bare ?? []).filter((d) => inPeriod(d) && !days.get(d)?.tokens));
  const lostSinceFirst = lost.filter((d) => first != null && d >= first).length;
  const gaps = lostSinceFirst > (lostSinceFirst + prompts) * PATCHY || (extra.undated > 0 && !blank.size);
  // Too little is left in the logs for a share of prompts or helpers to speak for the whole.
  const partial = extra.tokens > tokens * NEARLY_ALL;
  const longestRun = findLongestRun(promptTimes, own);
  const streak = longestStreak(list);

  return {
    version: TOKEN_YEAR_VERSION,
    period: { ...period },
    coverage: {
      first,
      last: active.at(-1)?.date ?? null,
      complete: first != null && list.findIndex((d) => d.date === first) < GRACE_DAYS,
      lostPrompts: lost.length,
      gaps,
      blankDays: blank.size,
      reported: extra.tokens ? { asOf: dateKey(snap.reported!.at), problem: snap.reported!.problem } : null,
      undatedElsewhere: extra.elsewhere,
      unreadFiles: snap.health.unread.reduce((n, u) => n + u.count, 0),
      unpriced: [...unpriced.values()].sort((a, b) => b.tokens - a.tokens),
    },
    totals: {
      tokens,
      counted,
      reported: extra.tokens,
      undated: extra.undated,
      input: usage.input,
      output: usage.output,
      cacheRead: usage.cacheRead,
      cacheWrite: usage.cacheCreate,
      listPrice,
      listPriceUncached,
      cacheHitRate: cacheHitRate(usage),
      replies,
      prompts,
      sessions: sessions.size,
      projects: projects.size,
      toolCalls,
      activeDays: active.length,
      helperTokens,
    },
    days: list,
    hours,
    weekdays,
    models: yearModels,
    tools: share([...tools.values()]).sort((a, b) => b.tokens - a.tokens || SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source)),
    streak,
    busiest: busiest && { ...busiest },
    longestRun,
    type: replies
      ? agentType({
          repliesPerPrompt: prompts ? (replies - served) / prompts : replies / Math.max(1, sessions.size),
          peakShare: peakShare(active.map((d) => d.tokens), extra.undated),
          lateShare: hours.reduce((n, count, h) => n + (isLate(h) ? count : 0), 0) / Math.max(1, hours.reduce((a, b) => a + b, 0)),
        })
      : null,
    twists: findTwists({
      days: list,
      lostDays: new Set([...typed, ...blank]),
      present: active.length + blank.size,
      gaps,
      partial,
      hours,
      weekdays,
      tokens,
      prompts,
      cacheRead: usage.cacheRead,
      output: usage.output,
      helperTokens,
      longestRun,
      streak,
      modelShares: yearModels.filter((m) => m.key !== OTHER.key).map((m) => ({ key: m.key, share: m.share })),
      modelSwitches: countSwitches(monthModels, [...blank]),
      bothToolsDays: active.filter((d) => d.tools > 1).length,
      fullestDay: fullest(hoursOfDay),
    }),
  };
}

/** The longest run of days in a row with any tokens. `days` has every date, quiet ones included. */
export function longestStreak(days: { date: string; tokens: number }[]): TokenYear["streak"] {
  let best: TokenYear["streak"] = { days: 0, from: null, to: null };
  let start = 0;
  days.forEach((d, i) => {
    if (!d.tokens) start = i + 1;
    else if (i - start + 1 > best.days) best = { days: i - start + 1, from: days[start].date, to: d.date };
  });
  return best;
}

/** Most replies between one word from the person and the next, counting only time spent working. */
function findLongestRun(prompts: Map<string, number[]>, replies: Map<string, number[]>): TokenYear["longestRun"] {
  let best: TokenYear["longestRun"] = null;
  for (const [session, asked] of prompts) {
    const answers = replies.get(session);
    if (!answers) continue;
    answers.sort((a, b) => a - b);
    asked.sort((a, b) => a - b);
    let i = 0;
    asked.forEach((start, n) => {
      const next = asked[n + 1] ?? Infinity;
      while (i < answers.length && answers[i] < start) i++;
      let count = 0;
      let worked = 0;
      let last = start;
      for (; i < answers.length && answers[i] < next; i++) {
        count++;
        if (answers[i] - last < PAUSE_MS) worked += answers[i] - last;
        last = answers[i];
      }
      if (count > (best?.replies ?? 0)) best = { replies: count, minutes: Math.round(worked / 60_000), date: dateKey(start) };
    });
  }
  return best;
}

/** A month with several blank days has no known favourite, so it is passed over. */
function countSwitches(months: Map<string, Map<string, number>>, blank: string[]): number {
  const mains = [...months].filter(([month]) => blank.filter((d) => d.startsWith(month)).length < 4).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, m]) => [...m].sort((a, b) => b[1] - a[1])[0][0]);
  return mains.filter((m, i) => i > 0 && m !== mains[i - 1]).length;
}

function fullest(hoursOfDay: Map<string, Set<number>>): { hours: number; date: string } | null {
  let best: { hours: number; date: string } | null = null;
  for (const [date, set] of hoursOfDay) if (set.size > (best?.hours ?? 0)) best = { hours: set.size, date };
  return best;
}

/** The day of each prompt whose session log is gone: a sign that there was more to this period. */
export const lostPromptDays = (snap: Snapshot): string[] => snap.lostPrompts.map(dateKey);

type Used = Pick<Snapshot, "messages" | "reported">;
/** The years with anything in them, latest first. */
export function yearsIn(snap: Used): string[] {
  const years = new Set<string>(snap.reported?.days.map((d) => d.date.slice(0, 4)));
  for (const m of snap.messages) if (m.ts) years.add(String(new Date(m.ts).getFullYear()));
  return [...years].sort().reverse();
}

/** The years and then the months with something in them, newest first. */
export function periodsIn(snap: Used): string[] {
  const months = new Set(snap.messages.filter((m) => m.ts > 0 && totalTokens(m.usage)).map((m) => dateKey(m.ts).slice(0, 7)));
  for (const d of snap.reported?.days ?? []) months.add(d.date.slice(0, 7));
  return [...yearsIn(snap), ...[...months].sort().reverse()];
}

/** The current year, or the last one with anything in it. */
export function yearToShow(snap: Snapshot): TokenYear {
  const now = buildTokenYear(snap, defaultPeriod());
  const last = now.totals.activeDays ? null : parsePeriod(yearsIn(snap)[0] ?? "");
  return last ? buildTokenYear(snap, last) : now;
}
