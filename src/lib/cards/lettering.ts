// The lettering: words and totals that swell where the data was heaviest, with
// every single day (or hour) standing on top of them.
//
// The letters are drawn here, not taken from a font, because each stroke keeps its
// weight while its height follows the data. A glyph is a row of vertical slices;
// each slice says which parts of its height are inked.

/** Inked spans from the baseline up, for one x inside a slice. */
type Spans = [number, number][];
interface Box {
  /** Height here, thickness of a horizontal stroke, and height of a corner. */
  h: number;
  t: number;
  r: number;
  /** Middle of the crossbar. It stays nearly level across a letter while the top swells. */
  m: number;
}
interface Slice {
  width: number;
  /** `u` runs from 0 to `width` across the slice. */
  at: (b: Box, u: number) => Spans;
}

const R = 0.44; // corner radius, in stem widths
const C = 0.9; // counter width
/** How far a round corner has fallen, `d` in from its outer edge. */
const fall = (d: number, r: number) => r * (1 - Math.sqrt(Math.max(0, 1 - ((R - Math.min(d, R)) / R) ** 2)));

const mid = ({ m, t }: Box): [number, number] => [m - t / 2, m + t / 2];
/** The 4's crossbar, below the middle. */
const low = ({ m, t }: Box): [number, number] => [m * 0.86 - t / 2, m * 0.86 + t / 2];
const stem: Slice = { width: 1 - R, at: ({ h }) => [[0, h]] };
const square: Slice = { width: 1, at: ({ h }) => [[0, h]] };
const bars3: Slice = { width: C, at: (b) => [[0, b.t], mid(b), [b.h - b.t, b.h]] };
const bars2: Slice = { width: C, at: ({ h, t }) => [[0, t], [h - t, h]] };
const hook = ({ h, t }: Box): Spans => [[0, t * 1.5], [h - t * 1.5, h]];
/** Round on the outside. `left` means the outer edge is where `u` is 0. */
const edge = (left: boolean, spans: (b: Box, f: number) => Spans): Slice => ({ width: R, at: (b, u) => spans(b, fall(left ? u : R - u, b.r)) });
const O = (left: boolean) => edge(left, ({ h }, f) => [[f, h - f]]);
const waist = (left: boolean) => edge(left, ({ h, m }, f) => [[f, m - f * 0.62], [m + f * 0.62, h - f]]);

const GLYPHS: Record<string, Slice[]> = {
  "0": [O(true), stem, bars2, stem, O(false)],
  // A short flag and a foot on both sides: nothing like a 7, even in a slope.
  "1": [{ width: 0.62, at: ({ h, t }) => [[0, t], [h - t * 1.55, h - t * 0.5]] }, { width: 1.06, at: ({ h }) => [[0, h]] }, { width: 0.62, at: ({ t }) => [[0, t]] }],
  "2": [
    edge(true, (b, f) => [[0, mid(b)[1] - f], [b.h - b.t, b.h]]),
    { width: 1 - R, at: (b) => [[0, mid(b)[1]], [b.h - b.t, b.h]] },
    bars3,
    { width: 1 - R, at: (b) => [[0, b.t], [mid(b)[0], b.h]] },
    edge(false, (b, f) => [[0, b.t], [mid(b)[0] + f, b.h - f]]),
  ],
  "3": [{ width: 0.95, at: ({ h, t }) => [[0, t], [h - t, h]] }, bars3, stem, waist(false)],
  // The crossbar sits low and runs past the stem.
  "4": [{ width: 1, at: (b) => [[low(b)[0], b.h]] }, { width: 0.72, at: (b) => [low(b)] }, { width: 1.08, at: ({ h }) => [[0, h]] }, { width: 0.36, at: (b) => [low(b)] }],
  "5": [
    { width: 1, at: (b) => [[0, b.t], [mid(b)[0], b.h]] },
    bars3,
    { width: 1 - R, at: (b) => [[0, mid(b)[1]], [b.h - b.t, b.h]] },
    edge(false, (b, f) => [[f, mid(b)[1] - f], [b.h - b.t, b.h]]),
  ],
  "6": [O(true), stem, bars3, { width: 1 - R, at: (b) => [[0, mid(b)[1]], [b.h - b.t, b.h]] }, edge(false, (b, f) => [[f, mid(b)[1] - f], [b.h - b.t, b.h]])],
  // The leg leans, so a 7 whose arm sags is still not a 1.
  "7": [
    { width: 0.7, at: ({ h, t }) => [[h - t, h]] },
    { width: 1.2, at: ({ h, t }, u) => [[0, Math.min(h - t / 2, (h * u) / 0.9)], [h - t, h]] },
    { width: 0.9, at: ({ h }, u) => [[Math.min(h * 0.98, (h * u) / 0.9), h]] },
  ],
  "8": [waist(true), stem, bars3, stem, waist(false)],
  "9": [edge(true, (b, f) => [[0, b.t], [mid(b)[0] + f, b.h - f]]), { width: 1 - R, at: (b) => [[0, b.t], [mid(b)[0], b.h]] }, bars3, stem, O(false)],
  B: [{ width: 1.1, at: ({ h }) => [[0, h]] }, bars3, stem, waist(false)],
  A: [edge(true, ({ h }, f) => [[0, h - f]]), stem, { width: C, at: (b) => [mid(b), [b.h - b.t, b.h]] }, stem, edge(false, ({ h }, f) => [[0, h - f]])],
  C: [O(true), stem, bars2, { width: 1 - R, at: hook }, edge(false, (b, f) => [[f, b.t * 1.5], [b.h - b.t * 1.5, b.h - f]])],
  D: [square, bars2, stem, O(false)],
  E: [square, { width: 1.05, at: (b) => bars3.at(b, 0) }],
  F: [square, { width: 1.05, at: (b) => [mid(b), [b.h - b.t, b.h]] }],
  G: [
    O(true),
    stem,
    { width: C * 0.4, at: (b) => bars2.at(b, 0) },
    { width: C * 0.6, at: (b) => bars3.at(b, 0) },
    { width: 1 - R, at: (b) => [[0, mid(b)[1]], [b.h - b.t, b.h]] },
    edge(false, (b, f) => [[f, mid(b)[1]], [b.h - b.t, b.h - f]]),
  ],
  H: [square, { width: C * 0.9, at: (b) => [mid(b)] }, square],
  I: [{ width: 1.08, at: ({ h }) => [[0, h]] }],
  K: [
    square,
    { width: 0.6, at: ({ h }, u) => [[(h / 2) * (1 - u / 0.6) * 0.86, h - (h / 2) * (1 - u / 0.6) * 0.86]] },
    { width: 0.55, at: ({ h }) => [[0, h]] },
    { width: 0.6, at: ({ h }, u) => [[0, h / 2 - ((h / 2) * u * 0.9) / 0.6], [h / 2 + ((h / 2) * u * 0.9) / 0.6, h]] },
  ],
  L: [square, { width: 1.05, at: ({ t }) => [[0, t]] }],
  // Three full legs. With a short middle one it was read as an N or a gate.
  M: [edge(true, ({ h }, f) => [[0, h - f]]), stem, { width: 0.64, at: ({ h, t }) => [[h - t, h]] }, { width: 0.9, at: ({ h }) => [[0, h]] }, { width: 0.64, at: ({ h, t }) => [[h - t, h]] }, stem, edge(false, ({ h }, f) => [[0, h - f]])],
  N: [square, { width: C, at: ({ h, t }) => [[h - t, h]] }, stem, edge(false, ({ h }, f) => [[0, h - f]])],
  P: [square, { width: C, at: (b) => [mid(b), [b.h - b.t, b.h]] }, { width: 1 - R, at: (b) => [[mid(b)[0], b.h]] }, edge(false, (b, f) => [[mid(b)[0] + f, b.h - f]])],
  R: [square, { width: C, at: (b) => [mid(b), [b.h - b.t, b.h]] }, stem, edge(false, ({ h, m }, f) => [[0, m - f * 0.62], [m + f * 0.62, h - f]])],
  S: [
    edge(true, (b, f) => [[0, b.t], [mid(b)[0] + f, b.h - f]]),
    { width: 1 - R, at: (b) => [[0, b.t], [mid(b)[0], b.h]] },
    bars3,
    { width: 1 - R, at: (b) => [[0, mid(b)[1]], [b.h - b.t, b.h]] },
    edge(false, (b, f) => [[f, mid(b)[1] - f], [b.h - b.t, b.h]]),
  ],
  T: [{ width: 0.85, at: ({ h, t }) => [[h - t, h]] }, { width: 1.1, at: ({ h }) => [[0, h]] }, { width: 0.85, at: ({ h, t }) => [[h - t, h]] }],
  U: [edge(true, ({ h }, f) => [[f, h]]), stem, { width: C, at: ({ t }) => [[0, t]] }, stem, edge(false, ({ h }, f) => [[f, h]])],
  ".": [{ width: 0.92, at: ({ t }) => [[0, t * 0.95]] }],
};
GLYPHS.O = GLYPHS["0"];
GLYPHS[" "] = [{ width: 0.45, at: () => [] }];
GLYPHS[","] = [{ width: 0.4, at: ({ t }) => [[0, t]] }, { width: 0.6, at: ({ t }) => [[-t * 0.4, t]] }];
/** The stroke through a dollar sign, out at the foot and the head. Without a head it was read as a 5. */
const OUT = 0.42;
const DOLLAR: Slice = { width: 0.42, at: ({ h, t }) => [[-t * OUT, h + t * OUT]] };
{
  const [left, inner, , inner2, right] = GLYPHS.S;
  const bars: Slice = { width: 0.32, at: bars3.at };
  GLYPHS.$ = [left, inner, bars, DOLLAR, bars, inner2, right];
}
const GAP = 0.32;

/** One day of a year, or one hour of a day. */
export interface Mark {
  /** 0 for quiet, up to 31 for the busiest. */
  level: number;
  late: boolean;
  /** Most of it is only reported, so its hours are not known. */
  gone?: boolean;
}
export const TOP_LEVEL = 31;

export interface Shape {
  /** Left edge and width of the whole word. */
  x: number;
  width: number;
  /** Where the letters stand. */
  base: number;
  /** Height of the letters where it was quiet. */
  low: number;
  /** How far the busiest bar stands above that. Bars share this one scale, so the tallest is the busiest. */
  rise: number;
  /** -1 hangs everything below the line instead. */
  up?: 1 | -1;
  /** How far the swell spreads, as a share of the width, and how much of the rise the letters take. */
  spread?: number;
  swell?: number;
  /** 0 is the moment before the days are drawn: flat letters, no bars. The path has the same points at any value. */
  grow?: number;
}

export interface Drawing {
  letters: string;
  days: string;
  nights: string;
  gones: string;
  /** Centre and outer end of each bar. */
  tips: { x: number; y: number }[];
  dayWidth: number;
}

/** A smooth line through the days, 0 to 1 on the bars' own scale, sampled evenly across the width. */
function swellLine(days: Mark[], samples: number, spreadShare: number): number[] {
  const spread = Math.max(1.3, days.length * spreadShare);
  const reach = Math.ceil(spread * 3);
  const line = Array.from({ length: samples + 1 }, (_, i) => {
    const centre = (i / samples) * days.length - 0.5;
    let sum = 0;
    let weight = 0;
    for (let j = Math.max(0, Math.floor(centre - reach)); j <= Math.min(days.length - 1, centre + reach); j++) {
      const g = Math.exp(-((centre - j) ** 2) / (2 * spread * spread));
      sum += g * days[j].level;
      weight += g;
    }
    return weight ? sum / weight / TOP_LEVEL : 0;
  });
  return line;
}

/** The letters rise this far towards the smooth line, which leaves the bars standing clear of them. */
const SWELL = 0.6;

const n1 = (n: number) => String(Math.round(n * 10) / 10);
const n2 = (n: number) => String(Math.round(n * 100) / 100);

export function drawSwell(text: string, days: Mark[], s: Shape): Drawing {
  const up = s.up ?? 1;
  const grow = s.grow ?? 1;
  const SAMPLES = 180;
  const line = swellLine(days, SAMPLES, s.spread ?? 0.055);
  const heightAt = (x: number) => {
    const q = Math.max(0, Math.min(SAMPLES, ((x - s.x) / s.width) * SAMPLES));
    const i = Math.min(SAMPLES - 1, Math.floor(q));
    return s.low + s.rise * (s.swell ?? SWELL) * grow * (line[i] + (line[i + 1] - line[i]) * (q - i));
  };

  const chars = [...text];
  for (const c of chars) if (!(c in GLYPHS)) throw new Error(`no lettering for ${JSON.stringify(c)}`);
  const units = chars.reduce((sum, c) => sum + GLYPHS[c].reduce((w, g) => w + g.width, 0), 0) + GAP * (chars.length - 1);
  const k = s.width / units;
  // Hanging letters keep their heads on the line and swell at the foot.
  const yIn = (v: number, h: number) => n1(up === 1 ? s.base - v : s.base + h - v);
  const y = (v: number) => n1(s.base - v * up);

  let letters = "";
  let left = s.x;
  // Bars over the head of a dollar's stroke start above it.
  const heads: { from: number; to: number; by: number }[] = [];
  for (const c of chars) {
    const flat = c === "." || c === ",";
    const span = GLYPHS[c].reduce((w, g) => w + g.width, 0) * k;
    const mean = [0.1, 0.3, 0.5, 0.7, 0.9].reduce((sum, p) => sum + heightAt(left + p * span), 0) / 5;
    for (const slice of GLYPHS[c]) {
      const w = slice.width * k;
      if (slice === DOLLAR) {
        const h = Math.max(heightAt(left), heightAt(left + w));
        heads.push({ from: left, to: left + w, by: Math.min(k * 0.92, h * 0.24) * OUT });
      }
      const steps = slice.width === R ? 10 : Math.max(1, Math.ceil(w / 9));
      const xs = Array.from({ length: steps + 1 }, (_, i) => i / steps);
      const tall = xs.map((p) => heightAt(left + p * w));
      const cuts = xs.map((p, i) => {
        const h = flat ? s.low : tall[i];
        const t = Math.min(k * 0.92, h * 0.24);
        // Leave a gap between the crossbar and the top, however far the top has sunk.
        const m = Math.min((mean * 0.7 + h * 0.3) / 2, h - t * 1.95);
        return slice.at({ h, t, r: Math.min(k * R, t * 0.62), m }, p * slice.width);
      });
      for (let j = 0; j < cuts[0].length; j++) {
        // A hair of overlap, so no seam shows between slices.
        const px = (p: number) => n1(left + p * w + (p === 1 ? 0.25 : p === 0 ? -0.25 : 0));
        const top = xs.map((p, i) => `${px(p)} ${yIn(cuts[i][j][1], tall[i])}`);
        const bottom = xs.map((p, i) => `${px(p)} ${yIn(cuts[i][j][0], tall[i])}`).reverse();
        letters += `M${top.join("L")}L${bottom.join("L")}z`;
      }
      left += w;
    }
    left += GAP * k;
  }

  const dayWidth = s.width / days.length;
  const gap = dayWidth > 6 ? dayWidth * 0.26 : dayWidth * 0.18;
  const rest = Math.min(5, 2 + dayWidth * 0.12);
  let daysPath = "";
  let nights = "";
  let gones = "";
  const tips = days.map((d, i) => {
    const x = s.x + i * dayWidth;
    const head = heads.find((q) => x < q.to + rest && x + dayWidth - gap > q.from - rest);
    const clear = rest + (head?.by ?? 0);
    const foot = heightAt(x + (dayWidth - gap) / 2) + clear;
    // A light day in a busy stretch may not clear the letters; it keeps a stub, so no day vanishes.
    const len = grow * (d.level ? Math.max(s.rise * 0.03, Math.min(dayWidth - gap, s.rise * 0.06), s.low + (s.rise * d.level) / TOP_LEVEL - foot) : 0);
    if (d.level) {
      // Bars sit flush on the slope below them.
      const x2 = x + dayWidth - gap;
      const bar = `M${n2(x)} ${y(foot + len)}H${n2(x2)}V${y(heightAt(x2) + clear)}L${n2(x)} ${y(heightAt(x) + clear)}z`;
      if (d.gone) gones += bar;
      else if (d.late) nights += bar;
      else daysPath += bar;
    }
    return { x: x + (dayWidth - gap) / 2, y: s.base - (foot + len) * up };
  });
  return { letters, days: daysPath, nights, gones, tips, dayWidth };
}
