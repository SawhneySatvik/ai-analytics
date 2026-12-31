// Pictures made of characters. Every one starts at zero and shows quiet days, so
// its shape can be trusted.

import { barsOf, runName, sumDays, type Amount, type Days } from "@core/explore";
import { dateRange } from "@core/aggregate";
import { fmtCompact, fmtUSD } from "@core/format";
import { fmtDay, fmtHour, MONTH_SHORT } from "@core/tokenYear/words";
import { clip, ends, line, pad, span, widthOf, type Line, type Style } from "./line.js";
import type { Theme } from "./theme.js";

export type Measure = "cost" | "tokens";
export const amountText = (m: Measure, a: Amount) => (m === "cost" ? fmtUSD(a.cost) : `${fmtCompact(a.tokens)} tokens`);

const UP = " ▁▂▃▄▅▆▇█";

export interface DayBars {
  days: Days;
  /** The part of each day to pick out; without it, the whole bar is. */
  pick?: Days;
  first: string;
  last: string;
  width: number;
  height: number;
  measure: Measure;
}

/** A bar for every day, or for every week or more when days do not fit, and a row that says which. */
export function dayBars(theme: Theme, o: DayBars): Line[] {
  const { each, bars } = barsOf(o.first, o.last, o.width);
  const slot = Math.min(8, Math.max(1, Math.floor(o.width / bars.length)));
  const wide = slot > 1 ? slot - 1 : 1;
  const all = bars.map((b) => sumDays(o.days, b.dates));
  const top = Math.max(...all.map((a) => a[o.measure]), 0);
  if (!top) return [line(span(o.measure === "cost" ? "Nothing here has a price." : "No tokens in this period.", theme.muted))];
  const units = (v: number) => (v > 0 ? Math.max(1, Math.round((v / top) * o.height * 8)) : 0);
  const cells = bars.map((b, i) => {
    const whole = units(all[i][o.measure]);
    return { whole, pick: o.pick ? Math.min(whole, units(sumDays(o.pick, b.dates)[o.measure])) : whole };
  });
  const rows: Line[] = [];
  for (let r = o.height - 1; r >= 0; r--) {
    const row: Line = [];
    for (const c of cells) {
      const [w, p] = [Math.min(8, Math.max(0, c.whole - r * 8)), Math.min(8, Math.max(0, c.pick - r * 8))];
      let text = " ";
      let style: Style | undefined;
      if (p === 8 || (p && w === p)) [text, style] = [UP[p], theme.pick.style];
      else if (p) {
        text = UP[p];
        style = (w === 8 || w - p >= 4) && theme.rest.style.color ? { ...theme.pick.style, backgroundColor: theme.rest.style.color } : theme.pick.style;
      } else if (w) {
        // Shading only comes in whole cells, so without color the top of the rest is rounded.
        text = theme.mode === "none" ? (w >= 4 ? theme.rest.glyph : r ? " " : "▁") : UP[w];
        style = theme.rest.style;
      }
      row.push({ text: text.repeat(wide), style });
      if (slot > wide) row.push({ text: " " });
    }
    rows.push(row);
  }
  const width = bars.length * slot;
  const peak = all.reduce((best, a, i) => (a[o.measure] > all[best][o.measure] ? i : best), 0);
  const when = each === 1 ? fmtDay(bars[peak].from) : `the ${each === 7 ? "week" : runName(each)} to ${fmtDay(bars[peak].to)}`;
  const says = `${each === 1 ? "" : `Each bar is ${runName(each)}. `}Most: ${amountText(o.measure, all[peak])}, ${when}`;
  const [from, to] = [fmtDay(o.first), fmtDay(o.last)];
  if (width >= widthOf(from) + widthOf(to) + widthOf(says) + 6) {
    const room = width - widthOf(from) - widthOf(to);
    const left = Math.floor((room - widthOf(says)) / 2);
    rows.push(line(span(`${from}${" ".repeat(left)}${says}${" ".repeat(room - left - widthOf(says))}${to}`, theme.muted)));
  } else {
    const most = `Most: ${amountText(o.measure, all[peak])}`;
    const ways = [`${from} to ${to}. ${says}`, `${from} to ${to}, a bar is ${runName(each)}. ${most}`, `A bar is ${runName(each)}. ${most}`];
    rows.push(line(span(clip(ways.find((s) => widthOf(s) <= o.width) ?? most, o.width), theme.muted)));
  }
  return rows;
}

/** A bar along a row, thin enough to stay apart from the one below. Anything above zero shows. */
export function bar(theme: Theme, share: number, width: number): Line {
  const halves = share > 0 ? Math.max(1, Math.round(Math.min(1, share) * width * 2)) : 0;
  return [{ text: ("━".repeat(Math.floor(halves / 2)) + (halves % 2 ? "╸" : "")).padEnd(width), style: theme.pick.style, plain: true }];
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

/** Names with a bar and a figure, widest first. */
export function ranking(theme: Theme, rows: { name: string; value: number; text: string; note?: string }[], width: number): Line[] {
  if (!rows.length) return [];
  const right = Math.max(...rows.map((r) => widthOf(r.text)));
  const names = Math.min(Math.max(...rows.map((r) => widthOf(r.name))), Math.max(10, Math.floor(width * 0.4)));
  const room = width - names - right - 4;
  const top = Math.max(...rows.map((r) => r.value), 1e-9);
  return rows.map((r) => ends([{ text: `${pad(r.name, names)}  ` }, ...(room >= 6 ? bar(theme, r.value / top, Math.min(room, 32)) : [])], line(span(r.text, theme.muted)), Math.min(width, names + right + 4 + Math.min(Math.max(room, 0), 32))));
}
