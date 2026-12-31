// What the screens share: what they are given, what they give back, and the way
// every list in the dashboard looks and behaves.

import { finder, type Sort } from "@core/explore";
import { fmtCompact, fmtNum } from "@core/format";
import { capped as largest, ORDER, price, priceWords, unpricedWords } from "@core/phrases";
import type { Snapshot } from "@core/types";
import { plural } from "@core/tokenYear/words";
import type { View } from "../../data.js";
import type { Ranked } from "../charts.js";
import { BLANK, beside, clean, ends, fit, line, lineWidth, span, widthOf, wrap, type Line, type Part } from "../line.js";
import { EMPTY_STAGE, type ListId, type Message, type Stage, type State } from "../state.js";
import { scrolled, table, type Column } from "../table.js";
import type { Theme } from "../theme.js";

export interface Props {
  state: State;
  view: View;
  snap: Snapshot;
  theme: Theme;
  width: number;
  height: number;
  /** The period in words, such as "Last 30 days". */
  period: string;
  /** Where a period from the command line starts. */
  custom?: number;
}
export interface Screen {
  lines: Line[];
  stage: Partial<Stage>;
}

/** Wide enough for a list and what it is about, side by side. */
export const SPLIT_AT = 104;

/** What something cost, as a sentence. */
export function priceLine(theme: Theme, o: { cost: number; unpriced: number; reported?: number }, tokens: number, of?: number): Line {
  const [strong, rest, share] = priceWords(o, tokens, of);
  return line(span(strong, theme.strong), rest, share && span(share, theme.muted));
}
export const unpricedNote = (theme: Theme, tokens: number): Line => line(span(`! ${unpricedWords(tokens)}`, theme.warn));

/** As wide as the longest name, within reason. */
export const nameWidth = (names: string[], most: number) => Math.min(most, Math.max(12, ...names.map(widthOf)));

export const heading = (theme: Theme, text: string): Line => line(span(text, theme.strong));

/** Rows below each other with a blank one between, leaving out the empty ones. */
export function stack(...blocks: Line[][]): Line[] {
  return blocks.filter((b) => b.length).flatMap((b, i) => (i ? [BLANK, ...b] : b));
}

/** What the bars on this screen measure, and the other figure after it. */
export const figures = (p: Props, o: { cost: number; unpriced: number; reported?: number }, tokens: number): [string, string] => {
  const [cost, count] = [price(o, tokens), fmtCompact(tokens)];
  return p.state.measure === "cost" ? [cost, count] : [count, cost.length > 7 ? cost.replace(/\.\d+/, "") : cost];
};
export const figureHeads = (p: Props): [string, string] => (p.state.measure === "cost" ? ["List price", "Tokens"] : ["Tokens", "Price"]);

/** The largest, and one row for all the others, so that a list always adds up. */
export const capped = (p: Props, rows: { name: string; cost: number; tokens: number; unpriced: number; reported?: number }[], most: number): Ranked[] =>
  largest(rows, most).map((r) => ({ name: r.name, value: r.rest ? 0 : r[p.state.measure], figures: figures(p, r, r.tokens), rest: r.rest }));

/** Two blocks next to each other where there is room, so that a wide page is not half empty. */
export function pair(width: number, a: (width: number) => Line[], b: (width: number) => Line[]): Line[][] {
  if (width < 92) return [a(width), b(width)];
  const half = Math.floor((width - 4) / 2);
  const [left, right] = [a(half), b(half)];
  return left.length && right.length ? [beside(left, right, half, 4, half)] : [left.length ? left : right];
}

interface ListOptions<T> {
  id: ListId;
  /** Above the list, whatever is in it. */
  head: Line[];
  rows: T[];
  sorts: Sort<T>[];
  columns: Column<T>[];
  keyOf: (row: T) => string;
  /** The text a search looks through. */
  fields: (row: T) => (string | null | undefined)[];
  detail: (row: T, width: number) => Line[];
  only: (row: T) => Message | null;
  /** A row for whatever has no name, which is not one of those counted. */
  rest?: (row: T) => boolean;
  noun: [one: string, many: string];
  /** The list's part of a wide window. */
  share?: number;
}

export function listScreen<T>(p: Props, o: ListOptions<T>): Screen {
  const { theme, width, height, state } = p;
  const list = state.lists[o.id];
  const sort = o.sorts.find((s) => s.id === list.sort) ?? o.sorts[0];
  const find = finder(list.query);
  const rows = o.rows.filter((r) => find(...o.fields(r))).sort(sort.compare);
  const row = rows.find((r) => o.keyOf(r) === list.row) ?? rows[0];
  const stage: Partial<Stage> = { rows: rows.map(o.keyOf), sorts: o.sorts.map((s) => s.id), only: row ? o.only(row) : null };

  if (list.open && row) {
    const back = line(span("‹ ", theme.key, { do: "back" }), span(`All ${o.noun[1]}`, theme.muted, { do: "back" }));
    const page = scrolled(theme, o.detail(row, width - 2), state.scroll, width, height - 2);
    return { lines: [back, BLANK, ...page.lines], stage: { ...stage, page: height - 2, maxScroll: page.maxScroll, within: o.id !== "sessions" && !!stage.only } };
  }

  // One row says how much is listed and takes the search, so nothing moves when you start typing.
  const named = (all: T[]) => (o.rest ? all.filter((r) => !o.rest!(r)) : all).length;
  const count = list.query ? `${fmtNum(named(rows))} of ${plural(named(o.rows), o.noun[0], o.noun[1])}` : `${plural(named(o.rows), o.noun[0], o.noun[1])}${o.rows.length > 1 ? `, ${ORDER[sort.id] ?? sort.label.toLowerCase()}` : ""}`;
  const search: Line =
    state.typing || list.query
      ? ends(line(span("/ ", theme.key), clean(list.query), state.typing && span("▏", theme.accent), "   ", span(count, theme.muted)), line(span("Esc clears", theme.muted, { do: "clear", what: "query" })), width)
      : ends(line(span(count, theme.muted)), line(span("/ ", theme.key, { do: "search" }), span("search", theme.muted, { do: "search" })), width);

  const above = o.head.length ? [...o.head, search] : [search];
  const left = height - above.length;
  if (!rows.length) {
    const why = list.query
      ? [line(`Nothing here matches “${clean(list.query)}”.`), line(span("Esc clears the search.", theme.muted))]
      : [line(`No ${o.noun[1]} in this view.`), ...wrap(line(span("Press d for a longer period, or x to clear the other filters.", theme.muted)), width)];
    return { lines: [...above, BLANK, ...why], stage: { ...stage, page: 1 } };
  }
  const split = width >= SPLIT_AT;
  const listWidth = split ? Math.floor(width * (o.share ?? 0.56)) : width;
  const t = table(theme, { rows, columns: o.columns, keyOf: o.keyOf, chosen: row ? o.keyOf(row) : null, sort: sort.id, width: listWidth, height: left });
  if (!split) return { lines: [...above, ...t.lines], stage: { ...stage, page: t.page } };
  const side = o.detail(row, width - listWidth - 4);
  const cut = side.length > left;
  const shown = cut ? [...side.slice(0, left - 1), line(span("Enter shows the rest", theme.muted, { do: "enter" }))] : side;
  return { lines: [...above, ...beside(t.lines, shown.map((l) => [{ text: "│ ", style: theme.faint }, ...l]), listWidth, 2, width - listWidth - 2)], stage: { ...stage, page: t.page, split: true } };
}

export const withStage = (s: Partial<Stage>): Stage => ({ ...EMPTY_STAGE, ...s });
/** Facts one after another, each kept in one piece, with a dot between those on the same row. */
export function facts(theme: Theme, parts: Part[], width: number): Line[] {
  const rows: Line[] = [[]];
  for (const fact of line(...parts)) {
    const row = rows.at(-1)!;
    if (row.length && lineWidth(row) + 3 + widthOf(fact.text) > width) rows.push([fact]);
    else row.push(...(row.length ? [span(" · ", theme.faint), fact] : [fact]));
  }
  return rows.map((r) => fit(r, width));
}
