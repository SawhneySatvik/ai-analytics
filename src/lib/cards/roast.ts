// The Roast: a few lines from the agent who was there.

import type { TokenYear } from "../tokenYear/types";
import { roastLines } from "../tokenYear/words";
import { card, mascot, MASCOT_H, MASCOT_W, SIZES, type Size } from "./frame";
import { PALETTES } from "./palette";
import { block, factsLine, GRID, strip } from "./parts";
import type { SharedYear } from "./shared";
import { measure, wrap } from "./type";

export interface Roast {
  lines: string[];
  /** The agent that wrote them, or null for the built-in lines. */
  by: string | null;
}

/** Text box, largest type for the first line, and the mascot's pixel. */
const LAYOUT: Record<Size, { top: number; width: number; height: number; max: number; pixel: number; feet: number }> = {
  wide: { top: 56, width: 744, height: 480, max: 78, pixel: 28, feet: 560 },
  tall: { top: 84, width: 960, height: 556, max: 104, pixel: 40, feet: 1112 },
  story: { top: 260, width: 952, height: 650, max: 108, pixel: 46, feet: 1450 },
};

export const signature = (by: string | null) => (by ? `roasted by ${by}, who was there` : "roasted by agentmon, from counts alone");

export function roastAlt(r: Roast, s: SharedYear): string {
  return `${s.handle ? `@${s.handle}` : "Me"}, ${signature(r.by)}. ${r.lines.join(" ")}`;
}

export function roast(y: TokenYear, s: SharedYear, size: Size, command: string, written?: Roast): string {
  const G = GRID[size];
  const L = LAYOUT[size];
  const p = PALETTES[s.type];
  const r = written ?? { lines: roastLines(y), by: null };

  // The first line is the joke; the rest follow at half its size.
  const leading = 1.06;
  const sizes = (head: number) => r.lines.map((_, i) => (i ? Math.max(20, head * 0.52) : head));
  const rows = (line: string, at: number) => wrap(line, "bold", at, L.width, -0.018);
  const fits = (head: number) => {
    const each = sizes(head);
    const tall = r.lines.reduce((n, l, i) => n + (rows(l, each[i]).length * leading + (i ? 0.75 : 0)) * each[i], 0);
    return tall <= L.height && r.lines.every((l, i) => rows(l, each[i]).every((row) => measure(row, "bold", each[i], -0.018) <= L.width));
  };
  let head = L.max;
  while (head > 24 && !fits(head)) head *= 0.97;

  const x = SIZES[size].w - G.m - MASCOT_W * L.pixel;
  const y0 = L.feet - MASCOT_H * L.pixel;
  let out = mascot(x, y0, L.pixel, p.day);
  // It is looking at the first line.
  for (const eye of [2, 8]) out += `<rect x="${x + eye * L.pixel}" y="${y0 + 5 * L.pixel}" width="${L.pixel}" height="${L.pixel}" fill="${p.ink}"/>`;
  let at = L.top;
  r.lines.forEach((line, i) => {
    const s1 = sizes(head)[i];
    const b = block(line, G.m, at, L.width, 9999, { max: s1, fill: p.ink, leading });
    out += b.svg;
    at = b.bottom + sizes(head)[1] * (i ? 0.95 : 1.15);
  });
  out += strip(size, p, { line: `${s.handle ? `@${s.handle}` : "Me"}, ${signature(r.by)}`, facts: factsLine(s), command });
  return card(size, p, roastAlt(r, s), out);
}
