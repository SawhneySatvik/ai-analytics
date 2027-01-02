// Codex, through `codex app-server`, which is its documented way in for other programs.
// A thread in isolated mode has no shell, files, search, MCP servers or hooks, and does not
// read AGENTS.md. "read-only" alone would still give the model a shell to read with.

import { findProgram, withoutMarks } from "../agents.js";
import { VERSION } from "../meta.js";
import { Refusal } from "./chat.js";
import { Program, Rpc, RpcFailure } from "./program.js";
import { failures, PLAIN, type Found, type Model, type Route } from "./route.js";

const NAME = "Codex";
const say = failures(NAME, "codex login");

/** What may happen in a thread that only answers. */
const HARMLESS = new Set(["userMessage", "hookPrompt", "reasoning", "agentMessage", "contextCompaction"]);

/** What Codex says, as far as it is used here. */
interface Note {
  item: { id: string; type: string; phase?: string | null; text?: string };
  itemId: string;
  delta: string;
  toModel: string;
  willRetry?: boolean;
  tokenUsage: { total: { inputTokens: number; cachedInputTokens: number; cacheWriteInputTokens?: number; outputTokens: number; reasoningOutputTokens: number } };
  turn: { status: string; error?: { message?: string; codexErrorInfo?: unknown } | null };
}
interface Thread {
  thread: { id: string; ephemeral?: boolean };
  model: string;
  isolatedDynamicTools?: boolean;
  instructionSources?: unknown[];
}
interface Page {
  data?: { id: string; hidden?: boolean; supportedReasoningEfforts?: { reasoningEffort: string }[] }[];
  nextCursor?: string | null;
}

async function open(file: string, signal: AbortSignal): Promise<{ program: Program; rpc: Rpc<Note>; empty: string }> {
  let empty = "";
  const program = new Program({
    file,
    // Plugins are of no use here, and fetching them at every start would take time.
    args: (f) => ((empty = f.empty), ["app-server", "-c", "features.plugins=false"]),
    env: () => withoutMarks(process.env),
    signal,
  });
  const rpc = new Rpc<Note>(program, NAME);
  await rpc.ask("initialize", { clientInfo: { name: "agentmon", title: "agentmon", version: VERSION }, capabilities: { experimentalApi: true } });
  rpc.tell("initialized");
  return { program, rpc, empty };
}

/** `codexErrorInfo` is a word, or an object with one key. */
function whyNot(error: { message?: string; codexErrorInfo?: unknown } | null | undefined, model: string): Refusal {
  const info = error?.codexErrorInfo;
  const word = typeof info === "string" ? info : info && typeof info === "object" ? Object.keys(info)[0] : "";
  const status = word && info && typeof info === "object" ? (Object.values(info)[0] as { httpStatusCode?: number } | null)?.httpStatusCode : undefined;
  const said = error?.message ?? "";
  if (word === "unauthorized" || status === 401) return say.signedOut();
  if (/LimitExceeded$/.test(word) || status === 429) return say.limit(said);
  if (word === "modelNotFound") return say.noModel(model);
  if (word === "contextWindowExceeded") return say.tooLong();
  return say.failed(said);
}

export const codex: Route = {
  id: "codex",
  name: NAME,

  async look(signal): Promise<Found> {
    const file = findProgram("codex");
    if (!file) return { state: "missing", why: "not installed" };
    const { program, rpc } = await open(file, signal);
    try {
      const { account, requiresOpenaiAuth } = await rpc.ask<{ account?: { type: string; planType?: string } | null; requiresOpenaiAuth?: boolean }>("account/read", {});
      if (!account && requiresOpenaiAuth !== false) return { state: "signed-out", why: "not signed in. Run codex login" };
      const models: Model[] = [];
      let cursor: string | null = null;
      do {
        const page: Page = await rpc.ask("model/list", { cursor });
        for (const m of page.data ?? []) if (!m.hidden) models.push({ id: m.id, efforts: (m.supportedReasoningEfforts ?? []).map((e) => e.reasoningEffort) });
        cursor = page.nextCursor ?? null;
      } while (cursor && models.length < 500);
      const paid =
        account?.type === "chatgpt" ? `the limits of your ChatGPT ${String(account.planType ?? "").replace(/^./, (c) => c.toUpperCase())} plan`.replace("  ", " ")
        : account?.type === "apiKey" ? "API billing, by the OpenAI key Codex is signed in with"
        : "whatever account your Codex settings name";
      return { state: "ready", models, paid };
    } finally {
      await program.stop();
    }
  },

  async answer(q, out, signal) {
    const file = findProgram("codex");
    if (!file) throw say.failed("it is no longer installed");
    const { program, rpc, empty } = await open(file, signal);
    try {
      const { promise: over, resolve: finish, reject } = Promise.withResolvers<"stop">();
      over.catch(() => {}); // it may fail while something else is awaited
      void program.ended.then(({ said }) => reject(say.failed(said.slice(-400) || "it stopped")));
      const quiet = new Set<string>(); // notes to itself, which are not the answer
      const shown = new Map<string, number>();
      let wrote = false;
      const text = (id: string, piece: string) => {
        if (!piece || quiet.has(id)) return;
        if (!shown.has(id) && shown.size) out.text("\n\n");
        shown.set(id, (shown.get(id) ?? 0) + piece.length);
        wrote = true;
        out.text(piece);
      };
      rpc.onNote = (method, p) => {
        if (method === "item/started" || method === "item/completed") {
          const { type, id, phase, text: all } = p.item;
          if (!HARMLESS.has(type)) return reject(say.loose(`tried to act (${String(type).slice(0, 40)})`));
          if (type !== "agentMessage") return;
          if (phase === "commentary") quiet.add(id);
          else if (method === "item/completed" && !shown.has(id)) text(id, all ?? "");
        } else if (method === "item/agentMessage/delta") text(p.itemId, p.delta);
        else if (method === "thread/tokenUsage/updated") {
          const t = p.tokenUsage.total;
          const write = t.cacheWriteInputTokens ?? 0;
          out.used({ input: Math.max(0, t.inputTokens - t.cachedInputTokens - write), cacheRead: t.cachedInputTokens, cacheWrite: write, cacheWrite1h: 0, output: t.outputTokens, reasoning: t.reasoningOutputTokens });
        } else if (method === "model/rerouted") out.by(p.toModel);
        // It would start the answer again from the top, after what the app already has.
        else if (method === "error" && p.willRetry && wrote) reject(say.broke());
        else if (method === "turn/completed") {
          if (p.turn.status === "completed") finish("stop");
          else reject(whyNot(p.turn.error, q.model));
        }
      };

      const thread = await rpc.ask<Thread>("thread/start", {
        model: q.model,
        cwd: empty,
        ephemeral: true,
        approvalPolicy: "never",
        sandbox: "read-only",
        baseInstructions: q.system || PLAIN,
        developerInstructions: "",
        isolatedDynamicTools: true,
        environments: [],
        dynamicTools: [],
      });
      // A version that does not know these passes over them in silence, so what came of it is read back.
      if (thread.isolatedDynamicTools !== true || thread.instructionSources?.length) throw new Refusal(502, "not_locked_down", "This version of Codex cannot be kept from using tools, so agentmon does not use it. Update Codex.");
      if (thread.thread.ephemeral !== true) throw new Refusal(502, "not_locked_down", "This version of Codex would save the request as a session, so agentmon does not use it. Update Codex.");
      if (thread.model !== q.model) throw say.noModel(q.model);
      out.by(thread.model);

      const threadId = thread.thread.id;
      const before = q.turns.slice(0, -1);
      if (before.length) await rpc.ask("thread/inject_items", { threadId, items: before.map((t) => ({ type: "message", role: t.role, content: [{ type: t.role === "user" ? "input_text" : "output_text", text: t.text }] })) });
      await rpc.ask("turn/start", { threadId, input: [{ type: "text", text: q.turns.at(-1)!.text }], ...(q.effort && { effort: q.effort }) });
      return await over;
    } catch (e) {
      throw e instanceof RpcFailure ? say.failed(e.message) : e;
    } finally {
      await program.stop();
    }
  },
};
