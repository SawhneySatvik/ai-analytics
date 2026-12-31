import { existsSync, statSync } from "node:fs";

import { OPENCODE_DB_FILE } from "../paths";
import { identifyModel } from "../models";
import { projectRoot } from "../projectPath";
import { emptyUsage } from "../usage";
import type { TokenUsage } from "../types";
import { emptyDiagnostics, type DiscoverResult, type LoaderResult, type SourceLoader } from "./types";

// ── format ───────────────────────────────────────────────────────────────────
// OpenCode persists everything in a SQLite DB (~/.local/share/opencode/opencode.db):
//   session(id, directory, title, model, cost, tokens_*, time_created, time_updated)
//   message(id, session_id, time_created, time_updated, data TEXT-json)
//   part(id, message_id, session_id, data TEXT-json)
// The rich per-message record lives in message.data:
//   { role, modelID, providerID, cost, path:{cwd}, time:{created,completed},
//     tokens:{ input, output, reasoning, cache:{ read, write }, total } }
// Token identity (verified): total = input + output + reasoning + cache.read + cache.write.
// We fold `reasoning` into `output` (a sub-count, matching the Claude/Codex
// convention) so totalTokens() reconciles to `total`.
// Tool-call names come from part rows with data.type === "tool" (data.tool).

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// Minimal structural view of node:sqlite (typed locally so it compiles even
// where @types/node lacks the experimental module).
interface SqliteStmt {
  all(...params: unknown[]): Record<string, unknown>[];
}
interface SqliteDB {
  prepare(sql: string): SqliteStmt;
  close(): void;
}
type DatabaseSyncCtor = new (path: string, opts?: { readOnly?: boolean }) => SqliteDB;

async function openReadOnly(file: string): Promise<SqliteDB> {
  // Built from parts (not a literal) so esbuild — used to bundle the CLI — can't
  // statically strip the `node:` prefix into a broken `import("sqlite")`. The
  // webpackIgnore comment keeps Next/webpack from trying to bundle it either; at
  // runtime both just import the real `node:sqlite` builtin.
  const spec = ["node", "sqlite"].join(":");
  const mod = (await import(/* webpackIgnore: true */ spec)) as unknown as { DatabaseSync: DatabaseSyncCtor };
  return new mod.DatabaseSync(file, { readOnly: true });
}

function hasTable(db: SqliteDB, name: string): boolean {
  return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").all(name).length > 0;
}

interface MsgData {
  role?: string;
  agent?: string;
  mode?: string;
  modelID?: string;
  providerID?: string;
  cost?: number;
  path?: { cwd?: string; root?: string };
  time?: { created?: number };
  tokens?: {
    input?: number;
    output?: number;
    reasoning?: number;
    cache?: { read?: number; write?: number };
  };
}

function usageFrom(t: NonNullable<MsgData["tokens"]>): TokenUsage {
  const u = emptyUsage();
  const reasoning = num(t.reasoning);
  u.input = num(t.input);
  u.output = num(t.output) + reasoning; // fold reasoning into output (sub-count)
  u.reasoning = reasoning;
  u.cacheRead = num(t.cache?.read);
  u.cacheCreate = num(t.cache?.write);
  return u;
}

interface SessionRow {
  parent: string | null;
  directory: string;
  title: string | null;
  created: number;
  updated: number;
}

/** Hosts that run on the user's own machine, and models the host gives away. */
const LOCAL_HOST = /^(ollama|lmstudio|lm-studio|llama\.?cpp|vllm|local)/i;
const isFree = (provider: string, model: string) => LOCAL_HOST.test(provider) || /[-:]free$/i.test(model);

function columns(db: SqliteDB, table: string): Set<string> {
  return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((r) => str(r.name)));
}

function readSessions(db: SqliteDB): Map<string, SessionRow> {
  const parent = columns(db, "session").has("parent_id") ? "parent_id" : "NULL";
  const rows = db.prepare(`SELECT id, ${parent} AS parent, directory, title, time_created, time_updated FROM session`);
  return new Map(
    rows.all().map((r) => [
      str(r.id),
      {
        parent: str(r.parent) || null,
        directory: str(r.directory),
        title: str(r.title) || null,
        created: num(r.time_created),
        updated: num(r.time_updated),
      },
    ]),
  );
}

function readToolNames(db: SqliteDB): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!hasTable(db, "part")) return out;
  const rows = db.prepare(
    "SELECT message_id AS mid, json_extract(data,'$.tool') AS tool FROM part WHERE json_extract(data,'$.type')='tool'",
  );
  for (const r of rows.all()) {
    const mid = str(r.mid);
    const tool = str(r.tool);
    if (mid && tool) out.set(mid, [...(out.get(mid) ?? []), tool]);
  }
  return out;
}

function read(db: SqliteDB, result: LoaderResult): void {
  if (!hasTable(db, "message") || !hasTable(db, "session")) return;
  const { diagnostics: diag, messages, prompts, sessionMeta } = result;
  const sessions = readSessions(db);
  const tools = readToolNames(db);

  /** The session a person opened, above any subagent sessions. */
  const rootOf = (id: string): string => {
    const seen = new Set<string>();
    while (sessions.get(id)?.parent && !seen.has(id)) {
      seen.add(id);
      id = sessions.get(id)!.parent!;
    }
    return id;
  };

  const rows = db.prepare("SELECT id, session_id, time_created, data FROM message ORDER BY time_created");
  for (const row of rows.all()) {
    diag.lineCount++;
    let d: MsgData;
    try {
      d = JSON.parse(str(row.data)) as MsgData;
    } catch {
      diag.malformedLineCount++;
      continue;
    }
    const own = str(row.session_id);
    const sessionId = rootOf(own);
    const session = sessions.get(sessionId);
    const isSidechain = own !== sessionId;
    const projectPath = projectRoot(session?.directory || d.path?.cwd || "");
    const ts = num(d.time?.created) || num(row.time_created);

    let meta = sessionMeta.get(sessionId);
    if (!meta) {
      meta = {
        sessionId,
        source: "opencode",
        projectPath,
        firstTs: session?.created ?? ts,
        lastTs: session?.updated ?? ts,
        userPromptCount: 0,
        title: session?.title ?? null,
        fileCount: 1,
      };
      sessionMeta.set(sessionId, meta);
    }

    if (d.role === "user" && !isSidechain) {
      meta.userPromptCount++;
      prompts.push({ ts, sessionId, source: "opencode", projectPath });
    }
    if (d.role !== "assistant" || !d.tokens) continue;

    diag.assistantLineCount++;
    const provider = str(d.providerID);
    const modelId = str(d.modelID);
    const model = identifyModel(modelId);
    const id = str(row.id);
    // OpenCode records 0 for subscription logins too, which is not a price. Keep a
    // recorded 0 only where the tokens really were free; otherwise use list prices.
    const recorded = num(d.cost);
    messages.push({
      messageId: id,
      uuid: id,
      requestId: null,
      sessionId,
      projectPath,
      ts,
      timestamp: ts ? new Date(ts).toISOString() : "",
      source: "opencode",
      vendor: model.vendor,
      model: model.key,
      rawModel: provider ? `${provider}/${modelId}` : modelId || "unknown",
      modelLabel: model.label,
      usage: usageFrom(d.tokens),
      recordedCost: recorded > 0 || isFree(provider, modelId) ? recorded : undefined,
      isSidechain,
      agentType: isSidechain ? str(d.agent) || str(d.mode) || "subagent" : null,
      toolCalls: tools.get(id) ?? [],
      serviceTier: null,
      speed: null,
      version: null,
      gitBranch: null,
    });
  }
  diag.fileCount = 1;
}

async function load(discovered?: DiscoverResult): Promise<LoaderResult> {
  const result: LoaderResult = {
    messages: [],
    prompts: [],
    sessionMeta: new Map(),
    history: [],
    unread: [],
    diagnostics: emptyDiagnostics(),
  };
  if (!(discovered ? discovered.present : existsSync(OPENCODE_DB_FILE))) return result;

  let db: SqliteDB | null = null;
  try {
    db = await openReadOnly(OPENCODE_DB_FILE);
    read(db, result);
  } catch (e) {
    const bytes = statSync(OPENCODE_DB_FILE, { throwIfNoEntry: false })?.size ?? 0;
    const reason = e instanceof Error ? e.message : String(e);
    result.unread.push({ source: "opencode", file: OPENCODE_DB_FILE, bytes, reason });
  } finally {
    db?.close();
  }
  return result;
}

export const opencodeLoader: SourceLoader = {
  source: "opencode",
  async discover(): Promise<DiscoverResult> {
    const present = existsSync(OPENCODE_DB_FILE);
    // Writes land in the WAL before checkpoint, so include it in the signature.
    const sigPaths = present
      ? [OPENCODE_DB_FILE, `${OPENCODE_DB_FILE}-wal`].filter((p) => existsSync(p))
      : [];
    return { source: "opencode", present, sigPaths, historyPaths: [] };
  },
  load,
};
