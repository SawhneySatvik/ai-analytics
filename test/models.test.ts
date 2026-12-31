import { describe, expect, it } from "vitest";

import { compareModelKeys, identifyModel } from "@/lib/models";

describe("model names come from a rule, not a list", () => {
  it.each([
    ["claude-opus-5-6", "opus-5-6", "Opus 5.6"],
    ["claude-opus-5-6[1m]", "opus-5-6", "Opus 5.6"],
    ["claude-haiku-4-5-20251001", "haiku-4-5", "Haiku 4.5"],
    ["claude-3-5-sonnet-20241022", "sonnet-3-5", "Sonnet 3.5"],
    ["us.anthropic.claude-sonnet-5-v1:0", "sonnet-5", "Sonnet 5"],
    ["anthropic/claude-fable-5-2", "fable-5-2", "Fable 5.2"],
    // Released after this was written; a table would have called it unknown.
    ["claude-opus-7-3", "opus-7-3", "Opus 7.3"],
    ["claude-saga-6", "saga-6", "Saga 6"],
    ["gpt-6.3-astra", "gpt-6.3-astra", "GPT-6.3 Astra"],
    ["gpt-9-nova", "gpt-9-nova", "GPT-9 Nova"],
  ])("%s", (raw, key, label) => {
    expect(identifyModel(raw)).toMatchObject({ key, label });
  });

  it("keeps placeholder replies and missing names apart from real models", () => {
    expect(identifyModel("<synthetic>").key).toBe("synthetic");
    expect(identifyModel(undefined).key).toBe("unknown");
    expect(identifyModel("").key).toBe("unknown");
  });

  it("sorts newer models of a family first", () => {
    const keys = ["opus-4-8", "opus-5-6", "opus-5", "haiku-5-5"];
    expect(keys.sort(compareModelKeys)).toEqual(["opus-5-6", "opus-5", "opus-4-8", "haiku-5-5"]);
  });
});
