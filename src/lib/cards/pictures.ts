// Three posters in looks of their own: the year as a city, as a creature and as a record.
// They are drawn by the same code that draws the site (src/lib/picture), from what a
// shared link can hold, so a friend who opens the link sees the same one.

import { fmtCompact } from "../format";
import { drawPicture } from "../picture";
import { drawCity, extent, monthsAt, planOf } from "../picture/city";
import { drawCreature } from "../picture/creature";
import { pictureOfShared } from "../picture/from";
import { SvgPen } from "../picture/pen";
import { DISC, drawDisc } from "../picture/roll";
import { busiest, dateAt, type PictureYear } from "../picture/year";
import { lookOf, type LookId } from "../themes";
import { called } from "../tokenYear/period";
import { fmtDay, includesLine, MONTH_SHORT, plural } from "../tokenYear/words";
import { card, SIZES, type Size } from "./frame";
import type { Palette } from "./palette";
import { block, cardFacts, GRID, totalLine } from "./parts";
import { busiestIndex, dayAt, type SharedYear } from "./shared";
import { drawText, fitSize, wrap, type Face } from "./type";

const inks = (id: LookId): Palette => {
  const { bg, fg, rest, spot } = lookOf(id).colors;
  return { paper: bg, ink: fg, day: rest, night: spot, gone: rest };
};
const title = (s: SharedYear) => (s.handle ? `@${s.handle} used ${totalLine(s)}` : totalLine(s));
const noun = (s: SharedYear) => called(s.period).span;
const whose = (s: SharedYear) => (s.handle ? `@${s.handle}’s ${noun(s)}` : `My ${noun(s)}`);

const altOf = (s: SharedYear, how: string) =>
  `${s.handle ? `@${s.handle}: ` : ""}${totalLine(s)}, over ${s.undated ? "at least " : ""}${plural(s.activeDays, "active day")}.${s.reported ? ` ${includesLine(s)}` : ""} ${how}`;
export const cityAlt = (s: SharedYear) => altOf(s, `Drawn as a city: every building is a day, taller when busier, and a giant red mascot looks over the busiest one, ${fmtDay(dayAt(s, busiestIndex(s)))} with ${fmtCompact(s.busiestTokens)}.`);
export const creatureAlt = (s: SharedYear) => altOf(s, `Drawn as one pixel creature grown from those figures: larger with more tokens, with a tooth and a stripe for each of ${plural(s.models, "model")} and an eye for each of ${plural(s.tools.length, "coding agent")}.`);
/** For the picture on a page, which is drawn in whatever look is worn. */
export const pictureAlt = (s: SharedYear) => altOf(s, `Drawn day by day. The busiest was ${fmtDay(dayAt(s, busiestIndex(s)))} with ${fmtCompact(s.busiestTokens)}.`);
export const discAlt = (s: SharedYear) => altOf(s, `Drawn as a record: every day is a groove, longer when busier, and the ${noun(s)} goes once around.`);

/** Small type, one line below the other, and where the last one stands. Going up, the last one stands at `y`. */
function notes(lines: string[], x: number, y: number, width: number, size: number, fill: string, o: { face?: Face; up?: boolean } = {}): string {
  const face = o.face ?? "text";
  const all = lines.flatMap((l) => (l ? wrap(l, face, size, width) : [""]));
  const from = o.up ? y - (all.length - 1) * size * 1.36 : y;
  return all.map((l, i) => drawText(l, x, from + i * size * 1.36, { face, size, fill })).join("");
}
const factsOf = (s: SharedYear) => {
  const f = cardFacts(s);
  return f.more ? [f.facts, f.more] : [f.facts];
};
const callFace = (command: string): Face => (command.startsWith("npx ") ? "mono" : "bold");

// ── the city ─────────────────────────────────────────────────────────────────

const part = (y: PictureYear, from: number, to: number): PictureYear => {
  const d = dateAt(y, from);
  const two = (n: number) => String(n).padStart(2, "0");
  return { ...y, start: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, days: y.days.slice(from, to) };
};

export function cityCard(s: SharedYear, size: Size, command: string): string {
  const { w, h } = SIZES[size];
  const G = GRID[size];
  const p = inks("city");
  const look = lookOf("city");
  const y = pictureOfShared(s);
  const names = (list: { name: string; x: number; y: number }[]) =>
    list.map((m) => (m.x < 6 || m.x > w - 50 ? "" : drawText(m.name, m.x, m.y, { face: "text", size: size === "wide" ? 17 : 24, fill: p.ink }))).join("");
  let art = "";
  if (size === "wide" || y.days.length < 120) {
    const pen = new SvgPen();
    const foot = size === "story" ? 190 : size === "tall" ? 130 : 0;
    const { months } = drawPicture(pen, "city", y, w, h, { stage: "hero", months: false, foot });
    art = pen.done() + names(months!);
  } else {
    // A whole year side by side would be small here, so the first half stands behind the second.
    const middle = Math.ceil(y.days.length / 2);
    const top = busiest(y);
    const halves = [part(y, 0, middle), part(y, middle, y.days.length)].map((half) => planOf(half));
    const e = halves.map(extent);
    const k = (w - 2 * 26) / Math.max(...e.map((x) => x.w));
    halves.forEach((plan, i) => {
      const pen = new SvgPen();
      const day = i ? top - middle : top;
      const has = day >= 0 && day < plan.year.days.length;
      const bottom = h - (size === "story" ? 210 : 92) - (1 - i) * (size === "story" ? 560 : 395);
      const [x0, y0] = [26 + e[i].x * k, bottom - (e[i].h - e[i].y) * k];
      drawCity(pen, { plan, m: look.material, colors: look.colors, x: x0, y: y0, k, w, h, walker: has ? day : null, hot: has ? day : null, size: 27, months: false });
      art += pen.done() + names(monthsAt(plan, x0, y0, k));
    });
  }
  const wide = size === "wide";
  const top = wide ? G.m - 4 : size === "story" ? 210 : G.m;
  const head = block(title(s), G.m, top, w - 2 * G.m, wide ? 170 : 330, { max: wide ? 74 : 104, face: "dela", fill: p.ink, leading: 1.14 });
  const small = wide ? 24 : 31;
  const says = notes([...factsOf(s), wide || !s.reported ? "Every building is a day. The monster stands over the busiest." : "Every building is a day."], G.m, head.bottom + small * 1.9, wide ? 690 : w - 2 * G.m, small, p.ink);
  const call = wide ? 30 : 42;
  return card(size, p, cityAlt(s), art + head.svg + says + drawText(command, G.m, h - (wide ? 34 : size === "story" ? 92 : 40), { face: callFace(command), size: fitSize(command, callFace(command), w - 2 * G.m, call), fill: p.ink }));
}

// ── the creature ─────────────────────────────────────────────────────────────

export function creatureCard(s: SharedYear, size: Size, command: string): string {
  const { w, h } = SIZES[size];
  const G = GRID[size];
  const p = inks("hatch");
  const y = pictureOfShared(s);
  const pen = new SvgPen();
  const wide = size === "wide";
  const floor = wide ? h - 46 : size === "story" ? h - 560 : h - 400;
  const text = wide ? 560 : w - 2 * G.m;
  const top = wide ? G.m : size === "story" ? 210 : G.m;
  const head = block(`${whose(s)}, hatched`, G.m, top, text, wide ? 220 : 250, { max: wide ? 96 : 128, face: "bagel", fill: p.ink, leading: 1 });
  const from = wide ? 30 : head.bottom + 30;
  drawCreature(pen, { year: y, x: wide ? 610 : G.m, y: from, w: wide ? 575 : w - 2 * G.m, h: floor - from, cap: wide ? 26 : 44 });
  const small = wide ? 25 : 32;
  const lines = [
    `${fmtCompact(s.tokens)} tokens made it this big.`,
    `${plural(s.models, "model")}: ${s.models === 1 ? "a tooth and a stripe" : "a tooth and a stripe each"}.`,
    `${plural(s.tools.length, "coding agent")}: ${s.tools.length === 1 ? "one eye" : "an eye each"}, open wider after 8pm.`,
  ];
  const at = wide ? head.bottom + 62 : floor + 74;
  const call = wide ? 30 : 42;
  return card(
    size,
    p,
    creatureAlt(s),
    `<rect x="-60" y="${floor - 2}" width="${w + 120}" height="${h - floor + 2}" fill="${lookOf("hatch").material.grid}"/>` +
      pen.done() +
      head.svg +
      notes(lines, G.m, at, text, small, p.ink, { face: "bold" }) +
      notes(factsOf(s), G.m, h - (wide ? 92 : size === "story" ? 190 : 124), text, wide ? 23 : 28, p.ink, { up: true }) +
      drawText(command, G.m, h - (wide ? 34 : size === "story" ? 92 : 40), { face: callFace(command), size: fitSize(command, callFace(command), text, call), fill: p.ink }),
  );
}

// ── the record ───────────────────────────────────────────────────────────────

export function discCard(s: SharedYear, size: Size, command: string): string {
  const { w, h } = SIZES[size];
  const G = GRID[size];
  const p = inks("tune");
  const pen = new SvgPen();
  const wide = size === "wide";
  const r = wide ? 300 : size === "story" ? 440 : 385;
  const [cx, cy] = wide ? [w - r - 38, h / 2] : [w / 2, size === "story" ? 1010 : 785];
  const y = pictureOfShared(s);
  drawDisc(pen, { year: y, x: cx, y: cy, r, ...DISC, plate: false });
  const text = wide ? 500 : w - 2 * G.m;
  const top = wide ? G.m : size === "story" ? 210 : G.m;
  const head = block(`${whose(s)} on one record`, G.m, top, text, wide ? 260 : 210, { max: wide ? 66 : 84, face: "anybody", fill: p.ink, leading: 1.04 });
  const small = wide ? 24 : 31;
  const circle = (q: number, fill: string) => `<circle cx="${cx}" cy="${cy}" r="${q}" fill="${fill}"/>`;
  const rim = planOf(y).months.map((m) => {
    const day = y.days.findIndex((_, i) => dateAt(y, i).getDate() === 1 && MONTH_SHORT[dateAt(y, i).getMonth()] === m.name);
    const a = (Math.max(0, day) / y.days.length) * 2 * Math.PI - Math.PI / 2 + 0.05;
    return drawText(m.name, cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93 + r * 0.018, { face: "text", size: r * 0.052, fill: DISC.late, anchor: "middle" });
  });
  const call = wide ? 30 : 42;
  const label = fmtCompact(s.tokens);
  const big = fitSize(label, "anybody", r * 0.52, r * 0.16);
  const keys = ["Every groove is a day, longer when busier.", "The pale ones were mostly after 8pm."];
  return card(
    size,
    p,
    discAlt(s),
    circle(r, DISC.disc) +
      pen.done() +
      rim.join("") +
      circle(r * 0.34, DISC.label) +
      drawText(label, cx, cy - r * 0.07, { face: "anybody", size: big, fill: DISC.disc, anchor: "middle" }) +
      drawText("tokens", cx, cy + r * 0.16, { face: "text", size: r * 0.075, fill: DISC.disc, anchor: "middle" }) +
      circle(r * 0.028, p.paper) +
      head.svg +
      notes(keys, G.m, head.bottom + small * 2, text, small, p.ink) +
      notes(factsOf(s), G.m, h - (wide ? 92 : size === "story" ? 190 : 124), text, wide ? 23 : 28, p.ink, { up: true }) +
      drawText(command, G.m, h - (wide ? 34 : size === "story" ? 92 : 40), { face: callFace(command), size: fitSize(command, callFace(command), text, call), fill: p.ink }),
  );
}
