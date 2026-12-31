// Small builders for the log lines the tests feed in. All content is invented.

import { ClaudeParser, classifyClaudePath } from "@/lib/sources/claudeParse";
import { CodexParser } from "@/lib/sources/codexParse";
import { LineSplitter } from "@/lib/sources/lines";
import { mergeFiles } from "@/lib/sources/merge";
import { finalizeSnapshot } from "@/lib/snapshot";
import type { FileParser, ParsedFile } from "@/lib/sources/types";

let n = 0;
const next = () => `u-${++n}`;
export const T0 = Date.UTC(2026, 10, 18, 18, 0, 0);
export const iso = (offset = 0) => new Date(T0 + offset).toISOString();
export const lines = (...rows: unknown[]) => rows.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("\n") + "\n";

function parseText(text: string, parser: FileParser): ParsedFile {
  const splitter = new LineSplitter(parser);
  splitter.push(Buffer.from(text));
  return splitter.end();
}

export interface Tokens {
  in?: number;
  out?: number;
  write?: number;
  write1h?: number;
  read?: number;
}
export const claudeUsage = (t: Tokens, extra: object = {}) => ({
  input_tokens: t.in ?? 0,
  output_tokens: t.out ?? 0,
  cache_creation_input_tokens: (t.write ?? 0) + (t.write1h ?? 0),
  cache_read_input_tokens: t.read ?? 0,
  cache_creation: { ephemeral_5m_input_tokens: t.write ?? 0, ephemeral_1h_input_tokens: t.write1h ?? 0 },
  ...extra,
});

export function reply(id: string, usage: object, over: { model?: string; at?: number; tools?: [string, string][]; line?: object } = {}) {
  return {
    type: "assistant",
    uuid: next(),
    timestamp: iso(over.at),
    cwd: "/work/shop",
    ...over.line,
    message: {
      id,
      role: "assistant",
      model: over.model ?? "claude-opus-5-6",
      content: (over.tools ?? []).map(([tid, name]) => ({ type: "tool_use", id: tid, name, input: {} })),
      usage,
    },
  };
}

export const prompt = (content: unknown, over: object = {}) => ({
  type: "user",
  uuid: next(),
  timestamp: iso(),
  cwd: "/work/shop",
  message: { role: "user", content },
  ...over,
});

export function claudeFile(rel: string, text: string, agentType: string | null = null): ParsedFile {
  return parseText(text, new ClaudeParser({ file: rel, ...classifyClaudePath(rel), agentType }));
}
export const claude = (...rows: unknown[]) => claudeFile("-work-shop/s1.jsonl", lines(...rows));

export const event = (type: string, payload: object, at = 0) => ({ timestamp: iso(at), type, payload });
export const codexUsage = (input: number, cached: number, output: number) => ({
  input_tokens: input,
  cached_input_tokens: cached,
  output_tokens: output,
  reasoning_output_tokens: 0,
  total_tokens: input + output,
});
export function codexFile(name: string, ...rows: unknown[]): ParsedFile {
  return parseText(lines(...rows), new CodexParser(name));
}

export const snapshotOf = (...files: ParsedFile[]) => finalizeSnapshot([mergeFiles(files)]);
export const sum = (list: { usage: { input: number; output: number; cacheCreate: number; cacheRead: number } }[]) =>
  list.reduce((a, m) => a + m.usage.input + m.usage.output + m.usage.cacheCreate + m.usage.cacheRead, 0);
