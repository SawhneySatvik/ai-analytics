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
import { obj, parseJson, str, type Agent, type Depth, type Json, type SessionLog, type SessionReader } from "./session";

/** The log of one session of a project, before anything in it is read. */
export interface SessionFile {
  agent: Agent;
  id: string;
  file: string;
  bytes: number;
  /** when it last changed */
  active: number;
  /** where the agent ran, when that is known without reading the session */
  cwd: string;
  read: (depth: Depth, stop?: AbortSignal) => Promise<SessionLog>;
  /** the end of it, which has the last thing the person typed */
  glimpse: () => Promise<SessionLog>;
}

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

/** How many sessions of one agent are looked at. The one wanted is nearly always the newest. */
const NEWEST = 8;
const HEAD = 1 << 18;
const TAIL = 1 << 21;

async function read(file: string, reader: SessionReader, from = 0, stop?: AbortSignal): Promise<SessionLog> {
  const lines = new LineSplitter(reader);
  if (file.endsWith(".zst")) {
    for await (const chunk of unzip(file)) {
      stop?.throwIfAborted();
      lines.push(chunk as Buffer);
    }
  } else {
    let skip = from > 0; // the first line is cut in half
    for await (const c of createReadStream(file, { start: from, highWaterMark: 1 << 20 })) {
      stop?.throwIfAborted();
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
    const log = await read(file.path, reader(), from);
    if (log.asks.length || from === 0) return log;
  }
}

/** The first line that `pick` finds something in. A line of many megabytes, such as one with pictures, is passed over. */
async function fromHead<T>(file: string, pick: (line: Record<string, unknown>) => T | null): Promise<T | null> {
  let text = "";
  let huge = false;
  const source = file.endsWith(".zst") ? unzip(file) : createReadStream(file, { highWaterMark: 1 << 16 });
  try {
    for await (const chunk of source) {
      text += (chunk as Buffer).toString("utf8");
      const lines = text.split("\n");
      text = lines.pop() ?? "";
      if (huge && lines.length) {
        lines.shift(); // the end of it
        huge = false;
      }
      for (const l of lines) {
        const hit = pick(parseJson(l) ?? {});
        if (hit != null) return hit;
      }
      if (huge || text.length > 16 * HEAD) {
        huge = true;
        text = "";
      }
    }
    return text ? pick(parseJson(text) ?? {}) : null;
  } catch {
    return null;
  } finally {
    source.destroy();
  }
}

const newestFirst = (a: LogFile, b: LogFile) => b.mtime - a.mtime;

const logFile = (agent: Agent, id: string, cwd: string, file: LogFile, reader: (depth: Depth) => SessionReader): SessionFile => ({
  agent,
  id,
  file: file.path,
  bytes: file.size,
  active: file.mtime,
  cwd,
  read: (depth, stop) => read(file.path, reader(depth), 0, stop),
  glimpse: () => glimpse(file, () => reader("all")),
});

/** projectOf asks the file system, and many sessions ran in the same folder. */
function inProject(project: string): (cwd: string) => boolean {
  const known = new Map<string, boolean>();
  return (cwd) => known.get(cwd) ?? known.set(cwd, projectOf(cwd) === project).get(cwd)!;
}

// Each lists the logs of one agent's sessions in a project, the one last written to first.
// `id` is how the session's id starts; `most` is how many will do.
interface Want {
  id: string;
  most: number;
  /** called for a log that does not say where it ran */
  lost?: () => unknown;
}

async function claudeLogs(project: string, { id, lost }: Want): Promise<SessionFile[]> {
  const isOurs = inProject(project);
  const named = encodeProjectDir(project);
  const dirs = await fsp.readdir(PROJECTS_DIR, { withFileTypes: true }).catch(() => []);
  const files = await Promise.all(
    dirs.filter((d) => d.isDirectory()).map(async (d) => {
      const dir = path.join(PROJECTS_DIR, d.name);
      const names = (await fsp.readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith(".jsonl") && !n.startsWith("agent-"));
      const logs = (await statAll(names.map((n) => path.join(dir, n)))).sort(newestFirst);
      const ranIn = (l: LogFile) => fromHead(l.path, (o) => str(o.cwd));
      if (!d.name.startsWith(named)) {
        // Elsewhere, such as a worktree. The first session that tells is enough to leave a folder out.
        let told: string | null = null;
        for (const l of logs) if ((told = await ranIn(l))) break;
        if (!told || !isOurs(told)) return [];
      }
      // Every sign of a path is a dash in a folder's name, so web-shop and web/shop share one.
      const all = await Promise.all(logs.filter((l) => path.basename(l.path).startsWith(id)).map(async (log) => ({ log, cwd: await ranIn(log) })));
      for (const { log, cwd } of all) if (!cwd && lost && (await fromHead(log.path, (o) => (o.type === "user" ? true : null)))) lost();
      return all.filter((l): l is { log: LogFile; cwd: string } => !!l.cwd && isOurs(l.cwd));
    }),
  );
  return files
    .flat()
    .sort((a, b) => newestFirst(a.log, b.log))
    .map(({ log, cwd }) => {
      const name = path.basename(log.path, ".jsonl");
      return logFile("claude", name, cwd, log, (depth) => new ClaudeSession(name, log.path, depth));
    });
}

/** The first line of a rollout says where it ran and who started it. Older ones are compressed. */
async function rolloutMeta(file: string): Promise<Json | null> {
  return fromHead(file, (o) => (o.type === "session_meta" ? obj(o.payload) : null));
}

async function codexLogs(project: string, { id, most, lost }: Want): Promise<SessionFile[]> {
  const isOurs = inProject(project);
  const rollouts = uniqueRollouts([...(await walk(CODEX_SESSIONS_DIR)), ...(await walk(CODEX_ARCHIVE_DIR))]).filter((f) => threadIdFromName(path.basename(f)).startsWith(id));
  const files = (await statAll(rollouts)).sort(newestFirst);
  const mine: SessionFile[] = [];
  for (let i = 0; i < files.length && mine.length < most; i += 32) {
    const heads = await Promise.all(files.slice(i, i + 32).map(async (log) => ({ log, meta: await rolloutMeta(log.path) })));
    for (const { log, meta } of heads) {
      const cwd = str(meta?.cwd);
      if (!cwd) lost?.();
      if (!cwd || obj(meta?.source).subagent != null || /^(subagent|guardian_review)$/.test(str(meta?.thread_source) ?? "") || !isOurs(cwd)) continue;
      const name = threadIdFromName(path.basename(log.path));
      mine.push(logFile("codex", name, cwd, log, (depth) => new CodexSession(name, log.path, depth)));
    }
  }
  return mine;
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

/** Parts in which something was said. In a string inside them, the quotes would be escaped. */
const SAID = `AND (instr(data, '"type":"text"') OR instr(data, '"tool":"question"'))`;

async function readRows(id: string, depth: Depth): Promise<SessionLog> {
  const log = await withOpenCode((db) => {
    const [session] = db.prepare("SELECT * FROM session WHERE id = ?").all(id);
    if (!session) return null;
    return readOpenCode(
      {
        session,
        messages: db.prepare("SELECT id, time_created, data FROM message WHERE session_id = ? ORDER BY time_created, id").all(id),
        parts: db.prepare(`SELECT message_id, data FROM part WHERE session_id = ? ${depth === "talk" ? SAID : ""} ORDER BY id`).all(id),
        todos: depth === "all" && hasTable(db, "todo") ? db.prepare("SELECT content, status FROM todo WHERE session_id = ? ORDER BY position").all(id) : [],
      },
      OPENCODE_DB_FILE,
    );
  }, null);
  if (!log) throw new Error("This session is no longer in OpenCode's database.");
  return log;
}

async function openCodeLogs(project: string, { id }: Want): Promise<SessionFile[]> {
  const isOurs = inProject(project);
  const rows = await withOpenCode((db) => db.prepare("SELECT * FROM session ORDER BY time_updated DESC").all(), []);
  return rows
    .map((r) => ({ name: str(r.id) ?? "", cwd: str(r.directory) ?? "", helper: !!str(r.parent_id), active: Number(r.time_updated) || 0 }))
    .filter((r) => (r.name.startsWith(id) || r.name.startsWith(`ses_${id}`)) && !r.helper && isOurs(r.cwd))
    .map(({ name, cwd, active }) => ({ agent: "opencode", id: name, file: OPENCODE_DB_FILE, bytes: 0, active, cwd, read: (depth) => readRows(name, depth), glimpse: () => readRows(name, "all") }));
}

async function grokLogs(project: string, { id }: Want): Promise<SessionFile[]> {
  const isOurs = inProject(project);
  const files = (await walk(GROK_SESSIONS_DIR)).filter((f) => path.basename(f) === "summary.json");
  const all: { log: LogFile; summary: GrokSummary }[] = [];
  for (const f of files) {
    const summary = readGrokSummary(await fsp.readFile(f, "utf8").catch(() => ""));
    const [log] = await statAll([path.join(path.dirname(f), "updates.jsonl")]);
    if (summary?.id.startsWith(id) && log && !summary.helper && isOurs(summary.cwd)) all.push({ log, summary });
  }
  return all.sort((a, b) => newestFirst(a.log, b.log)).map(({ log, summary }) => logFile("grok", summary.id, summary.cwd, log, (depth) => new GrokSession(summary, log.path, depth)));
}

const LOGS: Record<Agent, (project: string, want: Want) => Promise<SessionFile[]>> = { claude: claudeLogs, codex: codexLogs, opencode: openCodeLogs, grok: grokLogs };

/** Every session of the project whose log is left, the one last written to first. `lost` has the agent of each log that does not say where it ran. */
export async function allLogs(dir: string, from?: Agent, id = ""): Promise<{ logs: SessionFile[]; unread: Agent[]; lost: Agent[] }> {
  const project = projectOf(dir);
  const agents = from ? [from] : (Object.keys(LOGS) as Agent[]);
  const unread: Agent[] = [];
  const lost: Agent[] = [];
  const all = await Promise.all(agents.map((a) => LOGS[a](project, { id, most: Infinity, lost: () => lost.push(a) }).catch(() => (unread.push(a), []))));
  return { logs: all.flat().sort((a, b) => b.active - a.active), unread, lost };
}

/** The first of them that a person spoke to. */
async function firstFound(logs: SessionFile[]): Promise<Found[]> {
  const out: Found[] = [];
  for (let i = 0; i < logs.length && out.length < NEWEST; i += NEWEST) {
    const some = await Promise.all(
      logs.slice(i, i + NEWEST).map(async (l): Promise<Found | null> => {
        const log = await l.glimpse().catch(() => null);
        const last = log?.asks.at(-1);
        if (!log || !last || log.helper) return null;
        return { agent: log.agent, id: log.id, file: log.file, cwd: l.cwd || log.cwd, title: log.title, asked: last.text, typed: last.at || l.active, active: l.active, waitingOn: log.waitingOn, read: () => l.read("all") };
      }),
    );
    out.push(...some.filter((f): f is Found => !!f));
  }
  return out.slice(0, NEWEST);
}

/** The project's sessions that a person spoke to, the one they last typed in first. */
export async function findSessions(dir: string, from?: Agent, id = ""): Promise<Found[]> {
  const project = projectOf(dir);
  const agents = from ? [from] : (Object.keys(LOGS) as Agent[]);
  // One agent's damaged log must not hide the others.
  const all = await Promise.all(agents.map((a) => LOGS[a](project, { id, most: NEWEST }).then(firstFound).catch(() => [])));
  return all.flat().sort((a, b) => b.typed - a.typed);
}

/** Tools whose open call means that this very session is the one asking. */
const OURS = /(?:^|_)(?:pick_up|list_sessions|ask_sessions)$/;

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

/** Tells whether a session could be the one asking. */
export async function askedBy(dir: string, caller?: Caller | null): Promise<(l: { agent: Agent; id: string }) => boolean> {
  if (!caller) return () => false;
  if (caller.id) return (l) => l.agent === caller.agent && l.id === caller.id;
  const own = await findSessions(dir, caller.agent);
  const others = withoutCaller(own, caller);
  const mine = new Set(own.filter((f) => !others.includes(f)).map((f) => f.id));
  return (l) => l.agent === caller.agent && mine.has(l.id);
}
