// Rows of the same shape as compact JSON: stored by column, because most columns
// hold one value or a few. The ledger keeps parsed logs this way, and the web
// dashboard is sent its replies this way.

type Cell = unknown;
/** One value for all rows, a list of values with an index per row (-1: absent), or plain rows. */
export type Column = { v: Cell } | { d: Cell[]; i: number[] } | { r: Cell[] };

export function pack(cells: Cell[]): Column {
  const seen = new Map<Cell, number>();
  const index: number[] = [];
  for (const c of cells) {
    if (c === undefined) index.push(-1);
    else {
      let at = seen.get(c);
      if (at === undefined) seen.set(c, (at = seen.size));
      index.push(at);
    }
  }
  if (seen.size === 1 && !index.includes(-1)) return { v: cells[0] };
  return seen.size > cells.length / 2 && !index.includes(-1) ? { r: cells } : { d: [...seen.keys()], i: index };
}

export function unpack(c: Column, row: number): Cell {
  if ("v" in c) return c.v;
  if ("r" in c) return c.r[row];
  return c.i[row] < 0 ? undefined : c.d[c.i[row]];
}
