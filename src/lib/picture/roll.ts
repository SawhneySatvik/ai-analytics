// The year as a punched paper roll, as in a player piano: a column for every day, a row
// for every hour, and a hole wherever there was work. And the same year as a record.

import { clamp, type Pen } from "./pen";
import { busiest, dateAt, type PictureYear } from "./year";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** From the top: late evening, down to just after midnight. */
const ROWS = 24;

export interface RollView {
  year: PictureYear;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Paper, holes, holes that do not count now, and the day that is being played. */
  paper: string;
  hole: string;
  rest: string;
  mark: string;
  /** The track of each hour, where nothing was punched. */
  track?: string;
  /** How many weeks are punched. */
  weeks?: number;
  model?: number;
  glow?: readonly number[];
  /** Where the needle is, in days. Null without one. */
  at?: number | null;
  /** 1 shows the whole year; larger is closer, with `at` at this part of the width. */
  zoom?: number;
  center?: number;
  months?: boolean;
  /** Room at both ends. */
  pad?: number;
}

/** Where its first day is. Coming closer, the day being played moves to where it can be looked at. */
export const rollStart = (w: number, pad: number, step: number, zoom: number, at: number | null, center = 0.5) =>
  pad + (zoom > 1 && at !== null ? (w * center - pad - at * step) * clamp((zoom - 1) / 1.5) : 0);

export function drawRoll(g: Pen, v: RollView): void {
  const { year: y } = v;
  const n = y.days.length;
  const pad = v.pad ?? 30;
  const zoom = v.zoom ?? 1;
  const step = ((v.w - 2 * pad) / n) * zoom;
  const foot = v.months === false ? 14 : 44;
  const row = (v.h - 20 - foot) / ROWS;
  const at = v.at === undefined ? busiest(y) : v.at;
  const x0 = v.x + rollStart(v.w, pad, step, zoom, at, v.center);
  const model = v.model ?? -1;
  const glow = new Set(v.glow);
  g.fillStyle = v.paper;
  g.fillRect(v.x, v.y, v.w, v.h);
  // Without them the hours somebody sleeps through look like a picture that did not load.
  if (v.track) {
    g.fillStyle = v.track;
    for (let q = 0; q < ROWS; q++) g.fillRect(v.x, v.y + 20 + q * row, v.w, Math.max(1, row - 1.6));
  }
  y.days.forEach((d, i) => {
    // In a year of one day a hole is still a hole, and it is under the needle.
    const w = Math.min(Math.max(1.5, step * 0.84), 40);
    const x = x0 + i * step + Math.max(0, step * 0.42 - w / 2);
    if (!d || i / 7 > (v.weeks ?? 99) || x < v.x - step || x > v.x + v.w) return;
    const counts = model >= 0 ? (d.by?.[model] ?? 0) > 0 : !glow.size || glow.has(i);
    g.fillStyle = !counts ? v.rest : glow.has(i) || (i === Math.round(at ?? -1) && model < 0 && !glow.size) ? v.mark : v.hole;
    if (d.hours !== undefined) {
      for (let q = 0; q < ROWS; q++) if (d.hours & (1 << q)) g.fillRect(x, v.y + 20 + (ROWS - 1 - q) * row, w, Math.max(1, row - 1.6));
    } else {
      // A link does not say at which hours. Then a day has more holes the busier it was.
      const holes = Math.max(1, Math.round((d.t / y.most) * ROWS));
      const from = Math.floor((ROWS - holes) / 2);
      for (let q = from; q < from + holes; q++) g.fillRect(x, v.y + 20 + q * row, w, Math.max(1, row - 1.6));
    }
  });
  if (at !== null && v.at !== undefined) {
    g.fillStyle = v.mark;
    g.fillRect(x0 + at * step + step * 0.42 - 1, v.y, 2, v.h);
  }
  const c = g as CanvasRenderingContext2D;
  if (v.months !== false && "fillText" in c) {
    g.fillStyle = v.mark;
    c.font = '600 14px Onest, "Onest fallback", sans-serif';
    const marks = y.days.flatMap((_, i) => (dateAt(y, i).getDate() === 1 ? [i] : []));
    const every = Math.ceil(38 / (30.4 * step));
    marks.forEach((i, j) => {
      const x = x0 + i * step;
      if (j % every === 0 && x > v.x + 4 && x < v.x + v.w - 24) c.fillText(MONTHS[dateAt(y, i).getMonth()], x, v.y + v.h - 16);
    });
  }
}

/** A day as a groove on the record: where it starts and ends, and how far round it is. */
export function grooves(y: PictureYear): { day: number; angle: number; length: number; late: boolean }[] {
  return y.days.flatMap((d, day) => (d ? [{ day, angle: (day / y.days.length) * 2 * Math.PI - Math.PI / 2, length: Math.max(0.03, d.t / (y.most || 1)), late: d.late > 0.5 }] : []));
}
/** A black record with the year once around it. */
export const DISC = { disc: "#1C0A06", day: "#FF4F2E", late: "#FFD9CF", label: "#F1F5F2" } as const;

export interface DiscView {
  year: PictureYear;
  x: number;
  y: number;
  r: number;
  disc: string;
  day: string;
  late: string;
  /** How far round it has turned, in radians. */
  turn?: number;
  /** Whole on a canvas; a card is given its circle by whoever draws it. */
  plate?: boolean;
}
/** Every day is a groove from the label out, longer when busier. */
export function drawDisc(g: Pen, v: DiscView): void {
  const c = g as CanvasRenderingContext2D;
  if (v.plate !== false && "arc" in c) {
    g.fillStyle = v.disc;
    g.beginPath();
    c.arc(v.x, v.y, v.r, 0, 7);
    g.fill();
  }
  const half = (Math.PI / v.year.days.length) * 0.72;
  for (const late of [false, true]) {
    g.fillStyle = late ? v.late : v.day;
    g.beginPath();
    for (const s of grooves(v.year)) {
      if (s.late !== late) continue;
      const a = s.angle + (v.turn ?? 0);
      const [r1, r2] = [v.r * 0.4, v.r * (0.4 + 0.48 * s.length)];
      const p = (r: number, t: number) => [v.x + Math.cos(t) * r, v.y + Math.sin(t) * r] as const;
      g.moveTo(...p(r1, a - half));
      g.lineTo(...p(r2, a - half));
      g.lineTo(...p(r2, a + half));
      g.lineTo(...p(r1, a + half));
      g.closePath();
    }
    g.fill();
  }
}
