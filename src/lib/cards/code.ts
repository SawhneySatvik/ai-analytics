// A shared year as text short enough for a link, and back.
//
//   1 kk p vv sss f ttt bbb ll cc mm rrr a h… d…
//   2 kk p vv sss f ttt bbb ll cc mm rrr a h… rrr uuu o g… d…
//
// The second form is for a year with tokens that only Claude Code reports: how many,
// how many of them have no date, how far in the first day is, and which days are mostly
// that, six to a character. A year without any is still written in the first form, so
// every version of agentmon can open it.
//
// Every character is one of 64 that are safe in a URL. A day is one character: how
// tall its bar is, and whether most of it was after 8pm. Nothing else is in a link:
// no names but the handle, no text, and no figure that a card does not print.
//
// Whatever follows from the days (first, last, how many, the longest streak) is
// worked out from them again, so a link cannot contradict its own picture.

import { fmtCompact } from "../format";
import { parsePeriod } from "../tokenYear/period";
import type { AgentTypeId } from "../tokenYear/types";
import type { Source } from "../types";
import { TOP_LEVEL, type Mark } from "./lettering";
import { dayAt, HANDLE, type SharedYear } from "./shared";

const [PLAIN, REPORTED] = ["1", "2"];
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VALUE = new Map([...ALPHABET].map((c, i) => [c, i]));

/** The order is part of the format: only ever add to the end. */
const TYPES: AgentTypeId[] = ["editor", "lamplighter", "firefighter", "crammer", "dispatcher", "lighthouse", "launch", "storm"];
const TOOLS: Source[][] = [
  ["claude"], ["codex"], ["opencode"],
  ["claude", "codex"], ["codex", "claude"], ["claude", "opencode"], ["opencode", "claude"], ["codex", "opencode"], ["opencode", "codex"],
  ["claude", "codex", "opencode"], ["claude", "opencode", "codex"], ["codex", "claude", "opencode"], ["codex", "opencode", "claude"], ["opencode", "claude", "codex"], ["opencode", "codex", "claude"],
  ["serve"],
];

/** A leap year. Links grow by a character a day. */
export const MAX_DAYS = 366;
/** Longest a valid code can be: the fixed part, a full handle and a leap year. */
export const MAX_CODE = 27 + 15 + MAX_DAYS;
/** The same for the second form. */
export const MAX_REPORTED_CODE = MAX_CODE + 7 + MAX_DAYS / 6;
/** Set in the flags when there is no type. Only in the second form. */
const NO_TYPE = 32;
const DAY_MS = 86_400_000;
const EPOCH = Date.UTC(2020, 0, 1);
const LATE = TOP_LEVEL + 1;
const UNDER_ONE = 101;

const chars = (value: number, count: number) => {
  let out = "";
  for (let i = count - 1; i >= 0; i--) out += ALPHABET[Math.floor(value / 64 ** i) % 64];
  return out;
};

/** Catches links that lost their end or a character on the way. Not a signature: anyone can make one. */
function check(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return chars((h ^ (h >>> 12) ^ (h >>> 24)) & 0xfff, 2);
}

/** Three digits and a power of ten, which is all a card prints. */
function figure(n: number): string {
  const [, digits, unit] = fmtCompact(n).match(/^([\d.]+)([KMBT]?)$/) ?? ["", "0", ""];
  const [whole, part = ""] = digits.split(".");
  return chars(Number(whole + part) * 16 + (["", "K", "M", "B", "T"].indexOf(unit) * 3 - part.length), 3);
}
/** Percentages keep what is printed: whole ones, with 1 to 99 for anything that is not nothing or everything. */
const percent = (share: number) => chars(share > 0 && share < 0.01 ? UNDER_ONE : share > 0.99 && share < 1 ? 99 : Math.round(share * 100), 2);

function periodCode(id: string): string | null {
  const last = id.match(/^last-(\d+)d$/);
  if (last) return `C${chars(Number(last[1]), 2)}`;
  const [year, month] = id.split("-").map(Number);
  return year >= 2020 && year < 2100 ? `${month ? "B" : "A"}${chars((year - 2020) * 12 + (month || 1) - 1, 2)}` : null;
}
function periodOf(kind: number, value: number): string | null {
  if (kind === 2) return `last-${value}d`;
  const year = 2020 + Math.floor(value / 12);
  if (kind === 1) return `${year}-${String((value % 12) + 1).padStart(2, "0")}`;
  return kind === 0 && value % 12 === 0 ? String(year) : null;
}

const daysTo = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const sixes = (days: Mark[]) => Array.from({ length: Math.ceil(days.length / 6) }, (_, i) => days.slice(i * 6, i * 6 + 6));

/** Null when the period is longer than a link can hold. */
export function encodeYear(s: SharedYear): string | null {
  const period = periodCode(s.period);
  if (!period || s.days.length > MAX_DAYS || !s.days.length) return null;
  const start = Math.round((Date.parse(`${s.start}T00:00:00Z`) - EPOCH) / DAY_MS);
  const tools = TOOLS.findIndex((t) => t.join() === s.tools.join());
  if (tools < 0 || (!s.type && !s.reported)) return null;
  const body = [
    period,
    chars(start, 3),
    chars((s.type ? TYPES.indexOf(s.type) : NO_TYPE) + (s.complete ? 8 : 0) + (s.gaps ? 16 : 0), 1),
    figure(s.tokens),
    figure(s.busiestTokens),
    percent(s.lateShare),
    percent(s.cacheHitRate),
    chars(Math.min(s.models, 4095), 2),
    chars(Math.min(s.longestRun, 262_143), 3),
    chars(tools, 1),
    chars(s.handle?.length ?? 0, 1),
    s.handle ?? "",
    ...(s.reported ? [figure(s.reported), figure(s.undated), chars(s.undated ? daysTo(s.start, s.first) : 0, 1), ...sixes(s.days).map((six) => chars(six.reduce((n, d, i) => n + (d.level && d.gone ? 2 ** i : 0), 0), 1))] : []),
    ...s.days.map((d) => chars(d.level + (d.level && d.late ? LATE : 0), 1)),
  ].join("");
  return (s.reported ? REPORTED : PLAIN) + check(body) + body;
}

/** Null for anything that is not a link we could have made. */
export function decodeYear(code: string): SharedYear | null {
  if (typeof code !== "string" || !(code[0] === PLAIN ? code.length <= MAX_CODE : code[0] === REPORTED && code.length <= MAX_REPORTED_CODE)) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return null;
  const body = code.slice(3);
  if (check(body) !== code.slice(1, 3)) return null;

  let at = 0;
  const take = (count: number) => {
    let n = 0;
    for (let i = 0; i < count; i++) n = n * 64 + (VALUE.get(body[at++]) ?? NaN);
    return n;
  };
  const number = () => {
    const v = take(3);
    return Math.floor(v / 16) * 10 ** (v % 16);
  };
  const share = () => {
    const v = take(2);
    return v === UNDER_ONE ? 0.005 : v / 100;
  };

  const period = periodOf(take(1), take(2));
  const start = new Date(EPOCH + take(3) * DAY_MS);
  const flags = take(1);
  const [tokens, busiestTokens, lateShare, cacheHitRate] = [number(), number(), share(), share()];
  const [models, longestRun, tools, length] = [take(2), take(3), TOOLS[take(1)], take(1)];
  const handle = length ? body.slice(at, at + length) : null;
  at += length;
  const more = code[0] === REPORTED;
  const [reported, undated, lead] = more ? [number(), number(), take(1)] : [0, 0, 0];
  // Six days share a character here and have one each after it.
  const groups = more ? Math.ceil((body.length - at) / 7) : 0;
  const gone = Array.from({ length: groups }, () => take(1));
  const days = [...body.slice(at)].map((c, i): Mark => ({ level: VALUE.get(c)! % LATE, late: VALUE.get(c)! >= LATE, ...((gone[Math.floor(i / 6)] >> i % 6) & 1 ? { gone: true } : {}) }));

  if (!period || !tools || Number.isNaN(length) || !(flags < (more ? 64 : 32)) || !(start.getTime() < Date.UTC(2100, 0, 1))) return null;
  if (handle !== null && !HANDLE.test(handle)) return null;
  if (!days.length || days.length > MAX_DAYS || !days.some((d) => d.level === TOP_LEVEL)) return null;
  if (!(lateShare <= 1 && cacheHitRate <= 1 && models >= 1)) return null;

  const s: SharedYear = {
    handle,
    period,
    start: start.toISOString().slice(0, 10),
    days,
    ...fromDays(start.toISOString().slice(0, 10), days),
    ...(undated ? { first: dayAt({ start: start.toISOString().slice(0, 10) }, lead) } : {}),
    complete: !!(flags & 8),
    gaps: !!(flags & 16),
    tokens,
    reported,
    undated,
    busiestTokens,
    type: flags & NO_TYPE ? null : TYPES[flags & 7],
    lateShare,
    cacheHitRate,
    models,
    longestRun,
    tools,
  };
  // The total has to be possible given its busiest day, allowing for rounding.
  if (!(busiestTokens > 0) || tokens < busiestTokens || tokens > (busiestTokens * s.activeDays + undated) * 1.02) return null;
  if (more && !(reported > 0 && reported <= tokens * 1.02 && undated <= reported * 1.02 && lead <= days.findIndex((d) => d.level))) return null;
  return fitsPeriod(s) && encodeYear(s) === code ? s : null;
}

/** What the days themselves say. */
export function fromDays(start: string, days: SharedYear["days"]): Pick<SharedYear, "first" | "last" | "activeDays" | "streak"> {
  let [streak, run] = [0, 0];
  for (const d of days) streak = Math.max(streak, (run = d.level ? run + 1 : 0));
  return {
    first: dayAt({ start }, days.findIndex((d) => d.level)),
    last: dayAt({ start }, days.findLastIndex((d) => d.level)),
    activeDays: days.filter((d) => d.level).length,
    streak,
  };
}

/** Days inside the period they are said to be from, starting where a card starts. */
function fitsPeriod(s: SharedYear): boolean {
  // Far in the future, so that a calendar period has its full length.
  const p = parsePeriod(s.period, Date.UTC(2101, 0, 1));
  if (!p) return false;
  if (!s.complete && s.start !== s.first) return false;
  if (s.period.startsWith("last-")) return s.days.length <= Number(s.period.slice(5, -1));
  return (s.complete ? s.start === p.from : s.start >= p.from) && dayAt(s, s.days.length - 1) <= p.to;
}
