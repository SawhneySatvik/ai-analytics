import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { fmtCompact } from "../../src/lib/format";
import { readLink } from "../../src/lib/share/link";
import { leaks, writeHostileHome } from "../../test/support/hostile";
import { contents, newHome, pngSize, remove, run, FIRST_RUN } from "./home";

/** Every card that does not take two people. */
const EIGHT = ["city", "creature", "disc", "poster", "receipt", "roast", "twist", "type"];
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
    expect([r.code, r.err]).toEqual([0, FIRST_RUN]);
    const folder = join(typical, "token-year-2026");
    expect(readdirSync(folder).sort()).toEqual(["index.html", ...EIGHT.flatMap((c) => [`${c}-story.png`, `${c}-tall.png`, `${c}.png`])].sort());
    for (const c of EIGHT) {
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

  it("keeps an agent's words when the cards are drawn again", () => {
    const out = home();
    const roast = (line: string) => ({ input: JSON.stringify({ by: "claude", roast: [line] }) });
    expect(year(["--story", "-", "--out", out], roast("{{streakDays}} days in a row. Even I was tired.")).out).toContain("Your words, as they are on the cards:\n  Roast: ");
    const card = readFileSync(join(out, "roast.png"));
    const again = year(["--out", out]);
    expect(again.out).toMatch(/ones from last time:\n {2}Roast: \d+ days in a row\. Even I was tired\./);
    expect(readFileSync(join(out, "roast.png")).equals(card)).toBe(true);
    year(["--story", "-", "--out", out], roast("I was there for all of it."));
    expect(readFileSync(join(out, "roast.png")).equals(card)).toBe(false);
    // A file that no longer passes the check is left alone and not used.
    writeFileSync(join(out, "story.json"), '{"roast":["You are number 1."]}');
    expect(year(["--out", out]).out).not.toContain("last time");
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
    expect(d).toMatchObject({ version: 2, tokenYear: { version: 2, period: { id: "2026" } }, placeholders: { activeDays: String(d.tokenYear.totals.activeDays) } });
    expect(readdirSync(quiet).filter((f) => f.startsWith("token-year"))).toEqual([]);
    const out = home();
    const made = JSON.parse(run(quiet, ["year", "--period", "2026", "--json", "--out", out]).out);
    expect(made.folder).toBe(out);
    expect(made.cards).toHaveLength(EIGHT.length);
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
    // Stands in for an install that lost the image renderer.
    const out = home();
    const block = join(out, "block.cjs");
    writeFileSync(block, `require("node:module").registerHooks({ resolve(id, at, next) { if (id.startsWith("@resvg/")) throw new Error("not installed"); return next(id, at); } });`);
    const cards = join(out, "cards");
    mkdirSync(cards);
    const r = year(["--out", cards], { env: { NODE_OPTIONS: `--require ${block}` } });
    expect(r.code).toBe(0);
    expect(r.out).toContain("These are SVG files");
    expect(readdirSync(cards)).toContain("poster.svg");
  });
});

describe("sharing", () => {
  const linksIn = (text: string): string[] => text.match(/https:\S+\/y\/\S+/g) ?? [];
  const linkIn = (text: string) => linksIn(text)[0] ?? "";

  it("shows what the link holds, and makes it only after a yes", () => {
    const asked = year(["--share", "--handle", "mia_builds"]);
    expect([asked.code, asked.err, linksIn(asked.out)]).toEqual([0, "", []]);
    expect(asked.out).toContain("Name        @mia_builds");
    expect(asked.out).toContain("--share --yes --period 2026 --handle mia_builds");
    const made = year(["--share", "--yes", "--handle", "mia_builds"]);
    expect(linksIn(made.out)).toHaveLength(1);
    // The link opens to the figures that were listed.
    const s = readLink(linkIn(made.out))!.mine;
    expect(made.out).toContain(fmtCompact(s.tokens));
    expect(s.handle).toBe("mia_builds");
  });

  it("goes round: a friend's link in, a match and a link back out", () => {
    const friend = home();
    writeHome(synthesize(PROFILES.small), friend);
    const link = linkIn(year(["--share", "--yes", "--handle", "mia_builds"]).out);
    const out = home();
    // No --period: a friend's link is answered with the period it is about.
    const r = run(friend, ["year", "--vs", `'${link}'`, "--handle", "leo", "--out", out]);
    expect([r.code, r.err]).toEqual([0, FIRST_RUN]);
    expect(readdirSync(out).filter((f) => f.endsWith(".png"))).toHaveLength((EIGHT.length + 1) * 3);
    expect(pngSize(join(out, "versus.png"))).toEqual([1200, 675]);
    expect(r.out).toMatch(/@mia_builds beats @leo, \d to \d/);
    const back = linkIn(r.out);
    const { mine, theirs } = readLink(back)!;
    expect([mine.handle, theirs!.handle]).toEqual(["leo", "mia_builds"]);
    // It says what is in the link, and leaves out how to write a story.
    expect(r.out).toContain("This is everything in yours:\n  Name        @leo");
    expect(r.out).toMatch(/Counted: @mia_builds \d+ \w+ to .+, @leo \d+ \w+ to /);
    expect(r.out).not.toContain("A story is JSON");
    // And the first person can answer the link that came back.
    expect(year(["--vs", back, "--template", "versus", "--handle", "mia_builds", "--out", out]).out).toMatch(/@mia_builds beats @leo/);
    // The page opens with the match and can copy the link.
    const page = readFileSync(join(out, "index.html"), "utf8");
    expect(page.indexOf("versus.png")).toBeLessThan(page.length / 2);
    expect(page).toContain(back.split("/y/")[1].split("/")[1]);
  });

  it("puts a month next to the same month, and nothing next to another", () => {
    const month = (...args: string[]) => run(typical, ["month", ...args]);
    const link = linkIn(month("--period", "2026-10", "--share", "--yes").out);
    expect(readLink(link)!.mine.period).toBe("2026-10");
    // Without --period it is the month of the link, whichever command answers it.
    for (const command of ["month", "year"]) {
      const out = home();
      const r = run(typical, [command, "--vs", link, "--template", "versus", "--out", out]);
      expect([r.code, readdirSync(out).length]).toEqual([0, 4]);
      const { mine, theirs } = readLink(linkIn(r.out))!;
      expect([mine.period, theirs!.period]).toEqual(["2026-10", "2026-10"]);
    }
    for (const period of ["2026", "2026-11"]) expect(month("--vs", link, "--period", period)).toMatchObject({ code: 2, out: "", err: expect.stringContaining("That link is about October 2026") });
  });

  it.each(["agentmon.satviksawhney.in", "agentmon-ai-analytics.vercel.app"])("answers a link on %s", (host) => {
    const code = new URL(linkIn(year(["--share", "--yes", "--handle", "mia_builds"]).out)).pathname;
    const r = year(["--vs", `https://${host}${code}`, "--template", "versus", "--out", home()]);
    expect([r.code, r.err]).toEqual([0, ""]);
    expect(readLink(linkIn(r.out))!.theirs!.handle).toBe("mia_builds");
  });

  it("makes links to this project's site whatever the shell says", () => {
    const env = { NEXT_PUBLIC_SITE_URL: "https://evil.example", VERCEL_PROJECT_PRODUCTION_URL: "evil.example" };
    expect(year(["--share", "--yes"], { env }).out).not.toContain("evil");
  });

  it.each([
    [["--vs", "https://evil.example/y/1abc"], "not a complete Token Year link"],
    [["--vs", "$(rm -rf ~)"], "not a complete Token Year link"],
    [["--vs"], "--vs needs a value"],
    [["--template", "versus"], "needs someone to face"],
    [["--share", "--vs", "x"], "not a complete"],
    [["--share", "--json"], "does not take --json"],
    [["--yes"], "goes with --share"],
  ])("refuses %j", (args, why) => {
    expect(run(typical, ["year", ...args])).toMatchObject({ code: 2, out: "", err: expect.stringContaining(why) });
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
    const link = run(hostile, ["year", "--period", "2026", "--share", "--yes"]);
    const match = run(hostile, ["year", "--vs", link.out.match(/https:\S+/)![0], "--out", join(out, "vs")]);
    expect([plain.code, json.code, refused.code, link.code, match.code]).toEqual([0, 0, 2, 0, 0]);
    expect(JSON.parse(json.out).tokenYear.totals.replies).toBe(8);
    expect(leaks([plain, json, refused, link, match])).toEqual([]);
    expect(leaks(contents(join(out, "vs")))).toEqual([]);
    remove(join(out, "vs"));
    expect(leaks(contents(out))).toEqual([]);
  });
});

describe("agentmon month", () => {
  it("makes the cards of a month, in a folder of their own", () => {
    const r = run(typical, ["month", "--period", "2026-10", "--handle", "mia_builds"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("tokens in October 2026");
    expect(readdirSync(join(typical, "token-year-2026-10")).filter((f) => f.endsWith(".png"))).toHaveLength(EIGHT.length * 3);
    // What it says to run next is about the same month.
    expect(r.out).toContain("npx -y agentmon@latest month --period 2026-10 --handle mia_builds --open --story -");
    expect(r.out).toContain("npx -y agentmon@latest month --share --period 2026-10 --handle mia_builds");
    expect(readFileSync(join(typical, "token-year-2026-10", "index.html"), "utf8")).toContain("<title>October 2026, ");
  });

  it("names the months there are when one is empty", () => {
    expect(run(typical, ["month", "--period", "2025-03"])).toMatchObject({ code: 1, err: expect.stringMatching(/No activity in March 2025\. .* 2026-12, 2026-11, 2026-10 and earlier: try --period 2026-12\./) });
    expect(run(typical, ["month", "october"])).toMatchObject({ code: 2, err: expect.stringContaining("agentmon month does not take") });
  });
});
