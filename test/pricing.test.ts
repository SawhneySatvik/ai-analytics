import { describe, expect, it } from "vitest";

import { callCost, priceOf, uncachedCost } from "@/lib/pricing";
import { emptyUsage } from "@/lib/usage";
import type { TokenUsage } from "@/lib/types";

const M = 1_000_000;
const tokens = (u: Partial<TokenUsage>): TokenUsage => ({ ...emptyUsage(), ...u });

describe("rates match the vendors' published pages", () => {
  // platform.claude.com/docs/en/about-claude/pricing, read 2026-12-31:
  // input, 5-minute write, 1-hour write, cache read, output.
  it.each([
    ["fable-5-2", 8, 10, 16, 0.2, 40],
    ["fable-5-1", 10, 12.5, 20, 0.25, 50],
    ["fable-5", 10, 12.5, 20, 1, 50],
    ["opus-5-6", 4, 5, 8, 0.2, 20],
    ["opus-5-5", 4, 5, 8, 0.2, 20],
    ["opus-5", 5, 6.25, 10, 0.5, 25],
    ["opus-4-8", 5, 6.25, 10, 0.5, 25],
    ["opus-4-5", 5, 6.25, 10, 0.5, 25],
    ["opus-4-1", 15, 18.75, 30, 1.5, 75],
    ["sonnet-5-6", 2, 2.5, 4, 0.1, 10],
    ["sonnet-5-5", 2, 2.5, 4, 0.1, 10],
    ["sonnet-5", 2, 2.5, 4, 0.2, 10],
    ["sonnet-4-6", 3, 3.75, 6, 0.3, 15],
    ["haiku-5-5", 0.1, 0.125, 0.2, 0.01, 0.5],
    ["haiku-4-5", 1, 1.25, 2, 0.1, 5],
  ])("%s", (key, input, w5, w1, read, output) => {
    expect(priceOf(key)).toMatchObject({ input, output, cacheRead: read, cacheWrite5m: w5, cacheWrite1h: w1 });
  });
});

describe("what a call costs", () => {
  it("prices each kind of token at its own rate", () => {
    const u = tokens({ input: M, output: M, cacheCreate: 2 * M, cacheCreate5m: M, cacheCreate1h: M, cacheRead: M });
    expect(callCost(u, { model: "opus-5-6", speed: null })).toBeCloseTo(4 + 20 + 5 + 8 + 0.2, 10);
  });

  it("moves the whole call to the higher tier past the threshold", () => {
    const at = (n: number) => callCost(tokens({ cacheRead: n }), { model: "haiku-5-5" });
    expect(at(100_000)).toBeCloseTo((100_000 * 0.01) / M, 12);
    expect(at(100_001)).toBeCloseTo((100_001 * 0.05) / M, 12);
  });

  it("judges the tier by the largest single prompt, not the sum of several", () => {
    const u = tokens({ input: 120_000 });
    expect(callCost(u, { model: "haiku-5-5", promptTokens: 60_000 })).toBeCloseTo((120_000 * 0.1) / M, 12);
  });

  it("applies long-context prices to OpenAI models", () => {
    const u = tokens({ input: 300_000, output: 1_000 });
    expect(callCost(u, { model: "gpt-6.2-sol" })).toBeCloseTo((300_000 * 4 + 1_000 * 15) / M, 12);
  });

  it("charges fast mode, US-only inference and web searches", () => {
    const u = tokens({ output: M });
    expect(callCost(u, { model: "opus-5-6", speed: "fast" })).toBeCloseTo(40, 10);
    expect(callCost(u, { model: "opus-5-6", geo: "us" })).toBeCloseTo(22, 10);
    expect(callCost(u, { model: "opus-4-5", geo: "us" })).toBeCloseTo(25, 10); // before 4.6: no premium
    expect(callCost(tokens({ webSearch: 100 }), { model: "opus-5-6" })).toBeCloseTo(1, 10);
  });

  it("says it does not know instead of saying zero", () => {
    expect(callCost(tokens({ input: M }), { model: "opus-99" })).toBeNull();
    expect(callCost(tokens({ input: M }), { model: "toString" })).toBeNull();
  });

  it("compares against sending every prompt token at full price", () => {
    const u = tokens({ input: 100, cacheRead: M, cacheCreate: 100, cacheCreate1h: 100, output: 50 });
    expect(uncachedCost(u, { model: "opus-5-6" })).toBeCloseTo(((M + 200) * 4 + 50 * 20) / M, 10);
  });
});
