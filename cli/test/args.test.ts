import { describe, expect, it } from "vitest";

import { closest, oneOf, parse, parseSince, type Options } from "../src/args";

const OPTIONS: Options = {
  from: { value: "<when>", help: "" },
  source: { value: "<tool>", help: "" },
  json: { help: "" },
  help: { short: "h", help: "" },
};

describe("options", () => {
  it("reads values, switches and short names", () => {
    const a = parse(["--from", "7d", "--source=codex", "-h", "year"], OPTIONS);
    expect(a.values).toMatchObject({ from: "7d", source: "codex" });
    expect([a.has("help"), a.has("json"), a.positionals]).toEqual([true, false, ["year"]]);
  });
  it.each([
    [["--form", "7d"], "Unknown option --form. Did you mean --from?"],
    [["--jsn"], "Unknown option --jsn. Did you mean --json?"],
    [["--period"], "Unknown option --period."],
    [["-x"], "Unknown option -x."],
    [["--from"], "--from needs a value: --from <when>"],
    [["--source", "--json"], "--source needs a value: --source <tool>"],
    [["--from="], "--from needs a value: --from <when>"],
    [["--json=yes"], "--json does not take a value."],
    [["--constructor"], "Unknown option --constructor."],
  ])("%j is an error", (argv, message) => expect(() => parse(argv, OPTIONS)).toThrow(message));
});

describe("values", () => {
  it("names the choices when a word is wrong", () => {
    expect(oneOf("source", "Codex", ["all", "claude", "codex"])).toBe("codex");
    expect(() => oneOf("source", "claud", ["all", "claude", "codex"])).toThrow('--source cannot be "claud". Did you mean claude? Choose all, claude or codex.');
  });
  it("reads ages and dates", () => {
    const now = Date.UTC(2026, 11, 31);
    expect(parseSince("all")).toBeUndefined();
    expect(parseSince("45d", now)).toBe(now - 45 * 86_400_000);
    expect(parseSince("36H", now)).toBe(now - 36 * 3_600_000);
    expect(new Date(parseSince("2026-11-18")!).toString()).toContain("Nov 18 2026 00:00:00");
    for (const bad of ["7days", "0d", "yesterday", "2026-13-40", "d"]) expect(() => parseSince(bad)).toThrow("--from cannot be");
  });
  it("only suggests near misses", () => {
    expect(closest("yaer", ["year", "mcp"])).toBe("year");
    expect(closest("banana", ["year", "mcp"])).toBeNull();
  });
});
