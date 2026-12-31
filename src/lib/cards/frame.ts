// What every card shares: its sizes, the mascot, and the strip that says how the
// card was made.

import type { Palette } from "./palette";

export const SIZES = {
  wide: { w: 1200, h: 675, label: "X and link previews" },
  tall: { w: 1080, h: 1350, label: "LinkedIn and Instagram" },
  story: { w: 1080, h: 1920, label: "Stories" },
} as const;
export type Size = keyof typeof SIZES;
export const SIZE_IDS = Object.keys(SIZES) as Size[];

// The mascot, the same drawing as src/components/Logo.tsx, without its last row.
export const MASCOT = [
  "...#....#...",
  "...#....#...",
  "..########..",
  ".##########.",
  "############",
  "##oo####oo##",
  "##oo####oo##",
  "############",
  "####::::####",
  ".##########.",
  "..##....##..",
];
export const MASCOT_W = 12;
export const MASCOT_H = MASCOT.length;

/** `s` is the size of one of its pixels; (x, y) is its top left corner. */
export function mascot(x: number, y: number, s: number, fill: string): string {
  let body = "";
  let mouth = "";
  MASCOT.forEach((row, j) => {
    for (const run of row.matchAll(/#+|:+/g)) {
      const w = run[0].length * s;
      const d = `M${(x + run.index * s).toFixed(1)} ${(y + j * s).toFixed(1)}h${w.toFixed(1)}v${(s + 0.1).toFixed(1)}h-${w.toFixed(1)}z`;
      if (run[0][0] === "#") body += d;
      else mouth += d;
    }
  });
  return `<path d="${body}" fill="${fill}"/><path d="${mouth}" fill="${fill}" opacity=".5"/>`;
}

export const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A whole card. `alt` is the text alternative and is read out in place of the drawing. */
export function card(size: Size, p: Palette, alt: string, body: string): string {
  const { w, h } = SIZES[size];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img"><title>${escapeXml(alt)}</title><rect x="${-OVERSCAN}" width="${w + OVERSCAN * 2}" height="${h}" fill="${p.paper}"/>${body}</svg>`;
}

/** Backgrounds run on past both sides, out of sight unless the frame is widened. */
export const OVERSCAN = 60;

/**
 * The wide card inside 1200 × 630. Sites crop a link's picture to about that shape,
 * and a 16:9 card would lose the line with its dates.
 */
export function forLink(svg: string): string {
  const { w, h } = SIZES.wide;
  const view = (h * 1200) / 630;
  return svg.replace(`width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"`, `width="1200" height="630" viewBox="${((w - view) / 2).toFixed(1)} 0 ${view.toFixed(1)} ${h}"`);
}
