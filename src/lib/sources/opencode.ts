import { withKept } from "../ledger/readLogs";
import { identifyModel } from "../models";
import { OPENCODE_DATA_DIR, OPENCODE_DB_FILE } from "../paths";
import type { TokenUsage } from "../types";
import { emptyUsage, totalTokens } from "../usage";
import { statAll } from "./fsutil";
import { mergeFiles } from "./merge";
import { hasTable, openDatabase, type Database } from "./sqlite";
import { newParsedFile, type DiscoverResult, type LoaderResult, type ParsedFile, type SourceLoader, type UnreadFile } from "./types";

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
export const isFree = (provider: string, model: string) => LOCAL_HOST.test(provider) || /[-:]free$/i.test(model);

function columns(db: Database, table: string): Set<string> {
  return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((r) => str(r.name)));
}

function readSessions(db: Database): Map<string, SessionRow> {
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

function readToolNames(db: Database): Map<string, string[]> {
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

/** One file's worth per session a person opened, with its subagents' messages inside. */
function read(db: Database): Map<string, ParsedFile> {
  const files = new Map<string, ParsedFile>();
  if (!hasTable(db, "message") || !hasTable(db, "session")) return files;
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
    const own = str(row.session_id);
    const sessionId = rootOf(own);
    const session = sessions.get(sessionId);
    let f = files.get(sessionId);
    if (!f) {
      f = newParsedFile("opencode", sessionId, sessionId);
      if (session) Object.assign(f, { firstTs: session.created, lastTs: session.updated, title: session.title, titleRank: 2 });
      files.set(sessionId, f);
    }
    f.lines++;
    let d: MsgData;
    try {
      d = JSON.parse(str(row.data)) as MsgData;
    } catch {
      f.malformedLines++;
      continue;
    }
    const isSidechain = own !== sessionId;
    f.root ||= session?.directory || d.path?.cwd || null;
    const id = str(row.id);
    const ts = num(d.time?.created) || num(row.time_created);
    if (!session) {
      f.firstTs = Math.min(f.firstTs, ts);
      f.lastTs = Math.max(f.lastTs, ts);
    }

    if (d.role === "user" && !isSidechain) f.prompts.push({ id, ts });
    if (d.role !== "assistant" || !d.tokens) continue;

    f.assistantLines++;
    const provider = str(d.providerID);
    const modelId = str(d.modelID);
    const model = identifyModel(modelId);
    // OpenCode records 0 for subscription logins too, which is not a price. Keep a
    // recorded 0 only where the tokens really were free; otherwise use list prices.
    const recorded = num(d.cost);
    const toolCalls = tools.get(id) ?? [];
    f.messages.push({
      messageId: id,
      sessionId,
      projectPath: "",
      ts,
      source: "opencode",
      vendor: model.vendor,
      model: model.key,
      rawModel: provider ? `${provider}/${modelId}` : modelId || "unknown",
      modelLabel: model.label,
      usage: usageFrom(d.tokens),
      recordedCost: recorded > 0 || isFree(provider, modelId) ? recorded : undefined,
      isSidechain,
      agentType: isSidechain ? str(d.agent) || str(d.mode) || "subagent" : null,
      toolCalls,
      toolIds: toolCalls.map((_, i) => `${id}:${i}`),
      serviceTier: null,
      speed: null,
      version: null,
      gitBranch: null,
    });
  }
  return files;
}

/** Changes whenever anything counted in the session does. */
const sizeOf = (f: ParsedFile) => f.lines + f.messages.reduce((n, m) => n + totalTokens(m.usage) + m.toolCalls.length, 0);

async function load(discovered?: DiscoverResult): Promise<LoaderResult> {
  const [found] = discovered?.logs ?? (await statAll([OPENCODE_DB_FILE]));
  const unread: UnreadFile[] = [];
  let now: Map<string, ParsedFile> | null = new Map();
  if (found) {
    let db: Database | null = null;
    try {
      db = await openDatabase(OPENCODE_DB_FILE, true);
      now = read(db);
    } catch (e) {
      now = null;
      unread.push({ source: "opencode", file: OPENCODE_DB_FILE, bytes: found.size, reason: e instanceof Error ? e.message : String(e) });
    } finally {
      db?.close();
    }
  }
  const { files, kept } = await withKept("opencode", OPENCODE_DATA_DIR, now && [...now].map(([key, file]) => ({ key, size: sizeOf(file), mtime: file.lastTs, file })));
  return mergeFiles(files, { unread, kept });
}

export const opencodeLoader: SourceLoader = {
  source: "opencode",
  async discover(): Promise<DiscoverResult> {
    // Writes land in the WAL before checkpoint, so it counts as well.
    return { source: "opencode", logs: await statAll([OPENCODE_DB_FILE]), extra: await statAll([`${OPENCODE_DB_FILE}-wal`]) };
  },
  load,
};
