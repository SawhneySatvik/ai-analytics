// What one session's log says, whichever agent wrote it. The readers fill this in
// and guess nothing: what a log does not hold stays empty, and the brief says so.

import type { FileParser } from "../sources/types";

/** Agents whose sessions can be read. */
export type Agent = "claude" | "codex" | "opencode" | "grok";

export const AGENT_NAMES: Record<Agent, string> = { claude: "Claude Code", codex: "Codex", opencode: "OpenCode", grok: "Grok Build" };

export interface Said {
  at: number;
  text: string;
}

export interface Run {
  at: number;
  command: string;
  /** null: the log has no exit code, for example because it ran in the background */
  exit: number | null;
  /** it was stopped, or refused, before it could finish */
  stopped?: boolean;
  /** the agent's own log says that a run inside it failed, whatever the exit code */
  hidden?: boolean;
  output: string;
}

export interface Todo {
  text: string;
  state: "open" | "doing" | "done";
}

/** How the log ends. */
export type Ending = "answered" | "asked" | "stopped" | "working" | "error";

export interface SessionLog {
  agent: Agent;
  id: string;
  /** where the whole session is: a file, or a database */
  file: string;
  cwd: string;
  title: string | null;
  branch: string | null;
  model: string | null;
  /** started by another agent, so nobody spoke to it */
  helper: boolean;
  /** begins with a copy of what was said in another one, maybe with new times */
  fork: boolean;
  start: number;
  end: number;
  /** what the person typed, oldest first. A script or another agent can send a message too, as far as the log tells. */
  asks: (Said & { scripted?: boolean })[];
  /** pictures sent along, which a brief cannot carry */
  images: number;
  /** what the agent wrote to them, oldest first */
  replies: Said[];
  /** questions the agent put to them, with their answers */
  answers: { at: number; question: string; answer: string }[];
  /** plans they agreed to, oldest first */
  plans: Said[];
  /** the agent's own summary of what came before, from when it ran out of room */
  summary: Said | null;
  /** how often each file was edited */
  files: Map<string, { times: number; how: "added" | "edited" | "deleted" }>;
  runs: Run[];
  todos: Todo[];
  /** what stopped the agent, in its own log's words */
  error: Said | null;
  ending: Ending;
  /** how often it gave work to agents of its own, whose sessions are not read */
  helpers: number;
  /** the tool it called last and has had no answer from */
  waitingOn: string | null;
  /** lines that could not be read */
  unread: number;
}

export function newSession(agent: Agent, id: string, file: string): SessionLog {
  return {
    agent,
    id,
    file,
    cwd: "",
    title: null,
    branch: null,
    model: null,
    helper: false,
    fork: false,
    start: Infinity,
    end: -Infinity,
    asks: [],
    images: 0,
    replies: [],
    answers: [],
    plans: [],
    summary: null,
    files: new Map(),
    runs: [],
    todos: [],
    error: null,
    ending: "working",
    helpers: 0,
    waitingOn: null,
    unread: 0,
  };
}

export type SessionReader = FileParser<SessionLog>;

/** `all`, or only what the person and the agent said to each other, which is a small part of a log and quick to read. */
export type Depth = "all" | "talk";

export type Json = Record<string, unknown>;
export const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
export const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => typeof x === "object" && x !== null) : []);
export const obj = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});

export function parseJson(text: string): Json | null {
  try {
    return obj(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The text of a list of content blocks. */
export const textOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : list(content)
        .map((b) => str(b.text) ?? "")
        .filter(Boolean)
        .join("\n");

const OUTPUT = 20_000;
/** The end of a command's output is where it says how it went. Cut at a line, so that nothing is cut in half. */
export function tail(text: string): string {
  if (text.length <= OUTPUT) return text;
  const cut = text.slice(-OUTPUT);
  return cut.slice(cut.indexOf("\n") + 1);
}

export function touch(log: SessionLog, file: string, how: "added" | "edited" | "deleted" = "edited"): void {
  const known = log.files.get(file);
  if (!known) log.files.set(file, { times: 1, how });
  else log.files.set(file, { times: known.times + 1, how: how === "edited" && known.how === "added" ? "added" : how });
}

export function clock(log: SessionLog, at: number): void {
  if (!Number.isFinite(at) || at <= 0) return;
  if (at < log.start) log.start = at;
  if (at > log.end) log.end = at;
}

/** Files named in a patch in the form that Codex and others write. */
export function patchFiles(patch: string): { file: string; how: "added" | "edited" | "deleted" }[] {
  return [...patch.matchAll(/^\*\*\* (Add|Update|Delete) File: (.+)$/gm)].map((m) => ({ file: m[2].trim(), how: m[1] === "Add" ? "added" : m[1] === "Delete" ? "deleted" : "edited" }));
}
