// The span a Token Year covers: a calendar year, a month, or the last N days, and
// what each of them is called, so that a month is never spoken of as a year. Days are
// local calendar days, written YYYY-MM-DD.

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

/** This month, or in its first week the one that just ended. */
export function defaultMonth(now = Date.now()): Period {
  const d = new Date(now);
  const at = new Date(d.getFullYear(), d.getMonth() - (d.getDate() <= 7 ? 1 : 0), 1);
  return parsePeriod(`${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}`, now)!;
}

/** Long enough to hold tokens that have no date: a calendar year, or as many days. A month never is. */
export const isWhole = (p: Pick<Period, "id" | "days">) => /^\d{4}$/.test(p.id) || p.days >= 365;

export const isMonth = (id: string) => /^\d{4}-\d\d$/.test(id);

export interface Called {
  /** Goes after "my": "my October with coding agents". */
  span: string;
  /** The recap itself, after "my" as well: "my Token Year", "my October 2026". */
  title: string;
  /** On its own, as a heading. */
  heading: string;
  /** "That is not a month with coding agents." */
  kind: string;
  /** What to run for one like it. */
  command: "year" | "month";
}

/** The words for a period, from its id. */
export function called(id: string): Called {
  const label = parsePeriod(id)?.label ?? id;
  if (isMonth(id)) return { span: label.split(" ")[0], title: label, heading: label, kind: "a month with coding agents", command: "month" };
  const last = id.match(/^last-(\d+)d$/);
  if (last) return { span: `last ${last[1]} days`, title: `last ${last[1]} days`, heading: `Last ${last[1]} days`, kind: "a habit", command: "year" };
  return { span: "year", title: "Token Year", heading: `Token Year ${label}`, kind: "a year with coding agents", command: "year" };
}
