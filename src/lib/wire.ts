// A snapshot on its way to the browser. The dashboard is given everything at once
// and works out each view itself, with the same functions as the terminal, so the
// two cannot disagree and a filter needs no request.

import { pack, unpack, type Column } from "./columns";
import type { MessageRecord, PromptRecord, Snapshot, TokenUsage } from "./types";

type Row = Record<string, unknown>;
interface Table {
  rows: number;
  columns: Record<string, Column>;
}
export interface Wire {
  wire: 1;
  rest: Omit<Snapshot, "messages" | "prompts">;
  messages: Table;
  usage: Table;
  prompts: Table;
}

/** No view reads these. One of them differs on every row, so it would be a third of the size. */
const UNSENT = { messageId: "", rawModel: "", gitBranch: null, version: null, serviceTier: null, plugin: null } satisfies Partial<MessageRecord>;

function table(rows: object[], skip: (key: string) => boolean = () => false): Table {
  const keys = new Set<string>();
  for (const r of rows) for (const k in r) keys.add(k);
  const columns: Record<string, Column> = {};
  for (const k of keys) if (!skip(k)) columns[k] = pack(rows.map((r) => (r as Row)[k]));
  return { rows: rows.length, columns };
}

function untable(t: Table): Row[] {
  const columns = Object.entries(t.columns);
  return Array.from({ length: t.rows }, (_, i) => {
    const row: Row = {};
    for (const [k, c] of columns) {
      const v = unpack(c, i);
      if (v !== undefined) row[k] = v;
    }
    return row;
  });
}

/** Lists are compared by identity, so equal ones are first made the same one. */
function shared(lists: string[][]): string[][] {
  const kept = new Map<string, string[]>();
  return lists.map((l) => {
    const key = l.join("\0");
    return kept.get(key) ?? (kept.set(key, l), l);
  });
}

export function toWire({ messages, prompts, ...rest }: Snapshot): Wire {
  const sent = table(messages, (k) => k === "usage" || k === "toolCalls" || k in UNSENT);
  return {
    wire: 1,
    rest,
    messages: {
      ...sent,
      columns: { ...sent.columns, toolCalls: pack(shared(messages.map((m) => m.toolCalls))) },
    },
    usage: table(messages.map((m) => m.usage)),
    prompts: table(prompts),
  };
}

export function fromWire(w: Wire): Snapshot {
  const usage = untable(w.usage) as unknown as TokenUsage[];
  const messages = untable(w.messages) as unknown as MessageRecord[];
  messages.forEach((m, i) => Object.assign(m, UNSENT, { usage: usage[i] }));
  return { ...w.rest, messages, prompts: untable(w.prompts) as unknown as PromptRecord[] };
}
