// The plot twist: every candidate fact is measured, scored by how far it sits
// from an ordinary year, and the furthest wins. Ordinary means "what this figure
// would be if nothing were unusual" (two days in seven are weekend days), never
// "what other people do", which we cannot know.

import type { Twist, TwistId, YearDay } from "./types";

export interface TwistFacts {
  days: YearDay[];
  /** Days on which someone typed prompts whose logs are gone: active, not quiet. */
  lostDays: Set<string>;
  /** Days with any activity, those without a known amount included. */
  present: number;
  /** Too much is missing to say what share of the period anything was. */
  gaps: boolean;
  /** Most tokens are only reported, so the logs cannot speak for the whole on prompts, hours or helpers. */
  partial: boolean;
  hours: number[];
  weekdays: number[];
  tokens: number;
  prompts: number;
  cacheRead: number;
  output: number;
  helperTokens: number;
  longestRun: { replies: number; minutes: number; date: string } | null;
  streak: { days: number; from: string | null; to: string | null };
  /** Share of each model, largest first. */
  modelShares: { key: string; share: number }[];
  /** Times the most-used model of the month changed. */
  modelSwitches: number;
  /** Days on which more than one tool was used. */
  bothToolsDays: number;
  /** Most distinct clock hours with activity in one day. */
  fullestDay: { hours: number; date: string } | null;
}

/** 0 below `lo`, 1 above `hi`, straight in between. */
const rise = (x: number, lo: number, hi: number) => Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
const total = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** The shortest run of clock hours, across midnight if need be, holding at least `share` of the total. */
export function tightest(hours: number[], share: number): { hours: number; from: number; to: number; share: number } {
  const all = total(hours);
  for (let n = 1; n < 24; n++) {
    let best = { from: 0, sum: -1 };
    for (let from = 0; from < 24; from++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += hours[(from + i) % 24];
      if (sum > best.sum) best = { from, sum };
    }
    if (best.sum >= all * share) return { hours: n, from: best.from, to: (best.from + n) % 24, share: best.sum / all };
  }
  return { hours: 24, from: 0, to: 0, share: 1 };
}

export function findTwists(f: TwistFacts): Twist[] {
  const out: Twist[] = [];
  const add = (id: TwistId, score: number, values: Twist["values"]) => {
    if (score > 0) out.push({ id, score: Math.round(score * 1000) / 1000, values });
  };
  const active = f.days.filter((d) => d.tokens > 0);
  if (!active.length || !f.tokens) return out;

  const byTokens = [...active].sort((a, b) => b.tokens - a.tokens || (a.date < b.date ? -1 : 1));
  const best = byTokens[0];

  if (active.length === 1) {
    add("singleDay", 1, { date: best.date, tokens: f.tokens });
    return out;
  }

  const share = best.tokens / f.tokens;
  if (active.length >= 10 && !f.gaps) add("oneDay", 0.95 * rise(share, 0.08, 0.3), { share, date: best.date, tokens: best.tokens });

  if (active.length >= 20 && !f.gaps) {
    const dated = active.reduce((n, d) => n + d.tokens, 0);
    let sum = 0;
    let n = 0;
    while (sum < f.tokens / 2 && n < byTokens.length) sum += byTokens[n++].tokens;
    if (sum >= f.tokens / 2) add("halfInDays", 0.8 * rise(1 - n / f.present, 0.75, 0.95), { days: n, active: f.present });

    // Tokens without a date are taken to be the earliest, so that "after" can only be too modest.
    let seen = f.tokens - dated;
    const middle = active.findIndex((d) => (seen += d.tokens) >= f.tokens / 2);
    const from = f.days.indexOf(active[0]);
    const covered = f.days.length - from;
    const left = f.days.length - f.days.indexOf(active[middle]);
    add("lateBloom", 0.75 * rise(1 - left / covered, 0.7, 0.92), { date: active[middle].date, days: left });
  }

  // Quiet in the logs is only quiet in life if no lost prompt falls inside it.
  let gap = { days: 0, from: "", back: "" };
  let quiet = 0;
  let from = "";
  for (const d of f.days) {
    if (d.tokens > 0) {
      if (from && quiet > gap.days) gap = { days: quiet, from, back: d.date };
      from = d.date;
      quiet = 0;
    } else if (f.lostDays.has(d.date)) from = "";
    else quiet++;
  }
  add("vanished", 0.85 * rise(gap.days, 13, 60), gap);

  if (f.prompts >= 40 && !f.partial) {
    const typed = total(f.hours);
    const midnight = total(f.hours.slice(0, 5)) / typed;
    add("afterMidnight", 0.95 * rise(midnight, 0.08, 0.35), { share: midnight, oneIn: Math.round(1 / Math.max(midnight, 1e-9)) });

    const weekend = (f.weekdays[0] + f.weekdays[6]) / total(f.weekdays);
    add("weekends", 0.7 * rise(weekend, 2 / 7, 0.5), { share: weekend });

    // The fewest hours in a row that hold nearly every prompt. A working day is not news.
    const w = tightest(f.hours, 0.95);
    add("window", 0.75 * rise(1 - w.hours / 24, 0.55, 0.85), { ...w });

    const peak = Math.max(...f.hours);
    add("oneHour", 0.7 * rise(peak / typed, 0.13, 0.3), { share: peak / typed, hour: f.hours.indexOf(peak) });
  }

  if (f.longestRun) add("longestRun", 0.9 * rise(f.longestRun.replies, 80, 600), { ...f.longestRun });
  if (!f.partial) add("helpers", 0.8 * rise(f.helperTokens / f.tokens, 0.35, 0.7), { share: f.helperTokens / f.tokens });
  add("bothSides", 0.75 * rise(f.bothToolsDays / active.length, 0.2, 0.7) * rise(f.bothToolsDays, 4, 15), { days: f.bothToolsDays, active: f.present });
  add("unbroken", 0.9 * rise(f.streak.days, 13, 60), { days: f.streak.days, from: f.streak.from ?? "", to: f.streak.to ?? "" });
  if (f.fullestDay) add("roundTheClock", 0.9 * rise(f.fullestDay.hours, 14, 24), { ...f.fullestDay });

  if (f.modelShares.length >= 4) {
    add("loyal", 0.7 * rise(f.modelShares[0].share, 0.75, 0.97), { share: f.modelShares[0].share, models: f.modelShares.length, model: f.modelShares[0].key });
  }
  add("switches", 0.6 * rise(f.modelSwitches, 3, 8), { times: f.modelSwitches });

  // True of nearly everyone, so it only wins when nothing else stands out.
  if (f.output) add("rereading", 0.05, { ratio: f.cacheRead / f.output, ...(f.partial ? { partial: 1 } : {}) });

  return out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}
