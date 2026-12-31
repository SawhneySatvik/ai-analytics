// The Poster: the total, bent into shape by the days that made it.

import { fmtCompact } from "../format";
import { fmtDay, plural } from "../tokenYear/words";
import { card, mascot, MASCOT_H, MASCOT_W, SIZES, type Size } from "./frame";
import { drawSwell, type Drawing } from "./lettering";
import { PALETTES } from "./palette";
import { dates, dayKeys, factsLine, GRID, strip, totalLine, whoLine } from "./parts";
import { busiestIndex, dayAt, type SharedYear } from "./shared";
import { drawText, measure } from "./type";

/** From a first million tokens to about fifty billion, bigger years stand taller. */
export function stature(tokens: number): number {
  const p = (Math.log10(Math.max(1, tokens)) - 6) / 4.7;
  return 0.66 + 0.34 * Math.max(0, Math.min(1, p));
}

export function posterAlt(s: SharedYear): string {
  const who = s.handle ? `@${s.handle}: ` : "";
  return `${who}${totalLine(s)}, over ${plural(s.activeDays, "active day")}. Every day is a bar on top of the number; the busiest was ${fmtDay(dayAt(s, busiestIndex(s)))} with ${fmtCompact(s.busiestTokens)}.`;
}

/** Where a year is drawn: its margins, the line the letters stand on, and the size of the notes. */
export interface Stage {
  left: number;
  right: number;
  sky: number;
  base: number;
  /** One pixel of the mascot. */
  pixel: number;
  month: number;
}

export interface YearArt {
  year: Drawing;
  /** Top left corner of the mascot, and the note beside it. */
  mascot: { x: number; y: number };
  note: string;
  dates: string;
}

/** The number, its days, the mascot on the busiest one, and the months underneath. */
export function drawYear(s: SharedYear, g: Stage, ink: string, grow = 1): YearArt {
  const { left, right, base, pixel: px, month } = g;
  // Room for the mascot, and a note over its head, on top of the tallest day.
  const room = (base - g.sky - (MASCOT_H + 2) * px - month) * stature(s.tokens);
  const year = drawSwell(fmtCompact(s.tokens), s.days, { x: left, width: right - left, base, low: room * 0.46, rise: room * 0.54, grow });

  // The mascot stands on the busiest day and says which it was.
  const peak = busiestIndex(s);
  const mw = MASCOT_W * px;
  const mx = Math.max(left, Math.min(right - mw, year.tips[peak].x - mw / 2));
  const clear = (from: number, to: number) => Math.min(...year.tips.filter((t) => t.x > from - year.dayWidth && t.x < to + year.dayWidth).map((t) => t.y));
  const my = Math.min(year.tips[peak].y, clear(mx + px, mx + mw - px)) - MASCOT_H * px;
  const text = `Busiest day: ${fmtDay(dayAt(s, peak))}, ${fmtCompact(s.busiestTokens)}`;
  const noteW = measure(text, "bold", month);
  const noteY = my + MASCOT_H * px * 0.66;
  const pad = px * 2.5;
  const fits = (from: number) => from >= left && from + noteW <= right && clear(from, from + noteW) > noteY + month * 0.4;
  const beside = [mx + mw + pad, mx - pad - noteW].find(fits);
  // With tall days on both sides, the note goes over the mascot's head.
  const above = Math.max(left, Math.min(right - noteW, mx + mw / 2 - noteW / 2));
  return {
    year,
    mascot: { x: mx, y: my },
    note: drawText(text, beside ?? above, beside == null ? my - px * 1.5 : noteY, { face: "bold", size: month, fill: ink }),
    dates: dates(s, left, right, base + month * 1.35, year.dayWidth, month, ink),
  };
}

export function poster(s: SharedYear, size: Size, command: string): string {
  const L = GRID[size];
  const p = PALETTES[s.type];
  const art = drawYear(s, { left: L.m, right: SIZES[size].w - L.m, sky: L.sky, base: L.base, pixel: L.pixel, month: L.month }, p.ink);
  const out =
    `<path d="${art.year.days}" fill="${p.day}"/><path d="${art.year.nights}" fill="${p.night}"/><path d="${art.year.letters}" fill="${p.ink}"/>` +
    mascot(art.mascot.x, art.mascot.y, L.pixel, p.ink) +
    art.note +
    art.dates +
    strip(size, p, { line: whoLine(s), facts: factsLine(s), command, keys: dayKeys(p) });
  return card(size, p, posterAlt(s), out);
}
