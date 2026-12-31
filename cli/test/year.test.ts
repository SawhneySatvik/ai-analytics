import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { leaks, writeHostileHome } from "../../test/support/hostile";
import { contents, newHome, pngSize, remove, run } from "./home";

const FIVE = ["poster", "receipt", "roast", "twist", "type"];
const homes: string[] = [];
const home = () => (homes.push(newHome()), homes.at(-1)!);
let typical: string;
beforeAll(() => {
  typical = home();
  writeHome(synthesize(PROFILES.typical), typical);
});
afterAll(() => homes.forEach(remove));

const year = (args: string[], o?: Parameters<typeof run>[2]) => run(typical, ["year", "--period", "2026", ...args], o);

describe("agentmon year", () => {
  it("makes every card in every size, in the home folder and not where it was run", () => {
    const cwd = home();
    const r = year(["--handle", "mia_builds"], { cwd });
    expect([r.code, r.err]).toEqual([0, ""]);
    const folder = join(typical, "token-year-2026");
    expect(readdirSync(folder).sort()).toEqual(["index.html", ...FIVE.flatMap((c) => [`${c}-story.png`, `${c}-tall.png`, `${c}.png`])].sort());
    for (const c of FIVE) {
      expect(pngSize(join(folder, `${c}.png`)), c).toEqual([1200, 675]);
      expect(pngSize(join(folder, `${c}-tall.png`)), c).toEqual([1080, 1350]);
      expect(pngSize(join(folder, `${c}-story.png`)), c).toEqual([1080, 1920]);
    }
    expect(readdirSync(cwd)).toEqual([]);
    expect(r.out).toContain(join(folder, "poster.png"));
    expect(r.out).toContain("{{activeDays}}");
    expect(r.out).not.toContain("\u001b[");
  });

  it("puts an agent's words on the cards with our figures in them", () => {
    const out = home();
    const story = JSON.stringify({ by: "claude", roast: ["{{streakDays}} days in a row. Even I was tired."], summary: "A loud autumn." });
    const r = year(["--story", "-", "--out", out], { input: story });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/"\d+ days in a row\. Even I was tired\."/);
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain("A loud autumn.");
  });

  it("refuses a story with a figure in it, and draws nothing", () => {
    const out = join(home(), "cards");
    for (const [line, why] of [["You used 14 billion tokens.", "is a figure"], ["{{bank}} days.", "bank"]]) {
      const r = year(["--story", "-", "--out", out], { input: JSON.stringify({ roast: [line] }) });
      expect(r, line).toMatchObject({ code: 2, out: "", err: expect.stringContaining(why) });
    }
    expect(year(["--story", "-", "--out", out], { input: "{oops" }).code).toBe(2);
    expect(year(["--story", "nowhere.json", "--out", out]).code).toBe(2);
    expect(existsSync(out)).toBe(false);
  });

  it("makes one card when asked for one", () => {
    const out = home();
    expect(year(["--template", "receipt", "--out", out]).code).toBe(0);
    expect(readdirSync(out).filter((f) => f.endsWith(".png")).sort()).toEqual(["receipt-story.png", "receipt-tall.png", "receipt.png"]);
  });

  it("prints figures as JSON, and draws only if told where", () => {
    const quiet = home();
    writeHome(synthesize(PROFILES.small), quiet);
    const d = JSON.parse(run(quiet, ["year", "--period", "2026", "--json"]).out);
    expect(d).toMatchObject({ version: 1, tokenYear: { version: 1, period: { id: "2026" } }, placeholders: { activeDays: String(d.tokenYear.totals.activeDays) } });
    expect(readdirSync(quiet).filter((f) => f.startsWith("token-year"))).toEqual([]);
    const out = home();
    const made = JSON.parse(run(quiet, ["year", "--period", "2026", "--json", "--out", out]).out);
    expect(made.folder).toBe(out);
    expect(made.cards).toHaveLength(5);
  });

  it("explains itself when there is nothing to draw", () => {
    expect(run(home(), ["year", "--period", "2026"])).toMatchObject({ code: 1, out: "", err: expect.stringContaining("No Claude Code, Codex or OpenCode history") });
    expect(run(typical, ["year", "--period", "2019"])).toMatchObject({ code: 1, out: "", err: expect.stringContaining("try --period 2026") });
  });

  it.each([
    [["--period", "soon"], "--period cannot be"],
    [["--handle", "<b>"], "--handle cannot be"],
    [["--handle", "sixteen_letters_"], "--handle cannot be"],
    [["--template", "posters"], "Did you mean poster?"],
    [["--open", "--no-open"], "not both"],
    [["2025"], "--period 2025"],
  ])("refuses %j", (args, why) => {
    expect(run(typical, ["year", ...args])).toMatchObject({ code: 2, out: "", err: expect.stringContaining(why) });
  });

  it("still finishes when the home folder cannot be written to", () => {
    const locked = home();
    writeHome(synthesize(PROFILES.small), locked);
    chmodSync(locked, 0o500);
    const temp = home();
    const r = run(locked, ["year", "--period", "2026", "--template", "poster"], { env: { TMPDIR: temp, TEMP: temp }, cwd: temp });
    chmodSync(locked, 0o700);
    expect(r.code).toBe(0);
    expect(existsSync(join(temp, "token-year-2026", "poster.png"))).toBe(true);
  });

  it("says so when it can only make SVG files", () => {
    // Stands in for a machine the image renderer has no build for.
    const out = home();
    const block = join(out, "block.cjs");
    writeFileSync(block, `const m = require("node:module"); const real = m._load; m._load = (id, ...r) => { if (id.startsWith("@resvg/resvg-js")) throw new Error("no build"); return real(id, ...r); };`);
    const cards = join(out, "cards");
    mkdirSync(cards);
    const r = year(["--out", cards], { env: { NODE_OPTIONS: `--require ${block}` } });
    expect(r.code).toBe(0);
    expect(r.out).toContain("These are SVG files");
    expect(readdirSync(cards)).toContain("poster.svg");
  });
});

describe("a history full of private text", () => {
  it("leaves none of it in the output or the files", () => {
    const hostile = home();
    writeHostileHome(hostile);
    const out = home();
    const plain = run(hostile, ["year", "--period", "2026", "--out", out]);
    const json = run(hostile, ["year", "--period", "2026", "--json", "--out", out]);
    const refused = run(hostile, ["year", "--period", "2026", "--story", "-"], { input: JSON.stringify({ roast: ["The acme-merger saga."] }) });
    expect([plain.code, json.code, refused.code]).toEqual([0, 0, 2]);
    expect(JSON.parse(json.out).tokenYear.totals.replies).toBe(8);
    expect(leaks([plain, json, refused])).toEqual([]);
    expect(leaks(contents(out))).toEqual([]);
  });
});
