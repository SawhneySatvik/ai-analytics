import { constants } from "node:buffer";
import { describe, expect, it } from "vitest";

import { mergeFiles } from "@/lib/sources/merge";
import { ClaudeParser, classifyClaudePath } from "@/lib/sources/claudeParse";
import { parseStream } from "@/lib/sources/lines";
import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import { claude, claudeFile, claudeUsage, iso, lines, prompt, reply, snapshotOf, sum } from "./support/logs";

describe("a response is counted once", () => {
  it("takes the last of the lines that repeat one message", () => {
    const snap = snapshotOf(
      claude(
        reply("m1", claudeUsage({ in: 5, out: 1, read: 100 })),
        reply("m1", claudeUsage({ in: 5, out: 40, read: 100 }), { tools: [["t1", "Read"]] }),
        reply("m1", claudeUsage({ in: 5, out: 90, read: 100 }), { tools: [["t2", "Edit"]] }),
      ),
    );
    expect(snap.messages).toHaveLength(1);
    expect(sum(snap.messages)).toBe(195);
    expect(snap.messages[0].toolCalls).toEqual(["Read", "Edit"]);
  });

  it("counts history copied into a resumed session once, tools included", () => {
    const line = reply("m1", claudeUsage({ in: 10, out: 20 }), { tools: [["t1", "Bash"]] });
    const snap = snapshotOf(
      claudeFile("-work-shop/s1.jsonl", lines(line)),
      claudeFile("-work-shop/s2.jsonl", lines(line, reply("m2", claudeUsage({ in: 1, out: 1 }), { at: 1000 }))),
    );
    expect(sum(snap.messages)).toBe(32);
    expect(snap.messages.flatMap((m) => m.toolCalls)).toEqual(["Bash"]);
  });

  it("reads a copy whose totals were blanked, without adding it to the original", () => {
    const step = { type: "message", ...claudeUsage({ in: 2, out: 162, read: 900, write1h: 60 }) };
    const blank = reply("m1", { ...claudeUsage({}), iterations: [step] });
    const original = reply("m1", { ...claudeUsage({ in: 2, out: 162, read: 900, write1h: 60 }), iterations: [step] });
    expect(sum(snapshotOf(claude(blank)).messages)).toBe(1124);
    const both = snapshotOf(claudeFile("-work-shop/a.jsonl", lines(blank)), claudeFile("-work-shop/b.jsonl", lines(original)));
    expect(sum(both.messages)).toBe(1124);
  });
});

describe("iterations", () => {
  const steps = [
    { type: "message", ...claudeUsage({ in: 2, out: 100, read: 1000, write1h: 50 }) },
    { type: "advisor_message", model: "claude-fable-5-2", ...claudeUsage({ in: 3000, out: 400 }) },
    { type: "message", ...claudeUsage({ in: 2, out: 200, read: 1050, write: 30 }) },
  ];
  const usage = { ...claudeUsage({ in: 4, out: 300, read: 2050 }), cache_creation_input_tokens: 80, cache_creation: { ephemeral_1h_input_tokens: 50, ephemeral_5m_input_tokens: 0 }, iterations: steps };
  const snap = snapshotOf(claude(reply("m1", usage)));

  it("adds advisor calls and nothing else", () => {
    expect(sum(snap.messages)).toBe(4 + 300 + 80 + 2050 + 3400);
    expect(snap.messages.map((m) => m.model).sort()).toEqual(["fable-5-2", "opus-5-6"]);
  });

  it("does not count an advisor call as another reply", () => {
    expect(snap.distinctMessageCount).toBe(1);
  });

  it("takes cache lifetimes from every step", () => {
    const own = snap.messages.find((m) => !m.isAdvisor)!;
    expect(own.usage).toMatchObject({ cacheCreate: 80, cacheCreate1h: 50, cacheCreate5m: 30 });
    expect(own.promptTokens).toBe(1082);
  });

  it("prices cache writes whose lifetime was never logged", () => {
    const u = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000, cache_read_input_tokens: 0 };
    expect(snapshotOf(claude(reply("m1", u))).messages[0].cost).toBeCloseTo(5, 10);
  });
});

describe("prompts", () => {
  it("counts what a person typed and nothing written on their behalf", () => {
    const r = claude(
      prompt("add a search box"),
      prompt([{ type: "text", text: "and a filter" }], { origin: { kind: "human" } }),
      { type: "attachment", uuid: "q1", timestamp: iso(5), attachment: { type: "queued_command", prompt: "also dark mode", origin: { kind: "human" } } },
      // none of these were typed
      prompt("reminder", { isMeta: true }),
      prompt("summary of the conversation", { isCompactSummary: true }),
      prompt("done", { origin: { kind: "task-notification" } }),
      prompt("<local-command-stdout>ok</local-command-stdout>"),
      prompt("[Request interrupted by user]"),
      prompt([{ type: "tool_result", tool_use_id: "t1", content: "file" }]),
      reply("m1", claudeUsage({ out: 1 })),
    );
    expect(r.prompts).toHaveLength(3);
  });

  it("does not count a subagent's instructions as prompts", () => {
    const f = claudeFile("-work-shop/s1/subagents/agent-1.jsonl", lines(prompt("look around"), reply("m1", claudeUsage({ out: 1 }))), "Explore");
    expect(f.prompts).toHaveLength(0);
    expect(mergeFiles([f]).messages[0]).toMatchObject({ sessionId: "s1", isSidechain: true, agentType: "Explore" });
  });
});

describe("titles", () => {
  const body = [prompt("hi"), reply("m1", claudeUsage({ out: 1 }))];
  const title = (...rows: unknown[]) => snapshotOf(claude(...rows, ...body)).sessionMeta.s1.title;
  it("reads generated titles from the field Claude Code uses today", () => {
    expect(title({ type: "ai-title", aiTitle: "Search box", sessionId: "s1" })).toBe("Search box");
  });
  it("prefers a name the person chose, wherever it appears", () => {
    expect(
      title({ type: "custom-title", customTitle: "Launch work" }, { type: "ai-title", aiTitle: "Search box" }, { type: "summary", summary: "old" }),
    ).toBe("Launch work");
  });
});

describe("projects", () => {
  it("groups work by the project folder, not by the folder a command ran in", () => {
    const snap = snapshotOf(
      claudeFile("-work-my-shop/s1.jsonl", lines(reply("m1", claudeUsage({ out: 1 }), { line: { cwd: "/work/my-shop/api" } }), reply("m2", claudeUsage({ out: 1 }), { line: { cwd: "/work/my-shop" } }))),
      claudeFile("-work-my-shop/s1/subagents/agent-1.jsonl", lines(reply("m3", claudeUsage({ out: 1 }), { line: { cwd: "/work/my-shop/web" } }))),
    );
    expect(new Set(snap.messages.map((m) => m.projectPath))).toEqual(new Set(["/work/my-shop"]));
  });

  it("credits a worktree to its repository", () => {
    const f = claudeFile("-work-shop--claude-worktrees-fix/s1.jsonl", lines(reply("m1", claudeUsage({ out: 1 }), { line: { cwd: "/work/shop/.claude/worktrees/fix" } })));
    expect(snapshotOf(f).messages[0].projectPath).toBe("/work/shop");
  });
});

describe("files that are damaged, unfinished or huge", () => {
  it("skips damaged lines and says how many", () => {
    const snap = snapshotOf(claude(reply("m1", claudeUsage({ out: 7 })), '{"type":"assistant","message":', '{"type":"assistant",,}'));
    expect(sum(snap.messages)).toBe(7);
    expect(snap.health.malformedLines).toBe(2);
    expect(snap.warnings.join()).toContain("2 damaged log lines");
  });

  it("does not call the line still being written damaged", () => {
    const text = lines(reply("m1", claudeUsage({ out: 7 }))) + '{"type":"assistant","message":{"id":"m2","us';
    expect(snapshotOf(claudeFile("-work-shop/s1.jsonl", text)).health.malformedLines).toBe(0);
  });

  it("reads a transcript larger than the longest possible string", async () => {
    // V8 cannot hold more than about 512 MB of text, which is how the largest
    // sessions used to vanish. 600 MB here, sent in pieces cut mid-line.
    const filler = Buffer.from(lines({ type: "user", message: { content: [{ type: "tool_result", content: "x".repeat(200_000) }] } }).replace('{"type":"user"', '{"type":"user","a":1').repeat(20));
    const first = Buffer.from(lines(reply("m1", claudeUsage({ out: 3 }))));
    const last = Buffer.from(lines(reply("m2", claudeUsage({ out: 4 }), { at: 1 })));
    let sent = 0;
    async function* chunks() {
      yield first.subarray(0, 50);
      yield first.subarray(50);
      for (; sent < 600 * 1024 * 1024; sent += filler.length) yield filler;
      yield last;
    }
    const parsed = await parseStream(chunks(), new ClaudeParser({ file: "big", ...classifyClaudePath("-work-shop/big.jsonl"), agentType: null }));
    expect(sum(parsed.messages)).toBe(7);
    expect(sent).toBeGreaterThan(constants.MAX_STRING_LENGTH);
    expect(parsed.lines).toBeGreaterThan(3000);
  });
});

describe("an answer to a question", () => {
  const u = claudeUsage({ in: 1, out: 1 });
  const answered = (id: string, at: number) => prompt([{ type: "tool_result", tool_use_id: id, content: "The user answered" }], { timestamp: iso(at) });

  it("ends a run, and is not a prompt", () => {
    const snap = snapshotOf(
      claude(
        prompt("build the cart"),
        reply("m1", u, { at: 1000, tools: [["t1", "Read"]] }),
        answered("t1", 1500), // a file, not a person
        reply("m2", u, { at: 2000, tools: [["q1", "AskUserQuestion"]] }),
        answered("q1", 3000),
        reply("m3", u, { at: 4000 }),
      ),
    );
    expect(snap.prompts.map((p) => !!p.answer)).toEqual([false, true]);
    expect(snap.sessionMeta.s1.userPromptCount).toBe(1);
    const y = buildTokenYear(snap, parsePeriod("2026")!);
    expect(y.totals.prompts).toBe(1);
    expect(y.longestRun?.replies).toBe(2);
  });

  it("is counted once when the session is copied", () => {
    const rows = [reply("m1", u, { tools: [["q1", "AskUserQuestion"]] }), answered("q1", 10)];
    const snap = snapshotOf(claudeFile("-work-shop/a.jsonl", lines(...rows)), claudeFile("-work-shop/b.jsonl", lines(...rows)));
    expect(snap.prompts).toHaveLength(1);
  });
});

describe("what a reply was doing", () => {
  const u = claudeUsage({ in: 1, out: 1 });
  const servers = (...rows: unknown[]) => snapshotOf(claude(...rows)).messages.map((m) => m.mcpServer);

  it("credits an MCP server with the reply that reads its answer, not the one that asks", () => {
    expect(servers(reply("m1", u, { at: 1, tools: [["t1", "mcp__github__search"]] }), reply("m2", u, { at: 2 }), reply("m3", u, { at: 3 }))).toEqual([null, "github", null]);
  });

  it("does not believe a log that keeps naming a server long after the call", () => {
    // Claude Code before 2.1.222.
    const stuck = { attributionMcpServer: "github" };
    expect(servers(reply("m1", u, { at: 1, tools: [["t1", "mcp__github__search"]] }), reply("m2", u, { at: 2, line: stuck }), reply("m3", u, { at: 3, line: stuck }))).toEqual([null, "github", null]);
  });

  it("spells a server as the log does, and finds the call behind an error", () => {
    const rows = [
      reply("m1", u, { at: 1, tools: [["t1", "Read"], ["t2", "mcp__claude_ai_Gmail__list"]] }),
      reply("m2", claudeUsage({}), { at: 2, model: "<synthetic>" }),
      reply("m3", u, { at: 3, line: { attributionMcpServer: "claude.ai Gmail" } }),
    ];
    expect(servers(...rows)).toEqual([null, null, "claude.ai Gmail"]);
  });

  it("keeps the skill and the effort that the log names", () => {
    const [m] = snapshotOf(claude(reply("m1", u, { line: { attributionSkill: "code-review", effort: "xhigh" } }))).messages;
    expect(m).toMatchObject({ skill: "code-review", effort: "xhigh" });
  });
});
