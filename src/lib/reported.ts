// What Claude Code says it used. It deletes session logs after a while, but keeps a count
// of its own in stats-cache.json: tokens by day and model, and lifetime totals by model.
// This reads that file and works out only what it reports beyond the logs, so that nothing
// counts twice. No Node: the site does the same with the same file.

import { dateKey } from "./aggregate";
import { identifyModel } from "./models";
import type { MessageRecord, Reported, ReportedModel } from "./types";
import { totalTokens } from "./usage";

export const STATS_NAME = "stats-cache.json";
/** The one format we have compared with logs. Older ones left cache tokens out of the daily figures. */
const FORMAT = "5.6";

type Amounts = Record<string, number>;

/** One reading of the file. Days are local days, and models have the names they have in it. */
export interface Reading {
  at: number;
  format: string;
  /** The day of the first session it knows of, and the last day its figures cover. */
  since: string;
  upto: string;
  days: Record<string, Amounts>;
  life: Amounts;
  /** Days it lists as active without saying how much was used. */
  bare: string[];
}

const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e16;
const sum = (a: Amounts) => Object.values(a).reduce((n, t) => n + t, 0);

/** Read the file's text, or say why it is no use. A file with one wrong part is not trusted for the rest. */
export function readStats(text: string, at: number): Reading | { problem: string } {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { problem: "is damaged" };
  }
  if (!isObject(v)) return { problem: "is damaged" };
  const format = `${String(v.version ?? "?").slice(0, 8)}.${String(v.dailyModelTokensVersion ?? "?").slice(0, 8)}`;
  if (format !== FORMAT) return { problem: "is in a format this agentmon does not know" };

  const damaged = { problem: "is damaged" };
  const first = typeof v.firstSessionDate === "string" ? Date.parse(v.firstSessionDate) : NaN;
  const upto = v.lastComputedDate;
  if (Number.isNaN(first) || typeof upto !== "string" || !DAY.test(upto)) return damaged;
  if (!Array.isArray(v.dailyModelTokens) || !Array.isArray(v.dailyActivity) || !isObject(v.modelUsage)) return damaged;

  const days: Reading["days"] = {};
  for (const d of v.dailyModelTokens) {
    if (!isObject(d) || typeof d.date !== "string" || !DAY.test(d.date) || !isObject(d.tokensByModel)) return damaged;
    const models = Object.entries(d.tokensByModel);
    if (!models.every(([, n]) => isCount(n))) return damaged;
    const used = models.filter(([, n]) => n) as [string, number][];
    if (used.length) days[d.date] = Object.fromEntries(used);
  }
  const life: Amounts = {};
  for (const [model, u] of Object.entries(v.modelUsage)) {
    const parts = isObject(u) ? [u.inputTokens, u.outputTokens, u.cacheReadInputTokens, u.cacheCreationInputTokens] : [null];
    if (!parts.every(isCount)) return damaged;
    const tokens = parts.reduce((a, b) => a + b, 0);
    if (tokens) life[model] = tokens;
  }
  const active = v.dailyActivity.flatMap((d) => (isObject(d) && typeof d.date === "string" && DAY.test(d.date) && Number(d.messageCount) > 0 ? [d.date] : []));
  // The time of the first session and the first active day can disagree by a day, so the earlier one is the safe start.
  const since = [dateKey(first), ...active, ...Object.keys(days)].reduce((a, b) => (b < a ? b : a));
  return { at, format, since, upto, days, life, bare: active.filter((d) => !days[d]).sort() };
}

// ── on record ────────────────────────────────────────────────────────────────

/** A figure as the ledger keeps it: one day, or the lifetime totals up to some day of a year. */
export interface Row {
  day: string;
  at: number;
  format: string;
  body: string;
}
type Life = Pick<Reading, "since" | "upto" | "life" | "bare">;
const LIFE = "life ";

/**
 * One row for each day, and one for the lifetime totals. Those are kept once for each
 * year they run to, because only a reading from inside a year can prove that tokens
 * without a date belong to it.
 */
export function rowsOf(r: Reading): Row[] {
  const { at, format, since, upto, life, bare } = r;
  const row = (day: string, body: unknown): Row => ({ day, at, format, body: JSON.stringify(body) });
  return [...Object.entries(r.days).map(([day, models]) => row(day, models)), row(`${LIFE}${since} ${upto.slice(0, 4)}`, { since, upto, life, bare } satisfies Life)];
}
export const isLife = (row: Pick<Row, "day">) => row.day.startsWith(LIFE);

/** All that is known of Claude Code's own count, from this reading and earlier ones. */
export interface StatsRecord {
  at: number;
  days: Map<string, Amounts>;
  lives: Life[];
  corrected: Reported["corrected"];
  /** Why the file could not be read this time. */
  problem: string | null;
}

/** The latest figure for each day wins, and a day that Claude Code has dropped keeps the last one it had. */
export function recordOf(rows: Row[], problem: string | null = null): StatsRecord | null {
  if (!rows.length && !problem) return null;
  const days = new Map<string, Amounts>();
  const first = new Map<string, number>();
  const lives: Life[] = [];
  let at = 0;
  for (const row of [...rows].sort((a, b) => a.at - b.at)) {
    at = Math.max(at, row.at);
    if (isLife(row)) lives.push(JSON.parse(row.body) as Life);
    else {
      const models = JSON.parse(row.body) as Amounts;
      days.set(row.day, models);
      if (!first.has(row.day)) first.set(row.day, sum(models));
    }
  }
  const changed = [...days].map(([day, models]) => [first.get(day)!, sum(models)]).filter(([was, now]) => was !== now);
  const total = (i: number) => changed.reduce((n, c) => n + c[i], 0);
  return { at, days, lives, problem, corrected: changed.length ? { days: changed.length, was: total(0), now: total(1) } : null };
}

// ── beyond the logs ──────────────────────────────────────────────────────────

/** Two names of one model, such as with and without a date, are one. */
function byModel(amounts: Amounts): Map<string, ReportedModel> {
  const out = new Map<string, ReportedModel>();
  for (const [raw, tokens] of Object.entries(amounts)) {
    const { key, label } = identifyModel(raw);
    const m = out.get(key) ?? { model: key, label, tokens: 0 };
    m.tokens += tokens;
    out.set(key, m);
  }
  return out;
}

const HOUR = 3_600_000;
type ByDay = Map<string, Map<string, number>>;

/**
 * What the logs hold, by day and model, on the clock that Claude Code dated its days by.
 *
 * It used the clock where it ran. After a journey ours is another one, and a reply that is
 * on one day here and on the next one there would count twice. Where a day still has all
 * of its logs the two figures agree almost to the token, but only on the right clock, so
 * the clock on which most of them agree is the right one. Ours is, unless another is better.
 * `whole`: days and models that agree on any clock, which on a journey may be another one.
 * Nothing is missing from those.
 */
function countOn(record: StatsRecord, messages: Iterable<MessageRecord>): { counted: ByDay; whole: Set<string> } {
  const add = (to: ByDay, date: string, model: string, tokens: number) => {
    const day = to.get(date) ?? to.set(date, new Map()).get(date)!;
    day.set(model, (day.get(model) ?? 0) + tokens);
  };
  const ours: ByDay = new Map();
  /** By half hour, as no clock is set to less, so that trying one takes no second look at every reply. */
  const halves = new Map<string, Map<number, number>>();
  for (const m of messages) {
    if (m.source !== "claude" || m.ts <= 0) continue;
    const tokens = totalTokens(m.usage);
    if (!tokens) continue;
    add(ours, dateKey(m.ts), m.model, tokens);
    const of = halves.get(m.model) ?? halves.set(m.model, new Map()).get(m.model)!;
    const half = Math.floor((2 * m.ts) / HOUR);
    of.set(half, (of.get(half) ?? 0) + tokens);
  }
  const figures = [...record.days].map(([date, amounts]) => [date, [...byModel(amounts).values()]] as const);
  const whole = new Set<string>();
  const agree = (on: ByDay) => {
    let n = 0;
    for (const [date, models] of figures) {
      for (const m of models) {
        if (!m.tokens || Math.abs((on.get(date)?.get(m.model) ?? 0) - m.tokens) > m.tokens / 1000) continue;
        whole.add(`${date} ${m.model}`);
        n++;
      }
    }
    return n;
  };

  let [counted, most] = [ours, agree(ours)];
  if (!halves.size || !figures.length) return { counted, whole };
  const dates = new Map<number, string>();
  const dateAt = (half: number) => dates.get(half) ?? dates.set(half, new Date((half / 2) * HOUR).toISOString().slice(0, 10)).get(half)!;
  // In half hours, from the first place on Earth to end a day to the last.
  for (let ahead = -24; ahead <= 28; ahead++) {
    const there: ByDay = new Map();
    for (const [model, of] of halves) for (const [half, tokens] of of) add(there, dateAt(half + ahead), model, tokens);
    const n = agree(there);
    if (n > most) [counted, most] = [there, n];
  }
  return { counted, whole };
}

/**
 * Days that lost some logs, and were spent on another clock, are left over from that. What the logs hold beyond a
 * day's figure is first taken for what they lack on the days beside it, for each model.
 */
function settle(days: Reported["days"], spare: ByDay): Reported["days"] {
  const beside = (date: string, by: number) => new Date(Date.parse(date) + by * 86_400_000).toISOString().slice(0, 10);
  return days.flatMap((d) => {
    let { tokens } = d;
    // Oldest day first, and the day before it first, which pairs off the most there is to pair.
    for (const by of [-1, 1]) {
      const over = spare.get(beside(d.date, by));
      const same = Math.min(tokens, over?.get(d.model) ?? 0);
      if (!same) continue;
      over!.set(d.model, over!.get(d.model)! - same);
      tokens -= same;
    }
    return tokens > 0 ? [{ ...d, tokens }] : [];
  });
}

/**
 * What Claude Code reports on top of what was counted: by day and model, and never less
 * than nothing. Its corrections can lose sessions, so what the logs show is the least a
 * day can be. The rest of its lifetime totals has no date.
 */
export function beyond(record: StatsRecord, messages: Iterable<MessageRecord>): Reported {
  const { counted, whole } = countOn(record, messages);

  const days: Reported["days"] = [];
  /** For each day, the larger of the two figures for every model. */
  const most: ByDay = new Map([...counted].map(([date, models]) => [date, new Map(models)]));
  /** What was counted beyond its figure, on every day with logs. */
  const spare: ByDay = new Map([...counted].map(([date, models]) => [date, new Map(models)]));
  let more = 0;
  for (const [date, amounts] of [...record.days].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const seen = most.get(date) ?? most.set(date, new Map()).get(date)!;
    const before = [...seen.values()].reduce((a, b) => a + b, 0);
    if (before > sum(amounts)) more++;
    for (const m of byModel(amounts).values()) {
      const tokens = m.tokens - (seen.get(m.model) ?? 0);
      if (seen.has(m.model)) spare.get(date)!.set(m.model, Math.max(0, -tokens));
      if (tokens <= 0) continue;
      if (!whole.has(`${date} ${m.model}`)) days.push({ date, ...m, tokens });
      seen.set(m.model, m.tokens);
    }
  }

  const without = (life: Life): Map<string, ReportedModel> => {
    const left = byModel(life.life);
    for (const [date, models] of most) if (date <= life.upto) for (const [model, tokens] of models) if (left.has(model)) left.get(model)!.tokens -= tokens;
    for (const [model, m] of left) if (m.tokens <= 0) left.delete(model);
    return left;
  };
  const latest = record.lives.at(-1);
  const undated = record.lives.map((life) => {
    const left = without(life);
    // A later count of the same history that is smaller is a correction of this one.
    for (const later of record.lives.filter((l) => l.since === life.since && l.upto > life.upto)) {
      const now = without(later);
      const says = byModel(later.life);
      for (const [model, m] of left) if (says.has(model)) m.tokens = Math.min(m.tokens, now.get(model)?.tokens ?? 0);
    }
    return { since: life.since, upto: life.upto, models: [...left.values()].filter((m) => m.tokens > 0) };
  });

  return {
    at: record.at,
    upto: latest?.upto ?? null,
    problem: record.problem,
    days: settle(days, spare),
    undated: undated.filter((u) => u.models.length),
    known: [...record.days.keys()].sort(),
    bare: latest?.bare ?? [],
    says: latest ? { total: sum(latest.life), since: latest.since } : null,
    more,
    corrected: record.corrected,
  };
}

// ── what a view may show of it ───────────────────────────────────────────────

/** Tokens without a date that are proven to be from between two days. Two counts that began on different days may overlap, so the larger one stands for both. */
function undatedIn(r: Reported, from: string, to: string): { models: ReportedModel[]; since: string | null; upto: string | null } {
  const counts = new Map<string, Reported["undated"][number]>();
  for (const u of r.undated) if (u.since >= from && u.upto <= to) counts.set(u.since, u); // the latest of each comes last
  const out = new Map<string, ReportedModel>();
  for (const u of counts.values()) for (const m of u.models) if (m.tokens > (out.get(m.model)?.tokens ?? 0)) out.set(m.model, m);
  const all = [...counts.values()];
  return { models: [...out.values()], since: all.map((u) => u.since).sort()[0] ?? null, upto: all.map((u) => u.upto).sort().at(-1) ?? null };
}

export interface Taken {
  /** With and without a date. */
  tokens: number;
  undated: number;
  /** Between which days the ones without a date were used; null when there are none. */
  since: string | null;
  upto: string | null;
  /** Tokens without a date that may be from these days, but are not proven to be. */
  elsewhere: number;
  days: Reported["days"];
  models: ReportedModel[];
}

/** A total and what it is made of, for whoever reads agentmon's JSON. Undated tokens are a part of the reported ones. */
export interface TokenParts {
  counted: number;
  reported: number;
  undated: number;
  total: number;
}

/** The reported tokens of a stretch of days, or of all time. `whole` says that it is long enough to take the ones without a date. */
export function take(r: Reported | null | undefined, o: { from?: string; to?: string; model?: string; whole: boolean }): Taken {
  const [from, to] = [o.from ?? "", o.to ?? "9999"];
  const mine = <T extends ReportedModel>(list: T[]) => (o.model ? list.filter((m) => m.model === o.model) : list);
  const days = mine(r?.days ?? []).filter((d) => d.date >= from && d.date <= to);
  const found = r && o.whole ? undatedIn(r, from, to) : null;
  const loose = mine(found?.models ?? []);
  const models = new Map<string, ReportedModel>();
  for (const { model, label, tokens } of [...days, ...loose]) {
    const m = models.get(model) ?? { model, label, tokens: 0 };
    m.tokens += tokens;
    models.set(model, m);
  }
  const count = (list: ReportedModel[]) => list.reduce((n, m) => n + m.tokens, 0);
  const undated = count(loose);
  const near = r && !undated && r.undated.some((u) => u.since <= to && u.upto >= from);
  return {
    tokens: count(days) + undated,
    undated,
    since: undated ? found!.since : null,
    upto: undated ? found!.upto : null,
    elsewhere: near ? count(mine(undatedIn(r, "", "9999").models)) : 0,
    days,
    models: [...models.values()],
  };
}
