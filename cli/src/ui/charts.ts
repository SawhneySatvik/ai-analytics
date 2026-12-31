// Pictures made of characters. Every one starts at zero and shows quiet days, so
// its shape can be trusted.

import { barsOf, runName, sumDays, type Amount, type Days } from "@core/explore";
import { dateRange } from "@core/aggregate";
import { fmtCompact, fmtUSD } from "@core/format";
import { fmtDay, fmtHour, MONTH_SHORT } from "@core/tokenYear/words";
import { clip, fit, line, lineWidth, pad, span, widthOf, type Line, type Style } from "./line.js";
import type { Theme } from "./theme.js";

export type Measure = "cost" | "tokens";
export const amountText = (m: Measure, a: Amount) => (m === "cost" ? fmtUSD(a.cost) : `${fmtCompact(a.tokens)} tokens`);

const UP = " ▁▂▃▄▅▆▇█";

export interface DayBars {
  days: Days;
  /** The part of each day to pick out, and what to call it; without it, the whole bar is. */
  pick?: { days: Days; name: string };
  first: string;
  last: string;
  width: number;
  /** Rows of bars. The dates below and the words above or beside them come on top. */
  height: number;
  measure: Measure;
}

/** Where the bars stand in time: the first day, the last, and each month that has room. */
function axis(bars: { from: string; to: string }[], slot: number, width: number): string {
  const [from, to] = [fmtDay(bars[0].from), fmtDay(bars.at(-1)!.to)];
  const wide = bars.length * slot;
  if (bars.length === 1) return from === to ? from : `${from} to ${to}`;
  if (wide < widthOf(from) + widthOf(to) + 1) return clip(`${from} to ${to}`, width);
  const row = Array<string>(wide).fill(" ");
  const put = (at: number, text: string) => row.splice(at, text.length, ...text);
  put(0, from);
  put(wide - to.length, to);
  const months = bars.flatMap((b, i) => (i && b.from.slice(0, 7) !== bars[i - 1].from.slice(0, 7) ? [{ at: i * slot, month: Number(b.from.slice(5, 7)) - 1 }] : [])).filter((m) => m.at >= from.length + 2 && m.at + 3 <= wide - to.length - 2);
  // Every month, or every second, third or sixth, so that the gaps between them are even.
  const named = [1, 2, 3, 6].map((n) => months.filter((m) => m.month % n === 0)).find((ms) => ms.every((m, i) => !i || m.at >= ms[i - 1].at + 5)) ?? [];
  for (const m of named) put(m.at, MONTH_SHORT[m.month]);
  return row.join("");
}

/** A bar for every day, or for every week or more when days do not fit, with words that say which. */
export function dayBars(theme: Theme, o: DayBars): Line[] {
  const { each, bars } = barsOf(o.first, o.last, o.width);
  const slot = Math.min(8, Math.max(1, Math.floor(o.width / bars.length)));
  const wide = slot > 1 ? slot - 1 : 1;
  const all = bars.map((b) => sumDays(o.days, b.dates));
  const top = Math.max(...all.map((a) => a[o.measure]), 0);
  if (!top) return [line(span(o.measure === "cost" ? "Nothing here has a price." : "No tokens in this period.", theme.muted))];
  const units = (v: number) => (v > 0 ? Math.max(1, Math.round((v / top) * o.height * 8)) : 0);
  // Without color the two parts could not be told apart, so there is only the whole.
  const pick = theme.mode === "none" ? undefined : o.pick;
  const cells = bars.map((b, i) => {
    const whole = units(all[i][o.measure]);
    return { whole, pick: pick ? Math.min(whole, units(sumDays(pick.days, b.dates)[o.measure])) : whole };
  });
  const rows: Line[] = [];
  for (let r = o.height - 1; r >= 0; r--) {
    const row: Line = [];
    for (const c of cells) {
      const [w, p] = [Math.min(8, Math.max(0, c.whole - r * 8)), Math.min(8, Math.max(0, c.pick - r * 8))];
      let text = UP[w];
      let style: Style | undefined = theme.rest;
      if (p) {
        text = UP[p];
        style = p < w && (w === 8 || w - p >= 4) && theme.rest.color ? { ...theme.pick, backgroundColor: theme.rest.color } : theme.pick;
      }
      row.push({ text: text.repeat(wide), style: w ? style : undefined });
      if (slot > wide) row.push({ text: " " });
    }
    rows.push(row);
  }
  rows.push(line(span(axis(bars, slot, o.width), theme.muted)));

  const peak = all.reduce((best, a, i) => (a[o.measure] > all[best][o.measure] ? i : best), 0);
  const when = each === 1 ? fmtDay(bars[peak].from) : `the ${each === 7 ? "week" : runName(each)} to ${fmtDay(bars[peak].to)}`;
  const amount = amountText(o.measure, all[peak]);
  const parts = pick && cells.some((c) => c.pick < c.whole) ? [line(span("■ ", theme.pick), clip(pick.name, 22)), line(span("■ ", theme.rest), "the rest")] : [];
  const free = o.width - bars.length * slot - 3;
  // Beside the bars when they leave that much room, and above them otherwise.
  const words = [...(each === 1 ? [] : [`Each bar is ${runName(each)}`]), `Most: ${amount}`, when];
  if (free >= Math.max(...words.map(widthOf), 26) && rows.length >= words.length + parts.length) {
    const side = [...words.map((w) => line(span(w, theme.muted))), ...parts];
    return rows.map((r, i) => (side[i] ? [...fit(r, bars.length * slot), { text: "   " }, ...side[i]] : r));
  }
  const legend = parts.flatMap((p) => [{ text: "   " }, ...p]);
  const says = [`${each === 1 ? "" : `Each bar is ${runName(each)}. `}Most: ${amount}, ${when}`, `${each === 1 ? "" : `A bar is ${runName(each)}. `}Most: ${amount}`, each === 1 ? "" : `A bar is ${runName(each)}`];
  const said = says.find((x) => widthOf(x) + lineWidth(legend) <= o.width) ?? "";
  const above = said ? line(span(said, theme.muted), ...legend) : legend.slice(1);
  return above.length ? [fit(above, o.width), ...rows] : rows;
}

/** A bar along a row, thin enough to stay apart from the one below. Anything above zero shows. */
export function bar(theme: Theme, share: number, width: number, picked = true): Line {
  const halves = share > 0 ? Math.max(1, Math.round(Math.min(1, share) * width * 2)) : 0;
  return [{ text: ("━".repeat(Math.floor(halves / 2)) + (halves % 2 ? "╸" : "")).padEnd(width), style: picked ? theme.pick : theme.rest, plain: true }];
}

/** One tick for each value, or for the largest of a few when there are more values than columns. */
export function spark(values: number[], width: number): string {
  const n = Math.min(width, values.length);
  const top = Math.max(...values, 1);
  return Array.from({ length: n }, (_, i) => {
    const run = values.slice(Math.floor((i * values.length) / n), Math.max(Math.floor((i * values.length) / n) + 1, Math.floor(((i + 1) * values.length) / n)));
    const v = Math.max(...run);
    return v > 0 ? UP[Math.max(1, Math.round((v / top) * 8))] : UP[0];
  }).join("");
}

/** The square root keeps a light day apart from an empty one next to a huge one. */
const heat = (v: number, top: number) => (v > 0 && top > 0 ? 1 + Math.min(3, Math.floor(Math.sqrt(v / top) * 3.999)) : 0);

/** Every day as a square, a column to a week, Sunday first. */
export function calendar(theme: Theme, days: Days, first: string, last: string, width: number, measure: Measure): Line[] {
  const weekday = (date: string) => new Date(`${date}T12:00:00`).getDay();
  const weeks = Math.max(1, Math.floor((width - 4) / 2));
  const dates = dateRange(first, last);
  const total = Math.ceil((weekday(first) + dates.length) / 7);
  // Whole weeks from the end, when the period is too long to show.
  const shown = total > weeks ? dates.slice((total - weeks) * 7 - weekday(first)) : dates;
  const lead = weekday(shown[0]);
  const cols = Math.min(total, weeks);
  const top = Math.max(...shown.map((d) => days.get(d)?.[measure] ?? 0));
  const months: string[] = Array(cols * 2).fill(" ");
  let free = 0;
  shown.forEach((date, i) => {
    const at = Math.floor((lead + i) / 7) * 2;
    if ((date.endsWith("-01") || i === 0) && at >= free && at + 3 <= months.length) {
      // A month that starts within its first two weeks would push its neighbour off.
      if (i === 0 && shown.slice(1, 15).some((d) => d.endsWith("-01"))) return;
      months.splice(at, 3, ...MONTH_SHORT[Number(date.slice(5, 7)) - 1]);
      free = at + 4;
    }
  });
  const rows: Line[] = [line("    ", span(months.join(""), theme.muted))];
  for (let wd = 0; wd < 7; wd++) {
    const row: Line = [span(wd % 2 ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][wd]} ` : "    ", theme.muted)];
    for (let w = 0; w < cols; w++) {
      const date = shown[w * 7 + wd - lead];
      const h = date ? theme.heat[heat(days.get(date)?.[measure] ?? 0, top)] : null;
      row.push(h ? span(`${h.glyph} `, h.style) : { text: "  " });
    }
    rows.push(row);
  }
  if (total > weeks) rows.push(line("    ", span(`The last ${cols} weeks; a wider window shows more.`, theme.muted)));
  return rows;
}

/** The hours of the week. */
export function hours(theme: Theme, grid: number[][], width: number): Line[] {
  const wide = width >= 4 + 48 ? 2 : 1;
  const top = Math.max(...grid.flat());
  const label = [0, 6, 12, 18].map((h) => pad(fmtHour(h), 6 * wide)).join("");
  return [
    line("    ", span(label, theme.muted)),
    ...grid.map((row, wd): Line => [
      span(`${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][wd]} `, theme.muted),
      ...row.map((v) => {
        const h = theme.heat[heat(v, top)];
        return span(h.glyph + (wide > 1 ? " " : ""), h.style);
      }),
    ]),
  ];
}

export function legend(theme: Theme): Line {
  return line("    ", span("Less ", theme.muted), ...theme.heat.map((h) => span(`${h.glyph} `, h.style)), span("More", theme.muted));
}

export interface Ranked {
  name: string;
  value: number;
  /** What the bar measures, and one more figure. */
  figures: [string, string?];
  /** Stands for all that is not listed, so it has no bar to compare. */
  rest?: boolean;
}
const FIGURES = [10, 7];

/** Names with a bar and what it measures right next to it. Blocks of one width line up with each other. */
export function ranking(theme: Theme, title: string, heads: [string, string?], rows: Ranked[], width: number): Line[] {
  if (!rows.length) return [];
  const names = Math.min(24, Math.max(14, Math.floor(width * 0.3), Math.min(18, Math.max(...rows.map((r) => widthOf(r.name))))));
  const figures = FIGURES[0] + 2 + FIGURES[1];
  const room = Math.min(40, width - names - figures - 2);
  const top = Math.max(...rows.map((r) => r.value), 1e-9);
  const both = ([a, b]: [string, string?]) => [pad(a, FIGURES[0], true), `  ${pad(b ?? "", FIGURES[1], true)}`];
  const [head, more] = both(heads);
  return [
    line(span(pad(title, names + 1 + room + 1), theme.strong), span(head + more, theme.muted)),
    ...rows.map((r) => {
      const [figure, other] = both(r.figures);
      return line(span(`${pad(r.name, names)} `, r.rest ? theme.muted : undefined), ...(room >= 4 ? [...bar(theme, r.value / top, room), { text: " " }] : [" ".repeat(Math.max(0, room + 1))]), figure, span(other, theme.muted));
    }),
  ];
}
