// Browser-side file collection + classification. Walks a granted
// FileSystemDirectoryHandle (Chromium) OR accepts an uploaded File[] (drag-drop
// / <input webkitdirectory>), then routes each .jsonl through the SAME pure
// parsers the Node loaders use. Path-based classification mirrors the Node
// loaders (projects/ → Claude, sessions/ → Codex); loose files (no folder
// structure) fall back to a content sniff so single-file drag-drop still works.

import {
  ClaudeParser,
  classifyClaudePath,
  parseAgentMeta,
  parseClaudeHistory,
} from "../sources/claudeParse";
import { CodexParser, parseCodexHistory, parseCodexNames } from "../sources/codexParse";
import { parseStream } from "../sources/lines";
import { mergeFiles } from "../sources/merge";
import { finalizeSnapshot } from "../snapshot";
import type { HistoryEntry, Snapshot, Source } from "../types";
import type { LoaderResult, ParsedFile, UnreadFile } from "../sources/types";

export interface SourceFile {
  /** path relative to the connected root, normalized to "/" separators */
  relPath: string;
  open: () => Promise<Blob>;
}

export interface IngestProgress {
  phase: "scanning" | "reading" | "finalizing";
  done: number;
  total: number;
  label?: string;
}

export type ProgressFn = (p: IngestProgress) => void;

const isData = (name: string) => /\.(jsonl|jsonl\.zst|meta\.json)$/.test(name);
const basename = (relPath: string) => relPath.split("/").pop() ?? relPath;

// The CLI data folders. Because ~/.claude and ~/.codex are HIDDEN dot-folders
// that the OS file picker won't show, most people can't select them directly —
// so we let them pick their (visible) home folder and step only into these
// folders, never scanning the rest of the disk.
const DATA_DIRS = new Set([".claude", ".codex", "projects", "sessions", "archived_sessions"]);

// ── collection ────────────────────────────────────────────────────────────

/**
 * Walk a directory handle collecting .jsonl / .meta.json files. From a
 * non-data location we descend ONLY into the CLI data folders (so picking your
 * home folder locates ~/.claude & ~/.codex without reading everything else);
 * once inside a data tree we walk it fully. Data files at the picked level are
 * always collected (e.g. history.jsonl when you pick .claude itself).
 */
export async function walkDirectory(
  handle: FileSystemDirectoryHandle,
  onProgress?: ProgressFn,
  prefix = "",
  out: SourceFile[] = [],
  insideData = false,
): Promise<SourceFile[]> {
  // Someone who picks `projects` or `sessions` itself is already inside the data.
  if (!prefix && !insideData && DATA_DIRS.has(handle.name)) {
    return walkDirectory(handle, onProgress, handle.name, out, true);
  }
  // @ts-expect-error — values() async-iterator is not yet in the TS DOM lib
  for await (const entry of handle.values() as AsyncIterable<FileSystemHandle>) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "directory") {
      const dataDir = DATA_DIRS.has(entry.name);
      if (insideData || dataDir) {
        await walkDirectory(
          entry as FileSystemDirectoryHandle,
          onProgress,
          relPath,
          out,
          insideData || dataDir,
        );
      }
    } else if (isData(entry.name)) {
      const fh = entry as FileSystemFileHandle;
      out.push({ relPath, open: () => fh.getFile() });
      onProgress?.({ phase: "scanning", done: out.length, total: 0, label: relPath });
    }
  }
  return out;
}

/** Convert an uploaded File[] (folder upload preserves webkitRelativePath). */
export function filesToSourceFiles(files: File[] | FileList): SourceFile[] {
  const arr = Array.from(files as ArrayLike<File>);
  return arr
    .filter((f) => isData(f.name))
    .map((f) => {
      const rel = ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name).replace(/\\/g, "/");
      return { relPath: rel, open: async () => f };
    });
}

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

function openChunks(blob: Blob, name: string): AsyncIterable<Uint8Array> {
  const raw = blob.stream() as ReadableStream<Uint8Array>;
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

const HEAD_BYTES = 64 * 1024;

/**
 * Parse a set of files into a Snapshot, one at a time and in pieces, so memory
 * stays small however large a transcript is. Paths tell Claude from Codex;
 * files with no recognizable path are identified by their first lines.
 */
export async function ingestSourceFiles(files: SourceFile[], onProgress?: ProgressFn): Promise<Snapshot> {
  const agentTypes = new Map<string, string>();
  const histories: SourceFile[] = [];
  const names = new Map<string, string>();
  const transcripts: { sf: SourceFile; kind: Source | null; rel: string }[] = [];
  // The same rollout reached through two connected folders is one session.
  const rollouts = new Set<string>();

  for (const sf of files) {
    const { relPath } = sf;
    const name = basename(relPath);
    const projects = segIndex(relPath, "projects");
    const inCodex = segIndex(relPath, "sessions") >= 0 || segIndex(relPath, "archived_sessions") >= 0;
    if (name === "history.jsonl") histories.push(sf);
    else if (name === "session_index.jsonl") {
      const text = await sf.open().then((b) => b.text(), () => "");
      for (const [id, n] of parseCodexNames(text)) names.set(id, n);
    }
    else if (relPath.endsWith(".meta.json")) {
      const type = await sf.open().then((b) => b.text()).then(parseAgentMeta, () => null);
      if (type) agentTypes.set(relPath.replace(/\.meta\.json$/, ".jsonl"), type);
    } else if (name.startsWith("rollout-") && (inCodex || projects < 0)) {
      const id = name.replace(/\.zst$/, "");
      if (rollouts.has(id)) continue;
      rollouts.add(id);
      transcripts.push({ sf, kind: "codex", rel: name });
    } else if (projects >= 0) {
      transcripts.push({ sf, kind: "claude", rel: relPath.split("/").slice(projects + 1).join("/") });
    } else transcripts.push({ sf, kind: null, rel: relPath });
  }

  const parsed: Record<"claude" | "codex", ParsedFile[]> = { claude: [], codex: [] };
  const unread: Record<"claude" | "codex", UnreadFile[]> = { claude: [], codex: [] };
  const seenClaude = new Set<string>();
  let done = 0;

  for (const { sf, kind: known, rel } of transcripts) {
    const name = basename(sf.relPath);
    let kind = known;
    let bytes = 0;
    try {
      const blob = await sf.open();
      bytes = blob.size;
      kind ??= sniffSource(await blob.slice(0, HEAD_BYTES).text());
      if (kind === "codex") {
        parsed.codex.push(await parseStream(openChunks(blob, name), new CodexParser(name)));
      } else if (kind === "claude" && !seenClaude.has(rel)) {
        seenClaude.add(rel);
        const place = known
          ? classifyClaudePath(rel)
          : { sessionId: name.replace(/\.jsonl$/, ""), isSidechain: false, projectKey: "" };
        const ctx = { file: rel, ...place, agentType: agentTypes.get(sf.relPath) ?? null };
        parsed.claude.push(await parseStream(openChunks(blob, name), new ClaudeParser(ctx)));
      }
    } catch (e) {
      const source = kind === "codex" ? "codex" : "claude";
      unread[source].push({ source, file: sf.relPath, bytes, reason: e instanceof Error ? e.message : String(e) });
    }
    onProgress?.({ phase: "reading", done: ++done, total: transcripts.length, label: sf.relPath });
  }

  onProgress?.({ phase: "finalizing", done, total: done });

  const history: Record<"claude" | "codex", HistoryEntry[]> = { claude: [], codex: [] };
  for (const h of histories) {
    const text = await h.open().then((b) => b.text(), () => "");
    // Each tool's history has its own field names, so the wrong parser yields nothing.
    for (const e of parseClaudeHistory(text)) history.claude.push(e);
    for (const e of parseCodexHistory(text)) history.codex.push(e);
  }

  const results: LoaderResult[] = [];
  for (const source of ["claude", "codex"] as const) {
    if (!parsed[source].length && !unread[source].length) continue;
    results.push(mergeFiles(parsed[source], { history: history[source], names, unread: unread[source] }));
  }

  const extraWarnings = results.length
    ? []
    : ["No Claude Code (~/.claude) or Codex (~/.codex) sessions were found in that folder."];
  return finalizeSnapshot(results, { extraWarnings });
}
