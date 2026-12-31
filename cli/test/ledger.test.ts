import { execFile } from "node:child_process";
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { FIRST_RUN, newHome, remove, run } from "./home";

let home: string;
beforeEach(() => {
  home = newHome();
  writeHome(synthesize(PROFILES.small), home);
});
afterEach(() => remove(home));

const totals = (text: string) => (JSON.parse(text) as { summary: unknown }).summary;
const logs = () => rmSync(join(home, ".claude/projects"), { recursive: true });
const year = () => {
  const { tokenYear } = JSON.parse(run(home, ["year", "--json"]).out);
  return tokenYear;
};

describe("agentmon ledger", () => {
  it("keeps the whole Token Year after the logs are deleted", () => {
    const before = year();
    logs();
    expect(year()).toEqual(before);
    expect(run(home, ["ledger"]).out).toMatch(/logs on record in ~\/\.agentmon\/ledger\.db, \d+ KB\.\n\d+ of them have been deleted from disk and still count/);
  });

  it("says once that it has started", () => {
    expect(run(home, []).err).toEqual(FIRST_RUN);
    expect(run(home, []).err).toBe("");
  });

  it("leaves the home folder alone while it is off", () => {
    const off = { AGENTMON_LEDGER: "off" };
    expect(run(home, [], { env: off }).err).toBe("");
    expect(run(home, ["ledger"], { env: off }).out).toMatch(/off, by AGENTMON_LEDGER/);
    expect(existsSync(join(home, ".agentmon"))).toBe(false);
    expect(run(home, ["ledger", "off"]).out).toMatch(/off/);
    run(home, ["--json"]);
    expect(readdirSync(join(home, ".agentmon"))).toEqual(["settings.json"]);
  });

  it("does not delete the only record of something without being told to", () => {
    run(home, ["--json"]);
    logs();
    run(home, ["--json"]);
    const asked = run(home, ["ledger", "delete"]);
    expect([asked.code, asked.out]).toEqual([1, expect.stringMatching(/logs on record are gone from disk, and will no longer count.*cannot be undone.*--yes/)]);
    expect(existsSync(join(home, ".agentmon/ledger.db"))).toBe(true);
    expect(run(home, ["ledger", "delete", "--yes"]).code).toBe(0);
    expect(readdirSync(join(home, ".agentmon"))).toEqual([]);
  });

  it("gives every copy the same answer when several run at once", async () => {
    const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, TZ: "America/Los_Angeles" };
    const one = () => promisify(execFile)(process.execPath, [join(import.meta.dirname, "../dist/index.js"), "--json"], { env, maxBuffer: 1 << 26 });
    const all = await Promise.all(Array.from({ length: 6 }, one));
    const expected = totals(run(home, ["--json"], { env: { AGENTMON_LEDGER: "off" } }).out);
    for (const r of all) expect(totals(r.stdout)).toEqual(expected);
    logs();
    expect(totals(run(home, ["--json"]).out)).toEqual(expected);
  });

  it("refuses what it does not know", () => {
    expect(run(home, ["ledger", "offf"])).toMatchObject({ code: 2, err: expect.stringContaining("Did you mean off?") });
    expect(run(home, ["ledger", "off", "--yes"]).code).toBe(2);
  });
});

describe("agentmon doctor", () => {
  it("finds nothing wrong with a healthy history", () => {
    const r = run(home, ["doctor"]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Every log was read and every model has a price/);
    expect(r.out).toMatch(/Ledger\s+On\. ~\/\.agentmon\/ledger\.db remembers \d+ logs/);
    expect(r.out).toMatch(/run it at least every 4 weeks/);
  });

  it("names each gap, keeps Claude Code's own count apart, and fails on what can be fixed", () => {
    const before = JSON.parse(run(home, ["doctor", "--json"]).out);
    writeFileSync(join(home, ".claude/stats-cache.json"), JSON.stringify({ dailyModelTokens: [{ date: "2026-07-03", tokensByModel: { "claude-opus-4-8": 5e9 } }] }));
    writeFileSync(join(home, ".claude/settings.json"), JSON.stringify({ cleanupPeriodDays: 7 }));
    writeFileSync(join(home, ".claude/history.jsonl"), `${JSON.stringify({ display: "lost", timestamp: Date.UTC(2026, 6, 4), project: "/x", sessionId: "gone" })}\n`);
    writeHome(new Map([[".codex/sessions/2026/12/01/rollout-2026-12-01T00-00-00-x.jsonl.zst", "damaged"]]), home);
    const r = run(home, ["doctor"]);
    expect(r.code).toBe(1);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/1 file from Codex, 7 bytes/);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/1 prompt had their session log deleted before agentmon read it: 1 in Jul 2026/);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/5\.00B tokens on 1 day since 3 Jul 2026 \(reported by Claude Code, unverified\)/);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/after 7 days, as you set it.*at least every 7 days/);
    expect(JSON.parse(run(home, ["doctor", "--json"]).out).tokens).toBe(before.tokens);
  });
});
