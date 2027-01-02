// Parts every card is built from: the grid, the date axis, and the strip at the
// foot that says whose year it is, what was counted and how to make your own.

import { fmtCompact, fmtNum } from "../format";
import { sourceLabel } from "../models";
import { parsePeriod } from "../tokenYear/period";
import type { TokenYear } from "../tokenYear/types";
import { coverageDates, fmtDay, MONTH_SHORT, pct, plural, spanLabel } from "../tokenYear/words";
import type { Source } from "../types";
import { SIZES, type Size } from "./frame";
import type { Mark } from "./lettering";
import type { Palette } from "./palette";
import { dayAt, type SharedYear } from "./shared";
import { capHeight, drawText, fitSize, measure, wrap, type Face } from "./type";

/** Margin, the line the lettering stands on, room at the top, and four type sizes. */
export const GRID: Record<Size, { m: number; base: number; sky: number; line: number; small: number; month: number; pixel: number }> = {
  wide: { m: 48, base: 530, sky: 28, line: 38, small: 23, month: 23, pixel: 4 },
  tall: { m: 60, base: 1032, sky: 56, line: 52, small: 31, month: 30, pixel: 6 },
  story: { m: 64, base: 1372, sky: 250, line: 60, small: 34, month: 32, pixel: 7 },
};

const cover = (s: SharedYear) => ({ period: { label: parsePeriod(s.period)?.label ?? s.period }, coverage: s }) as unknown as Parameters<typeof spanLabel>[0];

/** `in 2026` or `since 24 Nov 2026`. */
export const spanLine = (s: SharedYear) => `${s.complete ? "in " : ""}${spanLabel(cover(s))}`;
/** `1.97B tokens in 2026`. */
export const totalLine = (s: SharedYear) => `${fmtCompact(s.tokens)} tokens ${spanLine(s)}`;
/** The same with whose they are: `@mia used 1.97B tokens in 2026`. */
export const whoLine = (s: SharedYear) => (s.handle ? `@${s.handle} used ${totalLine(s)}` : totalLine(s));
export const datesLine = (s: SharedYear) => coverageDates(cover(s));
/** Tokens without a date are from days that have no bar, so the days that do are only some of them. */
const daysUsed = (s: SharedYear) => `${s.undated ? "at least " : ""}${plural(s.activeDays, "day")}`;
/** Under a total. Most of it is text read again from cache, so that is said, and the line above already has the year or the first day. */
export const countedLine = (s: SharedYear) =>
  `cache included, ${withTools(s.tools)} on ${daysUsed(s)}${!s.first || !s.last || s.first === s.last ? "" : s.complete ? `, ${fmtDay(s.first)} to ${fmtDay(s.last)}` : `, up to ${fmtDay(s.last)}`}`;
export const factsLine = (s: SharedYear) => `${withTools(s.tools)} on ${daysUsed(s)}, ${datesLine(s)}`;
/** The two in as few words as fit under a total on a card. */
const madeOf = (s: SharedYear) => `cache included, ${fmtCompact(s.reported)} of it reported by Claude Code for days without logs`;
export const cardFacts = (s: SharedYear): { facts: string; more?: string } => (s.reported ? { facts: madeOf(s), more: factsLine(s) } : { facts: countedLine(s) });
/** The same on a card about something else than the total, which therefore has to be said first. */
export const underLine = (s: SharedYear): { facts: string; more?: string } =>
  s.reported ? { facts: `${fmtCompact(s.tokens)} tokens, ${fmtCompact(s.reported)} of them reported by Claude Code for days without logs`, more: factsLine(s) } : { facts: factsLine(s) };
/** Where a card is about what only logs can tell. */
export const fromLogs = (y: TokenYear) => (y.totals.reported ? `from the logs that are left, ${pct(y.totals.counted / y.totals.tokens)} of all tokens` : null);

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

/** What a bar colour means. */
export type Key = [fill: string, name: string];
/** A day is coloured by when most of its work happened. */
export const dayKeys = (p: Palette, days: Mark[] = []): Key[] => [
  [p.day, "mostly before 8pm"],
  [p.night, "after"],
  ...(days.some((d) => d.gone) ? ([[p.gone, "hours unknown"]] as Key[]) : []),
];
export const hourKeys = (p: Palette): Key[] => [[p.day, "before 8pm"], [p.night, "after 8pm"]];

const SWATCH = 1.05;
/** Said before a key whose colours are of days, so that a bar is explained too. */
export const EACH_DAY = "Every bar is a day,";
const leadWidth = (lead: string, size: number) => (lead ? measure(lead, "text", size) + size * 0.5 : 0);
export const keysWidth = (keys: Key[], size: number, lead = "") => leadWidth(lead, size) + keys.reduce((n, [, name], i) => n + capHeight("text", size) * SWATCH + measure(name, "text", size) + (i ? size * 0.9 : 0), 0);

export function drawKeys(keys: Key[], x: number, y: number, size: number, ink: string, lead = ""): string {
  const c = capHeight("text", size);
  let at = x + leadWidth(lead, size);
  let out = lead ? drawText(lead, x, y, { face: "text", size, fill: ink }) : "";
  for (const [fill, name] of keys) {
    out += `<rect x="${at.toFixed(1)}" y="${(y - c * 1.15).toFixed(1)}" width="${(c * 0.62).toFixed(1)}" height="${(c * 1.3).toFixed(1)}" fill="${fill}"/>`;
    out += drawText(name, at + c * SWATCH, y, { face: "text", size, fill: ink });
    at += c * SWATCH + measure(name, "text", size) + size * 0.9;
  }
  return out;
}

/** Months under the days they belong to, or every week when there are only a few. */
export function dates(s: SharedYear, left: number, right: number, y: number, dayWidth: number, size: number, fill: string): string {
  const wide = (name: string) => measure(name, "bold", size) + size * 0.4;
  let marks: { i: number; name: string }[];
  if (s.days.length <= 75) {
    const step = s.days.length > 45 ? 14 : s.days.length <= 7 ? 1 : 7;
    marks = s.days.flatMap((_, i) => (i % step ? [] : [{ i, name: fmtDay(dayAt(s, i)) }]));
  } else {
    // Every month, or every second, third... from January, so the names stay evenly spaced.
    const need = Math.max(...MONTH_SHORT.map(wide));
    const step = [1, 2, 3, 4, 6].find((n) => n * 28 * dayWidth >= need) ?? 12;
    marks = s.days.flatMap((_, i) => {
      const date = dayAt(s, i);
      const month = Number(date.slice(5, 7)) - 1;
      return month % step || (i && !date.endsWith("-01")) ? [] : [{ i, name: MONTH_SHORT[month] }];
    });
    // A first month cut short gives way to the next one if they would touch.
    if (marks[1] && (marks[1].i - marks[0].i) * dayWidth < wide(marks[0].name)) marks.shift();
  }
  let out = "";
  let free = 0;
  for (const { i, name } of marks) {
    const x = left + i * dayWidth;
    if (x < free || (i && x + measure(name, "bold", size) > right)) continue;
    out += drawText(name, x, y, { face: "bold", size, fill });
    free = x + wide(name);
  }
  return out;
}

const lineAt = (size: Size) => GRID[size].base + GRID[size].month * 1.35 + GRID[size].line * 1.32;

export interface Strip {
  /** Whose card it is and what it says, once more, in plain type. */
  line: string;
  facts: string;
  /** Said below that where there is room for one more line. */
  more?: string;
  /** How to make your own. Anything but a command is set as words. */
  command: string;
  /** What the bar colours mean, and words to go before that. */
  keys?: Key[];
  lead?: string;
}

export function strip(size: Size, p: Palette, o: Strip): string {
  const G = GRID[size];
  const right = SIZES[size].w - G.m;
  const room = right - G.m;
  const keys = o.keys ?? [];
  const face: Face = o.command.startsWith("npx ") ? "mono" : "bold";
  let out = "";
  if (size === "wide") {
    const lineY = lineAt(size);
    const smallY = lineY + 40;
    // Large enough to read, and to type from, when a phone shows the card at a third of its size.
    const call = 36;
    out += drawText(o.command, right, lineY, { face, size: call, fill: p.ink, anchor: "end" });
    out += drawText(o.line, G.m, lineY, { face: "bold", size: fitSize(o.line, "bold", room - measure(o.command, face, call) - G.line, G.line, -0.01), fill: p.ink, tracking: -0.01 });
    const side = keys.length ? keysWidth(keys, G.small) : 0;
    out += drawText(o.facts, G.m, smallY, { face: "text", size: fitSize(o.facts, "text", room - side - (side ? G.small * 1.4 : 0), 29), fill: p.ink });
    return out + drawKeys(keys, right - side, smallY, G.small, p.ink);
  }
  let y = lineAt(size) + (keys.length ? 0 : G.small * 0.8);
  out += drawText(o.line, G.m, y, { face: "bold", size: fitSize(o.line, "bold", room, G.line, -0.01), fill: p.ink, tracking: -0.01 });
  y += G.small * 1.6;
  out += drawText(o.facts, G.m, y, { face: "text", size: fitSize(o.facts, "text", room, G.small), fill: p.ink });
  if (o.more) out += drawText(o.more, G.m, (y += G.small * 1.45), { face: "text", size: fitSize(o.more, "text", room, G.small), fill: p.ink });
  if (keys.length) {
    // Three colours leave no room for the words before them.
    const lead = o.lead && keysWidth(keys, G.small, o.lead) <= room ? o.lead : "";
    out += drawKeys(keys, G.m, (y += G.small * 1.45), Math.min(G.small, (G.small * room) / keysWidth(keys, G.small, lead)), p.ink, lead);
  }
  const call = G.small * 1.3;
  return out + drawText(o.command, G.m, y + G.small * 2, { face, size: fitSize(o.command, face, room, call), fill: p.ink });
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
