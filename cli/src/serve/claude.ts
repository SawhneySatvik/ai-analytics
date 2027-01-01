// Claude Code, through `claude -p`, its documented way to answer once and end. Only with
// --claude: see the note in commands/serve.ts.
//
// `--tools ""` is not enough to keep it off the disk. Claude Code itself opens a file that
// a message names as @path, before the model sees the message and without a tool. That
// takes a setting and a rule of their own.

import { spawn } from "node:child_process";

import { findProgram, withoutMarks } from "../agents.js";
import { inOneMessage, Refusal, type Finish } from "./chat.js";
import { Program } from "./program.js";
import { failures, PLAIN, type Found, type Route } from "./route.js";

const NAME = "Claude Code";
const say = failures(NAME, "claude, then /login,");

/** Its documented short names. Each is the newest model of its kind that the account has. */
const SHORT = ["fable", "opus", "sonnet", "haiku"];
const FULL = /^claude-[a-z0-9][a-z0-9.-]{0,80}$/;

const FLAGS = [
  "-p",
  ...["--output-format", "stream-json", "--include-partial-messages", "--verbose"],
  ...["--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands"],
  ...["--settings", JSON.stringify({ disableAllHooks: true, permissions: { deny: ["Read"] } })],
  ...["--permission-prompts", "none", "--no-session-persistence"],
];
const env = (tmp: string): NodeJS.ProcessEnv => ({
  ...withoutMarks(process.env),
  CLAUDE_CODE_DISABLE_ATTACHMENTS: "1",
  CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  CLAUDE_CODE_SKIP_PROMPT_HISTORY: "1",
  CLAUDE_CODE_MAX_RETRIES: "2",
  CLAUDE_CODE_RETRY_WATCHDOG: "",
  CLAUDE_CODE_TMPDIR: tmp,
});

/** A line of what Claude Code writes, as far as it is used here. */
interface Said {
  type: string;
  subtype?: string;
  tools?: unknown[];
  mcp_servers?: unknown[];
  parent_tool_use_id?: string | null;
  event?: { type: string; message?: { model: string }; delta?: { type?: string; text?: string; stop_reason?: string | null } };
  error?: string;
  api_error_status?: number | null;
  message?: { content?: { text?: string }[] };
  usage?: Usage;
  is_error?: boolean;
  result?: string;
}
interface Usage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_creation?: { ephemeral_1h_input_tokens?: number } | null;
  output_tokens_details?: { thinking_tokens?: number } | null;
}
const usageOf = (u: Usage) => ({
  input: u.input_tokens ?? 0,
  cacheRead: u.cache_read_input_tokens ?? 0,
  cacheWrite: u.cache_creation_input_tokens ?? 0,
  cacheWrite1h: u.cache_creation?.ephemeral_1h_input_tokens ?? 0,
  output: u.output_tokens ?? 0,
  reasoning: u.output_tokens_details?.thinking_tokens ?? 0,
});

function whyNot(code: string, status: number | null | undefined, said: string, model: string): Refusal {
  if (code === "authentication_failed" || code === "oauth_org_not_allowed" || status === 401) return say.signedOut();
  if (code === "rate_limit" || code === "billing_error" || status === 429 || status === 402) return say.limit(said);
  if (code === "model_not_found" || status === 404) return say.noModel(model);
  if (/prompt is too long/i.test(said)) return say.tooLong();
  return say.failed(said);
}

/** `claude auth status` says whether it is signed in and how, and nothing secret. */
const status = (file: string, signal: AbortSignal) =>
  new Promise<{ loggedIn?: boolean; authMethod?: string; subscriptionType?: string | null }>((done) => {
    const child = spawn(file, ["auth", "status"], { env: withoutMarks(process.env), stdio: ["ignore", "pipe", "ignore"], signal });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("error", () => done({}));
    child.on("close", () => {
      try {
        done(JSON.parse(out));
      } catch {
        done({});
      }
    });
  });

export const claude: Route = {
  id: "claude",
  name: NAME,
  alsoTakes: (model) => FULL.test(model),

  async look(signal): Promise<Found> {
    const file = findProgram("claude");
    if (!file) return { state: "missing", why: "not installed" };
    const s = await status(file, signal);
    if (!s.loggedIn) return { state: "signed-out", why: "not signed in. Run claude, then /login" };
    const paid = s.authMethod === "claude.ai" ? `the limits of your Claude ${(s.subscriptionType ?? "").replace(/^./, (c) => c.toUpperCase())} plan`.replace("  ", " ") : "API billing, by the key or cloud account Claude Code is set to";
    return { state: "ready", models: SHORT.map((id) => ({ id, efforts: [] })), paid };
  },

  async answer(q, out, signal) {
    const file = findProgram("claude");
    if (!file) throw say.failed("it is no longer installed");
    const program = new Program({
      file,
      // In a file, because other accounts on this computer can read what a program was started with.
      files: { "system.txt": q.system || PLAIN },
      args: (f) => [...FLAGS, "--model", q.model, "--system-prompt-file", f.at("system.txt")],
      env: (f) => env(f.tmp),
      signal,
    });
    try {
      const { promise: over, resolve: finish, reject } = Promise.withResolvers<Finish>();
      let wrote = false; // anything at all
      let inMessage = false; // anything of this message, which may be a second one
      let ending: Finish = "stop";
      let problem: Refusal | null = null;
      program.onLine = (line) => {
        let m: Said;
        try {
          m = JSON.parse(line) as Said;
        } catch {
          return;
        }
        if (m.type === "system" && m.subtype === "init") {
          program.started();
          if (!Array.isArray(m.tools) || m.tools.length) reject(say.loose("started with tools"));
          else if (m.mcp_servers?.length) reject(say.loose("started MCP servers"));
        } else if (m.type === "system" && m.subtype === "api_retry" && wrote) reject(say.broke());
        else if (m.type === "stream_event" && m.event && !m.parent_tool_use_id) {
          const e = m.event;
          if (e.type === "message_start") {
            inMessage = false;
            if (e.message) out.by(e.message.model);
          } else if (e.type === "content_block_delta" && e.delta?.type === "text_delta" && e.delta.text) {
            if (wrote && !inMessage) out.text("\n\n");
            wrote = inMessage = true;
            out.text(e.delta.text);
          } else if (e.type === "message_delta" && e.delta?.stop_reason) ending = e.delta.stop_reason === "max_tokens" ? "length" : e.delta.stop_reason === "refusal" ? "content_filter" : "stop";
        } else if (m.type === "assistant" && m.error) {
          const said = (m.message?.content ?? []).map((c) => c.text ?? "").join(" ");
          problem = whyNot(m.error, m.api_error_status, said, q.model);
        } else if (m.type === "result") {
          if (m.usage) out.used(usageOf(m.usage));
          if (m.is_error || m.subtype !== "success") reject(problem ?? whyNot("", m.api_error_status, String(m.result ?? m.subtype ?? ""), q.model));
          else finish(ending);
        }
      };
      void program.ended.then(({ said }) => reject(problem ?? say.failed(said.slice(-400) || "it stopped")));
      program.close(inOneMessage(q.turns));
      return await over;
    } finally {
      await program.stop();
    }
  },
};
