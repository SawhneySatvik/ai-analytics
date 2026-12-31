// A parsed log as compact text and back. Messages are stored by column, because
// most columns hold one value or a few. A model's name and maker are left out and
// worked out again from its id, so a better naming rule reaches old days as well.

import { identifyModel } from "../models";
import type { ParsedFile, ParsedMessage } from "../sources/types";

type Cell = unknown;
/** One value for all rows, a list of values with an index per row (-1: absent), or plain rows. */
type Column = { v: Cell } | { d: Cell[]; i: number[] } | { r: Cell[] };

const DERIVED = new Set(["vendor", "model", "modelLabel", "usage"]);

function pack(cells: Cell[]): Column {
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

function unpack(c: Column, row: number): Cell {
  if ("v" in c) return c.v;
  if ("r" in c) return c.r[row];
  return c.i[row] < 0 ? undefined : c.d[c.i[row]];
}

const lists = new Set(["toolCalls", "toolIds"]);

export function encode(f: ParsedFile): string {
  const { messages, ...file } = f;
  const keys = [...new Set(messages.flatMap((m) => Object.keys(m)))].filter((k) => !DERIVED.has(k));
  const columns: Record<string, Column> = {};
  for (const k of keys) {
    const cells = messages.map((m) => (m as unknown as Record<string, Cell>)[k]);
    // Lists are compared by identity, so they are always written out.
    columns[k] = lists.has(k) ? { r: cells } : pack(cells);
  }
  const usage: Record<string, Column> = {};
  for (const k of messages.length ? Object.keys(messages[0].usage) : []) usage[k] = pack(messages.map((m) => m.usage[k as keyof ParsedMessage["usage"]]));
  // JSON has no Infinity, which a log without a single date starts from.
  return JSON.stringify({ file: { ...file, firstTs: finite(f.firstTs), lastTs: finite(f.lastTs) }, rows: messages.length, columns, usage });
}

const finite = (n: number) => (Number.isFinite(n) ? n : null);

export function decode(text: string): ParsedFile {
  const o = JSON.parse(text) as { file: ParsedFile; rows: number; columns: Record<string, Column>; usage: Record<string, Column> };
  const columns = Object.entries(o.columns);
  const usage = Object.entries(o.usage);
  const messages: ParsedMessage[] = [];
  for (let row = 0; row < o.rows; row++) {
    const m: Record<string, Cell> = {};
    for (const [k, c] of columns) {
      const v = unpack(c, row);
      if (v !== undefined) m[k] = v;
    }
    const u: Record<string, Cell> = {};
    for (const [k, c] of usage) u[k] = unpack(c, row);
    const model = identifyModel(m.rawModel as string);
    m.usage = u;
    m.vendor = model.vendor;
    m.model = model.key;
    m.modelLabel = model.label;
    messages.push(m as unknown as ParsedMessage);
  }
  return { ...o.file, firstTs: o.file.firstTs ?? Infinity, lastTs: o.file.lastTs ?? -Infinity, messages };
}
