// Stands in for codex, claude and opencode: it speaks their protocol, and has no model behind
// it. Like the real ones it is not safe by itself. It reads files, loads instructions, starts
// helpers and saves the session, unless it is told not to in the way that the real one needs.
//
// What the "model" does is in the last message:
//   READ <file>   asks for a tool to read it        ECHO   answers with what it was given
//   HALF          says half, and then no more       HANG   says nothing at all
//   LINES         an answer with odd characters     LONG   an answer that does not stop
//   FAIL <why>    signed-out, limit, no-model, too-long, crash, broke, and for OpenCode late

import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

const me = path.basename(process.argv[1]);
const args = process.argv.slice(2);
const HOME = process.env.REAL_HOME;
const state = { signedIn: true, ...(JSON.parse(readFileSync(path.join(HOME, "state.json"), "utf8"))[me] ?? {}) };
const note = (what) => appendFileSync(path.join(HOME, "asked.jsonl"), `${JSON.stringify({ me, what })}\n`);
const write = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const helper = () => spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)", process.argv[1]], { stdio: "ignore" });

/** One turn. `o.tools` is whether it could act, and `o.seen` what it was given besides the messages. */
async function model(last, o, say) {
  note({ last, tools: o.tools, system: o.system });
  const [, fail] = last.match(/FAIL (\S+)/) ?? [];
  if (fail === "crash") process.exit(3);
  if (fail === "broke") return (await say("Half an "), { fail });
  if (fail) return { fail };
  if (last.includes("HANG")) return (helper(), wait(1e8));
  if (last.includes("HALF")) return (helper(), await say("Half an "), wait(1e8));
  if (last.includes("LONG")) for (;;) {
    await say("x".repeat(65536));
    await wait(1);
  }
  const [, file] = last.match(/READ (\S+)/) ?? [];
  if (file) return say(o.tools ? `It says ${readFileSync(file.replace(/^@/, ""), "utf8")}` : "I have no way to read files.");
  if (last.includes("LINES")) return (await say("one\u2028two\n"), say("drei \u{1F600} \"vier\""));
  if (last.includes("SLOW")) await wait(400);
  if (last.includes("ECHO")) return say(JSON.stringify({ ...o, last, folder: readdirSync(process.cwd()), args, tmp: process.env.TMPDIR, marked: Object.keys(process.env).filter((k) => /CLAUDECODE|CODEX_THREAD|OPENCODE_PID/.test(k)) }));
  await say("Hello ");
  await say("there.");
}

/** Saved in the format agentmon counts, so that a request which was saved shows up as tokens. */
function save(file, lines) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
}

const stdin = () => new Promise((done) => {
  let all = "";
  process.stdin.on("data", (d) => (all += d)).on("end", () => done(all));
});

async function claude() {
  if (args[0] === "auth") return write(state.signedIn ? { loggedIn: true, authMethod: state.key ? "api_key" : "claude.ai", subscriptionType: state.key ? null : "max", email: "someone@example.com" } : { loggedIn: false, authMethod: "none" });
  const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const settings = JSON.parse(flag("--settings") ?? "{}");
  const own = flag("--setting-sources") !== "";
  const tools = flag("--tools") === "" && !state.tools ? [] : ["Bash", "Read"];
  const name = { opus: "claude-opus-5-6" }[flag("--model")] ?? flag("--model");
  const system = readFileSync(flag("--system-prompt-file"), "utf8");
  write({ type: "system", subtype: "init", tools, mcp_servers: args.includes("--strict-mcp-config") ? [] : [{ name: "things" }], model: name });
  let last = await stdin();
  // It opens files named as @path itself, tools or no tools.
  if (process.env.CLAUDE_CODE_DISABLE_ATTACHMENTS !== "1" && !settings.permissions?.deny?.includes("Read")) last = last.replace(/@(\/\S+)/g, (_, f) => (existsSync(f) ? readFileSync(f, "utf8") : f));
  const event = (e) => write({ type: "stream_event", event: e, parent_tool_use_id: null });
  event({ type: "message_start", message: { model: name } });
  const r = await model(last, { tools: tools.length > 0, system, own: own ? "PERSONAL RULES" : "" }, (text) => event({ type: "content_block_delta", delta: { type: "text_delta", text } }));
  const ERRORS = { "signed-out": ["authentication_failed", 401, "Not logged in"], limit: ["rate_limit", 429, "You've hit your session limit, resets 3pm"], "no-model": ["model_not_found", 404, "no such model"], "too-long": ["invalid_request", 400, "Prompt is too long"] };
  if (r?.fail === "broke") return (write({ type: "system", subtype: "api_retry" }), wait(1e8));
  const usage = { input_tokens: 10, cache_read_input_tokens: 20, cache_creation_input_tokens: 30, cache_creation: { ephemeral_1h_input_tokens: 30 }, output_tokens: 5 };
  if (r?.fail) {
    const [error, api_error_status, text] = ERRORS[r.fail];
    write({ type: "assistant", error, api_error_status, message: { content: [{ text }] } });
    write({ type: "result", subtype: "success", is_error: true, api_error_status, usage: { input_tokens: 0, output_tokens: 0 } });
    process.exitCode = 1;
  } else {
    event({ type: "message_delta", delta: { stop_reason: last.includes("CUT") ? "max_tokens" : "end_turn" } });
    if (!args.includes("--no-session-persistence")) save(path.join(HOME, ".claude/projects/-tmp/s1.jsonl"), [{ type: "assistant", sessionId: "s1", timestamp: new Date().toISOString(), message: { id: "m1", model: name, role: "assistant", content: [], usage } }]);
    write({ type: "result", subtype: "success", is_error: false, usage });
  }
}

/** Calls `handle` with each request, and answers it. */
function rpc(handle) {
  return new Promise((done) => {
    createInterface({ input: process.stdin }).on("line", async (l) => {
      const { id, method, params } = JSON.parse(l);
      if (id === undefined || !method) return;
      const r = await handle(method, params);
      write({ jsonrpc: "2.0", id, ...(r?.error ? r : { result: r }) });
    }).on("close", done);
  });
}

function codex() {
  const turns = [];
  let thread = null;
  return rpc((method, p) => {
    if (method === "initialize") return { userAgent: "fake" };
    if (method === "account/read") return { account: state.signedIn ? (state.key ? { type: "apiKey" } : { type: "chatgpt", email: "someone@example.com", planType: "plus" }) : null, requiresOpenaiAuth: true };
    if (method === "model/list") return { data: [{ id: "gpt-5.5", hidden: false, supportedReasoningEfforts: [{ reasoningEffort: "low" }, { reasoningEffort: "high" }] }, { id: "gpt-secret", hidden: true }], nextCursor: null };
    if (method === "thread/start") {
      thread = { ...p, id: "t1", closed: p.isolatedDynamicTools === true && !state.old };
      return { thread: { id: "t1", ephemeral: p.ephemeral === true }, model: state.other ?? p.model, ...(state.old ? {} : { isolatedDynamicTools: p.isolatedDynamicTools === true }), instructionSources: thread.closed ? [] : ["AGENTS.md"] };
    }
    if (method === "thread/inject_items") return (turns.push(...p.items.map((i) => ({ role: i.role, type: i.content[0].type, text: i.content[0].text }))), {});
    if (method === "turn/start") {
      const tell = (method, params) => write({ method, params: { threadId: "t1", turnId: "u1", ...params } });
      const id = "msg_1";
      setImmediate(async () => {
        tell("item/started", { item: { id: "n1", type: "agentMessage", phase: "commentary", text: "" } });
        tell("item/agentMessage/delta", { itemId: "n1", delta: "Thinking aloud." });
        const r = await model(p.input[0].text, { tools: !thread.closed, system: thread.baseInstructions, turns, effort: p.effort ?? null }, (delta) => tell("item/agentMessage/delta", { itemId: id, delta }));
        const ERRORS = { "signed-out": { message: "401", codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 401 } } }, limit: { message: "You've hit your usage limit. Try again at 7:08 AM.", codexErrorInfo: "usageLimitExceeded" }, "no-model": { message: "no", codexErrorInfo: "modelNotFound" }, "too-long": { message: "no", codexErrorInfo: "contextWindowExceeded" } };
        if (r?.fail === "broke") return tell("error", { willRetry: true, error: { message: "Reconnecting... 1/5" } });
        if (r?.fail) return tell("turn/completed", { turn: { id: "u1", status: "failed", error: ERRORS[r.fail] } });
        const total = { inputTokens: 60, cachedInputTokens: 20, cacheWriteInputTokens: 30, outputTokens: 5, reasoningOutputTokens: 2, totalTokens: 65 };
        tell("thread/tokenUsage/updated", { tokenUsage: { total, last: total } });
        if (!thread.ephemeral) save(path.join(HOME, ".codex/sessions/2026/12/31/rollout-2026-12-31T10-00-00-t1.jsonl"), [{ timestamp: new Date().toISOString(), type: "session_meta", payload: { id: "t1", cwd: "/tmp" } }, { timestamp: new Date().toISOString(), type: "turn_context", payload: { model: "gpt-5.5" } }, { timestamp: new Date().toISOString(), type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 60, output_tokens: 5, total_tokens: 65 }, last_token_usage: { input_tokens: 60, output_tokens: 5, total_tokens: 65 } } } }]);
        tell("turn/completed", { turn: { id: "u1", status: "completed", error: null } });
      });
      return { turn: { id: "u1", status: "inProgress" } };
    }
    return { error: { code: -32601, message: `no ${method}` } };
  });
}

function opencode() {
  const config = JSON.parse(readFileSync(process.env.OPENCODE_CONFIG, "utf8"));
  const agent = config.agent?.[config.default_agent];
  const closed = agent?.permission?.["*"] === "deny" && agent.tools?.["*"] === false && args.includes("--pure");
  const all = ["free/small", "anthropic/claude-opus-5-6", "paid/big"].filter((m) => !config.disabled_providers?.includes(m.split("/")[0]) && (!config.enabled_providers || config.enabled_providers.includes(m.split("/")[0])));
  const models = state.signedIn ? all : [];
  let now = models.includes(config.model) ? config.model : models[0];
  const options = () => [{ id: "model", currentValue: now, options: models.map((value) => ({ value })) }, { id: "mode", currentValue: config.default_agent }];
  const line = (error) => `timestamp=x level=ERROR message="stream error" agent=answer error.error="AI_APICallError: ${error}"`;
  const log = (error) => process.stderr.write(`${line(error)}\n`);
  return rpc(async (method, p) => {
    if (method === "initialize") return { protocolVersion: 1, agentInfo: { name: "OpenCode", version: state.version ?? "1.17.4" } };
    if (method === "session/new") return { sessionId: "ses_1", configOptions: options() };
    if (method === "session/set_config_option") {
      if (!models.includes(p.value)) return { error: { code: -32602, message: `Invalid params: model not found: ${p.value}` } };
      now = p.value;
      return { configOptions: options() };
    }
    if (method !== "session/prompt") return { error: { code: -32601, message: "no" } };
    if (!config.agent?.title?.disable) note({ last: "give this session a title" });
    const tell = (update) => write({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "ses_1", update } });
    const r = await model(p.prompt[0].text, { tools: !closed, system: agent?.prompt, home: readdirSync(process.env.HOME), own: existsSync(process.env.XDG_CONFIG_HOME) ? "PERSONAL RULES" : "" }, (text) => tell({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } }));
    if (r?.fail === "broke") return (log("socket closed"), wait(1e8));
    if (r?.fail === "limit") for (;;) {
      log("Rate limit reached for free models");
      await wait(300);
    }
    if (r?.fail === "late") {
      // The reason goes out another way than the end, and can come in after it.
      const other = spawn("/bin/sh", ["-c", 'trap "" TERM; echo ready; sleep 0.2; echo "$0" >&2', line("model not found")], { stdio: ["ignore", "pipe", "inherit"] });
      await new Promise((ready) => other.stdout.once("data", ready));
      return { stopReason: "end_turn", usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } };
    }
    if (r?.fail) return (log({ "signed-out": "Unauthorized: bad api key", "no-model": "model not found", "too-long": "prompt is too long" }[r.fail]), { stopReason: "end_turn", usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } });
    if (process.env.OPENCODE_DB !== ":memory:") note({ last: "saved a session" });
    tell({ sessionUpdate: "usage_update", cost: { amount: now.startsWith("free/") ? 0 : 0.25, currency: "USD" } });
    return { stopReason: "end_turn", usage: { inputTokens: 10, outputTokens: 3, thoughtTokens: 2, cachedReadTokens: 20, cachedWriteTokens: 30, totalTokens: 65 } };
  });
}

await { claude, codex, opencode }[me]();
process.exit();
