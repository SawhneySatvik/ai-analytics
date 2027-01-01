// Finds the sessions of a project, whichever agent they are from, and reads one.
//
// A session can be gigabytes. To list it, only its start and its end are read.

import { createReadStream } from "node:fs";
import fsp from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { pipeline, Readable } from "node:stream";
import zlib from "node:zlib";

import { CODEX_ARCHIVE_DIR, CODEX_SESSIONS_DIR, OPENCODE_DB_FILE, PROJECTS_DIR } from "../paths";
import { encodeProjectDir } from "../projectPath";
import { uniqueRollouts } from "../sources/codex";
import { threadIdFromName } from "../sources/codexParse";
import { statAll, walk } from "../sources/fsutil";
import { LineSplitter } from "../sources/lines";
import { hasTable, openDatabase, type Database } from "../sources/sqlite";
import type { LogFile } from "../sources/types";
import { ClaudeSession } from "./claude";
import { CodexSession } from "./codex";
import { GrokSession, readGrokSummary, type GrokSummary } from "./grok";
import { readOpenCode } from "./opencode";
import { projectOf } from "./project";
import { obj, parseJson, str, type Agent, type SessionLog, type SessionReader } from "./session";

export interface Found {
  agent: Agent;
  id: string;
  file: string;
  cwd: string;
  title: string | null;
  /** the last thing the person typed, and when */
  asked: string;
  typed: number;
  /** when the log last changed */
  active: number;
  /** a tool that it called and that has not answered */
  waitingOn: string | null;
  /** reads all of it */
  read: () => Promise<SessionLog>;
}

/** Who is asking, so that no session is handed to itself. */
export interface Caller {
  agent: Agent;
  id?: string;
  /** when the process that asks for it started; its session has been written to since */
  since?: number;
}

const GROK_SESSIONS_DIR = path.join(process.env.GROK_HOME?.trim() || path.join(homedir(), ".grok"), "sessions");

interface Want {
  limit: number;
  /** how its id starts */
  id: string;
}

/** How many sessions of one agent are looked at. The one wanted is nearly always the newest. */
const NEWEST = 8;
const HEAD = 1 << 18;
const TAIL = 1 << 21;

async function read(file: LogFile | { path: string }, reader: SessionReader, from = 0): Promise<SessionLog> {
  const lines = new LineSplitter(reader);
  if (file.path.endsWith(".zst")) for await (const chunk of unzip(file.path)) lines.push(chunk as Buffer);
  else {
    let skip = from > 0; // the first line is cut in half
    for await (const c of createReadStream(file.path, { start: from, highWaterMark: 1 << 20 })) {
      let chunk = c as Buffer;
      if (skip) {
        const at = chunk.indexOf(10);
        if (at < 0) continue;
        chunk = chunk.subarray(at + 1);
        skip = false;
      }
      lines.push(chunk);
    }
  }
  return lines.end();
}

function unzip(file: string): Readable {
  if (typeof zlib.createZstdDecompress !== "function") throw new Error("Codex compresses old sessions, and reading them needs Node 22.15 or newer.");
  const out = zlib.createZstdDecompress();
  pipeline(createReadStream(file), out, () => {}); // an error surfaces to whoever reads
  return out;
}

/** The end of a session: enough of it to hold something the person typed. */
async function glimpse(file: LogFile, reader: () => SessionReader): Promise<SessionLog> {
  for (let size = TAIL; ; size *= 8) {
    const from = file.path.endsWith(".zst") ? 0 : Math.max(0, file.size - size);
    const log = await read(file, reader(), from);
    if (log.asks.length || from === 0) return log;
  }
}

/** The first line that `pick` finds something in. */
async function fromHead<T>(file: string, pick: (line: Record<string, unknown>) => T | null): Promise<T | null> {
  let text = "";
  const source = file.endsWith(".zst") ? unzip(file) : createReadStream(file, { highWaterMark: 1 << 16 });
  try {
    for await (const chunk of source) {
      text += (chunk as Buffer).toString("utf8");
      const lines = text.split("\n");
      text = lines.pop() ?? "";
      for (const l of lines) {
        const hit = pick(parseJson(l) ?? {});
        if (hit != null) return hit;
      }
      if (text.length > 16 * HEAD) return null;
    }
    return text ? pick(parseJson(text) ?? {}) : null;
  } catch {
    return null;
  } finally {
    source.destroy();
  }
}

const newestFirst = (a: LogFile, b: LogFile) => b.mtime - a.mtime;

/** The glimpse of each file in turn, until there are enough. */
async function collect<T extends { file: LogFile }>(items: T[], limit: number, look: (item: T) => Promise<Found | null>): Promise<Found[]> {
  const out: Found[] = [];
  for (let i = 0; i < items.length && out.length < limit; i += limit) {
    const some = await Promise.all(items.slice(i, i + limit).map((x) => look(x).catch(() => null)));
    out.push(...some.filter((f): f is Found => !!f));
  }
  return out.slice(0, limit);
}

const found = (log: SessionLog, active: number, read: () => Promise<SessionLog>): Found | null => {
  const last = log.asks.at(-1);
  if (!last || log.helper) return null; // nobody spoke to it
  return { agent: log.agent, id: log.id, file: log.file, cwd: log.cwd, title: log.title, asked: last.text, typed: last.at || active, active, waitingOn: log.waitingOn, read };
};

async function claudeSessions(project: string, { limit, id }: Want): Promise<Found[]> {
  const named = encodeProjectDir(project);
  const dirs = await fsp.readdir(PROJECTS_DIR, { withFileTypes: true }).catch(() => []);
  const files = await Promise.all(
    dirs.filter((d) => d.isDirectory()).map(async (d) => {
      const dir = path.join(PROJECTS_DIR, d.name);
      const names = (await fsp.readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith(".jsonl") && !n.startsWith("agent-"));
      const logs = (await statAll(names.map((n) => path.join(dir, n)))).sort(newestFirst);
      const isOurs = async (l: LogFile) => {
        const cwd = await fromHead(l.path, (o) => str(o.cwd));
        return cwd == null ? null : projectOf(cwd) === project;
      };
      if (!d.name.startsWith(named)) {
        // Elsewhere, such as a worktree. The first session that tells is enough to leave a folder out.
        let ours: boolean | null = null;
        for (const l of logs) if ((ours = await isOurs(l)) !== null) break;
        if (!ours) return [];
      }
      // Every sign of a path is a dash in a folder's name, so web-shop and web/shop share one.
      const all = await Promise.all(logs.filter((l) => path.basename(l.path).startsWith(id)).map(async (log) => ({ log, ours: await isOurs(log) })));
      return all.filter((l) => l.ours).map((l) => l.log);
    }),
  );
  const mine = files.flat().sort(newestFirst);
  return collect(mine.map((file) => ({ file })), limit, async ({ file }) => {
    const reader = () => new ClaudeSession(path.basename(file.path, ".jsonl"), file.path);
    return found(await glimpse(file, reader), file.mtime, () => read(file, reader()));
  });
}

async function codexSessions(project: string, { limit, id }: Want): Promise<Found[]> {
  const rollouts = uniqueRollouts([...(await walk(CODEX_SESSIONS_DIR)), ...(await walk(CODEX_ARCHIVE_DIR))]).filter((f) => threadIdFromName(path.basename(f)).startsWith(id));
  const files = (await statAll(rollouts)).sort(newestFirst);
  const mine: { file: LogFile; cwd: string }[] = [];
  const same = new Map<string, boolean>();
  for (let i = 0; i < files.length && mine.length < limit; i += 32) {
    const heads = await Promise.all(files.slice(i, i + 32).map(async (file) => ({ file, meta: await fromHead(file.path, (o) => (o.type === "session_meta" ? obj(o.payload) : null)) })));
    for (const { file, meta } of heads) {
      const cwd = str(meta?.cwd);
      if (!cwd || obj(meta?.source).subagent != null || /^(subagent|guardian_review)$/.test(str(meta?.thread_source) ?? "")) continue;
      if (!same.has(cwd)) same.set(cwd, projectOf(cwd) === project);
      if (same.get(cwd)) mine.push({ file, cwd });
    }
  }
  return collect(mine, limit, async ({ file, cwd }) => {
    const reader = () => new CodexSession(threadIdFromName(path.basename(file.path)), file.path);
    const f = found(await glimpse(file, reader), file.mtime, () => read(file, reader()));
    return f && { ...f, cwd };
  });
}

async function withOpenCode<T>(work: (db: Database) => T, otherwise: T): Promise<T> {
  if (!(await fsp.stat(OPENCODE_DB_FILE).catch(() => null))) return otherwise;
  const db = await openDatabase(OPENCODE_DB_FILE, true);
  try {
    return hasTable(db, "session") && hasTable(db, "message") && hasTable(db, "part") ? work(db) : otherwise;
  } finally {
    db.close();
  }
}

const readRows = (id: string) =>
  withOpenCode((db) => {
    const [session] = db.prepare("SELECT * FROM session WHERE id = ?").all(id);
    if (!session) return null;
    return readOpenCode(
      {
        session,
        messages: db.prepare("SELECT id, time_created, data FROM message WHERE session_id = ? ORDER BY time_created, id").all(id),
        parts: db.prepare("SELECT message_id, data FROM part WHERE session_id = ? ORDER BY id").all(id),
        todos: hasTable(db, "todo") ? db.prepare("SELECT content, status FROM todo WHERE session_id = ? ORDER BY position").all(id) : [],
      },
      OPENCODE_DB_FILE,
    );
  }, null);

async function openCodeSessions(project: string, { limit, id }: Want): Promise<Found[]> {
  const rows = await withOpenCode((db) => db.prepare("SELECT * FROM session ORDER BY time_updated DESC").all(), []);
  const mine = rows.filter((r) => (str(r.id) ?? "").startsWith(id) && !str(r.parent_id) && projectOf(str(r.directory) ?? "") === project).slice(0, limit);
  const all = await Promise.all(
    mine.map(async (r) => {
      const again = async () => (await readRows(str(r.id)!))!;
      const log = await readRows(str(r.id) ?? "");
      return log && found(log, Number(r.time_updated) || 0, again);
    }),
  );
  return all.filter((f): f is Found => !!f);
}

async function grokSessions(project: string, { limit, id }: Want): Promise<Found[]> {
  const files = (await walk(GROK_SESSIONS_DIR)).filter((f) => path.basename(f) === "summary.json");
  const all: { file: LogFile; summary: GrokSummary }[] = [];
  for (const f of files) {
    const summary = readGrokSummary(await fsp.readFile(f, "utf8").catch(() => ""));
    const [file] = await statAll([path.join(path.dirname(f), "updates.jsonl")]);
    if (summary?.id.startsWith(id) && file && !summary.helper && projectOf(summary.cwd) === project) all.push({ file, summary });
  }
  return collect(all.sort((a, b) => newestFirst(a.file, b.file)), limit, async ({ file, summary }) => {
    const reader = () => new GrokSession(summary, file.path);
    return found(await glimpse(file, reader), file.mtime, () => read(file, reader()));
  });
}

const FINDERS: Record<Agent, (project: string, want: Want) => Promise<Found[]>> = { claude: claudeSessions, codex: codexSessions, opencode: openCodeSessions, grok: grokSessions };

/** The project's sessions that a person spoke to, the one they last typed in first. */
export async function findSessions(dir: string, from?: Agent, id = ""): Promise<Found[]> {
  const project = projectOf(dir);
  const agents = from ? [from] : (Object.keys(FINDERS) as Agent[]);
  // One agent's damaged log must not hide the others.
  const all = await Promise.all(agents.map((a) => FINDERS[a](project, { limit: NEWEST, id }).catch(() => [])));
  return all.flat().sort((a, b) => b.typed - a.typed);
}

/** Tools whose open call means that this very session is the one asking. */
const OURS = /(?:^|_)(?:pick_up|list_sessions)$/;

/**
 * The sessions, without the one that is asking. Its id says which that is, or else its
 * open call to us. Without either, every session of that agent that was written to since
 * the caller started could be it, so all of those are left out.
 */
export function withoutCaller(all: Found[], caller?: Caller | null): Found[] {
  if (!caller) return all;
  const own = all.filter((f) => f.agent === caller.agent);
  let mine = own.filter((f) => (caller.id ? f.id === caller.id : OURS.test(f.waitingOn ?? "")));
  if (!caller.id && !mine.length) mine = own.filter((f) => caller.since != null && f.active >= caller.since);
  return all.filter((f) => !mine.includes(f));
}
