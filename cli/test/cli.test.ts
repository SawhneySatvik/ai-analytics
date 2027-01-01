// Runs the built command against an invented home folder.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";

let home: string;
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "agentmon-home-"));
  writeHome(synthesize(PROFILES.typical), home);
});
afterAll(() => rmSync(home, { recursive: true, force: true }));

function run(args: string[], env: Record<string, string> = {}, bundle = "dist/index.js") {
  const r = spawnSync(process.execPath, [bundle, ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
    env: { PATH: process.env.PATH, TZ: "America/Los_Angeles", HOME: home, USERPROFILE: home, ...env },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const json = (args: string[], env?: Record<string, string>) => JSON.parse(run(["--json", ...args], env).out);

describe("agentmon --json", () => {
  it("prints a versioned summary and nothing on stderr", () => {
    const r = run(["--json"]);
    expect([r.code, r.err]).toEqual([0, ""]);
    const d = JSON.parse(r.out);
    expect(d).toMatchObject({ version: 2, health: { unread: [], unpriced: [], malformedLines: 0 }, warnings: [], prices: { basis: "API list prices" } });
    expect(d.models.every((m: { cost: number; tokens: number }) => m.cost > 0 && m.tokens > 0)).toBe(true);
    expect(d.sources.map((s: { source: string }) => s.source)).toEqual(["claude", "codex"]);
  });

  it("adds up the same way split by tool", () => {
    const all = json([]).summary.totalTokens;
    const parts = ["claude", "codex"].map((s) => json([], { ANALYTICS_SOURCES: s }).summary.totalTokens);
    expect(parts[0] + parts[1]).toBe(all);
  });

  it("applies filters it is given", () => {
    const all = json([]).summary;
    const some = json(["--from", "2026-10-01", "--source", "codex", "--scope", "main"]).summary;
    expect(some.totalTokens).toBeGreaterThan(0);
    expect(some.totalTokens).toBeLessThan(all.totalTokens);
    expect(new Date(some.firstTs).getMonth()).toBeGreaterThanOrEqual(9);
  });
});

describe("the command line", () => {
  it("refuses what it does not understand", () => {
    expect(run(["--form", "7d", "--json"])).toMatchObject({ code: 2, out: "", err: expect.stringContaining("Did you mean --from?") });
    expect(run(["--from", "7days"]).code).toBe(2);
    expect(run(["yaer"]).code).toBe(2);
  });

  it("prints plain text when piped, without color codes", () => {
    const r = run([], { FORCE_COLOR: "3", NO_COLOR: "1" });
    expect(r).toMatchObject({ code: 0, err: "" });
    expect(r.out).toMatch(/Tokens +\d/);
    expect(r.out).not.toContain("\u001b[");
  });

  it("shows help and version", () => {
    expect(run(["--help"]).out).toContain("--from <when>");
    expect(run(["-v"]).out).toMatch(/^agentmon \d+\.\d+\.\d+/);
  });

  it("copes with a machine that has no history at all", () => {
    const empty = mkdtempSync(join(tmpdir(), "agentmon-empty-"));
    expect(json([], { HOME: empty, USERPROFILE: empty }).summary.totalTokens).toBe(0);
    rmSync(empty, { recursive: true, force: true });
  });
});
