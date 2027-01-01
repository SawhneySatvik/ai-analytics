import { execFile, execFileSync } from "node:child_process";
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { statsText } from "../../test/support/stats";
import { connect, FIRST_RUN, newHome, remove, run } from "./home";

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

  it("names each gap, says what Claude Code reports and why to doubt it, and fails on what can be fixed", () => {
    const before = JSON.parse(run(home, ["doctor", "--json"]).out);
    writeFileSync(join(home, ".claude/stats-cache.json"), statsText({ days: { "2026-08-10": { "claude-opus-4-8": 5e9 } }, undated: { "claude-opus-4-8": 2e9 }, since: "2026-06-20", upto: "2026-12-30" }));
    writeFileSync(join(home, ".claude/settings.json"), JSON.stringify({ cleanupPeriodDays: 7 }));
    writeFileSync(join(home, ".claude/history.jsonl"), `${JSON.stringify({ display: "lost", timestamp: Date.UTC(2026, 6, 4), project: "/x", sessionId: "gone" })}\n`);
    writeHome(new Map([[".codex/sessions/2026/12/01/rollout-2026-12-01T00-00-00-x.jsonl.zst", "damaged"]]), home);
    const r = run(home, ["doctor"]);
    expect(r.code).toBe(1);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/1 file from Codex, 7 bytes/);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/1 prompt had their session log deleted before agentmon read it: 1 in Jul 2026/);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/7\.00B tokens are Claude Code's own count, for days whose logs are gone: 5\.00B on 1 day and 2\.00B with no date\. agentmon cannot check them\. Claude Code's release notes say that its old totals were two to three times too high/);
    expect(r.out).toMatch(/^7\.11B tokens\. The logs hold 1,515 replies.*\nIncludes 7\.00B reported by Claude Code for days whose logs are gone\./);
    expect(r.out.replace(/\s+/g, " ")).toMatch(/after 7 days, as you set it.*at least every 7 days/);
    expect(JSON.parse(run(home, ["doctor", "--json"]).out).tokens).toBe(before.tokens + 7e9);
  });
});

describe("Claude Code's own count", () => {
  const days = { "2026-07-03": { "claude-opus-4-8": 5e9 }, "2026-08-10": { "claude-opus-5": 1e9 } };
  const stats = () => writeFileSync(join(home, ".claude/stats-cache.json"), statsText({ days, undated: { "claude-opus-4-8": 2e9 }, since: "2026-06-20", upto: "2026-12-30" }));

  it("makes one total, the same in every command and for an agent that asks", async () => {
    const before = JSON.parse(run(home, ["--json"]).out);
    expect(before.tokens).toEqual({ counted: before.summary.totalTokens, reported: 0, undated: 0, total: before.summary.totalTokens });
    stats();
    const [all, year] = [JSON.parse(run(home, ["--json"]).out), JSON.parse(run(home, ["year", "--period", "2026", "--json"]).out)];
    const tokens = { counted: before.tokens.counted, reported: 8e9, undated: 2e9, total: before.tokens.counted + 8e9 };
    expect(all.tokens).toEqual(tokens);
    expect(year.tokens).toEqual(tokens);
    // A script that read the old meaning of `tokens` can tell by the version.
    for (const command of [["--json"], ["year", "--period", "2026", "--json"], ["doctor", "--json"]]) expect(JSON.parse(run(home, command).out).version, command.join(" ")).toBe(2);
    expect(JSON.parse(run(home, ["doctor", "--json"]).out).tokens).toBe(tokens.total);
    // Its rows add up to it, and nothing but tokens has changed.
    for (const rows of [all.models, all.sources]) expect(rows.reduce((n: number, r: { tokens: number }) => n + r.tokens, 0)).toBe(tokens.total);
    expect({ ...all.summary, totalTokens: 0 }).toEqual({ ...before.summary, totalTokens: 0 });
    expect(all.topProjects).toEqual(before.topProjects);

    const line = "Includes 8.00B reported by Claude Code for days whose logs are gone.";
    const c = connect(home);
    const [asked, recap] = [await c.call("usage_summary", { period: "2026" }), await c.call("token_year", { period: "2026" })];
    await c.close();
    for (const text of [run(home, []).out, run(home, ["year", "--period", "2026", "--out", join(home, "cards")]).out, asked.text, recap.text]) {
      expect(text).toContain("8.11B");
      expect(text.replace(/\s+/g, " ")).toContain(line);
    }
  });

  it("is still there when the file and the logs are gone", () => {
    stats();
    const before = JSON.parse(run(home, ["--json"]).out).tokens;
    logs();
    rmSync(join(home, ".claude/stats-cache.json"));
    expect(JSON.parse(run(home, ["--json"]).out).tokens).toEqual(before);
    expect(run(home, ["ledger"]).out).toMatch(/also holds Claude Code's own count for 2 days, last read on/);
    expect(run(home, ["doctor"]).out.replace(/\s+/g, " ")).toMatch(/stats-cache\.json is gone\. The figures agentmon saved on .* count\./);
  });
});

describe("reading every day", () => {
  it("reads without a word, and says so when it cannot", () => {
    expect(run(home, ["ledger", "read"])).toMatchObject({ code: 0, out: "" });
    logs();
    expect(year().totals.tokens).toBeGreaterThan(1e6);
    expect(run(home, ["ledger", "read"], { env: { AGENTMON_LEDGER: "off" } }).out).toMatch(/The ledger is off/);
  });

  it("shows how to set it up, and sets nothing up", () => {
    const r = run(home, ["ledger", "daily"], { env: { CLAUDE_HOME: join(home, "it's 100%") } });
    expect(r.code).toBe(0);
    expect(r.out).toContain("It sets nothing up itself.");
    expect(existsSync(join(home, ".agentmon"))).toBe(false);
    if (process.platform === "win32") return;
    // What the line would put in the crontab, as the shell and then cron would read it.
    const line = r.out.split("\n").find((l) => l.includes("crontab -l") && l.includes("echo"))!;
    const table = execFileSync("sh", ["-c", line.trim().replace("crontab -l 2>/dev/null", "true").replace("| crontab -", "")], { encoding: "utf8" }).trim();
    expect(table).toMatch(/^0 12 \* \* \* CLAUDE_HOME=/);
    const command = table.replace("0 12 * * * ", "").replaceAll("\\%", "%").replace(/"[^"]*" "[^"]*" ledger read$/, "sh -c 'echo \"$CLAUDE_HOME\"'");
    expect(execFileSync("sh", ["-c", command], { encoding: "utf8" }).trim()).toBe(join(home, "it's 100%"));
  });
});
