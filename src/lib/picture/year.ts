// A year as every picture of it needs it: one entry a day, and what its models came to.
// The city, the creature and the roll are all drawn from this and nothing else, whether
// it was counted from logs in this browser, came in a shared link, or is invented.

export interface PictureDay {
  /** Its height. Tokens, or for a year from a link its steps of thirty-six. */
  t: number;
  /** The part of it after 8pm, 0 to 1. */
  late: number;
  /** The hours with any use, one bit each. Not known for a year from a link. */
  hours?: number;
  /** Tokens by model, in the order of `models`. */
  by?: number[];
}
export interface PictureModel {
  name: string;
  /** Share of all tokens, 0 to 1. */
  share: number;
  tokens: number;
  /** At API list prices. Null without a public price. */
  price: number | null;
}
export interface PictureYear {
  /** The day `days` starts on. */
  start: string;
  days: (PictureDay | null)[];
  models: PictureModel[];
  agents: number;
  tokens: number;
  /** The part of them that only Claude Code reports, and the part of that which has no date. */
  reported: number;
  undated: number;
  /** The busiest day's. */
  most: number;
  active: number;
}

export const busiest = (y: PictureYear): number => y.days.reduce((best, d, i) => ((d?.t ?? 0) > (y.days[best]?.t ?? 0) ? i : best), 0);
/** The i-th day, at noon, so that a clock change cannot move it. */
export function dateAt(y: PictureYear, i: number): Date {
  const [a, b, c] = y.start.split("-").map(Number);
  return new Date(a, b - 1, c + i, 12);
}
/** Day of the week of the first day, Monday first: where the year's first lot is. */
export const firstRow = (y: PictureYear): number => (dateAt(y, 0).getDay() + 6) % 7;

// ── sent with a page ─────────────────────────────────────────────────────────

/** -1 for hours that nobody knows. */
type PackedDay = 0 | [t: number, late: number, hours: number, ...by: number[]];
export interface PackedYear {
  start: string;
  days: PackedDay[];
  models: [name: string, tokens: number, price: number | null][];
  agents: number;
}
/** A day's models are rounded to this many tokens. Totals are not. */
const STEP = 1e5;
export const pack = (y: PictureYear): PackedYear => ({
  start: y.start,
  days: y.days.map((d) => (d ? [Math.round(d.t), Math.round(d.late * 100), d.hours ?? -1, ...(d.by ?? []).map((t) => Math.round(t / STEP))] : 0)),
  models: y.models.map((m) => [m.name, m.tokens, m.price && Math.round(m.price * 100) / 100]),
  agents: y.agents,
});
export function unpack(p: PackedYear): PictureYear {
  const tokens = p.models.reduce((n, m) => n + m[1], 0);
  const days = p.days.map((d) => (d ? { t: d[0], late: d[1] / 100, hours: d[2] < 0 ? undefined : d[2], by: d.slice(3).map((n) => n * STEP) } : null));
  return {
    start: p.start,
    days,
    models: p.models.map(([name, t, price]) => ({ name, tokens: t, share: t / (tokens || 1), price })),
    agents: p.agents,
    tokens,
    reported: 0,
    undated: 0,
    most: Math.max(0, ...days.map((d) => d?.t ?? 0)),
    active: days.filter(Boolean).length,
  };
}
