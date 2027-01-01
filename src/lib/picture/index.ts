// One picture of a year, in whatever look is worn: the city, or for two of the looks the
// creature or the roll. Pages say what should be seen; where it stands on the paper and
// what it is made of is settled here, so every page shows a year in the same way.

import { lookOf, type LookId } from "../themes";
import { drawCity, EAST, extent, lotOf, monthsAt, planOf, SOUTH, standing, type Plan } from "./city";
import { drawCreature } from "./creature";
import { drawRoll, rollStart } from "./roll";
import { clamp, type Pen } from "./pen";
import { busiest, type PictureYear } from "./year";

export interface Scene {
  /** hero: under and beside a headline. fill: all there is on its paper. */
  stage?: "hero" | "fill";
  /** Whether it is laid out as on a phone. Left out, the width of the paper decides. */
  narrow?: boolean;
  /** On a narrow page, close enough to see buildings, and only the days around `focus`. A hero always is. */
  near?: boolean;
  /** Something passes over it from the left to a window at the upper right, so the creature stands aside and the roll stays low. */
  wire?: boolean;
  /** How much of the year is built, 0 to 1. */
  grow?: number;
  /** How close the camera is, 0 to 1, and to which day. */
  zoom?: number;
  /** How much larger it is then. 1.25 is a little more than twice as large. */
  closer?: number;
  focus?: number;
  /** On its way to that day from another one, and how far. */
  from?: readonly [day: number, t: number];
  /** Where on the paper that day goes as the camera comes closer, as parts of it. */
  anchor?: readonly [number, number];
  /** Days that stand out, and how far the rest has stepped back. */
  glow?: readonly number[];
  dim?: number;
  model?: number;
  /** Under an animal that has the paper to itself: its days, as bars in the ground. They are there too where a model can be chosen. */
  days?: boolean;
  /** The day the mascot stands on, or null for no mascot. Left out, it is the busiest. */
  walker?: number | null;
  months?: boolean;
  /** What arrives a moment after the rest: shadows, lights, the second ink, the monster standing up, a blink, the needle. */
  settle?: number;
  /** How much of a line drawing is drawn. Only a change of looks draws it again. */
  lines?: number;
  blink?: number;
  /** Pixels at the lower edge that something else lies over. The ground goes on under it. */
  foot?: number;
  /** Pixels at the upper edge that have to stay free, and that whoever looks over the roofs ducks under. */
  top?: number;
  /** 1 where only the left of that edge is taken, so that what is tall at the right may pass it. */
  beside?: number;
  eyes?: readonly [number, number];
}
export interface Drawn {
  /** Where the top of a day is on the paper. */
  at: (day: number) => { x: number; y: number };
  /** One unit of the picture, for what is drawn over it. */
  k: number;
  /** Where the months of a city are written, for a pen that cannot write. */
  months?: { name: string; x: number; y: number }[];
}

const plans = new WeakMap<PictureYear, Plan>();
export function planFor(y: PictureYear): Plan {
  let p = plans.get(y);
  if (!p) plans.set(y, (p = planOf(y)));
  return p;
}

const NARROW = 820;
/** How wide the bar of a day is. In a year of one day it is still a bar. */
const barOf = (step: number) => Math.min(Math.max(1.2, step * 0.8), 18);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The camera: where the first lot is and how large a unit is, before and after coming closer. */
function camera(p: Plan, w: number, h: number, s: Scene, focus: number): { x: number; y: number; k: number } {
  const e = extent(p);
  const hero = s.stage === "hero";
  const narrow = (hero || s.near) && (s.narrow ?? w <= NARROW);
  const pad = hero || s.months !== false ? 34 : 14;
  // On a phone a whole year would be too small to see, so the paper pans to the day instead.
  const most = hero ? 2.3 : 3;
  const fits = narrow ? Math.max(0.74, Math.min(w / (e.w + 2 * pad), 1.4)) : Math.min(w / (e.w + 2 * pad), h / (hero ? 770 : e.h + 50), most);
  const k0 = Math.min(fits, Math.max(0.3, (h - (s.top ?? 0) * (1 - (s.zoom ?? 0))) / (e.h - e.y + p.high + (s.walker === null ? 12 : 76))));
  const place = (day: number) => {
    const [c, r] = lotOf(p.year, Math.round(day));
    return { x: c * EAST[0] + r * SOUTH[0], y: c * EAST[1] + r * SOUTH[1] };
  };
  const [to, from] = [place(focus), place(s.from?.[0] ?? focus)];
  const gone = s.from?.[1] ?? 1;
  const unit = { x: lerp(from.x, to.x, gone), y: lerp(from.y, to.y, gone) };
  const wide = e.w * k0;
  const x0 = wide <= w ? (w - wide) / 2 + e.x * k0 : clamp(w * 0.52 - unit.x * k0, w - 12 - (e.w - e.x) * k0, 12 + e.x * k0);
  const y0 = h - (e.h - e.y + (hero ? 10 : 20)) * k0;
  const z = s.zoom ?? 0;
  if (!z) return { x: x0, y: y0, k: k0 };
  const k = k0 * (1 + z * (s.closer ?? 1.25));
  const was = { x: x0 + unit.x * k0, y: y0 + unit.y * k0 };
  const then = s.anchor ?? [narrow ? 0.5 : 0.7, 0.93];
  return { x: lerp(was.x, w * then[0], z) - unit.x * k, y: lerp(was.y, h * then[1], z) - unit.y * k, k };
}

const out = (t: number) => 1 - (1 - t) ** 3;

export function drawPicture(g: Pen, id: LookId, y: PictureYear, w: number, paper: number, scene: Scene = {}): Drawn {
  const look = lookOf(id);
  // A roll is as tall at the left as anywhere.
  const s = scene.beside && look.picture !== "roll" ? { ...scene, top: (scene.top ?? 0) * (1 - scene.beside) } : scene;
  const foot = s.foot ?? 0;
  const h = paper - foot;
  const { colors, material: m } = look;
  const top = busiest(y);
  const focus = s.focus ?? (typeof s.walker === "number" ? s.walker : top);
  const zoom = s.zoom ?? 0;
  const hero = s.stage === "hero" || s.wire;
  const narrow = s.narrow ?? w <= NARROW;
  /** The day in view, also on the way from one to the next. */
  const going = lerp(s.from?.[0] ?? focus, focus, s.from?.[1] ?? 1);
  const p = planFor(y);

  if (look.picture === "city") {
    const cam = camera(p, w, h, s, focus);
    const feet = cam.y + lotOf(y, Math.round(s.walker ?? top))[0] * EAST[1] * cam.k;
    const giant = Math.min(33 - zoom * 9, Math.max(9, (feet - (s.top ?? 0) - 24) / (10.8 * cam.k)));
    drawCity(g, { plan: p, m, colors, ...cam, w, h: paper, weeks: (s.grow ?? 1) * (p.weeks + 5), model: s.model, glow: s.glow, dim: s.dim, fade: look.mode === "dark" ? 0.6 : 0.84, walker: s.walker, months: s.months, ground: hero || w > NARROW * 1.5, settle: s.settle, rise: s.settle, lines: s.lines, eyes: s.eyes, size: m.monster ? giant : 3.7, hot: typeof s.walker === "number" ? Math.round(s.walker) : top });
    return {
      k: cam.k,
      months: monthsAt(p, cam.x, cam.y, cam.k),
      at: (day) => {
        const on = standing(p, day);
        return { x: cam.x + on.x * cam.k, y: cam.y + on.y * cam.k };
      },
    };
  }

  const weeks = (s.grow ?? 1) * (p.weeks + 1);
  if (look.picture === "roll") {
    const tall = hero ? Math.max(110, Math.min(h * (narrow ? 0.36 : 0.44) * (1 + zoom * 0.25), 410, h - (s.top ?? 0) - 16)) : h;
    const box = { x: 0, y: h - tall, w, h: tall };
    const close = 1 + zoom * (narrow ? 4 : 2.2);
    const pad = hero ? 30 : Math.min(16, w * 0.04);
    const center = s.anchor?.[0];
    const at = zoom > 0 ? going : s.walker === null ? null : typeof s.walker === "number" ? s.walker : top * out(s.settle ?? 1);
    if (foot) {
      g.fillStyle = colors.panel;
      g.fillRect(0, h - 1, w, foot + 1);
    }
    drawRoll(g, { year: y, ...box, paper: colors.panel, hole: colors.bg, rest: m.side, track: m.dark ?? undefined, mark: colors.fg, weeks, model: s.model, glow: s.glow, at, zoom: close, center, months: s.months, pad });
    const step = ((w - 2 * pad) / y.days.length) * close;
    const x0 = rollStart(w, pad, step, close, going, center);
    return { k: 1, at: (day) => ({ x: x0 + day * step + step / 2, y: box.y + 18 }) };
  }

  // On a paper of its own the days are in the ground under it, so that none is behind it.
  if (!hero && (s.days || s.model !== undefined)) {
    const model = s.model ?? -1;
    const ground = Math.max(foot, 76);
    const step = (w - 16) / y.days.length;
    g.fillStyle = m.grid;
    g.fillRect(0, paper - ground, w, ground);
    y.days.forEach((d, i) => {
      if (!d || i / 7 > weeks) return;
      g.fillStyle = model < 0 ? colors.rest : d.by?.[model] ? colors.spot : m.side;
      const t = Math.max(3, (d.t / (y.most || 1)) * (ground - 16));
      const wide = barOf(step);
      g.fillRect(8 + (i + 0.5) * step - wide / 2, paper - 8 - t, wide, t);
    });
    const size = 0.94 * (paper - ground);
    drawCreature(g, { year: y, x: 0, y: paper - ground - size, w, h: size, cap: 40, model: s.model, rise: out(clamp((s.grow ?? 1) * 1.6)), blink: s.blink, look: s.eyes });
    return { k: 1, at: (i) => ({ x: 8 + (i + 0.5) * step, y: paper - ground }) };
  }

  // The creature stands on its year: a bar for every day, on the lower edge of the paper.
  const strip = hero ? lerp(narrow ? 40 : s.wire ? h * 0.3 : clamp(h * 0.09, 46, 84), h * 0.3, zoom) : 0;
  const pad = hero ? (narrow ? 8 : 24) : 0;
  // On a wide page the day that was asked for goes to where there are no words, as in a city.
  const aside = narrow || !hero || s.wire ? 0 : zoom;
  const step = ((w - 2 * pad) / y.days.length) * (1 + aside * 1.2);
  const x0 = pad + aside * ((s.anchor?.[0] ?? 0.7) * w - pad - (going + 0.5) * step);
  const glow = new Set(s.glow);
  const walking = typeof s.walker === "number" || zoom > 0 || !!s.wire;
  const day = s.wire ? y.days.length * 0.14 : typeof s.walker === "number" && !zoom ? s.walker : focus;
  const high = (i: number) => Math.max(y.days[clamp(Math.round(i), 0, y.days.length - 1)] ? 3 : 0, ((y.days[clamp(Math.round(i), 0, y.days.length - 1)]?.t ?? 0) / (y.most || 1)) * strip);
  if (foot) {
    g.fillStyle = m.grid;
    g.fillRect(0, h, w, foot);
  }
  if (strip) {
    y.days.forEach((d, i) => {
      if (!d || i / 7 > weeks) return;
      g.fillStyle = glow.has(i) || (walking && !s.wire && !glow.size && i === Math.round(day)) ? colors.spot : glow.size ? m.side : colors.rest;
      const t = high(i);
      // A day that was asked for is as wide as it takes to be seen.
      const wide = glow.has(i) ? Math.max(barOf(step), 7 * zoom) : barOf(step);
      g.fillRect(x0 + (i + 0.5) * step - wide / 2, h - t, wide, t);
    });
  }
  const grown = clamp((s.grow ?? 1) * 1.6);
  const settle = s.settle ?? 1;
  const shrink = walking ? lerp(hero ? 0.62 : 1, 0.45, zoom) : 1;
  const bw = hero ? (narrow ? w : w * 0.56) : w;
  // Close up, something is said over the day that was asked for, and it stands aside and looks at it.
  const beside = lerp(clamp(pad + (day + 0.5) * step - bw / 2, -bw * 0.3, w - bw * 0.7), (narrow ? 0.2 * w : Math.min(0.52 * w, (s.anchor?.[0] ?? 0.7) * w - 256)) - bw / 2, zoom);
  const x = hero && walking ? beside : hero && !narrow ? w * 0.42 : 0;
  let under = 0;
  if (strip) for (let i = -4; i <= 4; i++) under = Math.max(under, walking && !zoom && !s.wire ? high((x + bw / 2 - pad) / step + i) : 0);
  const size = Math.max(70, Math.min((hero ? (narrow ? 0.42 : 0.56) : 0.94) * h * shrink, h - (s.top ?? 0) - under - 14));
  // All of it is on the paper, also on the last day of the year.
  const half = size * 0.6 + 6;
  const stand = half * 2 < w ? clamp(x, half - bw / 2, w - half - bw / 2) : x;
  drawCreature(g, { year: y, x: stand, y: h - size - (walking ? under : 0), w: bw, h: size, cap: hero ? 60 : 40, model: s.model, rise: out(grown), blink: s.blink ?? (settle < 1 ? Math.sin(Math.PI * clamp(settle * 1.4 - 0.3)) : 0), look: s.eyes ?? (zoom ? [zoom, -zoom] : undefined) });
  return { k: 1, at: (i) => ({ x: x0 + (i + 0.5) * step, y: h - high(i) }) };
}

export { busiest, type PictureYear } from "./year";
