// The Poster redrawn for a terminal: each cell is an upper half block, so it holds
// two pixels, one in the text color and one behind it. The letters are the same
// ones the card uses; the mascot is drawn at exactly one pixel to the pixel.

import { toShared } from "@core/cards";
import { mascot, MASCOT_H, MASCOT_W } from "@core/cards/frame";
import { drawSwell, TOP_LEVEL, type Mark } from "@core/cards/lettering";
import { PALETTES } from "@core/cards/palette";
import { fmtCompact } from "@core/format";
import type { TokenYear } from "@core/tokenYear/types";

import { startRenderer } from "./cards";

const CUBE = [0, 95, 135, 175, 215, 255];
const nearest = (v: number) => CUBE.reduce((best, c, i) => (Math.abs(c - v) < Math.abs(CUBE[best] - v) ? i : best), 0);

function color(depth: number, layer: 38 | 48, r: number, g: number, b: number): string {
  if (depth >= 24) return `\u001b[${layer};2;${r};${g};${b}m`;
  return `\u001b[${layer};5;${16 + 36 * nearest(r) + 6 * nearest(g) + nearest(b)}m`;
}

/** The tallest day of each stretch, so a bar is never thinner than a cell can show. */
function group(days: Mark[], bars: number): Mark[] {
  if (days.length <= bars) return days;
  return Array.from({ length: bars }, (_, i) =>
    days.slice(Math.floor((i * days.length) / bars), Math.floor(((i + 1) * days.length) / bars)).reduce((a, d) => (d.level > a.level ? d : a)),
  );
}

/** The drawing, one unit to a pixel. Null when there is nothing to draw. */
export function terminalSvg(year: TokenYear, width: number, height = Math.round(width * 0.27) * 2): string | null {
  const s = toShared(year);
  if (!s) return null;
  const p = PALETTES[s.type];
  const margin = 3;
  // In a short window the letters need the rows the mascot would stand in.
  const stands = height >= 30;
  const room = height - (stands ? MASCOT_H : 0) - margin - 1;
  const marks = group(s.days, Math.floor((width - margin * 2) / 2));
  const base = height - margin + 1;
  const d = drawSwell(fmtCompact(s.tokens), marks, { x: margin, width: width - margin * 2, base, low: room * (stands ? 0.4 : 0.5), rise: room * (stands ? 0.6 : 0.5), swell: 0.22 });
  const tip = d.tips[marks.findIndex((m) => m.level === TOP_LEVEL)];
  const x = Math.round(Math.max(margin, Math.min(width - margin - MASCOT_W, tip.x - MASCOT_W / 2)));
  const body = `<path d="${d.days}" fill="${p.day}"/><path d="${d.nights}" fill="${p.night}"/><path d="${d.letters}" fill="${p.ink}"/>${stands ? mascot(x, Math.max(1, Math.round(tip.y) - MASCOT_H), 1, p.ink) : ""}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${p.paper}"/>${body}</svg>`;
}

/** One row of cells: runs of the same two colors, as "text;background" codes. */
type Cells = string[][];
export interface Picture {
  width: number;
  cells: Cells;
}

/**
 * The picture as cells, or null when this terminal has too few colors, is too
 * narrow, or there is no image renderer here.
 */
export async function drawPicture(year: TokenYear, columns: number, depth: number, rows?: number): Promise<Picture | null> {
  if (depth < 8 || columns < 44) return null;
  const svg = terminalSvg(year, columns, rows && rows * 2);
  if (!svg) return null;
  try {
    const Resvg = await startRenderer();
    const { width, height, pixels } = new Resvg(svg, { font: { loadSystemFonts: false } }).render();
    const at = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return [pixels[i], pixels[i + 1], pixels[i + 2]] as const;
    };
    const cells: Cells = [];
    for (let y = 0; y + 1 < height; y += 2) cells.push(Array.from({ length: width }, (_, x) => color(depth, 38, ...at(x, y)) + color(depth, 48, ...at(x, y + 1))));
    return { width, cells };
  } catch {
    return null;
  }
}

/** The rows as text. Only the first `shown` columns are drawn; the rest is the paper they will land on. */
export function pictureRows({ width, cells }: Picture, shown = width): string[] {
  const paper = cells[0][0];
  return cells.map((row) => {
    let text = "";
    let last = "";
    for (let x = 0; x < width; x++) {
      const style = x < shown ? row[x] : paper;
      text += (style === last ? "" : style) + "▀";
      last = style;
    }
    return `${text}\u001b[0m`;
  });
}

export async function terminalPicture(year: TokenYear, columns: number, depth: number): Promise<string | null> {
  const picture = await drawPicture(year, columns, depth);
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
