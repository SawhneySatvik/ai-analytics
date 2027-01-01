// Text as outlines. Measuring, fitting and wrapping use the same widths that are
// drawn, so what fits here fits everywhere.

import anybody from "./type/anybody.json";
import bagel from "./type/bagel.json";
import bold from "./type/bold.json";
import dela from "./type/dela.json";
import mono from "./type/mono.json";
import text from "./type/text.json";

interface FaceData {
  upm: number;
  cap: number;
  x: number;
  kern: Record<string, number>;
  /** advance width, relative outline */
  glyphs: Record<string, [number, string]>;
}

const FACES = { bold, text, mono, dela, bagel, anybody } as unknown as Record<Face, FaceData>;
export type Face = "bold" | "text" | "mono" | "dela" | "bagel" | "anybody";

export interface TextStyle {
  face: Face;
  size: number;
  fill: string;
  /** Extra space between letters, in ems. */
  tracking?: number;
  anchor?: "start" | "middle" | "end";
  opacity?: number;
}

/** What we can draw. Anything else is dropped, and callers check first. */
export const canDraw = (s: string) => [...s].every((c) => c in FACES.bold.glyphs);

function layout(s: string, face: Face, tracking: number): { width: number; d: string } {
  const f = FACES[face];
  let x = 0;
  let d = "";
  // Straight quotes are for code.
  const set = face === "mono" ? s : s.replace(/(^|[\s(])"/g, "$1\u201c").replace(/"/g, "\u201d").replace(/'/g, "\u2019");
  const chars = [...set].filter((c) => c in f.glyphs);
  chars.forEach((c, i) => {
    const [advance, outline] = f.glyphs[c];
    if (outline) d += `M${Math.round(x)} 0${outline}`;
    x += advance + (f.kern[c + (chars[i + 1] ?? "")] ?? 0) + (i < chars.length - 1 ? tracking * f.upm : 0);
  });
  return { width: x / f.upm, d };
}

export const capHeight = (face: Face, size: number) => (FACES[face].cap / FACES[face].upm) * size;

export function measure(s: string, face: Face, size: number, tracking = 0): number {
  return layout(s, face, tracking).width * size;
}

/** Text with its baseline at (x, y). */
export function drawText(s: string, x: number, y: number, o: TextStyle): string {
  const { width, d } = layout(s, o.face, o.tracking ?? 0);
  if (!d) return "";
  const w = width * o.size;
  const left = o.anchor === "end" ? x - w : o.anchor === "middle" ? x - w / 2 : x;
  const scale = o.size / FACES[o.face].upm;
  const opacity = o.opacity != null && o.opacity < 1 ? ` opacity="${o.opacity}"` : "";
  return `<path transform="translate(${left.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(5)})" fill="${o.fill}"${opacity} d="${d}"/>`;
}

/** The largest size, up to `max`, at which `s` fits in `width`. */
export function fitSize(s: string, face: Face, width: number, max: number, tracking = 0): number {
  const w = measure(s, face, 1, tracking);
  return w > 0 ? Math.min(max, width / w) : max;
}

/** Names that read badly when a line ends inside them. */
const NAMES = /\b(Claude Code|Player one|Player two)\b/g;
const HELD = "\u00a0";

/** Break into lines no wider than `width`, evening them out so no word is left alone. */
export function wrap(s: string, face: Face, size: number, width: number, tracking = 0): string[] {
  const words = s.split(/\s+/).filter(Boolean).join(" ").replace(NAMES, (n) => n.replace(" ", HELD)).split(" ").filter(Boolean);
  const wide = (line: string) => measure(line.replaceAll(HELD, " "), face, size, tracking);
  const greedy = (limit: number) => {
    const lines: string[] = [];
    for (const w of words) {
      const last = lines[lines.length - 1];
      if (last !== undefined && wide(`${last} ${w}`) <= limit) lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    return lines;
  };
  const asText = (lines: string[]) => lines.map((l) => l.replaceAll(HELD, " "));
  const lines = greedy(width);
  if (lines.length < 2) return asText(lines);
  // Narrow the measure while the line count holds.
  let lo = width / 2;
  let hi = width;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (greedy(mid).length > lines.length) lo = mid;
    else hi = mid;
  }
  const out = greedy(hi);
  // No word stands alone at the end.
  const [above, last] = out.slice(-2);
  const cut = above.lastIndexOf(" ");
  if (!last.includes(" ") && above.indexOf(" ") !== cut) {
    const both = `${above.slice(cut + 1)} ${last}`;
    if (wide(both) <= width) out.splice(-2, 2, above.slice(0, cut), both);
  }
  return asText(out);
}
