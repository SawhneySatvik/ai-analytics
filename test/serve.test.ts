// What `agentmon serve` passed on, as a source: its tokens count once, and it says nothing
// about how its owner works.

import { describe, expect, it } from "vitest";

import { decodeYear, encodeYear } from "@/lib/cards/code";
import { toShared } from "@/lib/cards/shared";
import { withTools } from "@/lib/cards/parts";
import { finalizeSnapshot, onlySource } from "@/lib/snapshot";
import { mergeFiles } from "@/lib/sources/merge";
import { parseServed, type Served } from "@/lib/sources/serve";
import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import { look } from "@/lib/view";
import { claudeFile, claudeUsage, codexFile, codexUsage, event, lines, prompt, reply } from "./support/logs";

const AT = new Date("2026-11-18T12:00:00").getTime();
const YEAR = parsePeriod("2026", new Date("2026-12-31T12:00:00").getTime())!;
const USAGE = { input: 10, cacheRead: 20, cacheWrite: 30, cacheWrite1h: 10, output: 5, reasoning: 2 };
let n = 0;
const line = (o: Partial<Served> = {}): string => JSON.stringify({ id: `chatcmpl-${++n}`, at: AT, agent: "codex", model: "gpt-5.5", usage: USAGE, ...o });
const served = (...rows: string[]) => parseServed("2026-11-18-1", rows.join("\n"));
const snapshot = (...groups: Parameters<typeof mergeFiles>[0][]) => finalizeSnapshot(groups.map((g) => mergeFiles(g)));

const person = () => claudeFile("-work-shop/s1.jsonl", lines(prompt("do it", { timestamp: new Date(AT).toISOString() }), ...[1, 2, 3].map((i) => reply(`m${i}`, claudeUsage({ in: 100 }), { line: { timestamp: new Date(AT + i * 1000).toISOString() } }))));

describe("the file of a run", () => {
  it("holds what each answer used, by its model", () => {
    const f = served(line(), line({ agent: "claude", model: "claude-opus-5-6" }));
    expect(f.messages.map((m) => [m.source, m.model, m.rawModel])).toEqual([["serve", "gpt-5.5", "codex/gpt-5.5"], ["serve", "opus-5-6", "claude/claude-opus-5-6"]]);
    expect(f.messages[0].usage).toMatchObject({ input: 10, output: 5, cacheRead: 20, cacheCreate: 30, cacheCreate1h: 10, cacheCreate5m: 20, reasoning: 2 });
  });
  it("counts a request once, however often its line is there", () => {
    const same = line({ id: "x" });
    expect(snapshot([served(same, same)]).messages).toHaveLength(1);
  });
  it("passes over what has no count and what is not a line of ours", () => {
    const f = served(line({ usage: null }), "{", "null", '{"id":1}', line({ at: Number.NaN }), "", line());
    expect(f.messages).toHaveLength(1);
    expect(f.malformedLines).toBe(4);
  });
  it("is one session of no project of theirs, without a prompt", () => {
    const [s] = look(snapshot([served(line(), line())]), {}, null).sessions();
    expect(s).toMatchObject({ sessionId: "serve-2026-11-18-1", source: "serve", title: "Requests from your apps", projectName: "agentmon serve", userPromptCount: 0, messageCount: 2 });
  });
  it("prices them as the agents' own, and takes OpenCode's figure where there is one", () => {
    const cost = (o: Partial<Served>) => snapshot([served(line(o))]).messages[0];
    expect(cost({}).cost).toBeGreaterThan(0);
    expect(cost({ agent: "opencode", model: "someone/unheard-of", usd: 0.25 })).toMatchObject({ cost: 0.25, priced: true });
    expect(cost({ agent: "opencode", model: "opencode/thing-free", usd: 0 })).toMatchObject({ cost: 0, priced: true });
    expect(cost({ agent: "opencode", model: "someone/unheard-of", usd: 0 })).toMatchObject({ priced: false });
    expect(cost({ agent: "codex", model: "unheard-of", usd: 9 })).toMatchObject({ cost: 0, priced: false });
  });
});

describe("next to a person's own work", () => {
  const both = () => snapshot([person()], [served(...Array.from({ length: 500 }, () => line()))]);
  it("adds to the total, as a tool of its own", () => {
    const y = buildTokenYear(both(), YEAR);
    expect(y.totals.tokens).toBe(300 + 500 * 65);
    expect(y.tools.map((t) => [t.label, t.tokens])).toEqual([["agentmon serve", 500 * 65], ["Claude Code", 300]]);
    expect(onlySource(both(), "serve").messages).toHaveLength(500);
  });
  it("does not change what kind of agent person they are", () => {
    const alone = buildTokenYear(snapshot([person()]), YEAR);
    const y = buildTokenYear(both(), YEAR);
    expect(alone.type!.axes[0]).toMatchObject({ id: "leash", value: 3 }); // three replies to one prompt
    expect(y.type!.axes[0]).toEqual(alone.type!.axes[0]);
    expect(alone.longestRun).toMatchObject({ replies: 3 });
    expect(y.longestRun).toEqual(alone.longestRun);
    expect(y.days.every((d) => d.tools <= 1)).toBe(true); // not "two agents on one day"
  });
  it("is not called a coding agent on a card, unless there is nothing else", () => {
    const shared = toShared(buildTokenYear(both(), YEAR))!;
    expect(shared.tools).toEqual(["claude"]);
    const only = toShared(buildTokenYear(snapshot([served(line())]), YEAR))!;
    expect(withTools(only.tools)).toBe("with agentmon serve");
    expect(decodeYear(encodeYear(only)!)!.tools).toEqual(["serve"]);
  });
  it("leaves two agents two agents", () => {
    const used = codexUsage(50, 0, 0);
    const codex = codexFile("rollout-2026-11-18T12-00-00-a.jsonl", event("session_meta", { id: "a", cwd: "/work/shop" }), event("turn_context", { model: "gpt-5.5" }), event("token_usage_record", { response_id: "r1", usage: used }));
    const y = buildTokenYear(snapshot([person()], [codex], [served(line())]), YEAR);
    expect(y.days.find((d) => d.tokens)!.tools).toBe(2);
    expect(toShared(y)!.tools.slice().sort()).toEqual(["claude", "codex"]);
  });
});
