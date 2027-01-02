// Reads one Claude Code session for a handoff.
//
// A transcript is a tree: going back to an earlier message leaves the abandoned
// branch in the file. What the person took back must not be handed on, so each entry
// is kept only if the prompt it answers is on the branch that is still alive.

import type { Line } from "../sources/types";
import { clock, list, newSession, obj, parseJson, str, tail, textOf, touch, type Json, type Run, type SessionLog, type SessionReader, type Todo } from "./session";

/** Text Claude Code puts into the person's turn on their behalf. */
const NOT_TYPED = /^(<(local-command-|bash-|task-notification|system-reminder>\s*$)|\[Request interrupted|\[Image: )/;
const REMINDER = /<system-reminder>[\s\S]*?(?:<\/system-reminder>|$)/g;

const EDITS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const TODO_STATE: Record<string, Todo["state"]> = { completed: "done", in_progress: "doing" };

const isSkipped = (l: Line) => !l.has('"uuid":"') && !l.has('"type":"custom-title"') && !l.has('"type":"ai-title"') && !l.has('"type":"summary"');

/** `/review the parser` is logged as tags. */
function typed(text: string): string {
  const command = /<command-name>\s*(\/?[^<]*?)\s*<\/command-name>/.exec(text)?.[1];
  if (command == null) return text.replace(REMINDER, "").trim();
  const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1].trim();
  return args ? `${command.startsWith("/") ? command : `/${command}`} ${args}` : ""; // a bare /clear or /model asks for nothing
}

export class ClaudeSession implements SessionReader {
  private log: SessionLog;
  private parent = new Map<string, string | null>();
  /** the prompt each entry answers */
  private owner = new Map<string, string | null>();
  private last: string | null = null;
  private titleRank = 0;
  /** what to do with each entry once it is known which branch is alive */
  private steps: { uuid: string; act: () => void }[] = [];
  private open = new Map<string, { name: string; input: Json; at: number }>();
  private tasks = new Map<string, Todo>();
  private waiting: string[] = [];

  constructor(id: string, file: string) {
    this.log = newSession("claude", id, file);
  }

  line(l: Line): void {
    if (isSkipped(l)) return;
    const o = parseJson(l.text());
    if (!o) {
      this.log.unread++;
      return;
    }
    if (o.type === "custom-title") return this.title(o.customTitle ?? o.title, 3);
    if (o.type === "ai-title") return this.title(o.aiTitle ?? o.title ?? o.name, 2);
    if (o.type === "summary") return this.title(o.summary, 1);

    const uuid = str(o.uuid);
    if (!uuid || this.parent.has(uuid)) return; // resumed sessions repeat lines
    const from = str(o.parentUuid) ?? str(o.logicalParentUuid);
    this.parent.set(uuid, from);
    const prompt = o.isSidechain ? null : this.prompt(o);
    this.owner.set(uuid, prompt ? uuid : from ? (this.owner.get(from) ?? null) : null);
    if (o.isSidechain) {
      this.log.helper ||= !this.last;
      return;
    }
    const at = Date.parse(str(o.timestamp) ?? "");
    if (o.type === "user" || o.type === "assistant") this.last = uuid;
    this.steps.push({ uuid, act: () => this.act(o, at, prompt) });
  }

  private title(v: unknown, rank: number): void {
    const t = str(v)?.trim();
    if (!t || rank < this.titleRank) return;
    this.log.title = t;
    this.titleRank = rank;
  }

  /** What the person typed, if this entry is something they typed. */
  private prompt(o: Json): { text: string; images: number } | null {
    let content: unknown;
    if (o.type === "attachment") {
      const a = obj(o.attachment); // typed while the agent was busy
      if (a.type !== "queued_command" || a.isMeta || obj(a.origin).kind !== "human") return null;
      content = a.prompt;
    } else {
      if (o.type !== "user" || o.isMeta || o.isCompactSummary || o.promptSource === "system") return null;
      const origin = obj(o.origin).kind;
      if (origin != null && origin !== "human") return null;
      content = obj(o.message).content;
    }
    const blocks = list(content);
    if (blocks.some((b) => b.type === "tool_result")) return null;
    const text = typed(textOf(content).trim());
    if (!text || NOT_TYPED.test(text)) return null;
    return { text, images: blocks.filter((b) => b.type === "image").length };
  }

  private act(o: Json, at: number, prompt: { text: string; images: number } | null): void {
    const { log } = this;
    log.cwd ||= str(o.cwd) ?? "";
    log.branch = str(o.gitBranch) ?? log.branch;
    if (o.type === "user" || o.type === "assistant" || prompt) clock(log, at);
    if (prompt) {
      log.asks.push({ at, text: prompt.text });
      log.images += prompt.images;
      log.ending = "working";
      return;
    }
    if (o.type === "assistant") return this.assistant(o, at);
    if (o.type === "system" && o.subtype === "api_error") {
      log.error = { at, text: str(obj(o.error).message) ?? str(o.content) ?? "The request to the model failed." };
      return;
    }
    if (o.type !== "user") return;
    const content = obj(o.message).content;
    if (o.isCompactSummary) log.summary = { at, text: textOf(content) };
    else if (textOf(content).startsWith("[Request interrupted")) {
      log.ending = "stopped";
      this.waiting = [];
    }
    for (const b of list(content)) if (b.type === "tool_result") this.result(b, o.toolUseResult, at);
  }

  private assistant(o: Json, at: number): void {
    const { log } = this;
    const m = obj(o.message);
    const model = str(m.model);
    if (model && model !== "<synthetic>") log.model = model;
    const text = list(m.content)
      .filter((b) => b.type === "text")
      .map((b) => str(b.text) ?? "")
      .join("\n")
      .trim();
    if (o.isApiErrorMessage) {
      log.error = { at, text: text || "The request to the model failed." };
      log.ending = "error";
      return;
    }
    if (text) {
      log.replies.push({ at, text });
      log.ending = "answered";
      log.error = null;
    }
    for (const b of list(m.content)) {
      if (b.type !== "tool_use") continue;
      const name = str(b.name) ?? "a tool";
      const id = str(b.id) ?? `${this.open.size}`;
      const input = obj(b.input);
      this.open.set(id, { name, input, at });
      this.waiting.push(id);
      log.ending = "working";
      log.error = null;
      if (name === "Agent" || name === "Task") log.helpers++;
      if (name === "TodoWrite") log.todos = list(input.todos).map((t) => ({ text: str(t.content) ?? "", state: TODO_STATE[str(t.status) ?? ""] ?? "open" }));
    }
  }

  private result(b: Json, extra: unknown, at: number): void {
    const { log } = this;
    const id = str(b.tool_use_id) ?? "";
    const call = this.open.get(id);
    if (!call) return;
    this.open.delete(id);
    this.waiting = this.waiting.filter((w) => w !== id);
    const { name, input } = call;
    const more = obj(extra);
    const text = textOf(b.content);
    const failed = b.is_error === true;
    if (EDITS.has(name)) {
      const file = str(input.file_path) ?? str(input.notebook_path);
      if (file && !failed) touch(log, file, more.type === "create" ? "added" : "edited");
      return;
    }
    if (name === "Bash" || name === "PowerShell") {
      for (const file of Array.isArray(obj(more.bashEditDiff).changedFiles) ? (obj(more.bashEditDiff).changedFiles as unknown[]) : []) if (typeof file === "string") touch(log, file);
      log.runs.push(this.run(input, more, text, failed, call.at));
      return;
    }
    if (name === "AskUserQuestion") {
      for (const [question, answer] of Object.entries(obj(more.answers))) if (typeof answer === "string") log.answers.push({ at, question, answer });
      return;
    }
    if (name === "ExitPlanMode" && !failed) {
      const plan = str(more.plan) ?? str(input.plan);
      if (plan) log.plan = { at, text: plan };
      return;
    }
    if (name === "TaskCreate") {
      const task = str(obj(more.task).id) ?? /#(\d+)/.exec(text)?.[1];
      if (task) this.tasks.set(task, { text: str(input.subject) ?? "", state: "open" });
    } else if (name === "TaskUpdate") {
      const task = this.tasks.get(String(input.taskId ?? ""));
      if (!task) return;
      if (input.status === "deleted") this.tasks.delete(String(input.taskId));
      else if (str(input.status)) task.state = TODO_STATE[str(input.status)!] ?? "open";
      if (str(input.subject)) task.text = str(input.subject)!;
    } else return;
    log.todos = [...this.tasks.values()];
  }

  private run(input: Json, more: Json, text: string, failed: boolean, at: number): Run {
    const code = /^(?:Error: )?Exit code (\d+)/.exec(text)?.[1];
    const out = str(more.stdout) || str(more.stderr) ? [str(more.stdout), str(more.stderr)].filter(Boolean).join("\n") : text;
    return {
      at,
      command: str(input.command) ?? "",
      exit: code ? Number(code) : failed || more.interrupted === true || str(more.backgroundTaskId) ? null : 0,
      ...((failed && !code) || more.interrupted === true ? { stopped: true } : {}),
      ...(str(more.hiddenRunFailure) ? { hidden: true } : {}),
      output: tail(out.replace(/^(?:Error: )?Exit code \d+\n?/, "")),
    };
  }

  finish(): SessionLog {
    const alive = new Set<string>();
    for (let at = this.last; at && !alive.has(at); at = this.parent.get(at) ?? null) alive.add(at);
    for (const { uuid, act } of this.steps) {
      const owner = this.owner.get(uuid);
      if (!owner || alive.has(owner)) act();
    }
    const last = this.waiting.at(-1);
    this.log.waitingOn = last ? this.open.get(last)!.name : null;
    if (this.log.waitingOn && /^(AskUserQuestion|ExitPlanMode)$/.test(this.log.waitingOn)) this.log.ending = "asked";
    return this.log;
  }
}
