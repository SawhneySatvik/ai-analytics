import { describe, expect, it } from "vitest";

import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import { compareText, spendIn, spendText, type Named } from "@/lib/tokenYear/spend";
import { hostileSnapshot, leaks } from "./support/hostile";
import { claudeFile, claudeUsage, lines, prompt, reply } from "./support/logs";
import { finalizeSnapshot } from "@/lib/snapshot";
import { mergeFiles } from "@/lib/sources/merge";

const NOW = Date.UTC(2026, 11, 31, 20);
const year = parsePeriod("2026", NOW)!;
const sum = (items: { cost: number }[]) => items.reduce((n, i) => n + i.cost, 0);

const usage = claudeUsage({ in: 1_000, out: 2_000, write: 30_000, write1h: 10_000, read: 400_000 }, { server_tool_use: { web_search_requests: 3 } });
const snap = finalizeSnapshot([
  mergeFiles([
    claudeFile("p/a.jsonl", lines(prompt("x"), reply("a1", usage), reply("a2", usage, { model: "claude-haiku-5-5" }))),
    claudeFile("q/b.jsonl", lines(prompt("y"), reply("b1", usage, { model: "somebody-else-1" }))),
  ]),
]);

describe("what drove the spend", () => {
  const s = spendIn(snap, year);

  it("adds up to the total whichever way it is split", () => {
    const total = buildTokenYear(snap, year).totals.listPrice;
    expect(total).toBeGreaterThan(0);
    expect(s.total).toBeCloseTo(total, 10);
    const whole = (n: Named) => [...n.rows, ...(n.rest ? [n.rest] : [])];
    for (const split of [s.models, s.tools, s.kinds, whole(s.who), whole(s.skills), whole(s.servers), whole(s.efforts), s.days, s.projects]) expect(sum(split)).toBeCloseTo(total, 10);
  });

  it("prices each kind of token at its own rate", () => {
    // Opus 5.6 output against its uncached input: 2,000 tokens at 5 times the rate, to 1,000.
    const opus = spendIn(finalizeSnapshot([mergeFiles([claudeFile("p/a.jsonl", lines(prompt("x"), reply("a1", usage)))])]), year);
    const cost = (label: string) => opus.kinds.find((k) => k.label === label)!.cost;
    expect(cost("Output") / cost("Uncached input")).toBeCloseTo(10, 6);
    expect(cost("Web searches")).toBeCloseTo(0.03, 6);
  });

  it("says how much has no price instead of counting it as free", () => {
    expect(s.unpricedTokens).toBe(443_000);
    expect(spendText(s, buildTokenYear(snap, year))).toContain("443K tokens went to models with no public price");
  });

  it("names projects, skills, servers and subagents only when asked, and an unknown effort never", () => {
    const hostile = hostileSnapshot();
    const h = spendIn(hostile, year);
    expect(leaks(spendText(h, buildTokenYear(hostile, year)))).toEqual([]);
    expect(leaks(spendText(h, buildTokenYear(hostile, year), true)).sort()).toEqual(["acme-merger", "zebra-agent", "zebra-server", "zebra-skill"]);
    expect(spendText(h, buildTokenYear(hostile, year))).toMatch(/By the effort asked for\n {2}Other: /);
  });
});

describe("a private model with a cost its own tool recorded", () => {
  it("is counted, and called Other models", () => {
    // OpenCode writes a cost for any model, so a price does not mean a public name.
    const hostile = hostileSnapshot();
    const paid = { ...hostile, messages: hostile.messages.map((m) => ({ ...m, cost: 1, priced: true })) };
    const s = spendIn(paid, year);
    expect(s.models.map((m) => m.label).sort()).toEqual(["Opus 5.6", "Other models"]);
    expect(sum(s.models)).toBeCloseTo(paid.messages.length, 10);
  });
});

describe("comparing two periods", () => {
  const of = (id: string) => buildTokenYear(snap, parsePeriod(id, NOW)!);
  it("notes periods of different length and periods with nothing in them", () => {
    const text = compareText(of("2026-10"), of("2026"));
    expect(text).toContain("The periods differ in length");
    expect(text).toContain("There is no activity in October 2026.");
    expect(compareText(of("2026-10"), of("2026-11"))).not.toContain("differ in length");
  });
  it("makes no percentage out of nothing", () => {
    expect(compareText(of("2026-10"), of("2026-11"))).toMatch(/^Tokens: 0 then 1\.33M$/m);
  });
});
