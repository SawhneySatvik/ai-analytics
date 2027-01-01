// One year, nine pictures: whoever's it is and wherever it came from, every look can draw
// it, and every day somebody worked is in it.

import { describe, expect, it } from "vitest";

import { ingestSourceFiles } from "@/lib/browser/loaders";
import { decodeYear, encodeYear } from "@/lib/cards/code";
import { toShared } from "@/lib/cards/shared";
import pictures from "@/lib/landing/pictures.json";
import { drawPicture, planFor, type Scene } from "@/lib/picture";
import { traitsOf } from "@/lib/picture/creature";
import { lastYearOf, pictureOf, pictureOfShared } from "@/lib/picture/from";
import { SvgPen } from "@/lib/picture/pen";
import { drawRoll } from "@/lib/picture/roll";
import { pack, unpack, type PackedYear, type PictureYear } from "@/lib/picture/year";
import { readStats, recordOf, rowsOf, type Reading } from "@/lib/reported";
import { finalizeSnapshot } from "@/lib/snapshot";
import { mergeFiles } from "@/lib/sources/merge";
import { LOOKS, lookOf, type LookId } from "@/lib/themes";
import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import type { Snapshot } from "@/lib/types";
import { PROFILES, synthesize } from "../scripts/synth";
import { hostileSnapshot } from "./support/hostile";
import { claude, claudeUsage, reply } from "./support/logs";
import { someone } from "./support/people";
import { statsText } from "./support/stats";

const invented = Object.fromEntries(Object.entries(pictures as unknown as Record<string, PackedYear>).map(([id, p]) => [id, unpack(p)])) as Record<"ana" | "mia" | "kai", PictureYear>;
const linked = [1, 2, 3].map((n) => pictureOfShared(decodeYear(encodeYear(someone(n))!)!));
const sent = (y: PictureYear) => unpack(JSON.parse(JSON.stringify(pack(y))) as PackedYear);
const oneDay: PictureYear = { ...invented.mia, days: [invented.mia.days.find(Boolean)!], active: 1 };
const nothing: PictureYear = { ...invented.mia, days: Array(365).fill(null), models: [], tokens: 0, most: 0, active: 0 };

/** Everything drawn, as the boxes that were filled and with what. */
function rolled(y: PictureYear) {
  const boxes: { x: number; fill: string }[] = [];
  let fill = "";
  const g = { set fillStyle(c: string) { fill = c; }, get fillStyle() { return fill; }, fillRect: (x: number) => boxes.push({ x, fill }) } as unknown as SvgPen;
  drawRoll(g, { year: y, x: 0, y: 0, w: 1440, h: 400, paper: "paper", hole: "hole", mark: "mark", rest: "rest", months: false });
  return boxes.filter((b) => b.fill !== "paper");
}

describe("a year sent along with a page", () => {
  it("knows afterwards what it knew before, and no more", () => {
    for (const y of [...Object.values(invented), ...linked]) {
      const got = sent(y);
      expect(got.days.map((d) => d?.hours)).toEqual(y.days.map((d) => d?.hours));
      expect([got.start, got.active, got.most]).toEqual([y.start, y.active, y.most]);
      // A link holds shares of the whole, and adding them up again rounds.
      expect(got.tokens / y.tokens).toBeCloseTo(1, 9);
    }
    // A link does not say at which hours.
    expect(linked.every((y) => y.days.every((d) => d?.hours === undefined))).toBe(true);
  });

  it("has a hole in the roll for every day of work, also in a year from a link", () => {
    for (const y of [invented.ana, invented.mia, ...linked].map(sent)) expect(new Set(rolled(y).map((b) => b.x)).size).toBe(y.active);
  });
});

it("finds the last year of a very long history", () => {
  const messages = Array.from({ length: 200_000 }, (_, i) => ({ ts: i === 7 ? "2025-06-01T12:00:00Z" : "2024-06-01T12:00:00Z" }));
  expect(lastYearOf({ messages } as unknown as Snapshot)).toBe(2025);
  expect(lastYearOf({ messages: [] } as unknown as Snapshot)).toBe(0);
});

it("is the same animal on a card, in a link and on the site", async () => {
  // A link knows less: a day in 31 steps, whether most of it was late, and no model's part.
  const period = parsePeriod("2026", Date.parse("2027-01-15T12:00:00Z"))!;
  const people = await Promise.all([PROFILES.typical, PROFILES.bursts, PROFILES.small].map((p) =>
    ingestSourceFiles([...synthesize(p)].map(([relPath, text]) => ({ relPath, open: async () => new Blob([text]) })))));
  // The same year with two replies of five at another hour, so that days are partly late.
  const at = (snap: Snapshot, hour: number) => ({ ...snap, messages: snap.messages.map((m, i) => (i % 5 < 2 ? { ...m, ts: new Date(m.ts).setHours(hour) } : m)) });
  for (const snap of [...people.flatMap((p) => [p, at(p, 13), at(p, 22)]), hostileSnapshot(), hostileSnapshot(true)]) {
    // A card counts models with names that are not public as one, and the site tells them apart.
    const known = snap.messages.every((m) => !m.model.includes("zebra")) ? {} : { teeth: 0, stripes: [] };
    const link = pictureOfShared(decodeYear(encodeYear(toShared(buildTokenYear(snap, period), null)!)!)!);
    expect({ ...traitsOf(pictureOf(snap, period)), ...known }).toEqual({ ...traitsOf(link), ...known });
  }
});

it("calls a day late where a card does, also a day that only Claude Code knows all of", () => {
  // What the logs hold at noon and at night, and what Claude Code counted: up to half more, half, over half.
  const day = (d: number, noon: number, night: number, counted: number) => ({ d, noon, night, counted });
  const days = [day(1, 0, 2000, 3000), day(2, 0, 2600, 5200), day(3, 0, 3100, 6300), day(4, 1700, 1700, 3400), day(5, 2301, 2299, 4600), day(6, 1899, 2301, 8300), day(7, 28_889, 0, 28_889)];
  const when = (d: number, hour: number) => ({ timestamp: new Date(2026, 6, d, hour).toISOString() });
  const rows = days.flatMap(({ d, noon, night }) => [
    ...(noon ? [reply(`n${d}`, claudeUsage({ in: noon, out: 0 }), { line: when(d, 12), model: "claude-opus-5-5" })] : []),
    ...(night ? [reply(`e${d}`, claudeUsage({ in: night, out: 0 }), { line: when(d, 22), model: "claude-opus-5-5" })] : []),
  ]);
  const stats = statsText({ days: Object.fromEntries(days.map((d) => [`2026-07-0${d.d}`, { "claude-opus-5-5": d.counted }])), since: "2026-07-01", upto: "2026-07-07" });
  const snap = finalizeSnapshot([mergeFiles([claude(...rows)], { history: [], stats: recordOf(rowsOf(readStats(stats, 1) as Reading)) })]);
  const period = parsePeriod("2026", Date.parse("2027-01-15T12:00:00Z"))!;
  const late = (y: PictureYear) => y.days.filter(Boolean).map((d) => d!.late > 0.5);
  const here = pictureOf(snap, period);
  expect(here.days.filter(Boolean).map((d) => d!.t)).toEqual([3000, 5200, 6300, 3400, 4600, 8300, 28_889]);
  expect(late(here)).toEqual([true, true, false, false, false, true, false]);
  const shared = pictureOfShared(toShared(buildTokenYear(snap, period), null)!);
  expect(late(shared)).toEqual(late(here));
  // An ordinary day is 18% of the busiest here, and in steps the antennae come out one shorter.
  expect(traitsOf(here)).toEqual(traitsOf(shared));
});

it("draws a year of one day as one day, not as a wall", () => {
  const widest = (id: "hatch" | "tune", y: PictureYear) => {
    const pen = new SvgPen();
    const boxes: number[] = [];
    const fill = pen.fillRect.bind(pen);
    pen.fillRect = (x, top, w, h) => (w < 600 && boxes.push(w), fill(x, top, w, h));
    drawPicture(pen, id, y, 600, 300, { stage: "fill", days: true, months: false });
    return Math.max(...boxes);
  };
  for (const id of ["hatch", "tune"] as const) expect(widest(id, oneDay), id).toBeLessThan(120);
});

/** Everything that is filled, where and in which color. */
function boxesOf(id: LookId, y: PictureYear, w: number, h: number, scene: Scene) {
  const boxes: { x: number; top: number; w: number; fill: unknown }[] = [];
  const pen = new SvgPen();
  const fill = pen.fillRect.bind(pen);
  pen.fillRect = (x, top, bw, bh) => (boxes.push({ x: x + bw / 2, top, w: bw, fill: pen.fillStyle }), fill(x, top, bw, bh));
  return { boxes, drawn: drawPicture(pen, id, y, w, h, scene) };
}

it("draws the day that was asked for where it says that it is, also on the way there", () => {
  for (const id of ["hatch", "tune"] as const) for (const from of [undefined, [200, 0], [200, 0.5], [200, 1]] as const) {
    const focus = 120 + invented.ana.days.slice(120).findIndex(Boolean);
    const { boxes, drawn } = boxesOf(id, invented.ana, 1280, 720, { stage: "hero", zoom: 1, focus, from, glow: [focus], anchor: [0.72, 0.96], walker: null });
    const { colors } = lookOf(id);
    const asked = boxes.filter((b) => b.fill === (id === "hatch" ? colors.spot : colors.fg) && b.w > 2.5 && b.w < 30);
    expect(asked.some((b) => Math.abs(b.x - drawn.at(focus).x) < 3), `${id} from ${from}: drawn at ${asked.map((b) => Math.round(b.x))}, said ${Math.round(drawn.at(focus).x)}`).toBe(true);
  }
});

it("puts a bar for every day under an animal that is on a page of its own", () => {
  const { colors } = lookOf("hatch");
  for (const y of [invented.ana, linked[0]]) {
    const bars = (days: boolean) => boxesOf("hatch", y, 600, 300, { stage: "fill", days, months: false }).boxes.filter((b) => b.fill === colors.rest).length;
    expect(bars(true) - bars(false)).toBe(y.days.filter(Boolean).length);
  }
});

it("stands as on a wide page where only a scrollbar makes the paper narrow", () => {
  for (const { id } of LOOKS) {
    const x = (w: number, narrow?: boolean) => drawPicture(new SvgPen(), id, invented.ana, w, 900, { stage: "hero", zoom: 1, focus: 145, glow: [145], anchor: [0.72, 0.96], walker: null, narrow }).at(145).x / w;
    expect(Math.abs(x(806, false) - x(821)), id).toBeLessThan(0.01);
  }
});

it("brings the day that was asked for to the same place in every look, and the next one after it", () => {
  for (const { id } of LOOKS) for (const focus of [40, 120, 300]) {
    const at = (from: readonly [number, number] | undefined) => drawPicture(new SvgPen(), id, invented.ana, 1280, 720, { stage: "hero", zoom: 1, focus, from, glow: [focus], anchor: [0.72, 0.96], walker: null }).at(focus).x;
    expect(Math.abs(at(undefined) - 0.72 * 1280), `${id}, day ${focus}`).toBeLessThan(40);
    expect(Math.abs(at([200, 0]) - at(undefined)), `${id}, from day 200`).toBeGreaterThan(40);
  }
});

describe.each(LOOKS.map((l) => l.id))("%s", (look) => {
  it("draws any year on any paper, with numbers and nothing else", () => {
    for (const y of [invented.ana, invented.mia, invented.kai, sent(linked[0]), oneDay, nothing])
      for (const [w, h] of [[1440, 900], [390, 844], [320, 200]])
        for (const scene of [{}, { stage: "fill" as const }, { stage: "hero" as const, zoom: 1, focus: 3, glow: [0], dim: 0.7 }, { wire: true, walker: null }, { stage: "fill" as const, model: 0 }, { stage: "fill" as const, days: true }, { stage: "hero" as const, top: 300, beside: 1 }, { grow: 0.4, lines: 0.5, settle: 0.5 }]) {
          const g = new SvgPen();
          const { at, k } = drawPicture(g, look, y, w, h, scene);
          const out = g.done();
          expect(out, `${w}x${h} ${JSON.stringify(scene)}`).not.toMatch(/NaN|undefined|Infinity/);
          expect([at(0).x, at(0).y, k].every(Number.isFinite)).toBe(true);
        }
  });
});

it("gives every day of work a building, as tall as its part of the busiest", () => {
  for (const y of [invented.ana, invented.mia, invented.kai, linked[1]]) {
    const { buildings } = planFor(y);
    expect(buildings).toHaveLength(y.active);
    const byWork = [...buildings].sort((a, b) => y.days[a.day]!.t - y.days[b.day]!.t);
    for (let i = 1; i < byWork.length; i++) expect(byWork[i].h).toBeGreaterThanOrEqual(byWork[i - 1].h);
  }
});
