// The cards redrawn for a terminal. Each cell of a drawing is an upper half block, so it
// holds two pixels, one in the text color and one behind it. Bars and letters are whole
// pixels on one level line, so that two bars can be compared; the saved card is the one
// that bends. Cards that are a sentence or a receipt stay text, which a terminal sets
// better than any pixel could.

import { toShared, type CardWords, type SharedYear, type TemplateId } from "@core/cards";
import { MASCOT, MASCOT_H, MASCOT_W } from "@core/cards/frame";
import { paletteOf, type Palette } from "@core/cards/palette";
import { datesLine, dayKeys, hourKeys } from "@core/cards/parts";
import { fmtCents, itemise, SLIP, TONER } from "@core/cards/receipt";
import { dayAt } from "@core/cards/shared";
import { clockHour } from "@core/cards/typeCard";
import { runName } from "@core/explore";
import { fmtCompact } from "@core/format";
import { isLate } from "@core/tokenYear/build";
import { countedOnly } from "@core/tokenYear/counted";
import { called } from "@core/tokenYear/period";
import type { TokenYear } from "@core/tokenYear/types";
import { fmtDay, MONTH_SHORT, roastLines, TYPE_WORDS, twistWords } from "@core/tokenYear/words";
import { letters } from "./pixelFont.js";

const CUBE = [0, 95, 135, 175, 215, 255];
const nearest = (v: number) => CUBE.reduce((best, c, i) => (Math.abs(c - v) < Math.abs(CUBE[best] - v) ? i : best), 0);

type Rgb = readonly [number, number, number];
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;

function color(depth: number, layer: 38 | 48, [r, g, b]: Rgb): string {
  if (depth >= 24) return `\u001b[${layer};2;${r};${g};${b}m`;
  return `\u001b[${layer};5;${16 + 36 * nearest(r) + 6 * nearest(g) + nearest(b)}m`;
}

const MARGIN = 3;
const heightFor = (width: number) => Math.round(width * 0.27);

/** A stretch of days, or an hour of the day. */
interface Bar {
  amount: number;
  late: boolean;
  gone?: boolean;
}
interface Drawn {
  /** The color of each pixel, row by row. */
  pixels: string[][];
  /** Columns from one bar to the next, and how many bars there are. */
  slot: number;
}

/** Days as bars of equal length. The last one may be short. */
function dayBars(y: TokenYear, s: SharedYear, room: number): { each: number; bars: Bar[] } {
  const days = y.days.filter((d) => d.date >= s.start);
  const each = Math.ceil(days.length / Math.floor(room / 2));
  const bars = Array.from({ length: Math.ceil(days.length / each) }, (_, i) => {
    const run = days.slice(i * each, (i + 1) * each);
    const sum = (of: "tokens" | "late" | "reported") => run.reduce((n, d) => n + d[of], 0);
    return { amount: sum("tokens"), late: sum("late") * 2 > sum("tokens") - sum("reported"), gone: sum("reported") * 2 > sum("tokens") };
  });
  return { each, bars };
}

/** The mascot on the busiest bar, the bars on one line, and the words under them. */
function drawing(words: string[], bars: Bar[], p: Palette, width: number, height: number): Drawn | null {
  const room = width - MARGIN * 2;
  const pixels = Array.from({ length: height }, () => Array<string>(width).fill(p.paper));
  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    for (let j = Math.max(0, y); j < Math.min(height, y + h); j++) for (let i = x; i < Math.min(width, x + w); i++) pixels[j][i] = color;
  };
  // The last two rows are for the axis. In a short window the bars need the mascot's place.
  const free = height - 3;
  const stands = free >= 30;
  const between = 2;
  const above = (stands ? MASCOT_H : 0) + between * words.length;
  const each = Math.max(7, Math.round(((free - above) * (stands ? 0.55 : 0.52)) / words.length));
  let line = height - 2;
  for (const word of [...words].reverse()) {
    const drawn = letters(word, room, each);
    if (!drawn) return null;
    drawn.forEach((row, j) => row.forEach((on, i) => on && fill(MARGIN + i, line - drawn.length + j, 1, 1, p.ink)));
    line -= drawn.length + between;
  }
  const most = Math.max(...bars.map((b) => b.amount));
  const tall = line - 1 - (stands ? MASCOT_H : 0);
  if (tall < 4) return null;
  const slot = Math.floor(room / bars.length);
  // The same square-rootish scale as the cards, so ordinary days show beside a huge one.
  const heights = bars.map((b) => (b.amount > 0 ? Math.max(1, Math.round(tall * (b.amount / most) ** 0.6)) : 0));
  bars.forEach((b, i) => fill(MARGIN + i * slot, line - heights[i], Math.max(1, slot - Math.max(1, Math.round(slot / 5))), heights[i], b.gone ? p.gone : b.late ? p.night : p.day));
  if (stands) {
    const top = bars.findIndex((b) => b.amount === most);
    const x = Math.max(MARGIN, Math.min(width - MARGIN - MASCOT_W, MARGIN + Math.round(top * slot + slot / 2 - MASCOT_W / 2)));
    MASCOT.forEach((row, j) => [...row].forEach((ch, i) => ch in FACE && fill(x + i, line - tall - MASCOT_H + j, 1, 1, ch === "#" ? p.ink : mouthOf(p))));
  }
  return { pixels, slot };
}
/** What the mascot is drawn with; its eyes are holes. */
const FACE = { "#": true, ":": true };
const mouthOf = (p: Palette) => `#${rgbOf(p.paper).map((v, i) => Math.round((v + rgbOf(p.ink)[i]) / 2).toString(16).padStart(2, "0")).join("")}`;

/** The color codes of a cell, and what stands in it. */
type Cell = [codes: string, char: string];
export interface Picture {
  width: number;
  cells: Cell[][];
  /** What the colors of the bars mean, and what a bar is. */
  keys: { color: string; name: string }[];
  note: string;
}

const inkOn = (depth: number, fg: string, bg: string) => color(depth, 38, rgbOf(fg)) + color(depth, 48, rgbOf(bg));
const BOLD = "\u001b[1m";
const write = (row: Cell[], at: number, text: string, codes: string) => [...text].forEach((ch, i) => at + i >= 0 && at + i < row.length && (row[at + i] = [codes, ch]));

/** The card's paper with the mascot in its corner, for cards that are set as text. */
function paper(p: Palette, width: number, rows: number, depth: number): Cell[][] {
  const blank: Cell = [inkOn(depth, p.ink, p.paper), " "];
  const cells: Cell[][] = Array.from({ length: rows }, () => Array.from({ length: width }, () => blank));
  const left = width - MASCOT_W - 4;
  const tall = Math.ceil(MASCOT_H / 2);
  for (let r = 0; r < tall; r++)
    for (let x = 0; x < MASCOT_W; x++) {
      const pixel = (y: number) => ({ "#": p.ink, ":": mouthOf(p) })[MASCOT[y]?.[x] ?? "."] ?? p.paper;
      cells[rows - 1 - tall + r][left + x] = [inkOn(depth, pixel(r * 2), pixel(r * 2 + 1)), "▀"];
    }
  return cells;
}

function sentence(lines: string[], p: Palette, width: number, rows: number, depth: number): Cell[][] {
  const cells = paper(p, width, rows, depth);
  const ink = inkOn(depth, p.ink, p.paper);
  const across = Math.min(72, width - MASCOT_W - 12);
  const text = lines.flatMap((l, i) => [...(i ? [{ t: "", bold: false }] : []), ...wrapText(l, across).map((t) => ({ t, bold: !i }))]);
  const top = Math.max(1, Math.floor((rows - text.length) / 2));
  text.slice(0, rows - top).forEach(({ t, bold }, i) => write(cells[top + i], 4, t, ink + (bold ? BOLD : "")));
  return cells;
}

/** A real receipt: models as lines that add up to the total under them. */
function slip(y: TokenYear, dates: string, p: Palette, width: number, rows: number, depth: number): Cell[][] {
  const cells = paper(p, width, rows, depth);
  const ink = inkOn(depth, TONER, SLIP);
  const across = Math.min(48, width - MASCOT_W - 10);
  const inner = across - 4;
  const uncached = Math.round(y.totals.listPriceUncached * 100);
  // The lines around the items, and the torn edge.
  const roomy = rows >= 14;
  const { items, total } = itemise(y, Math.min(10, rows - (roomy ? 9 : 6)));
  const row = (a: string, b = "") => a.slice(0, inner - b.length - 1).padEnd(inner - b.length) + b;
  const rule = "- ".repeat(inner / 2);
  const saved = roomy && uncached > total ? [[row("Caching saved", fmtCents(uncached - total)), ""]] : [];
  const lines = [
    ...(roomy ? [["", ""]] : []),
    [row(called(y.period.id).heading.toUpperCase(), dates), BOLD],
    [rule, ""],
    ...items.map((i) => [row(i.label, i.cents == null ? "no price" : fmtCents(i.cents)), ""]),
    [rule, ""],
    [row("API LIST PRICE, NOT A BILL", fmtCents(total)), BOLD],
    ...saved,
  ].slice(0, rows - 1);
  lines.forEach(([text, style], i) => write(cells[i], 4, `  ${text.padEnd(inner)}  `, ink + style));
  // Torn off below.
  for (let x = 0; x < across; x++) cells[lines.length][4 + x] = [inkOn(depth, x % 2 ? p.paper : SLIP, p.paper), "▀"];
  return cells;
}

/** Names on the last row, under the bars they belong to. */
function axis(cells: Cell[][], marks: { at: number; name: string }[], slot: number, codes: string): void {
  const row = cells.at(-1)!;
  let free = 0;
  for (const { at, name } of marks) {
    const x = MARGIN + Math.floor(at * slot);
    if (x < free || x + name.length > row.length - 1) continue;
    write(row, x, name, codes);
    free = x + name.length + 1;
  }
}

/** Every month, or every second or third, so the names stay evenly spaced. `at` counts bars. */
function months(s: SharedYear, each: number, slot: number): { at: number; name: string }[] {
  const starts = s.days.flatMap((_, i) => {
    const [, m, d] = dayAt(s, i).split("-").map(Number);
    return d === 1 ? [{ at: i / each, month: m - 1 }] : [];
  });
  if (starts.length < 2) return [0, Math.floor(s.days.length / 2)].filter((i, n) => !n || i).map((i) => ({ at: i / each, name: fmtDay(dayAt(s, i)) }));
  const step = [1, 2, 3, 6].find((n) => (n * 28 * slot) / each >= 5) ?? 12;
  return starts.filter((m) => m.month % step === 0).map((m) => ({ at: m.at, name: MONTH_SHORT[m.month] }));
}
const HOURS = [0, 6, 12, 18].map((at) => ({ at, name: ["6am", "noon", "6pm", "midnight"][at / 6] }));

/** A card as cells, or null when this terminal has too few colors or too little room. */
export function drawPicture(card: TemplateId, year: TokenYear, columns: number, depth: number, rows = heightFor(columns), words?: CardWords): Picture | null {
  const s = toShared(year);
  if (depth < 8 || columns < 44 || !s) return null;
  const p = paletteOf(s.type);
  const set = (lines: string[]): Picture => ({ width: columns, cells: sentence(lines.filter(Boolean), p, columns, rows, depth), keys: [], note: "" });
  if (card === "receipt") return { width: columns, cells: slip(countedOnly(year), datesLine(toShared(countedOnly(year)) ?? s), p, columns, rows, depth), keys: [], note: "" };
  if ((card === "type" && !s.type) || (card === "twist" && !year.twists.length)) return null;
  if (card === "twist") {
    const twist = twistWords(year.twists[0]);
    return set([twist.headline, words?.twist ?? twist.detail]);
  }
  if (card === "roast") return set(words?.roast?.lines ?? roastLines(year));

  const room = columns - MARGIN * 2;
  const type = TYPE_WORDS[s.type ?? "editor"]; // only drawn when there is one
  const name = type.name.replace(/^The /, "").toUpperCase();
  const byDay = dayBars(year, s, room);
  const hours = year.hours.map((_, i): Bar => ({ amount: year.hours[clockHour(i)], late: isLate(clockHour(i)) }));
  const isType = card === "type";
  // A name of two words takes a line for each when one line would be too small.
  const spelled = isType ? (letters(name, room, 7) ? [name] : name.split(" ")) : [fmtCompact(s.tokens)];
  const drawn = drawing(spelled, isType ? hours : byDay.bars, p, columns, rows * 2);
  if (!drawn) return set(isType ? [type.name, words?.type ?? type.line] : [`${fmtCompact(s.tokens)} tokens`, datesLine(s)]);
  const { pixels, slot } = drawn;
  const cells = Array.from({ length: rows }, (_, y) => Array.from({ length: columns }, (_, x): Cell => [inkOn(depth, pixels[y * 2][x], pixels[y * 2 + 1][x]), "▀"]));
  axis(cells, isType ? HOURS : months(s, byDay.each, slot), slot, inkOn(depth, p.ink, p.paper));
  return { width: columns, cells, keys: (isType ? hourKeys(p) : dayKeys(p, byDay.bars.map((b) => ({ level: 0, ...b })))).map(([fill, k]) => ({ color: fill, name: k })), note: isType ? "Each bar is an hour of the day" : `Each bar is ${runName(byDay.each)}` };
}

/** The rows as text. Only the first `shown` columns are drawn; the rest is the paper they will land on. */
export function pictureRows({ width, cells }: Picture, shown = width): string[] {
  const paper: Cell = [cells[0][0][0], cells[0][0][1]];
  return cells.map((row) => {
    let text = "";
    let last = "";
    for (let x = 0; x < width; x++) {
      const [style, char] = x < shown ? row[x] : paper;
      // Bold has to be let go of before the next colors.
      text += (style === last ? "" : (last.endsWith("[1m") ? "\u001b[22m" : "") + style) + char;
      last = style;
    }
    return `${text}\u001b[0m`;
  });
}

export function terminalPicture(year: TokenYear, columns: number, depth: number): string | null {
  const picture = drawPicture("poster", year, columns, depth);
  return picture && pictureRows(picture).join("\n");
}

/** Break text between words, with later lines set in under the first. */
export function wrapText(text: string, columns: number, indent = 0): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && line.length + 1 + word.length > (lines.length ? columns - indent : columns)) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  lines.push(line);
  return lines.map((l, i) => (i ? " ".repeat(indent) + l : l));
}
