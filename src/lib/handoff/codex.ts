// Reads one Codex rollout for a handoff.
//
// Rollouts come in generations. From 0.155 on, every command is an item with its exit
// code; before that it is a function call whose output opens with "Process exited with
// code N". One file can hold both, so a command that has an item is not read twice.

import type { Line } from "../sources/types";
import { clock, list, newSession, obj, parseJson, patchFiles, str, tail, textOf, touch, type Depth, type Json, type SessionLog, type SessionReader, type Todo } from "./session";

const WANTED = ['"type":"session_meta"', '"type":"turn_context"', '"type":"item_completed"', '"type":"user_message"', '"type":"agent_message"', '"type":"thread_settings_applied"', '"type":"task_complete"', '"type":"turn_aborted"', '"type":"error"', '"type":"function_call', '"type":"custom_tool_call', '"type":"compacted"', '"type":"thread_rolled_back"'];
const STEP: Record<string, Todo["state"]> = { completed: "done", in_progress: "doing" };
const ASKS = /^request_user_input/;

/** Lines that hold what was said, as far as their first characters tell. */
const TALK = /"type":"(?:session_meta|user_message|agent_message|task_complete|thread_rolled_back|UserMessage|AgentMessage)"|"name":"request_user_input/;
/** An item says what it is a little later than a line does. */
const START = 600;

/** `/bin/zsh -lc "npm test"` was typed as `npm test`. */
const shell = (command: unknown): string => {
  if (typeof command === "string") return command;
  const parts = Array.isArray(command) ? command.filter((c): c is string => typeof c === "string") : [];
  return parts.length === 3 && /(?:^|\/)(?:ba|z|da|fi)?sh$/.test(parts[0]) && /^-\w*c$/.test(parts[1]) ? parts[2] : parts.join(" ");
};

const how = (type: unknown) => (type === "add" ? "added" : type === "delete" ? "deleted" : "edited");

export class CodexSession implements SessionReader {
  private log: SessionLog;
  private sawMeta = false;
  private scripted = false;
  private calls = new Map<string, { name: string; args: Json; input: string; at: number }>();
  private seen = new Set<string>();
  private hasItems = false;
  private old: (() => void)[] = [];
  /** where each prompt began, to undo turns that were rolled back */
  private marks: { asks: number; replies: number; answers: number; runs: number }[] = [];

  constructor(
    id: string,
    file: string,
    private depth: Depth = "all",
  ) {
    this.log = newSession("codex", id, file);
  }

  /** True for a line in which nothing was said. */
  private passBy(l: Line): boolean {
    if (!l.whole()) return false;
    const start = l.start(START);
    if (TALK.test(start)) return false;
    if (start.includes('_output"')) return ![...this.calls.keys()].some((id) => l.has(id));
    return start.includes('"type":"') && !(start.includes('"type":"item_completed"') && !/"type":"[A-Z]/.test(start));
  }

  line(l: Line): void {
    if (this.depth === "talk" ? this.passBy(l) : !WANTED.some((w) => l.has(w))) return;
    const o = parseJson(l.text());
    if (!o) {
      this.log.unread++;
      return;
    }
    const p = obj(o.payload);
    const at = Date.parse(str(o.timestamp) ?? "");
    if (o.type === "session_meta") return this.meta(p, at);
    clock(this.log, at);
    if (o.type === "turn_context") {
      this.log.model = str(p.model) ?? this.log.model;
      this.log.cwd ||= str(p.cwd) ?? "";
    } else if (o.type === "compacted") {
      if (str(p.message)) this.log.summary = { at, text: str(p.message)! };
    } else if (o.type === "event_msg") this.event(p, at);
    else if (o.type === "response_item") this.item(p, at);
  }

  private meta(p: Json, at: number): void {
    const { log } = this;
    // A fork has its parent's lines after its own first one, with that parent's first line.
    if (this.sawMeta) return void (log.fork ||= !!str(p.id) && p.id !== log.id);
    this.sawMeta = true;
    log.fork = !!str(p.forked_from_id);
    log.id = str(p.id) ?? log.id;
    log.cwd = str(p.cwd) ?? "";
    log.branch = str(obj(p.git).branch);
    log.helper = obj(p.source).subagent != null || p.thread_source === "subagent" || p.thread_source === "guardian_review";
    this.scripted = p.source === "exec" || p.source === "mcp";
    clock(log, Date.parse(str(p.timestamp) ?? "") || at);
  }

  private event(p: Json, at: number): void {
    const { log } = this;
    switch (p.type) {
      case "thread_settings_applied":
        log.model = str(obj(p.thread_settings).model) ?? log.model;
        return;
      case "user_message":
        return this.ask(str(p.message), null, at, Array.isArray(p.images) ? p.images.length : 0);
      case "agent_message":
        return this.say(str(p.message), null, at);
      case "task_complete":
        this.say(str(p.last_agent_message), null, at);
        if (log.ending === "working") log.ending = "answered";
        return;
      case "turn_aborted":
        log.ending = "stopped";
        return;
      case "error":
        log.error = { at, text: str(p.message) ?? "The request to the model failed." };
        log.ending = "error";
        return;
      case "thread_rolled_back":
        return this.undo(Number(p.num_turns) || 0);
      case "item_completed":
        return this.completed(obj(p.item), at);
    }
  }

  private undo(turns: number): void {
    const mark = turns > 0 ? this.marks.splice(-turns)[0] : null;
    if (!mark) return;
    const { log } = this;
    log.asks.length = mark.asks;
    log.replies.length = mark.replies;
    log.answers.length = mark.answers;
    log.runs.length = mark.runs;
  }

  /** how many questions there were when it last answered */
  private repliedTo = 0;

  private ask(text: string | null, id: string | null, at: number, images = 0): void {
    const { log } = this;
    const t = text?.trim();
    // Older versions log what they add themselves (<environment_context>…) as the person's turn.
    if (!t || /^<([a-z_]+)[ >][\s\S]*<\/\1[^>]*>$/.test(t) || /^# AGENTS\.md instructions/.test(t) || (id && this.seen.has(id))) return;
    if (id) this.seen.add(id);
    // The same prompt as an event and as an item.
    if (log.asks.at(-1)?.text === t && Math.abs(log.asks.at(-1)!.at - at) < 5000) return;
    this.marks.push({ asks: log.asks.length, replies: log.replies.length, answers: log.answers.length, runs: log.runs.length });
    log.asks.push({ at, text: t, ...(this.scripted ? { scripted: true } : {}) });
    log.images += images;
    log.ending = "working";
    log.error = null;
  }

  private say(text: string | null, id: string | null, at: number): void {
    const { log } = this;
    const t = text?.trim();
    // The same answer comes as an item and again at the end of the turn. In another turn it was said again.
    if (!t || (id && this.seen.has(id)) || (log.replies.at(-1)?.text === t && this.repliedTo === log.asks.length)) return;
    if (id) this.seen.add(id);
    this.repliedTo = log.asks.length;
    log.replies.push({ at, text: t });
    log.ending = "answered";
    log.error = null;
  }

  private completed(item: Json, at: number): void {
    const { log } = this;
    const id = str(item.id);
    switch (item.type) {
      case "UserMessage":
        return this.ask(textOf(item.content), id, at, list(item.content).filter((c) => /image/i.test(str(c.type) ?? "")).length);
      case "AgentMessage":
        return this.say(textOf(item.content), id, at);
      case "CommandExecution": {
        this.hasItems = true;
        const code = typeof item.exit_code === "number" ? item.exit_code : null;
        log.runs.push({ at, command: shell(item.command), exit: code, ...(item.status === "declined" || code === -1 ? { stopped: true, exit: null } : {}), output: tail(str(item.aggregated_output) ?? [str(item.stdout), str(item.stderr)].filter(Boolean).join("\n")) });
        return;
      }
      case "FileChange":
        this.hasItems = true;
        if (item.status === "completed" || item.status == null) for (const [file, c] of Object.entries(obj(item.changes))) touch(log, file, how(obj(c).type));
        return;
    }
  }

  private item(p: Json, at: number): void {
    const id = str(p.call_id) ?? "";
    if (p.type === "function_call" || p.type === "custom_tool_call") {
      if (p.name === "spawn_agent") this.log.helpers++;
      this.calls.set(id, { name: str(p.name) ?? "a tool", args: parseJson(str(p.arguments) ?? "") ?? {}, input: str(p.input) ?? "", at });
      return;
    }
    if (p.type !== "function_call_output" && p.type !== "custom_tool_call_output") return;
    const call = this.calls.get(id);
    if (!call) return;
    this.calls.delete(id);
    const { name, args } = call;
    const text = typeof p.output === "string" ? p.output : textOf(p.output);
    if (name === "update_plan") {
      this.log.todos = list(args.plan).map((s) => ({ text: str(s.step) ?? "", state: STEP[str(s.status) ?? ""] ?? "open" }));
    } else if (ASKS.test(name)) {
      const answers = obj(obj(parseJson(text)).answers);
      for (const q of list(args.questions)) {
        const a = answers[str(q.id) ?? ""];
        const said = [obj(a).answers ?? a].flat().filter((x): x is string => typeof x === "string");
        if (said.length) this.log.answers.push({ at, question: str(q.question) ?? "", answer: said.join(", ") });
      }
    } else if (name === "exec_command" || name === "shell" || name === "shell_command" || name === "local_shell") {
      this.old.push(() => {
        const code = /Process exited with code (-?\d+)/.exec(text)?.[1] ?? /"exit_code":\s*(-?\d+)/.exec(text)?.[1] ?? /^Exit code: (-?\d+)/m.exec(text)?.[1];
        this.log.runs.push({ at: call.at, command: shell(args.cmd ?? args.command), exit: code == null ? null : Number(code), output: tail(text.replace(/^[\s\S]*?\nOutput:\n/, "")) });
      });
    } else if (name === "apply_patch") {
      this.old.push(() => {
        if (/Success/.test(text)) for (const f of patchFiles(call.input || str(args.input) || str(args.patch) || "")) touch(this.log, f.file, f.how);
      });
    }
  }

  finish(): SessionLog {
    const { log } = this;
    if (!this.hasItems) for (const act of this.old) act();
    log.waitingOn = [...this.calls.values()].at(-1)?.name ?? null;
    if (log.ending === "answered" || log.ending === "stopped") log.waitingOn = null;
    if (log.waitingOn && ASKS.test(log.waitingOn)) log.ending = "asked";
    return log;
  }
}
