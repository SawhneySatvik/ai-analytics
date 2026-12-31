// The Type: a name earned from three measurements, bent by the hours of the day.

import { LONG_LEASH, NIGHTS, SPRINTS } from "../tokenYear/agentType";
import type { Axis, TokenYear } from "../tokenYear/types";
import { axisWords, fmtHour, TYPE_WORDS } from "../tokenYear/words";
import { card, mascot, MASCOT_H, MASCOT_W, SIZES, type Size } from "./frame";
import { drawSwell, TOP_LEVEL, type Mark } from "./lettering";
import { paletteOf, type Palette } from "./palette";
import { block, factsLine, fromLogs, GRID, hourKeys, strip } from "./parts";
import type { SharedYear } from "./shared";
import { drawText, fitSize, measure } from "./type";

const LAYOUT: Record<Size, { base: number; line: number; lineMax: number; axes: number; step: number; head: number }> = {
  wide: { base: 372, line: 424, lineMax: 36, axes: 496, step: 0, head: 25 },
  tall: { base: 610, line: 688, lineMax: 50, axes: 836, step: 98, head: 34 },
  story: { base: 850, line: 938, lineMax: 56, axes: 1116, step: 116, head: 38 },
};

/** Where a measurement sits between the two ends. The cut-off is always the middle. */
export function axisPosition(a: Axis): number {
  const cut = a.id === "leash" ? LONG_LEASH : a.id === "rhythm" ? SPRINTS : NIGHTS;
  const p =
    a.id === "leash"
      ? 0.5 + Math.log(Math.max(0.5, a.value) / cut) / Math.log(400)
      : a.value < cut ? (0.5 * a.value) / cut : 0.5 + (0.5 * (a.value - cut)) / (1 - cut);
  return Math.max(0.03, Math.min(0.97, p));
}

/** Charts of a day run from 6am, so an evening and the night after it stay together. */
const DAWN = 6;
export const clockHour = (i: number) => (i + DAWN) % 24;
export const isLate = (h: number) => h >= 20 || h < 5;

export function hourMarks(hours: number[]): Mark[] {
  const most = Math.max(...hours);
  return hours.map((_, i) => {
    const h = clockHour(i);
    return { level: hours[h] ? Math.max(1, Math.round((TOP_LEVEL * hours[h]) / most)) : 0, late: isLate(h) };
  });
}

/** The hours a day is read by, under the bars they name. */
export function hourAxis(left: number, width: number, y: number, size: number, fill: string): string {
  return [0, 6, 12, 18]
    .map((i) => {
      const h = clockHour(i);
      return drawText(h === 0 ? "midnight" : h === 12 ? "noon" : fmtHour(h), left + (width * i) / 24, y, { face: "bold", size, fill });
    })
    .join("");
}

const whoIs = (s: SharedYear) => `${s.handle ? `@${s.handle} is` : "I am"} ${TYPE_WORDS[s.type!].name}`;

export function typeAlt(y: TokenYear, s: SharedYear): string {
  const words = TYPE_WORDS[s.type!];
  return `${whoIs(s)}. ${words.line} ${y.type!.axes.map((a) => axisWords(a)).map((w) => `${w.verdict}: ${w.measured}.`).join(" ")}`;
}

function axis(a: Axis, x: number, y: number, width: number, head: number, p: Palette): string {
  const w = axisWords(a);
  const at = x + width * axisPosition(a);
  const mark = head * 0.72;
  const rail = y;
  let out = `<path d="M${x} ${rail}h${width}" stroke="${p.ink}" stroke-width="3"/><path d="M${x + width / 2} ${rail - 8}v16" stroke="${p.ink}" stroke-width="3"/>`;
  out += `<rect x="${(at - mark / 2).toFixed(1)}" y="${(rail - mark / 2).toFixed(1)}" width="${mark.toFixed(1)}" height="${mark.toFixed(1)}" fill="${a.id === "clock" && a.high ? p.night : p.day}" stroke="${p.paper}" stroke-width="4"/>`;
  // The end that fits is set in bold. Neither is when it was too close to call loudly.
  const close = Math.abs(axisPosition(a) - 0.5) < 0.06;
  out += drawText(w.ends[0], x, rail + head * 1.5, { face: a.high || close ? "text" : "bold", size: head, fill: p.ink });
  out += drawText(w.ends[1], x + width, rail + head * 1.5, { face: a.high && !close ? "bold" : "text", size: head, fill: p.ink, anchor: "end" });
  return out;
}

export function typeCard(y: TokenYear, s: SharedYear, size: Size, command: string, line?: string): string {
  const { w } = SIZES[size];
  const G = GRID[size];
  const L = LAYOUT[size];
  const p = paletteOf(s.type);
  const words = TYPE_WORDS[s.type!];
  const width = w - G.m * 2;
  const name = words.name.replace(/^The /, "").toUpperCase();

  // Two words share a line only on the wide card.
  const [first, second] = size === "wide" ? [name] : name.split(" ");
  const total = L.base - G.sky - (MASCOT_H + 2) * G.pixel - G.month;
  const under = second ? total * 0.34 : 0;
  const base = second ? L.base - under - 16 : L.base;
  const room = second ? total - under - 16 : total;
  const marks = hourMarks(y.hours);
  const top = drawSwell(first, marks, { x: G.m, width, base, low: room * 0.5, rise: room * 0.5, spread: 0.07, swell: 0.42 });
  let out = `<path d="${top.days}" fill="${p.day}"/><path d="${top.nights}" fill="${p.night}"/><path d="${top.letters}" fill="${p.ink}"/>`;
  if (second) out += `<path d="${drawSwell(second, [{ level: 0, late: false }], { x: G.m, width, base: L.base, low: under, rise: 0 }).letters}" fill="${p.ink}"/>`;

  // The mascot stands on the busiest hour.
  const peak = marks.findIndex((m) => m.level === TOP_LEVEL);
  const mw = MASCOT_W * G.pixel;
  const mx = Math.max(G.m, Math.min(w - G.m - mw, top.tips[peak].x - mw / 2));
  const my = top.tips[peak].y - MASCOT_H * G.pixel;
  out += mascot(mx, my, G.pixel, p.ink);
  const note = `Most prompts: ${fmtHour(clockHour(peak))} to ${fmtHour(clockHour(peak + 1))}`;
  const noteW = measure(note, "bold", G.month);
  const pad = G.pixel * 2.5;
  const right = mx + mw + pad + noteW <= w - G.m;
  out += drawText(note, right ? mx + mw + pad : mx - pad, my + MASCOT_H * G.pixel * 0.62, { face: "bold", size: G.month, fill: p.ink, anchor: right ? "start" : "end" });
  out += hourAxis(G.m, width, L.base + G.month * 1.35, G.month, p.ink);

  out += block(line ?? words.line, G.m, L.line, width, L.lineMax * (size === "wide" ? 1.1 : 2.2), { max: L.lineMax, fill: p.ink }).svg;

  y.type!.axes.forEach((a, i) => {
    const measured = axisWords(a).measured;
    if (size === "wide") {
      const col = (width - 80) / 3;
      const x = G.m + i * (col + 40);
      out += axis(a, x, L.axes, col, L.head * 0.88, p);
      out += drawText(measured, x, L.axes + L.head * 2.35, { face: "text", size: fitSize(measured, "text", col, 23), fill: p.ink });
    } else {
      const railW = width * 0.44;
      const yy = L.axes + i * L.step;
      out += axis(a, G.m, yy, railW, L.head * 0.8, p);
      out += block(measured, G.m + railW + 48, yy - L.head * 0.6, width - railW - 48, L.head * 2.4, { max: L.head * 0.9, fill: p.ink, leading: 1.14 }).svg;
    }
  });
  const left = fromLogs(y);
  out += strip(size, p, { line: whoIs(s), ...(left ? { facts: `Prompts and hours ${left}`, more: factsLine(s) } : { facts: factsLine(s) }), command, keys: hourKeys(p) });
  return card(size, p, typeAlt(y, s), out);
}
