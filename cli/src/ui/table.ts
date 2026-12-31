// A list with a chosen row. It keeps that row in sight, drops its least important
// columns when the window is narrow, and never draws a scrollbar it cannot use.

import { BLANK, clean, fit, pad, type Line, type Span, type Style } from "./line.js";
import type { Theme } from "./theme.js";

export interface Column<T> {
  head: string;
  /** Its width, or the least it needs when it takes the space that is left. */
  width: number;
  grow?: boolean;
  right?: boolean;
  /** The highest are the last to go. Columns that are always shown have none. */
  drop?: number;
  cell: (row: T) => string;
  style?: (row: T) => Style;
  /** Sorts it belongs to; a click on its heading picks the first. */
  sorts?: string[];
  draw?: (row: T, width: number) => Line;
}

/** First row in view, so that the chosen one sits near the middle. */
export const windowStart = (total: number, at: number, page: number) => Math.max(0, Math.min(at - Math.floor(page / 2), total - page));

export interface TableOptions<T> {
  rows: T[];
  columns: Column<T>[];
  keyOf: (row: T) => string;
  chosen: string | null;
  sort: string;
  width: number;
  height: number;
}

export function table<T>(theme: Theme, o: TableOptions<T>): { lines: Line[]; page: number } {
  const page = Math.max(1, o.height - 1);
  const scrolls = o.rows.length > page;
  const room = o.width - 2 - (scrolls ? 2 : 0);
  let columns = [...o.columns];
  const need = () => columns.reduce((n, c) => n + c.width, (columns.length - 1) * 2);
  while (need() > room) {
    const next = columns.filter((c) => c.drop !== undefined).sort((a, b) => a.drop! - b.drop!)[0];
    if (!next) break;
    columns = columns.filter((c) => c !== next);
  }
  const spare = Math.max(0, room - need());
  // Without a column that grows, the first name does, so the figures stay at the edge.
  const grows = Math.max(0, columns.findIndex((c) => c.grow) >= 0 ? columns.findIndex((c) => c.grow) : columns.findIndex((c) => !c.right));
  const widths = columns.map((c, i) => c.width + (i === grows ? spare : 0));
  const across = (cells: Line[]): Line => cells.flatMap((c, i) => (i ? [{ text: "  " }, ...c] : c));

  const at = Math.max(0, o.rows.findIndex((r) => o.keyOf(r) === o.chosen));
  const start = scrolls ? windowStart(o.rows.length, at, page) : 0;
  const thumb = Math.max(1, Math.round((page / o.rows.length) * page));
  const thumbAt = scrolls ? Math.round((start / (o.rows.length - page)) * (page - thumb)) : 0;

  const lines: Line[] = [
    [
      { text: "  " },
      ...across(
        columns.map((c, i) => {
          const on = c.sorts?.includes(o.sort);
          const head = on ? (c.right ? `▾ ${c.head}` : `${c.head} ▾`) : c.head;
          return [{ text: pad(head, widths[i], c.right), style: on ? theme.strong : theme.muted, click: c.sorts ? { do: "sort", id: c.sorts[0] } : undefined }];
        }),
      ),
    ],
  ];
  o.rows.slice(start, start + page).forEach((row, i) => {
    const key = o.keyOf(row);
    const on = start + i === at;
    const cells = across(columns.map((c, j) => (c.draw ? fit(c.draw(row, widths[j]), widths[j]) : [{ text: pad(clean(c.cell(row)), widths[j], c.right), style: c.style?.(row) }])));
    const drawn = fit([{ text: on ? "› " : "  " }, ...cells], room + 2, on ? { ...theme.chosen, bold: true } : undefined);
    // Bars keep their own color on the chosen row too, since it says what they are.
    const body = drawn.map((s): Span => ({ ...s, style: s.plain ? { ...s.style, bold: false, color: on ? (theme.pick.color ?? s.style?.color) : s.style?.color } : s.style, click: { do: "row", key } }));
    const track = i >= thumbAt && i < thumbAt + thumb ? { text: " ┃", style: theme.muted } : { text: " │", style: theme.faint };
    lines.push(scrolls ? [...body, track] : body);
  });
  return { lines, page };
}

/** Rows from `scroll` on, and a mark at the edge when there is more either way. */
export function scrolled(theme: Theme, lines: Line[], scroll: number, width: number, height: number): { lines: Line[]; maxScroll: number } {
  const maxScroll = Math.max(0, lines.length - height);
  if (!maxScroll) return { lines, maxScroll };
  const start = Math.min(scroll, maxScroll);
  const thumb = Math.max(1, Math.round((height / lines.length) * height));
  const at = Math.round((start / maxScroll) * (height - thumb));
  return {
    maxScroll,
    lines: Array.from({ length: height }, (_, i) => [...fit(lines[start + i] ?? BLANK, width - 2), i >= at && i < at + thumb ? { text: " ┃", style: theme.muted } : { text: " │", style: theme.faint }]),
  };
}
