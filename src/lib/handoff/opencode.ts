// Reads one OpenCode session for a handoff, from the rows of its database.

import { clock, list, newSession, obj, parseJson, patchFiles, str, tail, touch, type Json, type SessionLog, type Todo } from "./session";

export interface Rows {
  session: Json;
  messages: Json[];
  parts: Json[];
  todos: Json[];
}

const STATE: Record<string, Todo["state"]> = { completed: "done", in_progress: "doing", cancelled: "done" };
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function readOpenCode({ session, messages, parts, todos }: Rows, file: string): SessionLog {
  const log = newSession("opencode", str(session.id) ?? "", file);
  log.cwd = str(session.directory) ?? "";
  log.title = str(session.title);
  log.helper = str(session.parent_id) != null;
  clock(log, num(session.time_created));

  // After an undo, OpenCode keeps what was undone until the next message, and says where it starts.
  const undone = str(obj(parseJson(str(session.revert) ?? "")).messageID);
  const byMessage = new Map<string, Json[]>();
  for (const p of parts) {
    const id = str(p.message_id) ?? "";
    byMessage.set(id, [...(byMessage.get(id) ?? []), p]);
  }

  for (const row of messages) {
    if (undone && (str(row.id) ?? "") >= undone) break;
    const m = parseJson(str(row.data) ?? "");
    if (!m) {
      log.unread++;
      continue;
    }
    const at = num(row.time_created);
    clock(log, at);
    clock(log, num(obj(m.time).completed));
    const texts: string[] = [];
    log.waitingOn = null;
    for (const raw of byMessage.get(str(row.id) ?? "") ?? []) {
      const p = parseJson(str(raw.data) ?? "");
      if (!p) log.unread++;
      else if (p.type === "text" && !p.synthetic && !p.ignored && str(p.text)?.trim()) texts.push(str(p.text)!.trim());
      else if (p.type === "file" && m.role === "user" && /^image\//.test(str(p.mime) ?? "")) log.images++;
      else if (p.type === "tool") tool(log, p, at);
    }
    const text = texts.join("\n");
    if (m.role === "user") {
      if (text) log.asks.push({ at, text });
      log.ending = "working";
      log.error = null;
      continue;
    }
    const model = str(m.modelID);
    if (model) log.model = str(m.providerID) ? `${m.providerID}/${model}` : model;
    if (m.summary === true && text) {
      log.summary = { at, text };
      continue;
    }
    if (text) log.replies.push({ at, text });
    const error = obj(m.error);
    if (str(error.name)) {
      const stopped = error.name === "MessageAbortedError";
      log.ending = stopped ? "stopped" : "error";
      if (!stopped) log.error = { at, text: str(obj(error.data).message) ?? str(error.name)! };
    } else if (str(m.finish) && m.finish !== "tool-calls" && !log.waitingOn) log.ending = "answered";
    else log.ending = log.waitingOn === "question" ? "asked" : "working";
  }
  log.todos = todos.map((t) => ({ text: str(t.content) ?? "", state: STATE[str(t.status) ?? ""] ?? "open" }));
  return log;
}

function tool(log: SessionLog, p: Json, at: number): void {
  const state = obj(p.state);
  const input = obj(state.input);
  const meta = obj(state.metadata);
  const name = str(p.tool) ?? "a tool";
  const when = num(obj(state.time).start) || at;
  clock(log, num(obj(state.time).end));
  const done = state.status === "completed";
  if (!done && state.status !== "error") log.waitingOn = name;
  if (name === "task") log.helpers++;
  if (name === "bash") {
    const exit = typeof meta.exit === "number" ? meta.exit : null;
    log.runs.push({ at: when, command: str(input.command) ?? "", exit, ...(state.status === "error" ? { stopped: true } : {}), output: tail(str(meta.output) ?? str(state.output) ?? str(state.error) ?? "") });
  } else if (!done) return;
  else if (name === "edit" || name === "write" || name === "multiedit") {
    const file = str(input.filePath) ?? str(meta.filepath);
    if (file) touch(log, file, name === "write" && meta.exists === false ? "added" : "edited");
  } else if (name === "apply_patch" || name === "patch") {
    for (const f of patchFiles(str(input.patchText) ?? "")) touch(log, f.file, f.how);
  } else if (name === "question") {
    const answers = Array.isArray(meta.answers) ? (meta.answers as unknown[]) : [];
    list(input.questions).forEach((q, i) => {
      const said = [answers[i]].flat().filter((x): x is string => typeof x === "string");
      if (said.length) log.answers.push({ at: when, question: str(q.question) ?? "", answer: said.join(", ") });
    });
  }
}
