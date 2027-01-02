// Reads one Grok Build session for a handoff.
//
// UNTESTED against a real session: Grok Build is not installed where this was written.
// The format is from the program that writes it (xai-org/grok-build, session/storage and
// session/persistence): summary.json, and updates.jsonl with one line per update,
//   {"timestamp": <seconds>, "method": "session/update", "params": {"sessionId", "update": {"sessionUpdate": …}}}
// where `update` is the Agent Client Protocol's. Older files have no envelope.

import type { Line } from "../sources/types";
import { clock, list, newSession, obj, parseJson, str, tail, touch, type Depth, type Json, type SessionLog, type SessionReader, type Todo } from "./session";

export interface GrokSummary {
  id: string;
  cwd: string;
  title: string | null;
  helper: boolean;
  active: number;
}

export function readGrokSummary(text: string): GrokSummary | null {
  const s = parseJson(text);
  const info = obj(s?.info);
  const id = str(info.id);
  if (!s || !id) return null;
  return {
    id,
    cwd: str(info.cwd) ?? "",
    title: str(s.generated_title) ?? str(s.session_summary),
    helper: /^subagent/.test(str(s.session_kind) ?? "") || s.hidden === true,
    active: Date.parse(str(s.last_active_at) ?? str(s.updated_at) ?? "") || 0,
  };
}

const STATE: Record<string, Todo["state"]> = { completed: "done", in_progress: "doing" };

/** An exit code, wherever the tool's own output keeps it. -1 means that there was none. */
function exitCode(v: unknown, depth = 0): number | null {
  const o = obj(v);
  if (typeof o.exit_code === "number") return o.exit_code === -1 ? null : o.exit_code;
  if (depth < 2) for (const x of Object.values(o)) if (typeof x === "object") { const code = exitCode(x, depth + 1); if (code != null) return code; }
  return null;
}

type Text = { kind: "ask" | "reply"; at: number; text: string; turn: number | null };
type Part = Text | { kind: "tool"; at: number; call: Json };

export class GrokSession implements SessionReader {
  private log: SessionLog;
  private parts: Part[] = [];
  /** where each prompt starts in `parts`: a rewind goes back to one of them */
  private prompts: number[] = [];
  private tools = new Map<string, Json>();

  constructor(
    summary: GrokSummary,
    file: string,
    private depth: Depth = "all",
  ) {
    this.log = newSession("grok", summary.id, file);
    this.log.cwd = summary.cwd;
    this.log.title = summary.title;
    this.log.helper = summary.helper;
  }

  line(l: Line): void {
    if (!l.has('"sessionUpdate"')) return;
    if (this.depth === "talk" && l.whole() && l.has('"sessionUpdate":"tool_call')) {
      this.parts.push({ kind: "tool", at: 0, call: {} }); // what is said before it and after it stays apart
      return;
    }
    const o = parseJson(l.text());
    if (!o) {
      this.log.unread++;
      return;
    }
    const at = typeof o.timestamp === "number" ? o.timestamp * 1000 : NaN;
    const update = obj((o.method ? obj(o.params) : o).update);
    if (update.sessionUpdate === "rewind_marker") return this.rewind(Number(update.target_prompt_index));
    if (o.method && o.method !== "session/update") return;
    clock(this.log, at);
    const when = Number.isFinite(at) ? at : 0;
    switch (update.sessionUpdate) {
      case "user_message_chunk":
        return this.chunk("ask", update, when);
      case "agent_message_chunk":
        return this.chunk("reply", update, when);
      case "tool_call":
      case "tool_call_update": {
        const id = str(update.toolCallId) ?? "";
        const known = this.tools.get(id);
        if (known) {
          for (const [k, v] of Object.entries(update)) if (v != null) known[k] = v;
          return;
        }
        const call = { ...update };
        this.tools.set(id, call);
        this.parts.push({ kind: "tool", at: when, call });
        return;
      }
      case "plan":
        this.log.todos = list(update.entries).map((e) => ({ text: str(e.content) ?? "", state: STATE[str(e.status) ?? ""] ?? "open" }));
    }
  }

  private chunk(kind: "ask" | "reply", update: Json, at: number): void {
    const content = obj(update.content);
    if (kind === "ask" && /^image/.test(str(content.type) ?? "")) this.log.images++;
    const text = str(content.text);
    if (!text) return;
    const meta = obj(update._meta);
    if (meta.hostTurn === true) return; // written by the program, not the person
    const turn = typeof meta.promptIndex === "number" ? meta.promptIndex : null;
    const last = this.parts.at(-1);
    if (last?.kind === kind && last.turn === turn) {
      last.text += text;
      return;
    }
    if (kind === "ask") this.prompts.push(this.parts.length);
    this.parts.push({ kind, at, text, turn });
  }

  private rewind(target: number): void {
    const from = this.prompts[target];
    if (from == null) return;
    this.parts.length = from;
    this.prompts.length = target;
  }

  finish(): SessionLog {
    const { log } = this;
    for (const p of this.parts) {
      if (p.kind === "ask") {
        const text = p.text.replace(/<(fork|resume)-context>[\s\S]*?<\/\1-context>/g, "").trim();
        if (text) log.asks.push({ at: p.at, text });
        log.ending = "working";
      } else if (p.kind === "reply") {
        if (p.text.trim()) log.replies.push({ at: p.at, text: p.text.trim() });
        log.ending = "answered";
      } else if (p.kind === "tool" && this.depth === "all") this.tool(p.call, p.at);
    }
    return log;
  }

  private tool(call: Json, at: number): void {
    const { log } = this;
    const failed = call.status === "failed";
    const open = call.status !== "completed" && !failed;
    log.ending = "working";
    log.waitingOn = open ? (str(call.title) ?? "a tool") : null;
    const content = list(call.content);
    const input = obj(call.rawInput);
    if (call.kind === "execute") {
      const exit = exitCode(call.rawOutput);
      const output = content.map((c) => str(obj(c.content).text) ?? "").filter(Boolean).join("\n");
      log.runs.push({ at, command: str(input.command) ?? str(call.title) ?? "", exit, ...(failed && exit == null ? { stopped: true } : {}), output: tail(output || (str(obj(call.rawOutput).output_for_prompt) ?? "")) });
    } else if (!failed && !open && (call.kind === "edit" || call.kind === "delete")) {
      const files = [...content.filter((c) => c.type === "diff").map((c) => str(c.path)), ...list(call.locations).map((l) => str(l.path))].filter((f): f is string => !!f);
      for (const f of new Set(files)) touch(log, f, call.kind === "delete" ? "deleted" : content.some((c) => c.type === "diff" && c.path === f && c.oldText == null) ? "added" : "edited");
    }
  }
}
