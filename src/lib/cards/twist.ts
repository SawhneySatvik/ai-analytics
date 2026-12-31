// The Plot twist: one true sentence, standing on the evidence for it.

import { fmtNum } from "../format";
import { called } from "../tokenYear/period";
import type { TokenYear, Twist } from "../tokenYear/types";
import { fmtDay, fmtHour, pct, twistWords } from "../tokenYear/words";
import { card, mascot, MASCOT_H, MASCOT_W, SIZES, type Size } from "./frame";
import { TOP_LEVEL } from "./lettering";
import { PALETTES, type Palette } from "./palette";
import { block, dates, factsLine, GRID, hourKeys, strip, type Key } from "./parts";
import { dayAt, type SharedYear } from "./shared";
import { clockHour, hourAxis, hourMarks, isLate } from "./typeCard";
import { capHeight, drawText, fitSize } from "./type";

type Evidence =
  | { kind: "bars"; axis: "days" | "hours"; levels: number[]; on: (i: number) => boolean; focus: number; key: string }
  | { kind: "parts"; parts: { share: number; value: string; label: string; on: boolean }[] };

/** What to draw under each claim. */
export function evidence(t: Twist, y: TokenYear, s: SharedYear): Evidence {
  const n = (k: string) => Number(t.values[k]);
  const at = (date: string) => s.days.findIndex((_, i) => dayAt(s, i) === date);
  const levels = s.days.map((d) => d.level);
  const days = (key: string, on: (i: number) => boolean, focus: number): Evidence => ({ kind: "bars", axis: "days", levels, on, focus, key });
  const peak = levels.indexOf(TOP_LEVEL);
  const hours = (from: number, count: number): Evidence => {
    const list = hourMarks(y.hours).map((m) => m.level);
    const on = (i: number) => (clockHour(i) - from + 24) % 24 < count;
    const best = list.reduce((b, l, i) => (on(i) && (b < 0 || l > list[b]) ? i : b), -1);
    return { kind: "bars", axis: "hours", levels: list, on, focus: best, key: `${from ? fmtHour(from) : "midnight"} to ${fmtHour((from + count) % 24)}` };
  };
  const split = (share: number, a: [string, string], b: [string, string]): Evidence => ({
    kind: "parts",
    parts: [{ share, value: a[0], label: a[1], on: true }, { share: 1 - share, value: b[0], label: b[1], on: false }],
  });
  switch (t.id) {
    case "singleDay":
    case "oneDay":
    case "longestRun":
    case "roundTheClock": {
      const i = at(String(t.values.date));
      return days(fmtDay(String(t.values.date)), (j) => j === i, i);
    }
    case "halfInDays": {
      const count = n("days");
      const kept = new Set([...y.days].sort((a, b) => b.tokens - a.tokens || (a.date < b.date ? -1 : 1)).slice(0, count).map((d) => d.date));
      return days("half of the tokens", (i) => kept.has(dayAt(s, i)), peak);
    }
    case "lateBloom": {
      const from = at(String(t.values.date));
      return days("the second half", (i) => i >= from, peak >= from ? peak : from);
    }
    case "vanished": {
      const [from, back] = [at(String(t.values.from)), at(String(t.values.back))];
      return days("gone", (i) => i > from && i < back, Math.round((from + back) / 2));
    }
    case "unbroken": {
      const [from, to] = [at(String(t.values.from)), at(String(t.values.to))];
      return days("the streak", (i) => i >= from && i <= to, levels.reduce((b, l, i) => (i >= from && i <= to && l > levels[b] ? i : b), from));
    }
    case "weekends": {
      const weekend = (i: number) => [0, 6].includes(new Date(`${dayAt(s, i)}T12:00:00`).getDay());
      return days("weekends", weekend, levels.reduce((b, l, i) => (weekend(i) && (b < 0 || l > levels[b]) ? i : b), -1));
    }
    case "afterMidnight":
      return hours(0, 5);
    case "window":
      return hours(n("from"), n("hours"));
    case "oneHour":
      return hours(n("hour"), 1);
    case "helpers":
      return split(n("share"), [pct(n("share")), "My agent's agents"], [pct(1 - n("share")), "My agent"]);
    case "bothSides": {
      const both = new Set(y.days.filter((d) => d.tools > 1).map((d) => d.date));
      const on = (i: number) => both.has(dayAt(s, i));
      return days("rival agents, same day", on, levels.reduce((b, l, i) => (on(i) && (b < 0 || l > levels[b]) ? i : b), -1));
    }
    case "rereading":
      return split(n("ratio") / (n("ratio") + 1), [fmtNum(Math.round(n("ratio"))), "Read from cache"], ["1", "Written"]);
    case "loyal":
    case "switches": {
      const top = y.models.slice(0, t.id === "loyal" ? 1 : 4);
      const rest = 1 - top.reduce((sum, m) => sum + m.share, 0);
      const parts = top.map((m, i) => ({ share: m.share, value: pct(m.share), label: m.label, on: t.id === "loyal" || i % 2 === 0 }));
      if (rest > 0.001) parts.push({ share: rest, value: pct(rest), label: `${y.models.length - top.length} more`, on: false });
      return { kind: "parts", parts };
    }
  }
}

/** What the coloured bars are, in the colours they are drawn in. */
function keysFor(e: Evidence, p: Palette): Key[] {
  if (e.kind === "parts") return [];
  if (e.axis === "days") return [[p.day, e.key]];
  const lit = e.levels.flatMap((l, i) => (l && e.on(i) ? [isLate(clockHour(i))] : []));
  return new Set(lit).size > 1 ? hourKeys(p) : [[lit[0] ? p.night : p.day, e.key]];
}

const LAYOUT: Record<Size, { top: number; words: number; max: number; detail: number; bars: number }> = {
  wide: { top: 56, words: 210, max: 92, detail: 30, bars: 170 },
  tall: { top: 84, words: 470, max: 132, detail: 42, bars: 330 },
  story: { top: 260, words: 440, max: 126, detail: 46, bars: 420 },
};

function draw(e: Evidence, s: SharedYear, size: Size, p: Palette): string {
  const G = GRID[size];
  const width = SIZES[size].w - G.m * 2;
  const H = LAYOUT[size].bars;
  let out = "";
  if (e.kind === "parts") {
    const h = H * 0.86;
    let x = G.m;
    // One size for every figure that has room, small enough for a hanging y.
    const sizes = e.parts.map((q) => fitSize(q.value, "bold", width * q.share - G.month * 1.6, h * 0.5)).filter((z) => z >= G.month);
    const figure = Math.min(...sizes);
    e.parts.forEach((part) => {
      const w = Math.max(3, width * part.share);
      out += `<rect x="${x.toFixed(1)}" y="${(G.base - h).toFixed(1)}" width="${Math.max(2, w - 4).toFixed(1)}" height="${h.toFixed(1)}" fill="${part.on ? p.day : p.ink}"/>`;
      if (fitSize(part.value, "bold", w - G.month * 1.6, h * 0.5) >= G.month) out += drawText(part.value, x + G.month * 0.8, G.base - Math.max(G.month * 0.8, figure * 0.34), { face: "bold", size: figure, fill: p.paper, tracking: -0.02 });
      const label = fitSize(part.label, "bold", w - 10, G.month);
      if (label >= G.month * 0.8) out += drawText(part.label, x, G.base + G.month * 1.35, { face: "bold", size: label, fill: p.ink });
      else if (part === e.parts[e.parts.length - 1]) out += drawText(part.label, G.m + width, G.base + G.month * 1.35, { face: "bold", size: G.month, fill: p.ink, anchor: "end" });
      x += w;
    });
    // The mascot sits on the part the sentence is about.
    const px = G.pixel;
    return out + mascot(G.m + Math.max(0, (width * e.parts[0].share) / 2 - (MASCOT_W * px) / 2), G.base - h - MASCOT_H * px, px, p.ink);
  }
  const cell = width / e.levels.length;
  const gap = cell > 6 ? cell * 0.22 : cell * 0.18;
  let quiet = "";
  let loud = "";
  let night = "";
  e.levels.forEach((l, i) => {
    if (!l) return;
    const h = (H * l) / TOP_LEVEL;
    const d = `M${(G.m + i * cell).toFixed(2)} ${(G.base - h).toFixed(1)}h${(cell - gap).toFixed(2)}V${G.base}h-${(cell - gap).toFixed(2)}z`;
    if (e.on(i) && e.axis === "hours" && isLate(clockHour(i))) night += d;
    else if (e.on(i)) loud += d;
    else quiet += d;
  });
  out += `<path d="${quiet}" fill="${p.ink}" opacity=".42"/><path d="${loud}" fill="${p.day}"/><path d="${night}" fill="${p.night}"/>`;
  // A stretch with nothing in it is marked along the ground.
  const lit = e.levels.map((_, i) => i).filter((i) => e.on(i));
  const empty = !loud && !night;
  if (empty && lit.length) out += `<rect x="${(G.m + lit[0] * cell).toFixed(1)}" y="${G.base - 6}" width="${(lit.length * cell).toFixed(1)}" height="6" fill="${p.day}"/>`;
  const px = G.pixel;
  const mw = MASCOT_W * px;
  const mx = Math.max(G.m, Math.min(G.m + width - mw, G.m + (e.focus + 0.5) * cell - gap / 2 - mw / 2));
  const under = e.levels.filter((_, i) => G.m + (i + 1) * cell > mx + px && G.m + i * cell < mx + mw - px);
  const feet = G.base - (H * Math.max(0, ...under)) / TOP_LEVEL - (empty ? 6 : 0);
  out += mascot(mx, feet - MASCOT_H * px, px, p.ink);
  out += e.axis === "days" ? dates(s, G.m, G.m + width, G.base + G.month * 1.35, cell, G.month, p.ink) : hourAxis(G.m, width, G.base + G.month * 1.35, G.month, p.ink);
  return out;
}

export function twistAlt(t: Twist, s: SharedYear): string {
  const w = twistWords(t, "me");
  return `Plot twist${s.handle ? ` for @${s.handle}` : ""}: ${w.headline} ${w.detail}`;
}

export function twist(y: TokenYear, s: SharedYear, size: Size, command: string, detail?: string): string {
  const G = GRID[size];
  const L = LAYOUT[size];
  const p = PALETTES[s.type];
  const t = y.twists[0];
  const words = twistWords(t, "me");
  const width = SIZES[size].w - G.m * 2;
  const head = block(words.headline, G.m, L.top, width, L.words, { max: L.max, fill: p.ink, leading: 1.02 });
  const gap = L.detail * 0.9;
  const say = block(detail ?? words.detail, G.m, head.bottom + gap + capHeight("text", L.detail) * 0.4, width, L.detail * 2.4, { max: L.detail, fill: p.ink, face: "text", leading: 1.24 });
  const proof = evidence(t, y, s);
  const line = `The plot twist of ${s.handle ? `@${s.handle}'s` : "my"} ${called(s.period).title}`;
  const out = head.svg + say.svg + draw(proof, s, size, p) + strip(size, p, { line, facts: factsLine(s), command, keys: keysFor(proof, p) });
  return card(size, p, twistAlt(t, s), out);
}
