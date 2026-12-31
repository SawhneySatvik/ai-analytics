// The span a Token Year covers: a calendar year, a month, or the last N days.
// Days are local calendar days, written YYYY-MM-DD.

import { dateKey, dateRange } from "../aggregate";

export interface Period {
  /** `2026`, `2026-12` or `last-365d`; parses back to the same period. */
  id: string;
  label: string;
  from: string;
  /** Last day counted: never later than today. */
  to: string;
  /** Calendar days from `from` to `to`, both included. */
  days: number;
  /** The period has not ended yet. */
  ongoing: boolean;
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const key = (y: number, month: number, day: number) => dateKey(new Date(y, month, day, 12).getTime());

function span(id: string, label: string, from: string, end: string, today: string): Period {
  const to = end < today ? end : today;
  return { id, label, from, to, days: from <= to ? dateRange(from, to).length : 0, ongoing: end >= today };
}

/** Read a period, or null when the text is not one. */
export function parsePeriod(text: string, now = Date.now()): Period | null {
  const today = dateKey(now);
  const last = text.match(/^last-(\d{1,4})d$/);
  if (last) {
    const n = Number(last[1]);
    if (n < 1 || n > 3660) return null;
    const d = new Date(now);
    return span(text, `the last ${n} days`, key(d.getFullYear(), d.getMonth(), d.getDate() - n + 1), today, today);
  }
  const cal = text.match(/^(20\d\d)(?:-(0[1-9]|1[0-2]))?$/);
  if (!cal) return null;
  const y = Number(cal[1]);
  if (!cal[2]) return span(text, text, key(y, 0, 1), key(y, 11, 31), today);
  const m = Number(cal[2]) - 1;
  return span(text, `${MONTHS[m]} ${y}`, key(y, m, 1), key(y, m + 1, 0), today);
}

/** In January and February "my year" still means the one that just ended. */
export function defaultPeriod(now = Date.now()): Period {
  const d = new Date(now);
  const year = d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear();
  return parsePeriod(String(year), now)!;
}
