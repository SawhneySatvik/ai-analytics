// Parts every card is built from: the grid, the date axis, and the strip at the
// foot that says whose year it is, what was counted and how to make your own.

import { fmtCompact, fmtNum } from "../format";
import { sourceLabel } from "../models";
import { coverageDates, fmtDay, MONTH_SHORT, plural, spanLabel } from "../tokenYear/words";
import type { Source } from "../types";
import { SIZES, type Size } from "./frame";
import type { Palette } from "./palette";
import { dayAt, type SharedYear } from "./shared";
import { capHeight, drawText, fitSize, measure, wrap, type Face } from "./type";

/** Margin, the line the lettering stands on, room at the top, and four type sizes. */
export const GRID: Record<Size, { m: number; base: number; sky: number; line: number; small: number; month: number; pixel: number }> = {
  wide: { m: 48, base: 536, sky: 28, line: 38, small: 19, month: 20, pixel: 4 },
  tall: { m: 60, base: 1064, sky: 56, line: 52, small: 25, month: 25, pixel: 6 },
  story: { m: 64, base: 1400, sky: 250, line: 60, small: 28, month: 27, pixel: 7 },
};

const cover = (s: SharedYear) => ({ period: { label: s.period }, coverage: s }) as unknown as Parameters<typeof spanLabel>[0];

/** `in 2026` or `since 8 Jan`. */
export const spanLine = (s: SharedYear) => `${s.complete ? "in " : ""}${spanLabel(cover(s))}`;
/** `1.97B tokens since 8 Jan`. */
export const totalLine = (s: SharedYear) => `${fmtCompact(s.tokens)} tokens ${spanLine(s)}`;
export const datesLine = (s: SharedYear) => coverageDates(cover(s));
export const factsLine = (s: SharedYear) => `${withTools(s.tools)} on ${plural(s.activeDays, "day")}, ${datesLine(s)}`;

/** `$1,848`, `$24.6K`, or `$1.04` when cents matter. */
export function dollars(usd: number): string {
  if (usd < 10) return `$${usd.toFixed(2)}`;
  return usd < 10_000 ? `$${fmtNum(Math.round(usd))}` : `$${fmtCompact(usd)}`;
}

/** `with Claude Code and Codex`. */
export function withTools(tools: Source[]): string {
  if (tools.length > 2) return `with ${tools.length} coding agents`;
  return `with ${tools.map(sourceLabel).join(" and ")}`;
}

const HOURS = ["before 8pm", "after 8pm"];
const legendWidth = (size: number) => HOURS.reduce((n, name) => n + capHeight("text", size) * 1.05 + measure(name, "text", size) + size * 0.9, 0);

/** Both bar colours, named by when most of that day's work happened. */
function legend(x: number, y: number, size: number, p: Palette): string {
  const c = capHeight("text", size);
  let at = x;
  let out = "";
  for (const [fill, name] of [[p.day, HOURS[0]], [p.night, HOURS[1]]]) {
    out += `<rect x="${at.toFixed(1)}" y="${(y - c * 1.15).toFixed(1)}" width="${(c * 0.62).toFixed(1)}" height="${(c * 1.3).toFixed(1)}" fill="${fill}"/>`;
    out += drawText(name, at + c * 1.05, y, { face: "text", size, fill: p.ink });
    at += c * 1.05 + measure(name, "text", size) + size * 0.9;
  }
  return out;
}

/** Months under the days they belong to, or every week when there are only a few. */
export function dates(s: SharedYear, left: number, right: number, y: number, dayWidth: number, size: number, fill: string): string {
  const weekly = s.days.length <= 75;
  const every = s.days.length <= 7 ? 1 : 7;
  const step = s.days.length > 45 ? 14 : every;
  let out = "";
  let free = 0;
  const marks = s.days.flatMap((_, i) => {
    const date = dayAt(s, i);
    if (weekly) return i % step ? [] : [{ i, name: fmtDay(date) }];
    return i && !date.endsWith("-01") ? [] : [{ i, name: MONTH_SHORT[Number(date.slice(5, 7)) - 1] }];
  });
  marks.forEach(({ i, name }, n) => {
    const x = left + i * dayWidth;
    const width = measure(name, "bold", size);
    // A first month cut short gives way to the next one if they would touch.
    const next = marks[n + 1];
    if (x < free || (x + width > right && n > 0) || (!weekly && next && (next.i - i) * dayWidth < width + size * 0.4)) return;
    out += drawText(name, x, y, { face: "bold", size, fill });
    free = x + width + size * 0.4;
  });
  return out;
}

const lineAt = (size: Size) => GRID[size].base + GRID[size].month * 1.35 + GRID[size].line * 1.32;
/** The lowest a card's own content may reach. */
export const floorOf = (size: Size, legend = false) => lineAt(size) - GRID[size].line + (size === "wide" || legend ? 0 : GRID[size].small * 1.6);

export interface Strip {
  /** The card's message once more, in plain type. */
  line: string;
  handle: string | null;
  facts: string;
  command: string;
  /** Name the two bar colours. */
  legend?: boolean;
}

export function strip(size: Size, p: Palette, o: Strip): string {
  const G = GRID[size];
  const right = SIZES[size].w - G.m;
  const stacked = size !== "wide";
  const lineY = lineAt(size) + (stacked && !o.legend ? G.small * 1.6 : 0);
  let out = "";
  const name = o.handle ? `@${o.handle}` : "";
  const room = right - G.m;
  const lineSize = fitSize(o.line, "bold", name ? room * 0.68 : room, G.line, -0.01);
  out += drawText(o.line, G.m, lineY, { face: "bold", size: lineSize, fill: p.ink, tracking: -0.01 });
  const left = room - measure(o.line, "bold", lineSize, -0.01) - G.line;
  if (name) out += drawText(name, right, lineY, { face: "bold", size: fitSize(name, "bold", left, G.line, -0.01), fill: p.ink, tracking: -0.01, anchor: "end" });

  const smallY = lineY + G.small * 1.75;
  const legendY = stacked ? smallY + G.small * 1.6 : smallY;
  // The command is large enough to type from a phone.
  const mono = G.small * (stacked ? 1.05 : 0.95);
  const beside = measure(o.command, "mono", mono) + G.small * 1.5 + (o.legend ? legendWidth(G.small) + G.small * 1.3 : 0);
  const free = stacked ? room : room - beside;
  const facts = fitSize(o.facts, "text", free, G.small);
  out += drawText(o.facts, G.m, smallY, { face: "text", size: facts, fill: p.ink });
  if (o.legend) out += legend(stacked ? G.m : G.m + measure(o.facts, "text", facts) + G.small * 1.3, legendY, G.small, p);
  if (stacked) out += drawText(o.command, G.m, (o.legend ? legendY : smallY) + G.small * 2.3, { face: "mono", size: fitSize(o.command, "mono", room, mono), fill: p.ink });
  else if (name || o.command.length > 18) out += drawText(o.command, right, smallY, { face: "mono", size: mono, fill: p.ink, anchor: "end" });
  else out += drawText(o.command, right, lineY, { face: "mono", size: G.small * 1.3, fill: p.ink, anchor: "end" });
  return out;
}

export interface Block {
  svg: string;
  size: number;
  /** Where the block ends. */
  bottom: number;
}

/** Lines of text as large as fit in a box, starting at its top. */
export function block(text: string, x: number, y: number, width: number, height: number, o: { max: number; min?: number; fill: string; face?: Face; leading?: number; opacity?: number }): Block {
  const face = o.face ?? "bold";
  const leading = o.leading ?? 1.06;
  const tracking = face === "bold" ? -0.018 : 0;
  let size = o.max;
  let lines = wrap(text, face, size, width, tracking);
  const over = () => (lines.length - 1) * size * leading + size > height || lines.some((l) => measure(l, face, size, tracking) > width);
  while (size > (o.min ?? 12) && over()) {
    size *= 0.96;
    lines = wrap(text, face, size, width, tracking);
  }
  const first = y + capHeight(face, size);
  const svg = lines.map((l, i) => drawText(l, x, first + i * size * leading, { face, size, fill: o.fill, tracking, opacity: o.opacity })).join("");
  return { svg, size, bottom: first + (lines.length - 1) * size * leading };
}
