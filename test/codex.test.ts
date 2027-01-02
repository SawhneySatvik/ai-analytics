import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zstdCompressSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { uniqueRollouts } from "@/lib/sources/codex";
import { parseFile } from "@/lib/sources/parseFile";
import { codexFile, codexUsage, event, lines, snapshotOf, sum } from "./support/logs";

const NAME = "rollout-2026-11-18T10-00-00-11111111-1111-4111-a111-111111111111.jsonl";
const meta = (over: object = {}) => event("session_meta", { id: "root", session_id: "root", cwd: "/work/shop", source: "cli", ...over });
const turn = (model = "gpt-6.2-sol") => event("turn_context", { model, effort: "high" });
const record = (id: string, u: object, at = 0) => event("token_usage_record", { response_id: id, usage: u }, at);
const count = (total: object, last?: object, at = 0) =>
  event("event_msg", { type: "token_count", info: { total_token_usage: total, last_token_usage: last } }, at);

describe("current rollouts, which log every response", () => {
  it("splits cached tokens out of input and ignores the running total", () => {
    const u = codexUsage(1000, 800, 50);
    const snap = snapshotOf(codexFile(NAME, meta(), turn(), record("r1", u), count(u, u), record("r2", u), count(codexUsage(2000, 1600, 100), u)));
    expect(snap.messages).toHaveLength(2);
    expect(snap.messages[0].usage).toMatchObject({ input: 200, cacheRead: 800, output: 50 });
    expect(sum(snap.messages)).toBe(2100);
  });

  it("counts a response once however often it is logged", () => {
    const u = codexUsage(1000, 0, 50);
    const a = codexFile(NAME, meta(), turn(), record("r1", u), record("r1", u));
    const b = codexFile(NAME.replace(/1/g, "2"), meta({ id: "other" }), turn(), record("r1", u));
    expect(sum(snapshotOf(a, b).messages)).toBe(1050);
  });

  it("includes automatic reviews that have no record of their own", () => {
    const u = codexUsage(500, 100, 20);
    const review = (id: string) => event("event_msg", { type: "raw_response_completed", response_id: id, token_usage: u, guardian: { model: "codex-auto-review" } });
    const snap = snapshotOf(codexFile(NAME, meta(), turn(), record("r1", u), review("r1"), review("r2")));
    expect(snap.messages.map((m) => m.model).sort()).toEqual(["codex-auto-review", "gpt-6.2-sol"]);
  });
});

describe("older rollouts, which log only running totals", () => {
  it("uses the change between totals", () => {
    const snap = snapshotOf(
      codexFile(NAME, meta(), turn("gpt-5.4"), count(codexUsage(100, 0, 10), codexUsage(100, 0, 10)), count(codexUsage(250, 100, 30), codexUsage(150, 100, 20)), count(codexUsage(250, 100, 30))),
    );
    expect(sum(snap.messages)).toBe(280);
  });

  it("does not repeat the parent's usage in a forked thread", () => {
    // The fork's first total already holds everything the parent had used.
    const fork = codexFile(NAME, meta(), turn("gpt-5.4"), count(codexUsage(900_100, 800_000, 5_010), codexUsage(100, 0, 10)));
    expect(sum(snapshotOf(fork).messages)).toBe(110);
  });
});

describe("threads", () => {
  it("files a subagent under the session the person started", () => {
    const f = codexFile(NAME, meta({ id: "child", session_id: "root", source: { subagent: { thread_spawn: { parent_thread_id: "mid", agent_role: "reviewer" } } } }), turn(), event("event_msg", { type: "user_message", message: "review this" }), record("r1", codexUsage(10, 0, 1)));
    const snap = snapshotOf(f);
    expect(snap.messages[0]).toMatchObject({ sessionId: "root", isSidechain: true, agentType: "reviewer" });
    expect(snap.prompts).toHaveLength(0);
  });

  it("counts real prompts only, in either format, and keeps nothing of what they say", () => {
    const old = codexFile(NAME, meta(), event("event_msg", { type: "user_message", message: "<environment_context>x</environment_context>" }), event("event_msg", { type: "user_message", message: "fix the  cart" }), turn(), record("r1", codexUsage(1, 0, 1)));
    expect(old.prompts).toHaveLength(1);
    expect(JSON.stringify(old)).not.toMatch(/fix the|cart/);
    const item = (id: string) => event("event_msg", { type: "item_completed", item: { type: "UserMessage", id, content: [{ type: "text", text: "fix the cart" }] } });
    expect(codexFile(NAME, meta(), item("i1"), item("i1")).prompts).toHaveLength(1);
  });

  it("gives usage logged before the model was named to that model", () => {
    const snap = snapshotOf(codexFile(NAME, meta(), record("r1", codexUsage(1000, 0, 0)), turn("gpt-6.2-sol"), record("r2", codexUsage(1000, 0, 0))));
    expect(new Set(snap.messages.map((m) => m.model))).toEqual(new Set(["gpt-6.2-sol"]));
    expect(snap.messages.every((m) => m.priced)).toBe(true);
  });

  it("collects the tool calls behind a response", () => {
    const call = (type: string, name?: string, extra: object = {}) => event("response_item", { type, name, call_id: `${type}${name}`, ...extra });
    const f = codexFile(NAME, meta(), turn(), call("function_call", "exec"), call("custom_tool_call", "search", { namespace: "docs" }), call("web_search_call"), record("r1", codexUsage(1, 0, 1)));
    expect(f.messages[0].toolCalls).toEqual(["exec", "docs.search", "web_search"]);
  });
});

describe("MCP servers", () => {
  it("are credited with the response that reads their answer", () => {
    const snap = snapshotOf(
      codexFile(
        "rollout-a.jsonl",
        event("session_meta", { id: "a", cwd: "/work/shop" }),
        event("turn_context", { model: "gpt-6-sol", effort: "low" }),
        event("response_item", { type: "function_call", namespace: "mcp__github", name: "search", call_id: "c1" }, 1),
        event("token_usage_record", { response_id: "r1", usage: codexUsage(100, 0, 1) }, 2),
        event("token_usage_record", { response_id: "r2", usage: codexUsage(100, 0, 1) }, 3),
        event("token_usage_record", { response_id: "r3", usage: codexUsage(100, 0, 1) }, 4),
      ),
    );
    expect(snap.messages.map((m) => [m.mcpServer, m.effort])).toEqual([[null, "low"], ["github", "low"], [null, "low"]]);
  });
});

describe("compressed sessions", () => {
  let dir: string;
  beforeAll(() => void (dir = mkdtempSync(join(tmpdir(), "agentmon-codex-"))));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  it("reads .jsonl.zst like .jsonl", async () => {
    const text = lines(meta(), turn(), record("r1", codexUsage(1000, 0, 50)));
    writeFileSync(join(dir, `${NAME}.zst`), zstdCompressSync(text));
    const { file: parsed } = await parseFile({ kind: "codex", path: join(dir, `${NAME}.zst`), name: `${NAME}.zst` });
    expect(sum(parsed.messages)).toBe(1050);
  });

  it("reports a damaged one instead of leaving it out in silence", async () => {
    const path = join(dir, `${NAME}.zst`);
    writeFileSync(path, "not zstd at all, whatever the name says");
    await expect(parseFile({ kind: "codex", path, name: NAME })).rejects.toThrow();
  });

  it("reads one copy of a session caught halfway through compression or archiving", () => {
    expect(uniqueRollouts([`/c/archived_sessions/${NAME}.zst`, `/c/sessions/2026/${NAME}`, `/c/sessions/2026/${NAME}.zst`, "/c/sessions/notes.jsonl"])).toEqual([`/c/sessions/2026/${NAME}`]);
  });
});

describe("an answer to a question", () => {
  const typed = (text: string) => event("response_item", { type: "message", role: "user", id: "a1", content: [{ type: "input_text", text }] }, 5);

  it("is kept apart from prompts, however it is logged", () => {
    const f = codexFile(
      NAME, meta(), turn(),
      event("event_msg", { type: "user_message", message: "fix the cart" }),
      event("response_item", { type: "function_call", name: "request_user_input", call_id: "c1", arguments: "{}" }, 1),
      event("response_item", { type: "function_call_output", call_id: "c1", output: "blue" }, 2),
      event("response_item", { type: "function_call", name: "exec", call_id: "c2", arguments: "{}" }, 3),
      event("response_item", { type: "function_call_output", call_id: "c2", output: "ok" }, 4),
      typed('<send_user_message_question_reply id="q">blue</send_user_message_question_reply>'),
      record("r1", codexUsage(1, 0, 1), 6),
    );
    expect(f.prompts.map((p) => !!p.answer)).toEqual([false, true, true]);
    expect(snapshotOf(f).sessionMeta.root.userPromptCount).toBe(1);
  });

  it("is not mistaken for context the tool adds", () => {
    expect(codexFile(NAME, meta(), typed("<environment_context>x</environment_context>")).prompts).toHaveLength(0);
  });
});
