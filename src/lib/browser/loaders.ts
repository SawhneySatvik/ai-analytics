// Reads the logs a browser was handed, with the same parsers as the command. Paths tell
// Claude Code from Codex; files without any are told apart by their first lines. Runs in
// a worker on the site (src/web/reader.ts), so a large folder does not freeze the page.

import {
  ClaudeParser,
  classifyClaudePath,
  parseAgentMeta,
  parseClaudeHistory,
} from "../sources/claudeParse";
import { CodexParser, parseCodexHistory, parseCodexNames } from "../sources/codexParse";
import { parseStream } from "../sources/lines";
import { mergeFiles } from "../sources/merge";
import { readStats, recordOf, rowsOf, type Row, type StatsRecord } from "../reported";
import { finalizeSnapshot } from "../snapshot";
import type { HistoryEntry, Snapshot, Source } from "../types";
import type { LoaderResult, ParsedFile, UnreadFile } from "../sources/types";
import type { SourceFile } from "./collect";
import { isStats } from "./places";

/** Bytes of the logs themselves, so that one large log does not look like no progress. */
export interface Progress {
  bytes: number;
  total: number;
  files: number;
  of: number;
}
export interface Watch {
  onProgress?: (p: Progress) => void;
  /** Each log as it is read, before copies of a reply in other logs are taken out. */
  onLog?: (log: ParsedFile) => void;
}

const basename = (relPath: string) => relPath.split("/").pop() ?? relPath;

// ── classification ──────────────────────────────────────────────────────────

/** Segment index of a named directory in a "/"-joined path, or -1. */
function segIndex(relPath: string, name: string): number {
  return relPath.split("/").indexOf(name);
}

/** Peek a few lines to tell Claude vs Codex when there's no folder structure. */
function sniffSource(text: string): "claude" | "codex" | null {
  let n = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line) as Record<string, unknown>;
      if (o && typeof o === "object") {
        const t = o.type;
        if ("payload" in o || t === "session_meta" || t === "turn_context" || t === "event_msg" || t === "response_item") return "codex";
        if ("uuid" in o || t === "assistant" || t === "user" || t === "summary") return "claude";
      }
    } catch {
      /* skip */
    }
    if (++n >= 20) break;
  }
  return null;
}

// ── ingest ────────────────────────────────────────────────────────────────

async function* chunksOf(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

const NO_ZSTD = "this browser cannot open Codex's compressed sessions; `npx agentmon` can";

function openChunks(blob: Blob, name: string, onBytes: (n: number) => void): AsyncIterable<Uint8Array> {
  const counted = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      onBytes(chunk.length);
      out.enqueue(chunk);
    },
  });
  const raw = blob.stream().pipeThrough(counted) as ReadableStream<Uint8Array>;
  if (!name.endsWith(".zst")) return chunksOf(raw);
  let unzip: ReadableWritablePair<Uint8Array, Uint8Array>;
  try {
    // Not in the TypeScript DOM types yet; browsers without it throw here.
    unzip = new DecompressionStream("zstd" as CompressionFormat) as unknown as typeof unzip;
  } catch {
    throw new Error(NO_ZSTD);
  }
  return chunksOf(raw.pipeThrough(unzip));
}

/** What a browser says when it cannot open a file, in words. */
function why(e: unknown): string {
  const name = (e as DOMException)?.name;
  if (name === "NotReadableError" || name === "NotAllowedError" || name === "SecurityError") return "the browser could not open it";
  if (name === "NotFoundError") return "it was deleted while the others were being read";
  return e instanceof Error ? e.message : String(e);
}

const HEAD_BYTES = 64 * 1024;
/** Files asked about at once. */
const AT_ONCE = 64;

interface Log {
  sf: SourceFile;
  kind: Source | null;
  rel: string;
  size: number;
  written: number;
  /** Why it could not even be looked at. */
  failed?: string;
}

/** Size and age of every log, without reading any. */
async function measure(logs: Log[]): Promise<void> {
  for (let i = 0; i < logs.length; i += AT_ONCE) {
    await Promise.all(
      logs.slice(i, i + AT_ONCE).map(async (log) => {
        try {
          const blob = await log.sf.open();
          log.size = blob.size;
          log.written = (blob as File).lastModified ?? 0;
        } catch (e) {
          log.failed = why(e);
        }
      }),
    );
  }
}

/** The same log reached through two folders is read once: the plain copy, or else the longer one. */
function onlyOnce(logs: Log[]): Log[] {
  const kept = new Map<string, Log>();
  const zipped = (l: Log) => Number(l.sf.relPath.endsWith(".zst"));
  for (const log of logs) {
    const key = log.kind ? `${log.kind} ${log.rel.replace(/\.zst$/, "")}` : log.sf.relPath;
    const known = kept.get(key);
    if (!known || zipped(log) - zipped(known) < 0 || (zipped(log) === zipped(known) && log.size > known.size)) kept.set(key, log);
  }
  return [...kept.values()];
}

/** Claude Code's own count. From two folders, the later figures win, as they do in the ledger. */
async function readCounts(files: SourceFile[]): Promise<StatsRecord | null> {
  const rows: Row[] = [];
  let problem: string | null = null;
  for (const f of files) {
    try {
      const blob = await f.open();
      const read = readStats(await blob.text(), (blob as File).lastModified || Date.now());
      if ("problem" in read) problem = read.problem;
      else rows.push(...rowsOf(read));
    } catch {
      problem = "could not be opened";
    }
  }
  return recordOf(rows, rows.length ? null : problem);
}

/**
 * Read a set of files one at a time and in pieces, so memory stays small however large a
 * log is. The oldest comes first, so a year fills in from January.
 */
export async function readSourceFiles(files: SourceFile[], watch: Watch = {}): Promise<{ source: "claude" | "codex"; result: LoaderResult }[]> {
  const agentTypes = new Map<string, string>();
  const histories: SourceFile[] = [];
  const counts: SourceFile[] = [];
  const names = new Map<string, string>();
  const found: Log[] = [];
  const textOf = (sf: SourceFile) => sf.open().then((b) => b.text(), () => "");

  for (const sf of files) {
    const { relPath } = sf;
    const name = basename(relPath);
    const projects = segIndex(relPath, "projects");
    const inCodex = segIndex(relPath, "sessions") >= 0 || segIndex(relPath, "archived_sessions") >= 0;
    const log = (kind: Source | null, rel: string) => found.push({ sf, kind, rel, size: 0, written: 0 });
    if (isStats(name)) counts.push(sf);
    else if (name === "history.jsonl") histories.push(sf);
    else if (name === "session_index.jsonl") for (const [id, n] of parseCodexNames(await textOf(sf))) names.set(id, n);
    else if (relPath.endsWith(".meta.json")) {
      const type = parseAgentMeta(await textOf(sf));
      if (type) agentTypes.set(relPath.replace(/\.meta\.json$/, ".jsonl"), type);
    } else if (name.startsWith("rollout-") && (inCodex || projects < 0)) log("codex", name);
    else if (projects >= 0) log("claude", relPath.split("/").slice(projects + 1).join("/"));
    else log(null, relPath);
  }

  await measure(found);
  const logs = onlyOnce(found).sort((a, b) => a.written - b.written);
  const total = logs.reduce((n, l) => n + l.size, 0);
  const parsed: Record<"claude" | "codex", ParsedFile[]> = { claude: [], codex: [] };
  const unread: Record<"claude" | "codex", UnreadFile[]> = { claude: [], codex: [] };
  let before = 0;
  const tell = (files: number, bytes: number) => watch.onProgress?.({ bytes: Math.min(bytes, total), total, files, of: logs.length });
  tell(0, 0);

  for (const [i, log] of logs.entries()) {
    const { sf, rel, size } = log;
    const name = basename(sf.relPath);
    let kind = log.kind;
    let read = 0;
    try {
      if (log.failed) throw new Error(log.failed);
      const blob = await sf.open();
      // A file that may not be read says so here. Streaming it would only say "network error".
      await blob.slice(0, 1).arrayBuffer();
      kind ??= sniffSource(await blob.slice(0, HEAD_BYTES).text());
      const parser =
        kind === "codex"
          ? new CodexParser(name)
          : kind === "claude" &&
            new ClaudeParser({
              file: rel,
              ...(log.kind ? classifyClaudePath(rel) : { sessionId: name.replace(/\.jsonl$/, ""), isSidechain: false, projectKey: "" }),
              agentType: agentTypes.get(sf.relPath) ?? null,
            });
      if (parser) {
        const file = await parseStream(
          openChunks(blob, name, (n) => tell(i, before + Math.min(size, (read += n)))),
          parser,
        );
        parsed[file.source as "claude" | "codex"].push(file);
        watch.onLog?.(file);
      }
    } catch (e) {
      const source = kind === "codex" ? "codex" : "claude";
      unread[source].push({ source, file: sf.relPath, bytes: size, reason: why(e) });
    }
    tell(i + 1, (before += size));
  }

  const history: Record<"claude" | "codex", HistoryEntry[]> = { claude: [], codex: [] };
  for (const h of histories) {
    const text = await textOf(h);
    // Each tool's history has its own field names, so the wrong parser yields nothing.
    for (const e of parseClaudeHistory(text)) history.claude.push(e);
    for (const e of parseCodexHistory(text)) history.codex.push(e);
  }

  const stats = { claude: await readCounts(counts), codex: null };
  return (["claude", "codex"] as const)
    .filter((source) => parsed[source].length || unread[source].length || stats[source]?.days.size)
    .map((source) => ({ source, result: mergeFiles(parsed[source], { history: history[source], names, unread: unread[source], stats: stats[source] }) }));
}

/** The same as one Snapshot. */
export async function ingestSourceFiles(files: SourceFile[], watch?: Watch): Promise<Snapshot> {
  const read = await readSourceFiles(files, watch);
  return finalizeSnapshot(read.map((r) => r.result), { extraWarnings: read.length ? [] : ["No Claude Code (~/.claude) or Codex (~/.codex) sessions were found in that folder."] });
}
