// OpenCode, through `opencode acp`, the Agent Client Protocol it speaks with editors. It
// gets settings of its own: one agent with no tools, no plugins, and a database in memory.
// Its sign-ins stay where they are, and OpenCode reads them itself.

import { homedir } from "node:os";
import path from "node:path";

import { findProgram, withoutMarks } from "../agents.js";
import { VERSION } from "../meta.js";
import { inOneMessage, Refusal, type Finish } from "./chat.js";
import { Program, Rpc, RpcFailure, type Folder } from "./program.js";
import { failures, PLAIN, type Found, type Route } from "./route.js";

const NAME = "OpenCode";
const say = failures(NAME, "opencode auth login");

const AGENT = "answer";
const OFF = { "*": "deny" };
const SETTINGS = "opencode.json";

const settings = (system: string, o: { model?: string; withClaude: boolean }) =>
  JSON.stringify({
    share: "disabled",
    autoupdate: false,
    snapshot: false,
    permission: OFF,
    default_agent: AGENT,
    // Without this, a second request goes out to give the session a title.
    agent: { title: { disable: true }, [AGENT]: { mode: "primary", prompt: system, permission: OFF, tools: { "*": false } } },
    ...(o.model && { model: o.model, enabled_providers: [o.model.split("/")[0]] }),
    ...(!o.withClaude && { disabled_providers: ["anthropic"] }),
  });

function env(f: Folder): NodeJS.ProcessEnv {
  const own = withoutMarks(process.env);
  const kept = (name: string, usual: string) => own[name] || path.join(homedir(), usual);
  return {
    ...own,
    // It also takes settings from ~/.opencode, MCP servers included. Here that is an empty folder.
    HOME: f.empty,
    XDG_CONFIG_HOME: f.at("config"),
    XDG_DATA_HOME: kept("XDG_DATA_HOME", ".local/share"),
    XDG_STATE_HOME: kept("XDG_STATE_HOME", ".local/state"),
    XDG_CACHE_HOME: kept("XDG_CACHE_HOME", ".cache"),
    OPENCODE_CONFIG: f.at(SETTINGS),
    OPENCODE_CONFIG_DIR: f.at("config"),
    OPENCODE_CONFIG_CONTENT: "",
    OPENCODE_DB: ":memory:",
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
    OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
  };
}

interface Choice {
  id: string;
  currentValue: string;
  options?: { value: string }[];
}
const choice = (from: { configOptions?: Choice[] } | null | undefined, id: string) => from?.configOptions?.find((c) => c.id === id);

/** What OpenCode says, as far as it is used here. */
interface Note {
  update: { sessionUpdate: string; content?: { type: string; text?: string }; status?: string; cost?: { amount: number; currency: string } };
}
interface Session {
  sessionId: string;
  configOptions?: Choice[];
}
interface Ended {
  stopReason: string;
  usage?: { inputTokens: number; outputTokens: number; cachedReadTokens?: number; cachedWriteTokens?: number; thoughtTokens?: number } | null;
}

const UNTESTED = "only OpenCode 1 has been tested, and later versions take other settings";

async function open(file: string, config: string, signal: AbortSignal) {
  let empty = "";
  const program = new Program({
    file,
    files: { [SETTINGS]: config },
    args: (f) => ((empty = f.empty), ["acp", "--pure", "--print-logs", "--log-level", "ERROR", "--cwd", f.empty]),
    env,
    signal,
  });
  const rpc = new Rpc<Note>(program, NAME, { jsonrpc: "2.0" });
  const hello = await rpc.ask<{ agentInfo?: { version?: string } }>("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: "agentmon", version: VERSION } });
  const tested = String(hello.agentInfo?.version ?? "").startsWith("1.");
  const session = tested ? await rpc.ask<Session>("session/new", { cwd: empty, mcpServers: [] }) : null;
  program.started();
  return { program, rpc, tested, session };
}

const LIMIT = /limit|quota|too many|credit|balance|\b429\b/i;

/** Claude models there can come from a person's Claude plan, so they wait for --claude too. */
export const opencode = (withClaude: boolean): Route => ({
  id: "opencode",
  name: NAME,

  async look(signal): Promise<Found> {
    const file = findProgram("opencode");
    if (!file) return { state: "missing", why: "not installed" };
    const { program, tested, session } = await open(file, settings(PLAIN, { withClaude }), signal);
    await program.stop();
    if (!tested) return { state: "left-out", why: UNTESTED };
    const models = (choice(session, "model")?.options ?? []).map((m) => m.value).filter((id) => withClaude || !id.startsWith("anthropic/"));
    if (!models.length) return { state: "signed-out", why: "no provider is set up. Run opencode auth login" };
    return { state: "ready", models: models.map((id) => ({ id, efforts: [] })), paid: "whatever each provider you connected to OpenCode charges" };
  },

  async answer(q, out, signal) {
    const file = findProgram("opencode");
    if (!file) throw say.failed("it is no longer installed");
    const { program, rpc, tested, session } = await open(file, settings(q.system || PLAIN, { model: q.model, withClaude }), signal);
    try {
      if (!tested || !session) throw new Refusal(502, "not_locked_down", `agentmon does not use this version of OpenCode: ${UNTESTED}.`);
      if (choice(session, "mode")?.currentValue !== AGENT) throw say.loose("did not take the settings that keep it from using tools");
      const { sessionId } = session;
      let now = choice(session, "model")?.currentValue;
      // It falls back to another model when it does not have this one.
      if (now !== q.model) now = choice(await rpc.ask<Session>("session/set_config_option", { sessionId, configId: "model", value: q.model }), "model")?.currentValue;
      if (now !== q.model) throw say.noModel(q.model);
      out.by(q.model);

      const { promise: broken, reject } = Promise.withResolvers<never>();
      broken.catch(() => {});
      let wrote = false;
      let said = "";
      let tries = 0;
      let usd: number | undefined;
      // What its model provider answered is only in its log. It tries again for ever when that was a limit.
      program.onComplaint = (line) => {
        const m = line.match(/message="stream error".*?error\.error="((?:[^"\\]|\\.)*)"/);
        if (!m) return;
        said = m[1].replace(/\\(.)/g, "$1").replace(/^AI_\w+: /, "");
        if (wrote) reject(say.broke());
        else if (LIMIT.test(said)) reject(say.limit(said));
        else if (++tries >= 3) reject(say.failed(said));
      };
      rpc.onNote = (method, p) => {
        if (method === "session/request_permission") return reject(say.loose("asked to act"));
        if (method !== "session/update") return;
        const u = p.update;
        if (u.sessionUpdate === "agent_message_chunk" && u.content?.type === "text") {
          const piece = u.content.text ?? "";
          wrote ||= !!piece;
          out.text(piece);
        } else if (u.sessionUpdate === "tool_call_update" && u.status === "completed") reject(say.loose("used a tool"));
        else if (u.sessionUpdate === "usage_update" && u.cost?.currency === "USD") usd = u.cost.amount;
      };
      const end = await Promise.race([rpc.ask<Ended>("session/prompt", { sessionId, prompt: [{ type: "text", text: inOneMessage(q.turns) }] }), broken]);
      const u = end.usage;
      if (u && (u.inputTokens || u.outputTokens)) {
        // OpenCode counts reasoning beside the output, and everyone else as a part of it.
        const reasoning = u.thoughtTokens ?? 0;
        out.used({ input: u.inputTokens, cacheRead: u.cachedReadTokens ?? 0, cacheWrite: u.cachedWriteTokens ?? 0, cacheWrite1h: 0, output: u.outputTokens + reasoning, reasoning }, usd);
      }
      // Some failures end like an answer, only without one. The reason comes another way, and may
      // still be on it. Once the program has ended, all it said has been read.
      if (!wrote) await program.stop();
      if (!wrote && said) throw LIMIT.test(said) ? say.limit(said) : /unauthori|api key|401|403|forbidden/i.test(said) ? say.signedOut(said) : /not found|404/i.test(said) ? say.noModel(q.model) : say.failed(said);
      const finish: Record<string, Finish> = { max_tokens: "length", refusal: "content_filter" };
      return finish[end.stopReason] ?? "stop";
    } catch (e) {
      if (!(e instanceof RpcFailure)) throw e;
      throw /model not found/i.test(e.message) ? say.noModel(q.model) : say.failed(e.message);
    } finally {
      await program.stop();
    }
  },
});
