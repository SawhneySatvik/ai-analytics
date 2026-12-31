import { describe, expect, it } from "vitest";

import { applyFilters, summarize } from "@/lib/aggregate";
import { daysOf, groupBy } from "@/lib/explore";
import { finalizeSnapshot } from "@/lib/snapshot";
import { emptyDiagnostics, type LoaderResult } from "@/lib/sources/types";
import { filtersOf, parseAddress } from "@/web/address";
import { claude, claudeUsage, codexFile, codexUsage, event, reply, snapshotOf } from "./support/logs";

/** What the dashboard counts at this address. */
const query = (q: string) => filtersOf(parseAddress("/spend", `#${q}`), () => undefined, Date.now()).filters;

describe("missing prices and unread files", () => {
  it("counts tokens of an unpriced model and says the dollars leave them out", () => {
    const snap = snapshotOf(claude(reply("m1", claudeUsage({ in: 1000 }), { model: "claude-opus-99" }), reply("m2", claudeUsage({ in: 1_000_000 }))));
    expect(summarize(snap.messages)).toMatchObject({ totalTokens: 1_001_000, cost: 4 });
    expect(snap.health.unpriced).toEqual([{ key: "opus-99", label: "Opus 99", calls: 1, tokens: 1000 }]);
    expect(snap.warnings).toEqual([expect.stringMatching(/No list price on file for Opus 99: 1,000 tokens/)]);
  });

  it("says nothing about replies that used no tokens", () => {
    expect(snapshotOf(claude(reply("m1", claudeUsage({}), { model: "<synthetic>" }))).warnings).toEqual([]);
  });

  it("reports files that could not be read", () => {
    const r: LoaderResult = { messages: [], prompts: [], sessionMeta: new Map(), history: [], diagnostics: emptyDiagnostics(), unread: [
      { source: "codex", file: "a", bytes: 5, reason: "damaged" },
      { source: "codex", file: "b", bytes: 6, reason: "damaged" },
    ] };
    const snap = finalizeSnapshot([r]);
    expect(snap.health.unread).toEqual([{ source: "codex", count: 2, bytes: 11, reason: "damaged" }]);
    expect(snap.warnings[0]).toBe("2 files from Codex could not be read (damaged). Totals leave them out.");
  });
});

it("handles a history too long to spread into one function call", () => {
  const base = snapshotOf(claude(reply("m1", claudeUsage({ in: 1 })))).messages[0];
  const { cost: _cost, priced: _priced, ...raw } = base;
  const messages = Array.from({ length: 200_000 }, (_, i) => ({ ...raw, messageId: `m${i}` }));
  const snap = finalizeSnapshot([{ messages, prompts: [], sessionMeta: new Map(), history: [], unread: [], diagnostics: emptyDiagnostics() }]);
  expect(summarize(snap.messages).messageCount).toBe(200_000);
});

it("gives a Codex worktree back to the one project with its name", () => {
  const u = codexUsage(10, 0, 1);
  const at = (cwd: string, id: string) =>
    codexFile(`rollout-${id}.jsonl`, event("session_meta", { id, session_id: id, cwd }), event("token_usage_record", { response_id: id, usage: u }));
  const paths = snapshotOf(at("/work/shop", "a"), at("/Users/x/.codex/worktrees/ab12/shop", "b"), at("/Users/x/.codex/worktrees/ab12/other", "c")).messages.map((m) => m.projectPath);
  expect(paths.sort()).toEqual(["/Users/x/.codex/worktrees/other", "/work/shop", "/work/shop"]);
});

describe("filters", () => {
  const snap = snapshotOf(
    claude(reply("m1", claudeUsage({ in: 1 })), reply("m2", claudeUsage({ in: 2 }), { model: "claude-opus-7" })),
    codexFile("rollout-x.jsonl", event("session_meta", { id: "x", session_id: "x", cwd: "/work/api" }), event("turn_context", { model: "gpt-6-sol" }), event("token_usage_record", { response_id: "r", usage: codexUsage(4, 0, 0) })),
  );
  const tokens = (q: string) => summarize(applyFilters(snap.messages, query(q))).totalTokens;

  it("filters by every model in the list, from any tool and however new", () => {
    expect(groupBy(snap.messages, "model").map((m) => m.key).sort()).toEqual(["gpt-6-sol", "opus-5-6", "opus-7"]);
    expect(tokens("model=gpt-6-sol")).toBe(4);
    expect(tokens("model=opus-7")).toBe(2);
  });

  it("shows nothing, not everything, for a model that is not there", () => {
    expect(tokens("model=nope")).toBe(0);
  });

  it("reads dates in local time, end day included", () => {
    const f = query("days=2026-11-18");
    expect(new Date(f.from!).toString()).toContain("Nov 18 2026 00:00:00");
    expect(f.to! - f.from!).toBe(86_400_000 - 1);
    // Clocks went back on 1 November 2026 in this time zone: that day has 25 hours.
    const long = query("days=2026-11-01..2026-11-01");
    expect(long.to! - long.from!).toBe(25 * 3_600_000 - 1);
  });

  it.each(["2026-02-30", "2026-13-01", "2026-02-01..2026-02-30", "2026-03-02..2026-03-01"])("ignores %s, which is not a day or not a period", (days) => {
    expect(query(`days=${days}`)).toMatchObject({ from: undefined, to: undefined });
  });

  it("applies project, agent and kind of work", () => {
    const count = (f: Parameters<typeof applyFilters>[1]) => summarize(applyFilters(snap.messages, f)).totalTokens;
    expect([count({ project: "/work/api" }), count({ source: "claude" }), count({ scope: "main" }), count({ scope: "subagent" })]).toEqual([4, 3, 7, 0]);
  });
});

it("puts each reply on its local day", () => {
  const late = reply("m1", claudeUsage({ in: 1 }), { line: { timestamp: "2026-11-19T07:30:00.000Z" } });
  expect([...daysOf(snapshotOf(claude(late)).messages).keys()]).toEqual(["2026-11-18"]);
});
