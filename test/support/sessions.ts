// One invented piece of work, written in the log format of each coding agent, so that
// the same story can be handed over in every direction.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { zstdCompressSync } from "node:zlib";

import type { Agent } from "@/lib/handoff/session";
import { encodeProjectDir } from "@/lib/projectPath";
import { claudeUsage, codexUsage, event, lines, T0 } from "./logs";

export type Step =
  | { ask: string }
  | { say: string }
  | { run: string; exit: number | null; out: string; hidden?: boolean }
  | { edit: string; how?: "added" }
  | { question: string; answer: string }
  /** a plan that the person agreed to; only Claude Code's logs mark one */
  | { plan: string }
  | { todos: [string, "pending" | "in_progress" | "completed"][] }
  | { stop: true }
  | { failed: string };

export interface Talk {
  id: string;
  cwd: string;
  /** when it begins */
  at: number;
  steps: Step[];
  title?: string;
  helper?: boolean;
  /** Codex: what started it, and the session it was forked from */
  source?: string;
  forkOf?: string;
}

/** The story that most tests tell. */
export const WORK = (cwd: string, at: number, id = "0f9b2c1e-1111-4222-8333-444455556666"): Talk => ({
  id,
  cwd,
  at,
  title: "Add a discount code to checkout",
  steps: [
    { ask: "Add a discount code field to the checkout page. Codes come from the coupons table." },
    { question: "Should an expired code show an error, or be ignored?", answer: "Show an error" },
    { todos: [["Read the checkout form", "completed"], ["Add the field", "in_progress"], ["Write the tests", "pending"]] },
    { run: "ls src", exit: 0, out: "checkout.ts\ncoupons.ts" },
    { edit: join(cwd, "src/checkout.ts") },
    { edit: join(cwd, "src/discount.ts"), how: "added" },
    { edit: join(cwd, "src/checkout.ts") },
    { run: "npm test", exit: 1, out: "FAIL test/checkout.test.ts\nexpected 90 to be 100\nTests  1 failed | 12 passed (13)" },
    { say: "The field is there, but the total ignores the discount. I will fix the rounding next." },
    { ask: "Round half up, not half to even." },
    { run: "npx tsc --noEmit", exit: 0, out: "" },
    { say: "Rounding is now half up. One checkout test still fails." },
  ],
});

/** What every reply of an agent comes to. */
const USAGE = claudeUsage({ in: 100, out: 20, read: 1000 });

const write = (file: string, body: string | Buffer) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
  return file;
};
const time = (t: Talk, i: number) => t.at + i * 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** The lines of a Claude Code transcript. `from` continues after that line's uuid. */
export function claudeRows(t: Talk, from: string | null = null, prefix = "c"): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  let parent = from;
  const add = (type: string, i: number, rest: object) => {
    const uuid = `${prefix}-${rows.length}`;
    rows.push({ parentUuid: parent, isSidechain: t.helper === true, type, uuid, timestamp: iso(time(t, i)), cwd: t.cwd, sessionId: t.id, version: "2.1.300", gitBranch: "discounts", ...rest });
    parent = uuid;
  };
  const call = (i: number, name: string, input: object, content: string, more: object, isError = false) => {
    const id = `toolu_${prefix}${rows.length}`;
    add("assistant", i, { message: { id: `msg_${t.id.slice(0, 8)}_${prefix}${rows.length}`, role: "assistant", model: "claude-opus-5-6", usage: USAGE, content: [{ type: "tool_use", id, name, input }] } });
    add("user", i, { message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content, is_error: isError }] }, toolUseResult: more });
  };
  t.steps.forEach((s, i) => {
    if ("ask" in s) add("user", i, { message: { role: "user", content: s.ask }, origin: { kind: "human" } });
    else if ("say" in s) add("assistant", i, { message: { id: `msg_${t.id.slice(0, 8)}_${prefix}${rows.length}`, role: "assistant", model: "claude-opus-5-6", usage: USAGE, content: [{ type: "text", text: s.say }] } });
    else if ("run" in s) call(i, "Bash", { command: s.run }, s.exit ? `Exit code ${s.exit}\n${s.out}` : s.out, s.exit ? `Error: Exit code ${s.exit}` as never : { stdout: s.out, stderr: "", interrupted: false, ...(s.exit == null ? { backgroundTaskId: "b1" } : {}), ...(s.hidden ? { hiddenRunFailure: "tests" } : {}) }, !!s.exit);
    else if ("edit" in s) call(i, s.how ? "Write" : "Edit", { file_path: s.edit }, "done", { type: s.how ? "create" : "update", filePath: s.edit });
    else if ("question" in s) call(i, "AskUserQuestion", { questions: [{ question: s.question }] }, "answered", { questions: [{ question: s.question }], answers: { [s.question]: s.answer } });
    else if ("plan" in s) call(i, "ExitPlanMode", { plan: s.plan }, "User has approved your plan", { plan: s.plan });
    else if ("todos" in s) call(i, "TodoWrite", { todos: s.todos.map(([content, status]) => ({ content, status })) }, "ok", {});
    else if ("stop" in s) add("user", i, { message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user]" }] } });
    else add("assistant", i, { isApiErrorMessage: true, message: { id: `msg_${t.id.slice(0, 8)}_${prefix}${rows.length}`, role: "assistant", model: "<synthetic>", content: [{ type: "text", text: s.failed }] } });
  });
  return rows;
}

export function claudeFile(home: string, t: Talk): string {
  return join(home, ".claude/projects", encodeProjectDir(t.cwd), `${t.id}.jsonl`);
}

export function writeClaude(home: string, t: Talk): string {
  return write(claudeFile(home, t), lines(...(t.title ? [{ type: "ai-title", sessionId: t.id, aiTitle: t.title }] : []), ...claudeRows(t)));
}

const codexMeta = (t: Talk) => ({
  timestamp: iso(t.at),
  type: "session_meta",
  payload: { id: t.id, cwd: t.cwd, cli_version: "0.179.0", originator: "codex-tui", source: t.helper ? { subagent: { other: "guardian" } } : (t.source ?? "cli"), git: { branch: "discounts" }, base_instructions: { text: "x".repeat(70_000) } },
});
const codexFile = (home: string, t: Talk) => join(home, ".codex/sessions/2026/12/30", `rollout-2026-12-30T10-00-00-${t.id}.jsonl`);

/** How Codex writes it since 0.155: everything is an item. */
export function writeCodex(home: string, t: Talk, packed = false): string {
  const own = codexMeta(t);
  // A fork has the line of the session it was made from too, and its words with new times.
  const from = t.forkOf ? [{ ...own, payload: { ...own.payload, id: t.forkOf } }] : [];
  const rows: object[] = [own, ...from, { timestamp: iso(t.at), type: "turn_context", payload: { model: "gpt-6.2-sol", cwd: t.cwd } }];
  const add = (i: number, type: string, payload: object) => rows.push({ timestamp: iso(time(t, i)), type, payload });
  const item = (i: number, it: object) => add(i, "event_msg", { type: "item_completed", item: { id: `item-${i}`, ...it } });
  t.steps.forEach((s, i) => {
    if ("ask" in s) {
      add(i, "response_item", { type: "message", role: "user", content: [{ type: "input_text", text: s.ask }] });
      item(i, { type: "UserMessage", content: [{ type: "text", text: s.ask }] });
    } else if ("say" in s) {
      item(i, { type: "AgentMessage", phase: "final_answer", content: [{ type: "Text", text: s.say }] });
      add(i, "event_msg", { type: "task_complete", last_agent_message: s.say });
      rows.push(event("token_usage_record", { response_id: `${t.id}-${i}`, usage: codexUsage(1100, 1000, 20) }, time(t, i) - T0));
    } else if ("run" in s) item(i, { type: "CommandExecution", command: ["/bin/zsh", "-lc", s.run], cwd: t.cwd, status: s.exit ? "failed" : "completed", aggregated_output: s.out, exit_code: s.exit });
    else if ("edit" in s) item(i, { type: "FileChange", status: "completed", changes: { [s.edit]: s.how ? { type: "add", content: "" } : { type: "update", unified_diff: "", move_path: null } } });
    else if ("question" in s) {
      add(i, "response_item", { type: "function_call", name: "request_user_input", call_id: `q${i}`, arguments: JSON.stringify({ questions: [{ id: "one", question: s.question }] }) });
      add(i, "response_item", { type: "function_call_output", call_id: `q${i}`, output: JSON.stringify({ answers: { one: { answers: [s.answer] } } }) });
    } else if ("todos" in s) {
      add(i, "response_item", { type: "function_call", name: "update_plan", call_id: `p${i}`, arguments: JSON.stringify({ plan: s.todos.map(([step, status]) => ({ step, status })) }) });
      add(i, "response_item", { type: "function_call_output", call_id: `p${i}`, output: "Plan updated" });
    } else if ("stop" in s) add(i, "event_msg", { type: "turn_aborted", reason: "interrupted" });
    else if ("failed" in s) add(i, "event_msg", { type: "error", message: s.failed });
  });
  const text = lines(...rows);
  return packed ? write(`${codexFile(home, t)}.zst`, zstdCompressSync(Buffer.from(text))) : write(codexFile(home, t), text);
}

/** How Codex wrote it before that: calls, with the exit code inside the output. */
export function writeOldCodex(home: string, t: Talk): string {
  const rows: object[] = [codexMeta(t), { timestamp: iso(t.at), type: "turn_context", payload: { model: "gpt-5.5", cwd: t.cwd } }];
  const add = (i: number, type: string, payload: object) => rows.push({ timestamp: iso(time(t, i)), type, payload });
  const call = (i: number, name: string, args: object | string, output: string) => {
    add(i, "response_item", typeof args === "string" ? { type: "custom_tool_call", name, call_id: `c${i}`, input: args } : { type: "function_call", name, call_id: `c${i}`, arguments: JSON.stringify(args) });
    add(i, "response_item", { type: typeof args === "string" ? "custom_tool_call_output" : "function_call_output", call_id: `c${i}`, output });
  };
  t.steps.forEach((s, i) => {
    if ("ask" in s) add(i, "event_msg", { type: "user_message", message: s.ask });
    else if ("say" in s) add(i, "event_msg", { type: "agent_message", message: s.say });
    else if ("run" in s) call(i, "exec_command", { cmd: s.run, workdir: t.cwd }, `Chunk ID: 1a\nWall time: 0.1 seconds\nProcess exited with code ${s.exit}\nOriginal token count: 9\nOutput:\n${s.out}`);
    else if ("edit" in s) call(i, "apply_patch", `*** Begin Patch\n*** ${s.how ? "Add" : "Update"} File: ${s.edit}\n@@\n*** End Patch`, '{"output":"Success. Updated the following files:"}');
    else if ("question" in s) call(i, "request_user_input", { questions: [{ id: "one", question: s.question }] }, JSON.stringify({ answers: { one: { answers: [s.answer] } } }));
    else if ("todos" in s) call(i, "update_plan", { plan: s.todos.map(([step, status]) => ({ step, status })) }, "Plan updated");
  });
  return write(codexFile(home, t), lines(...rows));
}

export function writeOpenCode(home: string, ...talks: Talk[]): string {
  const file = join(home, ".local/share/opencode/opencode.db");
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS session (id TEXT, parent_id TEXT, directory TEXT, title TEXT, revert TEXT, time_created INT, time_updated INT);
    CREATE TABLE IF NOT EXISTS message (id TEXT, session_id TEXT, time_created INT, data TEXT);
    CREATE TABLE IF NOT EXISTS part (id TEXT, message_id TEXT, session_id TEXT, data TEXT);
    CREATE TABLE IF NOT EXISTS todo (session_id TEXT, content TEXT, status TEXT, priority TEXT, position INT)`);
  for (const t of talks) {
    const id = `ses_${t.id.replace(/-/g, "")}`;
    db.prepare("INSERT INTO session VALUES (?,?,?,?,NULL,?,?)").run(id, t.helper ? "ses_parent" : null, t.cwd, t.title ?? "", t.at, time(t, t.steps.length));
    let message = "";
    let n = 0;
    const say = (i: number, data: object) => {
      message = `msg_${id}_${String(i).padStart(3, "0")}`;
      db.prepare("INSERT INTO message VALUES (?,?,?,?)").run(message, id, time(t, i), JSON.stringify({ time: { created: time(t, i) }, ...data }));
    };
    const part = (data: object) => db.prepare("INSERT INTO part VALUES (?,?,?,?)").run(`prt_${id}_${String(n++).padStart(4, "0")}`, message, id, JSON.stringify(data));
    const agent = { role: "assistant", modelID: "gemma-4-31b-it", providerID: "google", tokens: { input: 100, output: 20, reasoning: 0, cache: { read: 1000, write: 0 } } };
    const tool = (i: number, name: string, input: object, metadata: object, output = "") => {
      say(i, { ...agent, finish: "tool-calls" });
      part({ type: "tool", tool: name, state: { status: "completed", input, output, metadata, time: { start: time(t, i), end: time(t, i) + 500 } } });
    };
    t.steps.forEach((s, i) => {
      if ("ask" in s) {
        say(i, { role: "user" });
        part({ type: "text", text: s.ask });
        part({ type: "text", synthetic: true, text: "synthetic-context" });
      } else if ("say" in s) {
        say(i, { ...agent, finish: "stop" });
        part({ type: "text", text: s.say });
      } else if ("run" in s) tool(i, "bash", { command: s.run }, { output: s.out, exit: s.exit }, s.out);
      else if ("edit" in s) tool(i, s.how ? "write" : "edit", { filePath: s.edit }, s.how ? { exists: false, filepath: s.edit } : {});
      else if ("question" in s) tool(i, "question", { questions: [{ question: s.question }] }, { answers: [[s.answer]] });
      else if ("todos" in s) s.todos.forEach(([content, status], at) => db.prepare("INSERT INTO todo VALUES (?,?,?,'high',?)").run(id, content, status, at));
      else if ("stop" in s) say(i, { ...agent, error: { name: "MessageAbortedError", data: { message: "Aborted" } } });
      else if ("failed" in s) say(i, { ...agent, error: { name: "APIError", data: { message: s.failed } } });
    });
  }
  db.close();
  return file;
}

export function writeGrok(home: string, t: Talk): string {
  const dir = join(home, ".grok/sessions", encodeURIComponent(t.cwd), t.id);
  write(join(dir, "summary.json"), JSON.stringify({ info: { id: t.id, cwd: t.cwd }, session_summary: "", generated_title: t.title, created_at: iso(t.at), updated_at: iso(time(t, t.steps.length)), num_messages: 9, current_model_id: "grok-4.5", ...(t.helper ? { session_kind: "subagent" } : {}) }));
  const rows: object[] = [];
  const add = (i: number, update: object) => rows.push({ timestamp: Math.floor(time(t, i) / 1000), method: "session/update", params: { sessionId: t.id, update } });
  let prompts = 0;
  t.steps.forEach((s, i) => {
    if ("ask" in s) {
      // Text comes in pieces.
      const half = Math.floor(s.ask.length / 2);
      for (const text of [s.ask.slice(0, half), s.ask.slice(half)]) add(i, { sessionUpdate: "user_message_chunk", content: { type: "text", text }, _meta: { promptIndex: prompts } });
      prompts++;
    } else if ("say" in s) add(i, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: s.say } });
    else if ("run" in s) {
      add(i, { sessionUpdate: "tool_call", toolCallId: `t${i}`, title: "Shell", kind: "execute", status: "pending", rawInput: { command: s.run } });
      add(i, { sessionUpdate: "tool_call_update", toolCallId: `t${i}`, status: s.exit ? "failed" : "completed", rawOutput: { type: "Bash", exit_code: s.exit ?? -1, output_for_prompt: s.out }, content: [{ type: "content", content: { type: "text", text: s.out } }] });
    } else if ("edit" in s) add(i, { sessionUpdate: "tool_call", toolCallId: `t${i}`, title: "Edit", kind: "edit", status: "completed", content: [{ type: "diff", path: s.edit, oldText: s.how ? null : "a", newText: "b" }], locations: [{ path: s.edit }] });
    else if ("todos" in s) add(i, { sessionUpdate: "plan", entries: s.todos.map(([content, status]) => ({ content, status, priority: "high" })) });
  });
  return write(join(dir, "updates.jsonl"), lines(...rows));
}

export const WRITERS: Record<Agent, (home: string, t: Talk) => string> = { claude: writeClaude, codex: writeCodex, opencode: writeOpenCode, grok: writeGrok };
/** What each agent calls the session in its own log. */
export const idIn = (agent: Agent, t: Talk) => (agent === "opencode" ? `ses_${t.id.replace(/-/g, "")}` : t.id);
