// ───────────────────────────────────────────────────────────────────────────
// Shared types for the coding-CLI usage analytics app.
// ───────────────────────────────────────────────────────────────────────────

/** Which CLI tool a record came from. "serve" is what `agentmon serve` passed on to the others, which keep no log of it. */
export type Source = "claude" | "codex" | "opencode" | "serve";

/** Who makes the model. "none" is for placeholder lines that never reached a model. */
export type Vendor =
  | "anthropic"
  | "openai"
  | "google"
  | "deepseek"
  | "moonshot"
  | "zai"
  | "alibaba"
  | "xai"
  | "mistral"
  | "minimax"
  | "meta"
  | "other"
  | "none";

/** Display-ready model identity, the same for every tool. */
export interface ModelTag {
  key: string;
  label: string;
  color: string;
}

/** The five billable token buckets plus server-tool request counts. */
export interface TokenUsage {
  input: number;
  output: number;
  cacheCreate5m: number;
  cacheCreate1h: number;
  /** = cache_creation_input_tokens (== 5m + 1h when the split is present). */
  cacheCreate: number;
  cacheRead: number;
  /** Reasoning/thinking output tokens reported separately (Codex/OpenCode); 0 for Claude. */
  reasoning: number;
  webSearch: number;
  webFetch: number;
}

/** One generation (one turn), deduped to exactly one record per message.id. */
export interface MessageRecord {
  messageId: string;
  sessionId: string; // parent session (path-derived; subagents roll up here)
  projectPath: string;
  ts: number; // epoch ms
  source: Source; // which CLI tool produced this record
  vendor: Vendor;
  model: string; // stable model key from identifyModel(), e.g. "opus-5-6"
  rawModel: string; // raw model id as written on disk
  modelLabel: string; // human-readable model name for display
  usage: TokenUsage;
  /** Largest prompt sent in one request, when a turn made several (sets the price tier). */
  promptTokens?: number;
  cost: number; // USD at API list prices, or the tool's own recorded cost
  /** false when no price is on file; its cost is 0 and is reported as unpriced */
  priced: boolean;
  /** an advisor-model call made inside another response; billed, but not a turn of its own */
  isAdvisor?: boolean;
  isSidechain: boolean; // true => subagent / sidechain (Claude-only concept)
  agentType: string | null; // subagent type, from sibling *.meta.json
  toolCalls: string[]; // tool_use block names emitted by this message
  serviceTier: string | null;
  speed: string | null; // "fast" indicates fast-mode
  geo?: string | null; // "us" carries a data-residency premium
  effort?: string | null;
  skill?: string | null;
  mcpServer?: string | null;
  plugin?: string | null;
  version: string | null;
  gitBranch: string | null;
}

/** Per-session timing/title gathered from all (deduped) lines, not just usage. */
export interface SessionMeta {
  sessionId: string;
  source: Source;
  projectPath: string;
  firstTs: number;
  lastTs: number;
  userPromptCount: number;
  title: string | null;
  fileCount: number;
}

/** One prompt typed by a person: when and where, never what it said. */
export interface PromptRecord {
  ts: number;
  /** A reply to a question the agent asked. It ends a run but is not a prompt. */
  answer?: true;
  sessionId: string;
  source: Source;
  projectPath: string;
}

export interface SessionRecord {
  sessionId: string;
  source: Source;
  projectPath: string;
  projectName: string;
  firstTs: number;
  lastTs: number;
  durationMs: number;
  messageCount: number;
  toolCallCount: number;
  userPromptCount: number;
  models: ModelTag[];
  usage: TokenUsage;
  cost: number;
  /** tokens no price is known for, so not in `cost` */
  unpriced: number;
  subagentMessageCount: number;
  isResumed: boolean;
  title: string | null;
}

export interface ProjectRecord {
  projectPath: string;
  projectName: string;
  sessionCount: number;
  messageCount: number;
  toolCallCount: number;
  usage: TokenUsage;
  cost: number;
  /** tokens no price is known for, so not in `cost` */
  unpriced: number;
  firstTs: number;
  lastTs: number;
}

export interface ModelRecord {
  key: string;
  label: string;
  color: string;
  sources: Source[];
  vendor: Vendor;
  messageCount: number;
  usage: TokenUsage;
  cost: number;
  priced: boolean;
}

/** A line of a tool's own list of typed prompts. `display` is what was typed, so it stays in the loaders. */
export interface HistoryEntry {
  source: Source;
  display: string;
  timestamp: number;
  project: string;
  sessionId: string;
}

/** What we could not read or price. Every surface must show this when non-empty. */
export interface DataHealth {
  /** files that exist but could not be read */
  unread: { source: Source; count: number; bytes: number; reason: string }[];
  /** models with no price on file: counted in tokens, excluded from dollars */
  unpriced: { key: string; label: string; calls: number; tokens: number }[];
  malformedLines: number;
  /** logs that are gone from disk and counted from the ledger */
  kept: KeptLogs[];
}

export interface KeptLogs {
  source: Source;
  files: number;
  /** of those, read by a version that has since learned to read better */
  olderReader: number;
}

export interface ReportedModel {
  model: string; // the same keys as MessageRecord.model
  label: string;
  tokens: number;
}

/**
 * What Claude Code's own statistics add to what was counted (see reported.ts). These
 * tokens have a model and mostly a day. They have no price, project, session or hour.
 */
export interface Reported {
  /** When the figures were read, and the last day they cover. */
  at: number;
  upto: string | null;
  /** Why the file could not be read now, which leaves the figures saved earlier. */
  problem: string | null;
  days: (ReportedModel & { date: string })[];
  /** Tokens without a date, and between which days each reading proves they were used. */
  undated: { since: string; upto: string; models: ReportedModel[] }[];
  /** Days the file has a figure for, and days it only lists as active. */
  known: string[];
  bare: string[];
  /** Its lifetime total, as it is in the file. */
  says: { total: number; since: string } | null;
  /** Days on which the logs show more than the file does. */
  more: number;
  /** Days it has changed since they were first read, and what they came to before and after. */
  corrected: { days: number; was: number; now: number } | null;
}

/** The full in-memory snapshot, cached and invalidated by file signature. */
export interface Snapshot {
  builtAt: number;
  buildMs: number;
  messages: MessageRecord[];
  prompts: PromptRecord[];
  health: DataHealth;
  sessionMeta: Record<string, SessionMeta>;
  /** when each prompt was typed whose session log no longer exists */
  lostPrompts: number[];
  /** Only Claude Code keeps such a count. Missing from snapshots saved before it was read. */
  reported?: Reported | null;
  // Ingestion diagnostics
  fileCount: number;
  lineCount: number;
  assistantLineCount: number;
  duplicateLineCount: number;
  malformedLineCount: number;
  distinctMessageCount: number;
  warnings: string[];
  timezone: string;
}

export interface Filters {
  from?: number; // epoch ms inclusive
  to?: number; // epoch ms inclusive
  project?: string; // projectPath
  source?: Source;
  model?: string; // model key
  scope?: "all" | "main" | "subagent";
}
