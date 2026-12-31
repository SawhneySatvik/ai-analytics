// The dashboard is drawn as rows of text. A row knows its own width and what a
// click on each part of it does, so nothing can wrap, spill over its neighbour,
// or answer a click meant for something else.

import stringWidth from "string-width";

import type { Message } from "./state.js";

export interface Style {
  color?: string;
  backgroundColor?: string;
  bold?: boolean;
  dimColor?: boolean;
  inverse?: boolean;
}
export interface Span {
  text: string;
  style?: Style;
  /** What a click on it does. */
  click?: Message;
  /** Set when `text` carries its own color codes, which take no room. */
  width?: number;
  /** Never bold: line-drawing characters are often missing from a bold font. */
  plain?: boolean;
}
export type Line = Span[];
export type Part = string | Span | null | false | undefined;

const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Titles and folder names come from logs, so they may hold anything, color codes included. */
export const clean = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[\d;?<>=]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)?/g, "")
    .replace(/[\p{Cc}\u2028\u2029]+/gu, " ")
    .replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g, "");

export const widthOf = (s: string) => stringWidth(s);

/** At most `width` columns, ending in an ellipsis when something was left out. */
export function clip(s: string, width: number): string {
  if (width <= 0) return "";
  if (stringWidth(s) <= width) return s;
  let out = "";
  let used = 0;
  for (const { segment } of letters.segment(s)) {
    const w = stringWidth(segment);
    if (used + w > width - 1) break;
    out += segment;
    used += w;
  }
  return `${out.trimEnd()}…`;
}

/** Exactly `width` columns. */
export function pad(s: string, width: number, right = false): string {
  const cut = clip(s, width);
  const gap = " ".repeat(Math.max(0, width - stringWidth(cut)));
  return right ? gap + cut : cut + gap;
}

export const span = (text: string, style?: Style, click?: Message): Span => ({ text, style, click });
export const line = (...parts: Part[]): Line => parts.filter((p): p is string | Span => !!p).map((p) => (typeof p === "string" ? { text: p } : p));
export const BLANK: Line = [];

const spanWidth = (s: Span) => s.width ?? stringWidth(s.text);
export const lineWidth = (l: Line) => l.reduce((n, s) => n + spanWidth(s), 0);

/** Cut or fill a row to exactly `width` columns. */
export function fit(l: Line, width: number, style?: Style): Line {
  const out: Line = [];
  let left = width;
  for (const s of l) {
    const w = spanWidth(s);
    if (w > left) {
      if (s.width === undefined && left > 0) {
        const text = clip(s.text, left);
        out.push({ ...s, text });
        left -= stringWidth(text);
      }
      break;
    }
    out.push(s);
    left -= w;
  }
  if (left > 0) out.push({ text: " ".repeat(left) });
  return style ? out.map((s) => ({ ...s, style: { ...s.style, ...style } })) : out;
}

/** One part at each end. The left one is cut to make room, until too little of it is left to read. */
export function ends(left: Line, right: Line, width: number): Line {
  const room = width - lineWidth(right) - 2;
  if (lineWidth(left) > room && room < 14) return fit(left, width);
  return [...fit(left, room), { text: "  " }, ...right];
}

/** Two blocks of rows next to each other. */
export function beside(a: Line[], b: Line[], widthA: number, gap: number, widthB: number): Line[] {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [...fit(a[i] ?? BLANK, widthA), { text: " ".repeat(gap) }, ...fit(b[i] ?? BLANK, widthB)]);
}

/** Break styled text between words. Later rows are set in by `indent`. */
export function wrap(l: Line, width: number, indent = 0): Line[] {
  const rows: Line[] = [[]];
  let used = 0;
  let space = false;
  // Only ordinary spaces break a row: labels keep their width with hard ones.
  for (const s of l) {
    for (const piece of s.text.split(/( +)/)) {
      if (!piece) continue;
      if (piece[0] === " ") {
        space = used > (rows.length > 1 ? indent : 0);
        continue;
      }
      let word = piece;
      while (word) {
        const start = rows.length > 1 ? indent : 0;
        const w = stringWidth(word);
        if (used + (space ? 1 : 0) + w <= width) {
          rows.at(-1)!.push({ ...s, text: (space ? " " : "") + word.replaceAll("\u00a0", " ") });
          used += (space ? 1 : 0) + w;
          word = "";
        } else if (used > start) {
          rows.push(indent ? [{ text: " ".repeat(indent) }] : []);
          used = indent;
        } else {
          // A single word longer than the row, such as a link, is cut where the row ends.
          let cut = "";
          let n = 0;
          for (const { segment } of letters.segment(word)) {
            const c = stringWidth(segment);
            if (n && used + n + c > width) break;
            cut += segment;
            n += c;
          }
          rows.at(-1)!.push({ ...s, text: cut });
          word = word.slice(cut.length);
          if (word) {
            rows.push(indent ? [{ text: " ".repeat(indent) }] : []);
            used = indent;
          } else used += n;
        }
        space = false;
      }
    }
  }
  return rows;
}

/** What is at column `x` of a row. */
export function clickAt(l: Line | undefined, x: number): Message | undefined {
  let at = 0;
  for (const s of l ?? []) {
    at += spanWidth(s);
    if (x < at) return s.click;
  }
  return undefined;
}
