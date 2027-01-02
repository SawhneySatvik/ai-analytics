// Versus: two years meet on one calendar, and seven rounds settle it. The result is
// the headline. Only the first round is about volume, and two reward stopping.

import { fmtCompact, fmtNum } from "../format";
import type { AgentTypeId } from "../tokenYear/types";
import { pct, plural } from "../tokenYear/words";
import { card, mascot, MASCOT_H, MASCOT_W, OVERSCAN, SIZES, type Size } from "./frame";
import { drawSwell, TOP_LEVEL, type Mark } from "./lettering";
import { PALETTES, paletteOf, type Palette } from "./palette";
import { block, datesLine } from "./parts";
import { dayAt, type SharedYear } from "./shared";
import { capHeight, drawText, fitSize, measure } from "./type";

export interface Round {
  label: string;
  a: string;
  b: string;
  /** 0 for a tie, and for a round that cannot be judged. */
  winner: "a" | "b" | 0;
}
export interface Verdict {
  rounds: Round[];
  a: number;
  b: number;
  names: [string, string];
  line: string;
}

/**
 * Share of the dates printed on the card with no activity. Unknown when logs are
 * missing: a deleted day is not a day off.
 */
function daysOff(s: SharedYear): number | null {
  if (s.gaps) return null;
  let span = 0;
  s.days.forEach((_, i) => {
    const day = dayAt(s, i);
    if (day >= s.first && day <= s.last) span++;
  });
  return 1 - s.activeDays / Math.max(1, span);
}

/** Said for a figure that the logs left cannot tell. Nobody wins that round, and it is no tie. */
export const UNKNOWN = "unknown";
const LOGS_ONLY = new Set(["From cache", "Longest run", "Done by 8pm"]);

export function versus(a: SharedYear, b: SharedYear): Verdict {
  const measures: [string, (s: SharedYear) => number | null, (v: number) => string][] = [
    ["Tokens", (s) => s.tokens, fmtCompact],
    ["Longest streak", (s) => s.streak, (v) => plural(v, "day")],
    ["From cache", (s) => s.cacheHitRate, pct],
    ["Models tried", (s) => s.models, fmtNum],
    // The most work done on a single prompt.
    ["Longest run", (s) => s.longestRun, (v) => plural(v, "reply", "replies")],
    // Share of days with no agent at all.
    ["Touched grass", daysOff, pct],
    ["Done by 8pm", (s) => 1 - s.lateShare, pct],
  ];
  // Judged as printed: two figures that read the same are a tie.
  const logs = [a, b].every((s) => s.type); // hours, cache and runs are only in logs
  const rounds = measures.map(([label, of, print]): Round => {
    const [x, y] = !logs && LOGS_ONLY.has(label) ? [a, b].map((s) => (s.type ? of(s) : null)) : [of(a), of(b)];
    const [px, py] = [x, y].map((v) => (v == null ? UNKNOWN : print(v)));
    const mark = (text: string, s: SharedYear) => (label === "Tokens" && s.reported ? `${text}*` : text);
    return { label, a: mark(px, a), b: mark(py, b), winner: x == null || y == null || px === py ? 0 : x > y ? "a" : "b" };
  });
  const won = (who: "a" | "b") => rounds.filter((r) => r.winner === who).length;
  const [na, nb] = [won("a"), won("b")];
  const names: [string, string] = [a.handle ? `@${a.handle}` : "Player one", b.handle ? `@${b.handle}` : "Player two"];
  const [first, second] = na >= nb ? names : [names[1], names[0]];
  const line = na === nb ? `Dead heat: ${names[0]} ${na}, ${names[1]} ${nb}` : `${first} beats ${second}, ${Math.max(na, nb)} to ${Math.min(na, nb)}`;
  return { rounds, a: na, b: nb, names, line };
}

/** Two people of one type would get one colour, so the second takes its night or day twin. */
const TWIN: Record<AgentTypeId, AgentTypeId> = {
  editor: "lamplighter",
  lamplighter: "editor",
  firefighter: "crammer",
  crammer: "firefighter",
  dispatcher: "lighthouse",
  lighthouse: "dispatcher",
  launch: "storm",
  storm: "launch",
};

/** Both years on the same calendar, so a week sits above the same week. */
export function align(a: SharedYear, b: SharedYear): [Mark[], Mark[]] {
  const span = (s: SharedYear) => [s.start, dayAt(s, s.days.length - 1)];
  const [from, to] = [[a, b].map((s) => span(s)[0]).sort()[0], [a, b].map((s) => span(s)[1]).sort()[1]];
  const place = (s: SharedYear): Mark[] => {
    const out: Mark[] = [];
    for (let i = 0; ; i++) {
      const date = dayAt({ start: from }, i);
      if (date > to) return out;
      const j = i - lead(s);
      out.push(s.days[j] ?? { level: 0, late: false });
    }
  };
  const lead = (s: SharedYear) => {
    let i = 0;
    while (dayAt({ start: from }, i) < s.start) i++;
    return i;
  };
  return [place(a), place(b)];
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const apart = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const luminous = (hex: string) => rgb(hex).reduce((n, v, k) => n + v * [0.3, 0.6, 0.1][k], 0) > 128;

export const BOARD = "#16131F";

/** Two people of the same type still get a colour each. */
export const palettesFor = (a: AgentTypeId | null, b: AgentTypeId | null): [Palette, Palette] => {
  const [x, y] = [a ?? "editor", b ?? "editor"];
  return [paletteOf(x), PALETTES[x === y ? TWIN[y] : y]];
};

/**
 * The colour each person is written in on the dark board. Where two are alike, the
 * one on a night palette answers with its other bar, which is always a light colour.
 */
export function boardColours(pa: Palette, pb: Palette): [string, string] {
  const own = (p: Palette) => (luminous(p.paper) ? p.paper : p.night);
  if (apart(own(pa), own(pb)) > 60) return [own(pa), own(pb)];
  return luminous(pb.paper) ? [pa.day, own(pb)] : [own(pa), pb.day];
}
const CHALK = "#FFFFFF";

const LAYOUT: Record<Size, { m: number; from: number; to: number; sky: number; foot: number; score: number; name: number; small: number; head: number }> = {
  wide: { m: 44, from: 212, to: 456, sky: 34, foot: 34, score: 118, name: 32, small: 22, head: 52 },
  tall: { m: 60, from: 322, to: 1000, sky: 56, foot: 100, score: 150, name: 46, small: 30, head: 74 },
  story: { m: 64, from: 560, to: 1310, sky: 240, foot: 300, score: 170, name: 50, small: 33, head: 78 },
};

/** For a link's picture, seen a few hundred pixels wide: who won, and two years. The rounds are behind the link. */
const TEASER = { ...LAYOUT.wide, from: 236, to: 440, score: 150, name: 50, small: 30, head: 84 };

/** How each round is won, for anyone who asks. */
export const ROUND_NOTES = "The higher figure wins each round. From cache is the share of what the agents read that was cached. Longest run is the most replies, subagents included, before the person typed or answered anything. Touched grass is days without any agent, between the first day counted and the last. Done by 8pm is prompts typed between 5am and 8pm.";
/** Why the two scores do not make seven, or nothing when they do. */
export const tieNote = (v: Verdict) => {
  const open = v.rounds.filter((r) => !r.winner);
  const unplayed = open.filter((r) => [r.a, r.b].includes(UNKNOWN)).length;
  const tied = open.length - unplayed;
  return [tied ? `${plural(tied, "round")} tied` : "", unplayed ? `${tied ? unplayed : plural(unplayed, "round")} not played` : ""].filter(Boolean).join(", ");
};
/** What the star next to a total means. */
export const starNote = (a: SharedYear, b: SharedYear) => (a.reported || b.reported ? "* includes tokens Claude Code reports for days without logs" : "");
/** Everything a match says about its figures, after the rounds. */
export const matchNotes = (a: SharedYear, b: SharedYear) => (starNote(a, b) ? `${ROUND_NOTES} ${starNote(a, b).replace("* includes", "A star marks a total that includes")}, which are in no other round but the streak and the models.` : ROUND_NOTES);
/** Each year is drawn to its own scale, and this is what its tallest bar stands for. */
export const tallest = (s: SharedYear) => `up to ${fmtCompact(s.busiestTokens)} a day`;

/** The winner goes first, so the scores read in the order of the headline. */
export function ranked(a: SharedYear, b: SharedYear): [SharedYear, SharedYear, Verdict] {
  const v = versus(a, b);
  return v.b > v.a ? [b, a, versus(b, a)] : [a, b, v];
}

export function versusAlt(x: SharedYear, y: SharedYear): string {
  const [, , v] = ranked(x, y);
  return [`${v.line}. ${v.rounds.map((r) => `${r.label}: ${r.a} to ${r.b}.`).join(" ")}`, starNote(x, y)].filter(Boolean).join(" ");
}

export function versusCard(x: SharedYear, y: SharedYear, size: Size, command: string, teaser = false): string {
  const [a, b, v] = ranked(x, y);
  const { w, h } = SIZES[size];
  const L = teaser ? TEASER : LAYOUT[size];
  const [pa, pb] = palettesFor(a.type, b.type);
  const right = w - L.m;
  const wide = size === "wide";
  const across = `x="${-OVERSCAN}" width="${w + OVERSCAN * 2}"`;
  let out = `<rect ${across} y="${L.to}" height="${h - L.to}" fill="${pb.paper}"/><rect ${across} y="${L.from}" height="${L.to - L.from}" fill="${BOARD}"/>`;

  const star = teaser ? "" : starNote(a, b);
  const note = tieNote(v);
  const mono = L.small * (wide ? 1.27 : 1.1);

  const [da, db] = align(a, b);
  const air = wide ? 14 : 22;
  const x0 = L.m + L.score + (wide ? 40 : 52);
  const half = (s: SharedYear, marks: Mark[], p: Palette, up: 1 | -1, points: number, name: string) => {
    const base = up === 1 ? L.from - air : L.to + air;
    const edge = up === 1 ? L.sky : h - L.foot;
    // The score, as tall as its half.
    const digit = drawSwell(String(points), [{ level: 0, late: false }], { x: L.m, width: L.score, base, low: Math.abs(base - edge), rise: 0, up });
    let g = `<path d="${digit.letters}" fill="${p.ink}"/>`;

    // Name and dates on the outer edge, then every day, reaching for the other person's.
    const facts = `${datesLine(s)}, ${tallest(s)}`;
    // On the wide card a line is shared: the name, the dates, and at the end a note or the command.
    const beside = teaser ? 300 : Math.max(measure(note, "text", L.small), measure(command, "mono", mono)) + measure(facts, "text", L.small) + L.small * 2.5;
    const nameSize = fitSize(name, "bold", wide ? right - x0 - beside : (right - x0) * 0.7, L.name);
    const nameY = up === 1 ? L.sky + capHeight("bold", L.name) : edge - (wide ? 0 : L.small * 1.7);
    g += drawText(name, x0, nameY, { face: "bold", size: nameSize, fill: p.ink });
    if (teaser) g += drawText(`${fmtCompact(s.tokens)}${s.reported ? "*" : ""} tokens`, right, nameY, { face: "bold", size: nameSize, fill: p.ink, anchor: "end" });
    else if (wide) g += drawText(facts, x0 + measure(name, "bold", nameSize) + L.small, nameY, { face: "text", size: L.small, fill: p.ink });
    else g += drawText(facts, x0, nameY + L.small * 1.7, { face: "text", size: fitSize(facts, "text", right - x0, L.small), fill: p.ink });

    const taken = capHeight("bold", L.name) + (wide ? 0 : L.small * 1.7) + L.small * 0.9;
    const H = Math.abs(base - edge) - taken;
    const cell = (right - x0) / marks.length;
    const bar = cell * (cell > 6 ? 0.76 : 0.82);
    // One colour to a person: the board uses the same one for the rounds they won.
    const path = marks.map((d, i) => d.level && `M${(x0 + i * cell).toFixed(2)} ${base}v${((-up * H * d.level) / TOP_LEVEL).toFixed(1)}h${bar.toFixed(2)}V${base}z`).filter(Boolean);
    return `${g}<path d="${path.join("")}" fill="${tint(p) === p.paper ? p.day : tint(p)}"/>`;
  };
  // On the board each person keeps a colour from their own half.
  const [ta, tb] = boardColours(pa, pb);
  const tint = (p: Palette) => (p === pa ? ta : tb);
  out += half(a, da, pa, 1, v.a, v.names[0]);
  out += half(b, db, pb, -1, v.b, v.names[1]);

  const value = (text: string, x: number, y: number, max: number, room: number, wins: boolean, p: Palette, anchor: "middle" | "end") =>
    drawText(text, x, y, { face: wins ? "bold" : "text", size: fitSize(text, "bold", room, max), fill: wins ? tint(p) : CHALK, anchor, opacity: wins ? 1 : 0.78 });

  // The mascot announces the winner in the winner's colour.
  const px = teaser ? 8 : L.head / 9;
  const mw = MASCOT_W * px;
  const top = L.from + (wide ? 34 : 48);
  const call = block(v.line, L.m + mw + L.head * 0.45, top, right - L.m - mw - L.head * 0.45, wide ? L.head : L.head * 2.2, { max: L.head, fill: CHALK });
  const middle = teaser ? (L.from + L.to) / 2 : (top + call.bottom) / 2;
  out += mascot(L.m, middle - (MASCOT_H * px) / 2, px, v.a === v.b ? CHALK : tint(v.a > v.b ? pa : pb)) + call.svg;

  if (teaser) {
    out += drawText(command, L.m + mw + L.head * 0.45, L.to - 34, { face: "bold", size: 36, fill: CHALK });
    return card(size, pa, versusAlt(a, b), out);
  }
  if (wide) {
    const col = (right - L.m) / v.rounds.length;
    const label = Math.min(...v.rounds.map((r) => fitSize(r.label, "text", col - 12, 24)));
    // The star is explained on the board, below the rounds, which move up for it.
    const [ya, ym, yb] = star ? [324, 362, 404] : [336, 376, 422];
    if (star) out += drawText(star, L.m, 440, { face: "text", size: 19, fill: CHALK, opacity: 0.85 });
    v.rounds.forEach((r, i) => {
      const x = L.m + col * (i + 0.5);
      out += value(r.a, x, ya, 30, col - 14, r.winner === "a", pa, "middle");
      out += drawText(r.label, x, ym, { face: "text", size: label, fill: CHALK, anchor: "middle" });
      out += value(r.b, x, yb, 30, col - 14, r.winner === "b", pb, "middle");
    });
  } else {
    // Names head the two columns, so nobody has to match colours.
    const [ca, cb] = [L.m + (right - L.m) * 0.66, right];
    const side = (right - L.m) * 0.29;
    const headY = call.bottom + L.head * 1.05;
    const each = Math.min(...v.names.map((n) => fitSize(n, "bold", side, 34)));
    out += drawText(v.names[0], ca, headY, { face: "bold", size: each, fill: tint(pa), anchor: "end" }) + drawText(v.names[1], cb, headY, { face: "bold", size: each, fill: tint(pb), anchor: "end" });
    const step = (L.to - headY - 34 - (star ? L.small * 1.1 : 0)) / v.rounds.length;
    if (star) out += drawText(star, L.m, L.to - L.small * 0.9, { face: "text", size: fitSize(star, "text", right - L.m, L.small * 0.85), fill: CHALK, opacity: 0.85 });
    v.rounds.forEach((r, i) => {
      const y = headY + step * (i + 0.9);
      out += drawText(r.label, L.m, y, { face: "text", size: step * 0.5, fill: CHALK });
      out += value(r.a, ca, y, step * 0.58, side, r.winner === "a", pa, "end");
      out += value(r.b, cb, y, step * 0.58, side, r.winner === "b", pb, "end");
    });
  }
  const [noteY, noteInk] = wide ? [L.sky + capHeight("bold", L.name), pa.ink] : [h - L.foot + L.small * 1.9, pb.ink];
  if (note) out += drawText(note, right, noteY, { face: "text", size: L.small, fill: noteInk, anchor: "end" });
  if (wide) out += drawText(command, right, h - L.foot, { face: "mono", size: mono, fill: pb.ink, anchor: "end" });
  else out += drawText(command, L.m, h - L.foot + L.small * 1.9, { face: "mono", size: fitSize(command, "mono", (right - L.m) * 0.5, mono), fill: pb.ink });
  return card(size, pa, versusAlt(a, b), out);
}
