// The year as one creature. Nothing about it is chosen: its size is the tokens, its eyes
// are open as far as the work went after dark, it has an eye for each agent, a tooth and
// a stripe for each model, a leg for each day of an ordinary week, and antennae as high
// as the busiest day stands over an ordinary one.

import { TOP_LEVEL } from "../cards/lettering";
import { dayLevel } from "../cards/shared";
import { clamp, type Pen } from "./pen";
import type { PictureYear } from "./year";

export const SKIN = ["#0E8A5F", "#FFD43B", "#2455E6", "#FF6B2C", "#8FE3C0", "#C3263F", "#FFF1F6", "#103F33", "#6FB7FF", "#F7A600", "#0B6E8A", "#FF86B4", "#B6D93A", "#7A1F3D", "#E9C7A2"];
const INK = "#33091D";
const WHITE = "#FFF9FB";
/** A stripe that is not the chosen one. */
const PALE = "#F3C4D6";

export interface Traits {
  size: number;
  night: number;
  eyes: number;
  teeth: number;
  legs: number;
  peak: number;
  stripes: number[];
}

const EPS = 1e-9;
/**
 * Worked out from what a link says too: three digits of the total, a day in steps, whether
 * most of it was late, and how many models there were. Anything finer would be another animal here than on a card.
 */
export function traitsOf(y: PictureYear): Traits {
  const step = (t: number) => dayLevel(t, y.most || 1);
  const used = y.days.flatMap((d) => (d ? [step(d.t)] : [])).sort((a, b) => a - b);
  const first = y.days.findIndex(Boolean);
  const total = used.reduce((a, b) => a + b, 0) || 1;
  return {
    size: Math.log10(Math.max(1, Number(y.tokens.toPrecision(3)))),
    night: y.days.reduce((n, d) => n + (d && d.late > 0.5 ? step(d.t) : 0), 0) / total,
    eyes: clamp(y.agents, 1, 3),
    teeth: clamp(y.models.length, 1, SKIN.length),
    legs: clamp(Math.round(y.active / Math.max(1, (y.days.length - first) / 7)), 1, 7),
    peak: clamp(Math.round(TOP_LEVEL / (used[used.length >> 1] || TOP_LEVEL)), 2, 7),
    stripes: y.models.length ? y.models.map(() => 1 / y.models.length) : [1],
  };
}

interface Body {
  W: number;
  H: number;
  px: [x: number, y: number, model: number][];
  eyes: [x: number, y: number, size: number, open: number][];
  mouth: [x: number, y: number, w: number, h: number];
  /** The stripe its eyelids are made of. */
  lid: number;
}
function grow(t: Traits): Body {
  const n = Math.round(9 + clamp((t.size - 7.5) / 3.4) * 13);
  const w = n % 2 ? n + 1 : n;
  const h = Math.round(w * 0.86);
  const [X, Y] = [6, 9];
  const px: Body["px"] = [];
  // Stripes, the largest model at the feet.
  const edges: number[] = [];
  t.stripes.reduce((sum, s) => (edges.push(sum + s), sum + s), 0);
  const line = Array.from({ length: h }, (_, y) => {
    const q = ((h - y - 0.5) / h) * (edges.at(-1) ?? 1);
    return Math.max(0, edges.findIndex((e) => q <= e + EPS));
  });
  const cut = Math.max(1, Math.round(w * 0.2));
  const round = (y: number) => {
    const a = Math.max(0, cut - y);
    const b = Math.max(0, Math.ceil(cut * 0.6) - (h - 1 - y));
    return Math.max(a > 0 ? Math.ceil((a * a) / cut) : 0, b);
  };
  const in27 = Math.floor(w * 0.27);
  for (const s of [-1, 1]) {
    const x = s < 0 ? X + in27 : X + w - 1 - in27;
    for (let j = 1; j <= t.peak; j++) px.push([x + (j > t.peak - 2 && t.peak > 3 ? s : 0), Y - j + (round(0) > w * 0.27 ? 1 : 0), line[0]]);
  }
  for (let y = 0; y < h; y++) for (let x = round(y); x < w - round(y); x++) px.push([X + x, Y + y, line[y]]);
  const arm = Math.floor(h * 0.52);
  for (const s of [-1, 1])
    for (let j = 0; j < 2; j++) {
      const x = s < 0 ? X - 1 - j : X + w + j;
      px.push([x, Y + arm - j, line[arm]], [x, Y + arm + 1 - j, line[arm]]);
    }
  const thick = w >= 16 && t.legs < 5 ? 2 : 1;
  const foot = round(h - 1);
  const span = w - 2 * foot - thick;
  for (let i = 0; i < t.legs; i++) {
    const x = X + foot + (t.legs === 1 ? Math.round(span / 2) : Math.round((i * span) / (t.legs - 1)));
    for (let j = 0; j < 3; j++) for (let q = 0; q < thick; q++) px.push([x + q, Y + h + j, line[h - 1]]);
  }
  const E = t.eyes;
  const size = Math.max(2, Math.round(w * (E === 1 ? 0.3 : E === 2 ? 0.25 : 0.2)));
  const open = Math.max(1, Math.round(size * (0.3 + 0.7 * t.night)));
  const gap = ((w - E * size) / (E + 1)) * (E === 1 ? 1 : 0.8);
  const all = E * size + (E - 1) * gap;
  const top = Y + Math.max(2, Math.round(h * 0.17));
  const mw = Math.round(w * 0.62);
  let sum = 0;
  const lid = Math.max(0, t.stripes.findIndex((s) => (sum += s) > 0.68 * (edges.at(-1) ?? 1)));
  return {
    W: w + 12,
    H: h + 12,
    px,
    eyes: Array.from({ length: E }, (_, i) => [X + (w - all) / 2 + i * (size + gap), top, size, open]),
    mouth: [X + (w - mw) / 2, Y + Math.round(h * 0.66), mw, Math.max(2, Math.round(h * 0.17))],
    lid,
  };
}
const bodies = new WeakMap<PictureYear, { body: Body; teeth: number }>();
const bodyOf = (y: PictureYear) => {
  let b = bodies.get(y);
  if (!b) {
    const t = traitsOf(y);
    bodies.set(y, (b = { body: grow(t), teeth: t.teeth }));
  }
  return b;
};

export interface CreatureView {
  year: PictureYear;
  /** Where it stands: it is as large as fits, and its feet are on the lower edge. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** No pixel of it is larger than this. */
  cap?: number;
  model?: number;
  look?: readonly [number, number];
  /** 0 is awake, 1 is shut. */
  blink?: number;
  jump?: number;
  /** 0 flat on the ground, 1 standing. */
  rise?: number;
  ink?: string;
}

export function drawCreature(g: Pen, v: CreatureView): { x: number; y: number; w: number; h: number } {
  const { body: c, teeth } = bodyOf(v.year);
  const rise = clamp(v.rise ?? 1, 0.02, 1);
  const s = Math.min(v.w / c.W, v.h / (c.H - 3), v.cap ?? 99);
  const model = v.model ?? -1;
  const ink = v.ink ?? INK;
  const ox = v.x + (v.w - c.W * s) / 2;
  const foot = v.y + v.h - (v.jump ?? 0);
  const oy = foot - c.H * s * rise;
  // Whole pixels, so that no seam shows between two of its blocks.
  const box = (x: number, y: number, w: number, h: number, fill: string) => {
    g.fillStyle = fill;
    const [a, b] = [Math.round(ox + x * s), Math.round(oy + y * s * rise)];
    g.fillRect(a, b, Math.round(ox + (x + w) * s) - a, Math.round(oy + (y + h) * s * rise) - b);
  };
  const has = new Set(c.px.map(([x, y]) => x * 1000 + y));
  for (const [x, y] of c.px) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!has.has((x + a) * 1000 + y + b)) box(x + a * 0.42, y + b * 0.42, 1, 1, ink);
  const skin = (m: number) => (model >= 0 && m !== model ? PALE : SKIN[m % SKIN.length]);
  for (const [x, y, m] of c.px) box(x, y, 1, 1, skin(m));
  const look = v.look ?? [0, 0];
  const shut = clamp(v.blink ?? 0);
  for (const [x, y, e, open] of c.eyes) {
    box(x - 0.4, y - 0.4, e + 0.8, e + 0.8, ink);
    box(x, y, e, e, WHITE);
    const p = Math.max(1, e * 0.42);
    box(x + (e - p) / 2 + look[0] * (e - p) * 0.4, y + (e - p) * (1 - (open / e) * 0.5) + look[1] * (e - p) * 0.15, p, p, ink);
    const lid = (e - open) * (1 - shut) + e * shut;
    if (lid > 0.05) {
      box(x - 0.02, y, e + 0.04, lid, model >= 0 ? PALE : SKIN[c.lid % SKIN.length]);
      box(x, y + lid - 0.35, e, 0.35, ink);
    }
  }
  const [mx, my, mw, mh] = c.mouth;
  box(mx, my, mw, mh, ink);
  const upper = Math.ceil(teeth / 2);
  for (const [count, y] of [[upper, my], [teeth - upper, my + mh * 0.58]] as const)
    for (let i = 0; i < count; i++) {
      const tw = Math.min((mw / count) * 0.66, mh * 0.5);
      box(mx + ((i + 0.5) * mw) / count - tw / 2, y, tw, mh * 0.42, WHITE);
    }
  return { x: ox, y: oy, w: c.W * s, h: c.H * s * rise };
}
