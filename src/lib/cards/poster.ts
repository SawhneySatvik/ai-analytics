// The Poster: the total, bent into shape by the days that made it.

import { fmtCompact } from "../format";
import { fmtDay, plural } from "../tokenYear/words";
import { card, mascot, MASCOT_H, MASCOT_W, SIZES, type Size } from "./frame";
import { drawSwell } from "./lettering";
import { PALETTES } from "./palette";
import { dates, factsLine, GRID, strip, totalLine } from "./parts";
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

export function poster(s: SharedYear, size: Size, command: string): string {
  const { w } = SIZES[size];
  const L = GRID[size];
  const p = PALETTES[s.type];
  const right = w - L.m;

  // Room for the mascot, and a note over its head, on top of the tallest day.
  const room = (L.base - L.sky - (MASCOT_H + 2) * L.pixel - L.month) * stature(s.tokens);
  const year = drawSwell(fmtCompact(s.tokens), s.days, { x: L.m, width: w - L.m * 2, base: L.base, low: room * 0.46, rise: room * 0.54 });
  let out = `<path d="${year.days}" fill="${p.day}"/><path d="${year.nights}" fill="${p.night}"/><path d="${year.letters}" fill="${p.ink}"/>`;

  // The mascot stands on the busiest day and says which it was.
  const peak = busiestIndex(s);
  const px = L.pixel;
  const mw = MASCOT_W * px;
  const mx = Math.max(L.m, Math.min(right - mw, year.tips[peak].x - mw / 2));
  const clear = (from: number, to: number) => Math.min(...year.tips.filter((t) => t.x > from - year.dayWidth && t.x < to + year.dayWidth).map((t) => t.y));
  const my = Math.min(year.tips[peak].y, clear(mx + px, mx + mw - px)) - MASCOT_H * px;
  out += mascot(mx, my, px, p.ink);
  const note = `Busiest day: ${fmtDay(dayAt(s, peak))}, ${fmtCompact(s.busiestTokens)}`;
  const noteW = measure(note, "bold", L.month);
  const noteY = my + MASCOT_H * px * 0.66;
  const pad = px * 2.5;
  const fits = (from: number) => from >= L.m && from + noteW <= right && clear(from, from + noteW) > noteY + L.month * 0.4;
  const beside = [mx + mw + pad, mx - pad - noteW].find(fits);
  // With tall days on both sides, the note goes over the mascot's head.
  const above = Math.max(L.m, Math.min(right - noteW, mx + mw / 2 - noteW / 2));
  out += drawText(note, beside ?? above, beside == null ? my - px * 1.5 : noteY, { face: "bold", size: L.month, fill: p.ink });

  out += dates(s, L.m, right, L.base + L.month * 1.35, year.dayWidth, L.month, p.ink);

  out += strip(size, p, { line: totalLine(s), handle: s.handle, facts: factsLine(s), command, legend: true });
  return card(size, p, posterAlt(s), out);
}
