// Ingestion contract. A log file is parsed on its own into a ParsedFile (which
// makes parsing easy to run in a worker, and easy to cache per file); merge.ts
// then combines files, counting every response once.

import type { HistoryEntry, MessageRecord, PromptRecord, SessionMeta, Source } from "../types";

/** A message before its cost is known. `recordedCost` is what the tool itself logged. */
export type RawMessage = Omit<MessageRecord, "cost" | "priced"> & { recordedCost?: number };

export interface ParsedMessage extends RawMessage {
  /** ids of its tool calls, so copies of a message in other files add nothing twice */
  toolIds: string[];
}

/** Where a title came from: a person's own title beats a generated one. */
export type TitleRank = 0 | 1 | 2 | 3;

export interface ParsedFile {
  source: Source;
  /** stable id for this file, used for ordering */
  file: string;
  sessionId: string;
  isSidechain: boolean;
  /** encoded project folder (Claude), shared by every file of a project */
  projectKey: string;
  /** folder the agent was started in, when the log proves it */
  root: string | null;
  /** first working directory seen */
  cwd: string;
  firstTs: number;
  lastTs: number;
  title: string | null;
  titleRank: TitleRank;
  prompts: { id: string; ts: number; answer?: true }[];
  messages: ParsedMessage[];
  lines: number;
  assistantLines: number;
  duplicateLines: number;
  malformedLines: number;
}

export interface UnreadFile {
  source: Source;
  file: string;
  bytes: number;
  reason: string;
}

/** Files that affect the cache signature for a source (mtime/size are hashed). */
export interface DiscoverResult {
  source: Source;
  present: boolean;
  /** transcript/db files whose mtime+size invalidate the cache */
  sigPaths: string[];
  /** auxiliary files (history, etc.) also folded into the signature */
  historyPaths: string[];
}

export interface LoaderDiagnostics {
  fileCount: number;
  lineCount: number;
  assistantLineCount: number;
  duplicateLineCount: number;
  malformedLineCount: number;
}

export interface LoaderResult {
  messages: RawMessage[];
  prompts: PromptRecord[];
  sessionMeta: Map<string, SessionMeta>;
  history: HistoryEntry[];
  unread: UnreadFile[];
  diagnostics: LoaderDiagnostics;
}

export interface SourceLoader {
  source: Source;
  /** Cheaply resolve which files exist (for the cache signature). */
  discover(): Promise<DiscoverResult>;
  /** Parse everything for this source. May reuse a prior discover result. */
  load(discovered?: DiscoverResult): Promise<LoaderResult>;
}

export function emptyDiagnostics(): LoaderDiagnostics {
  return { fileCount: 0, lineCount: 0, assistantLineCount: 0, duplicateLineCount: 0, malformedLineCount: 0 };
}

export function newParsedFile(source: Source, file: string, sessionId: string): ParsedFile {
  return {
    source,
    file,
    sessionId,
    isSidechain: false,
    projectKey: "",
    root: null,
    cwd: "",
    firstTs: Infinity,
    lastTs: -Infinity,
    title: null,
    titleRank: 0,
    prompts: [],
    messages: [],
    lines: 0,
    assistantLines: 0,
    duplicateLines: 0,
    malformedLines: 0,
  };
}

/** One log line, as text or raw bytes. `has` lets a parser skip lines without decoding them. */
export interface Line {
  has(needle: string): boolean;
  text(): string;
}

export interface FileParser {
  line(l: Line): void;
  finish(): ParsedFile;
}
