// The year as a city: a lot for every day, seven to a block, and a building where there
// was work. Taller means more tokens, and lit windows are work after 8pm.

import { MASCOT } from "../cards/frame";
import type { Colors, Material } from "../themes";
import { clamp, mix, type Pen } from "./pen";
import { busiest, dateAt, firstRow, type PictureYear } from "./year";

/** One lot east, and one lot south, in the city's own units. */
export const EAST = [24, 3] as const;
export const SOUTH = [-13, 10] as const;
/** The tallest building. */
export const TALL = 215;
/** How much of a lot is built on. */
const [A, B] = [0.13, 0.87];
const FLOOR = 8;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Building {
  day: number;
  /** Its lot, and its height when finished. */
  c: number;
  r: number;
  h: number;
  /** Which of its windows are lit, three to a floor. */
  lit: boolean[];
  /** The windows below this one are behind the two buildings in front of it. */
  from: number;
}
export interface Plan {
  year: PictureYear;
  weeks: number;
  buildings: Building[];
  /** Every lot of the year, built on or not. */
  lots: [c: number, r: number][];
  months: { name: string; c: number }[];
  /** The day with the tallest. */
  top: number;
  tall: number;
  /** How far its highest roof is above the first lot. */
  high: number;
}

const at = (c: number, r: number): [number, number] => [c * EAST[0] + r * SOUTH[0], c * EAST[1] + r * SOUTH[1]];
export const lotOf = (y: PictureYear, day: number): [c: number, r: number] => {
  const n = day + firstRow(y);
  return [Math.floor(n / 7), n % 7];
};

/** Where everything stands. Worked out once for a year, whatever look it is drawn in. */
export function planOf(year: PictureYear, tall = TALL): Plan {
  const first = firstRow(year);
  const lots: [number, number][] = year.days.map((_, i) => [Math.floor((i + first) / 7), (i + first) % 7]);
  const buildings = year.days.flatMap((d, day): Building[] => {
    if (!d) return [];
    const [c, r] = lots[day];
    const h = Math.max(4, (d.t / (year.most || 1)) * tall);
    // Which windows are lit is settled by the day itself, so they never flicker.
    let seed = (day + 1) * 7919;
    const lit = Array.from({ length: Math.max(0, Math.floor((h - 5) / FLOOR)) * 3 }, () => (seed = (seed * 16807 + 11) % 2147483647) / 2147483647 < d.late);
    return [{ day, c, r, h, lit, from: 0 }];
  });
  const heights = new Map(buildings.map((b) => [b.c * 7 + b.r, b.h]));
  for (const b of buildings) {
    if (b.r === 6) continue;
    const behind = Math.min((heights.get(b.c * 7 + b.r + 1) ?? 0) - 3, (heights.get((b.c + 1) * 7 + b.r + 1) ?? 0) - 12);
    b.from = Math.max(0, Math.min(b.lit.length, Math.floor((behind - 9.4) / FLOOR + 1) * 3));
  }
  // Back to front.
  buildings.sort((a, b) => a.r - b.r || a.c - b.c);
  const months = year.days.flatMap((_, i) => {
    const date = dateAt(year, i);
    return date.getDate() === 1 || i === 0 ? [{ name: MONTHS[date.getMonth()], c: (i + first) / 7 }] : [];
  });
  if (months.length > 1 && months[1].c - months[0].c < 2) months.shift();
  return { year, weeks: Math.ceil((year.days.length + first) / 7), buildings, lots, months, top: busiest(year), tall, high: Math.max(0, ...buildings.map((b) => b.h - at(b.c, b.r)[1])) };
}

/** How much room a city takes in its own units, and where its first lot is in that. */
export const extent = (p: Plan) => ({ w: p.weeks * EAST[0] + 7 * -SOUTH[0], h: p.weeks * EAST[1] + 7 * SOUTH[1] + p.tall, x: 7 * -SOUTH[0], y: p.tall });

/** Where the months are written: along the street in front. */
export const monthsAt = (p: Plan, x: number, y: number, k: number) =>
  p.months.map((m) => {
    const [a, b] = at(m.c, 8.8);
    return { name: m.name, x: x + a * k, y: y + b * k };
  });

export interface CityView {
  plan: Plan;
  m: Material;
  colors: Pick<Colors, "bg" | "fg" | "spot">;
  /** Where the first lot is, and how large one unit is. */
  x: number;
  y: number;
  k: number;
  /** The paper it is drawn on. */
  w: number;
  h: number;
  /** How many weeks are standing. */
  weeks?: number;
  /** Only this model's part is in color. */
  model?: number;
  /** Days that stand out, and how far everything else has stepped back. */
  glow?: readonly number[];
  dim?: number;
  /** How much of it is gone then. */
  fade?: number;
  /** Who stands on which day. Between two whole days it is on its way. Null for nobody. */
  walker?: number | null;
  /** The size of one pixel of the mascot. */
  size?: number;
  months?: boolean;
  /** False for a city without the land around it, in a box of its own. */
  ground?: boolean;
  /** The day that is red. Left out, it is the busiest; null for none. */
  hot?: number | null;
  /** How tall the monster has stood up, 0 to 1, and where it looks. */
  rise?: number;
  eyes?: readonly [number, number];
  /** Shadows fall, lights go on and the second ink lands a moment after the rest. */
  settle?: number;
  /** How far along the city its lines are drawn, where it is made of lines. */
  lines?: number;
}

const four = (g: Pen, fill: string, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) => {
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.lineTo(cx, cy);
  g.lineTo(dx, dy);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
};

/** On whole pixels, so that no seam shows between its rows. Its eyes are the color behind it, not whatever it stands in front of. */
export function mascotAt(g: Pen, x: number, y: number, s: number, fill: string, eyes?: string): void {
  const [left, top] = [(i: number) => Math.round(x + i * s), (j: number) => Math.round(y + j * s)];
  if (eyes) {
    g.fillStyle = eyes;
    g.fillRect(left(2), top(5), left(10) - left(2), top(9) - top(5));
  }
  g.fillStyle = fill;
  MASCOT.forEach((row, j) => {
    for (const run of row.matchAll(/#+/g)) g.fillRect(left(run.index), top(j), left(run.index + run[0].length) - left(run.index), top(j + 1) - top(j));
  });
}

/** The same animal, a hundred times the size, looking over the roofs. */
function monster(g: Pen, x: number, y: number, s: number, [front, side]: readonly [string, string], eyes: readonly [number, number]): void {
  const [dx, dy] = [s * 0.55, -s * 0.3];
  const empty = (i: number, j: number) => (MASCOT[j]?.[i] ?? ".") === ".";
  MASCOT.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c === ".") return;
      const [a, b] = [x + i * s, y + j * s];
      if (empty(i + 1, j)) four(g, side, a + s, b, a + s + dx, b + dy, a + s + dx, b + s + dy, a + s, b + s);
      if (empty(i, j - 1)) four(g, side, a, b, a + dx, b + dy, a + s + dx, b + dy, a + s, b);
    }),
  );
  const fills: Record<string, string> = { "#": front, o: "#FFF8E6", ":": "#4B0B12" };
  MASCOT.forEach((row, j) => {
    for (const run of row.matchAll(/#+|o+|:+/g)) {
      g.fillStyle = fills[run[0][0]];
      g.fillRect(x + run.index * s, y + j * s, run[0].length * s + 0.5, s + 0.5);
    }
  });
  g.fillStyle = "#1B0A0A";
  for (const e of [2, 8]) g.fillRect(x + (e + 0.5 + eyes[0] * 0.5) * s, y + (5.5 + eyes[1] * 0.5) * s, s, s);
}

const ease = (t: number) => 1 - (1 - t) ** 4;
/** Of one building: how much of its height is there when so many weeks are. */
const grown = (b: Building, weeks: number) => ease(clamp((weeks - b.c) / 5));

/** Shadows do not change while a camera moves, so a finished city's are one shape, kept. */
const shadows = new WeakMap<Plan, Path2D>();
function shadowOf(g: Pick<Pen, "moveTo" | "lineTo" | "closePath">, p: Plan, weeks: number): void {
  for (const b of p.buildings) {
    const h = b.h * grown(b, weeks);
    if (!h) continue;
    const [[x1, y1], [x2, y2]] = [at(b.c + A, b.r + B), at(b.c + B, b.r + A)];
    const [dx, dy] = [h * 0.5, h * 0.13];
    g.moveTo(x1, y1);
    g.lineTo(x1 + dx, y1 + dy);
    g.lineTo(x2 + dx, y2 + dy);
    g.lineTo(x2, y2);
    g.closePath();
  }
}
const grids = new WeakMap<Plan, Path2D>();
function gridOf(g: Pick<Pen, "moveTo" | "lineTo" | "closePath">, p: Plan): void {
  for (const [c, r] of p.lots) {
    g.moveTo(...at(c + 0.08, r + 0.92));
    g.lineTo(...at(c + 0.92, r + 0.92));
    g.lineTo(...at(c + 0.92, r + 0.08));
    g.lineTo(...at(c + 0.08, r + 0.08));
    g.closePath();
  }
}
/** Fill a shape that is the same in every frame. */
function keep(g: Pen, cache: WeakMap<Plan, Path2D>, p: Plan, draw: (to: Pick<Pen, "moveTo" | "lineTo" | "closePath">) => void): void {
  if (typeof Path2D === "undefined" || !("canvas" in g)) {
    g.beginPath();
    draw(g);
    return g.fill();
  }
  let path = cache.get(p);
  if (!path) {
    path = new Path2D();
    draw(path);
    cache.set(p, path);
  }
  (g as CanvasRenderingContext2D).fill(path);
}

/** A finished building's windows are the same shape in every frame, so that is kept too. */
const panes = new WeakMap<Building, [dark: Path2D, lit: Path2D]>();
function windowsOf(g: Pen, b: Building, shown: number, lit: boolean, whole: boolean, ax: number, ay: number, bx: number, by: number): void {
  const draw = (to: Pick<Pen, "moveTo" | "lineTo" | "closePath">, want: boolean, from = 0) => {
    for (let i = from; i < shown; i++) {
      if (b.lit[i] !== want) continue;
      const u = ((i % 3) + 0.5) / 3;
      const x = ax + (bx - ax) * u - 1.55;
      const y = ay + (by - ay) * u - 9.4 - Math.floor(i / 3) * FLOOR;
      to.moveTo(x, y);
      to.lineTo(x + 3.1, y);
      to.lineTo(x + 3.1, y + 4.4);
      to.lineTo(x, y + 4.4);
      to.closePath();
    }
  };
  if (whole || shown < b.lit.length || typeof Path2D === "undefined" || !("canvas" in g)) {
    g.beginPath();
    draw(g, lit, whole || shown < b.lit.length ? 0 : b.from);
    return g.fill();
  }
  let kept = panes.get(b);
  if (!kept) {
    kept = [new Path2D(), new Path2D()];
    draw(kept[0], false, b.from);
    draw(kept[1], true, b.from);
    panes.set(b, kept);
  }
  if (b.lit.includes(lit)) (g as CanvasRenderingContext2D).fill(kept[lit ? 1 : 0]);
}

/** Draws it, and says where the walker's feet are on the paper. */
export function drawCity(g: Pen, v: CityView): { x: number; y: number } | null {
  const { plan: p, m, colors, k, x: ox, y: oy } = v;
  const weeks = v.weeks ?? 99;
  const model = v.model ?? -1;
  const dim = v.dim ?? 0;
  const settle = v.settle ?? 1;
  const glow = new Set(v.glow);
  const back = (c: string) => mix(c, colors.bg, dim * (v.fade ?? 0.84));
  const lights = (c: string) => mix(m.dark ?? m.front, c, settle);
  const mat = dim > 0 ? { ...m, front: back(m.front), side: back(m.side), roof: back(m.roof), dark: m.dark && back(m.dark), lit: back(lights(m.lit)), stroke: m.stroke && back(m.stroke), over: m.over && ([back(m.over[0]), back(m.over[1])] as const) } : { ...m, lit: lights(m.lit) };
  const walker = v.walker === undefined ? p.top : v.walker;
  const hot = v.hot === undefined ? p.top : v.hot;
  const size = (v.size ?? 3.7) * k;

  if (m.monster && walker !== null) {
    const s = (v.size ?? 33) * k;
    const c = lotOf(p.year, Math.min(walker, p.year.days.length - 1));
    const along = c[0] + (walker % 1) / 7;
    const [mx, my] = at(along, -1.5);
    const top = oy + my * k - 10.3 * s;
    monster(g, Math.min(ox + mx * k - 6 * s, v.w - 12.8 * s), top + (1 - (v.rise ?? 1)) * 9 * s, s, m.monster.map((c) => mix(c, colors.bg, dim * 0.5)) as [string, string], v.eyes ?? [0, 0]);
  }
  if (m.ground && v.ground !== false) {
    // The horizon runs along the back of the city, to both edges of the paper.
    const line = (x: number) => oy + at(0, -0.6)[1] * k + ((x - ox) * EAST[1]) / EAST[0];
    four(g, m.ground, 0, line(0), v.w, line(v.w), v.w, v.h, 0, v.h);
  }

  g.save();
  g.translate(ox, oy);
  g.scale(k, k);
  const line = Math.max(0.7 / k, 0.85);
  g.fillStyle = m.grid;
  keep(g, grids, p, (to) => gridOf(to, p));
  if (m.shadow && settle > 0) {
    g.fillStyle = m.shadow;
    g.globalAlpha = (1 - dim * 0.8) * settle;
    if (weeks >= p.weeks + 5) keep(g, shadows, p, (to) => shadowOf(to, p, weeks));
    else {
      g.beginPath();
      shadowOf(g, p, weeks);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  const [left, right] = [-ox / k - 40, (v.w - ox) / k + 40];
  const block = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, from: number, to: number, front: string, side: string, roof: string, stroke?: string) => {
    if (!stroke) {
      four(g, front, ax, ay - from, bx, by - from, bx, by - to, ax, ay - to);
      four(g, side, bx, by - from, cx, cy - from, cx, cy - to, bx, by - to);
      four(g, roof, ax, ay - to, bx, by - to, cx, cy - to, dx, dy - to);
      return;
    }
    // Lines are what is left of the outline once the faces lie on it. Drawing them as lines takes twice as long.
    const t = line / 2;
    g.fillStyle = stroke;
    g.beginPath();
    g.moveTo(ax - t, ay - from + t);
    g.lineTo(bx, by - from + t);
    g.lineTo(cx + t, cy - from + t);
    g.lineTo(cx + t, cy - to - t);
    g.lineTo(dx, dy - to - t);
    g.lineTo(ax - t, ay - to - t);
    g.closePath();
    g.fill();
    if (to - from < line * 2) return;
    four(g, front, ax + t, ay - from - t, bx - t, by - from - t, bx - t, by - to + t, ax + t, ay - to + t);
    four(g, side, bx + t, by - from - t, cx - t, cy - from - t, cx - t, cy - to + t * 1.6, bx + t, by - to + t * 1.6);
    four(g, roof, ax + t * 2.6, ay - to - t, bx, by - to - t * 1.4, cx - t * 2.6, cy - to + t, dx, dy - to + t * 1.4);
  };
  const windows = k > 0.42;
  const build = (b: Building, chosen: boolean) => {
    const h = b.h * grown(b, weeks);
    const [ax, ay] = at(b.c + A, b.r + B);
    const [bx, by] = at(b.c + B, b.r + B);
    const [cx, cy] = at(b.c + B, b.r + A);
    const [dx, dy] = at(b.c + A, b.r + A);
    const day = p.year.days[b.day]!;
    const red = chosen || (b.day === hot && model < 0 && !glow.size);
    const drawn = clamp((v.lines ?? 1) * (p.weeks / 7 + 1) - b.c / 7);
    const ink = (to: string, face: string) => m.stroke && mix(face, to, drawn);
    // Under a red monster the busiest tower keeps its color, and what was asked for takes the monster's.
    const use = m.monster && (chosen || model >= 0) ? ([...m.monster, "#FF8A74"] as const) : m.hot;
    if (model >= 0) {
      const part = h * Math.min(1, (day.by?.[model] ?? 0) / day.t);
      if (part > 0.6) block(ax, ay, bx, by, cx, cy, dx, dy, 0, part, use[0], use[1], use[2], ink(m.stroke!, use[0]));
      if (h - part > 0.6) block(ax, ay, bx, by, cx, cy, dx, dy, part, h, mat.front, mat.side, mat.roof, ink(mat.stroke!, mat.front));
      return;
    }
    if (red) block(ax, ay, bx, by, cx, cy, dx, dy, 0, h, use[0], use[1], use[2], ink(m.stroke!, use[0]));
    else block(ax, ay, bx, by, cx, cy, dx, dy, 0, h, mat.front, mat.side, mat.roof, ink(mat.stroke!, mat.front));
    if (mat.over && !red && settle > 0) {
      // The second ink, a little too far to the right and down: over the first it goes dark,
      // over its own color it goes deep.
      const off = 3.2 * settle;
      g.globalAlpha *= settle;
      four(g, mat.over[0], ax + off, ay - h + off, bx + off, by - h + off, cx + off, cy - h + off, dx + off, dy - h + off);
      const [u, w] = [off * 0.5, off * 0.22];
      four(g, mat.over[1], ax + off + u, ay - h + w, bx, by - h, cx - u * 0.4, cy - h + off - w * 0.4, dx + off, dy - h + off);
      g.globalAlpha /= settle;
    }
    if (!windows) return;
    const shown = Math.max(0, Math.floor((h - 5) / FLOOR)) * 3;
    const pass = (lit: boolean, fill: string | null) => {
      if (!fill) return;
      g.fillStyle = fill;
      windowsOf(g, b, shown, lit, chosen, ax, ay, bx, by);
    };
    pass(false, red ? use[1] : mat.dark);
    pass(true, red ? lights(m.lit) : mat.lit);
  };
  for (const b of p.buildings) {
    if (b.c > weeks) continue;
    const [x] = at(b.c, b.r);
    if (x < left || x > right) continue;
    build(b, false);
  }
  // The days being looked for stand in front of everything that stepped back.
  if (dim > 0 && glow.size) {
    g.globalAlpha = dim;
    for (const b of p.buildings) if (glow.has(b.day)) build(b, true);
    g.globalAlpha = 1;
  }

  if (v.months !== false) {
    const c = g as CanvasRenderingContext2D;
    if ("fillText" in c) {
      g.globalAlpha = 1 - dim;
      g.fillStyle = colors.fg;
      c.font = `600 ${Math.max(13 / k, 13.5)}px Onest, "Onest fallback", sans-serif`;
      const every = Math.ceil(34 / k / (4.3 * EAST[0]));
      p.months.forEach((mo, i) => i % every === 0 && c.fillText(mo.name, ...at(mo.c, 8.8)));
      g.globalAlpha = 1;
    }
  }
  g.restore();
  if (walker === null || weeks < 1) return null;
  const feet = standing(p, walker, weeks);
  const on = { x: ox + feet.x * k, y: oy + feet.y * k };
  if (!m.monster) {
    const s = Math.max(2.8, size);
    mascotAt(g, on.x - 6 * s, on.y - 11 * s + 2 * k, s, colors.spot, colors.bg);
  }
  return on;
}

/** The middle of a roof, or of the ground on a day without work. Between two days, a step from one to the other. */
export function standing(p: Plan, day: number, weeks = 99): { x: number; y: number } {
  const on = (i: number) => {
    const [c, r] = lotOf(p.year, clamp(i, 0, p.year.days.length - 1));
    const b = p.buildings.find((x) => x.day === i);
    const [x, y] = at(c + 0.5, r + 0.5);
    return { x, y: y - (b ? b.h * grown(b, weeks) : 0) };
  };
  const whole = Math.floor(day);
  const t = day - whole;
  if (!t) return on(whole);
  const [from, to] = [on(whole), on(whole + 1)];
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 14 };
}
