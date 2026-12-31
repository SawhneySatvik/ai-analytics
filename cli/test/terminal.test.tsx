// The dashboard as a person sees it: every section, at every size, in every look.

import stringWidth from "string-width";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { summarize } from "@core/aggregate";
import { fmtCompact, fmtUSD } from "@core/format";
import { statsText } from "../../test/support/stats";
import { newHome, remove } from "./home";
import type { Shown } from "./support/screen";

const SIZES = [[60, 16], [80, 24], [100, 30], [120, 36], [150, 42]] as const;
const MODES = ["dark", "light", "none"] as const;
const SECTIONS = ["Year", "Spend", "Sessions", "Projects", "Habits"];

// A title from hell: longer than any window, in scripts of every width, with codes in it.
const NASTY = `\u001b[31mred\u001b[0m \u202egnp.exe ${"修复上传竞态条件 ".repeat(9)}👩‍👩‍👧‍👦 e\u0301\u0301 \u001b]0;title\u0007 ${"x".repeat(200)}`;
const NASTY_PROJECT = "проект-🧪-データ分析基盤リポジトリの長い名前";

const homes: string[] = [];
let open: Shown[] = [];
const files = (profile: keyof typeof PROFILES) => synthesize(PROFILES[profile]);

/** Point this process at a new home folder and load the dashboard afresh. */
async function at(write: Map<string, string> | null) {
  const home = newHome();
  homes.push(home);
  if (write) writeHome(write, home);
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  vi.stubEnv("AGENTMON_HOME", `${home}/.agentmon`);
  vi.resetModules();
  const { show } = await import("./support/screen");
  const { getSnapshot } = await import("@core/cache");
  return {
    home,
    getSnapshot,
    show: async (o: Parameters<typeof show>[0]) => {
      const s = await show(o);
      open.push(s);
      return s;
    },
  };
}

afterEach(() => {
  open.forEach((s) => s.close());
  open = [];
});
afterAll(() => {
  vi.unstubAllEnvs();
  homes.forEach(remove);
});

/** Nothing past the edge, nothing pushed off the top, and the way out on the last row. */
function expectWhole(s: Shown, cols: number, rows: number) {
  const seen = s.rows();
  expect(seen).toHaveLength(rows);
  for (const row of seen) expect(stringWidth(row)).toBeLessThanOrEqual(cols);
  expect(s.scrolled()).toBe(0);
  expect(seen[0]).toContain("Habits");
  expect(seen.at(-1)).toMatch(/quit|close|back/);
}

describe("every section fits every window", () => {
  let app: Awaited<ReturnType<typeof at>>;
  beforeAll(async () => {
    app = await at(files("typical"));
  });

  it.each(SIZES.flatMap(([c, r]) => MODES.map((m) => [c, r, m] as const)))("at %i by %i, %s", async (cols, rows, mode) => {
    const s = await app.show({ cols, rows, mode });
    await s.until("Plot twist");
    for (const [i, name] of SECTIONS.entries()) {
      await s.press(String(i + 1));
      expectWhole(s, cols, rows);
      expect(s.text()).not.toMatch(/undefined|NaN|Infinity|\[object/);
      if (["Spend", "Sessions", "Projects"].includes(name)) {
        await s.press("\r");
        expectWhole(s, cols, rows);
        await s.press("\u001b");
      }
    }
    for (const overlay of ["?", "!", ":"]) {
      await s.press(overlay);
      expectWhole(s, cols, rows);
      await s.press("\u001b");
    }
    // Bold, faint and inverse only: no color code of any kind.
    if (mode === "none") expect(s.raw()).not.toMatch(/\u001b\[(?:[\d;]*;)?(?:3[0-8]|4[0-8]|9\d|10\d)(?:;[\d;]*)?m/);
  });

  it("says so in a window that is too small, and carries on in one that is not", async () => {
    const s = await app.show({ cols: 100, rows: 30 });
    await s.until("Plot twist");
    await s.resize(59, 20);
    expect(s.text().replace(/\s+/g, " ")).toContain("agentmon needs a window of 60 by 16. This one is 59 by 20.");
    await s.resize(30, 5);
    expect(s.text()).toContain("agentmon needs a window");
    await s.resize(100, 30);
    await s.press("1");
    expectWhole(s, 100, 30);
  });

  it("keeps the chosen row in sight when the window shrinks", async () => {
    const s = await app.show({ cols: 150, rows: 42 });
    await s.until("Plot twist");
    await s.press("3", ...Array(6).fill("\u001b[6~"));
    const chosen = () => s.rows().find((r) => r.trimStart().startsWith("›"))?.replace(/\s+/g, " ").trim().slice(0, 18);
    const before = chosen();
    expect(before).toBeTruthy();
    await s.resize(60, 16);
    expectWhole(s, 60, 16);
    expect(chosen()).toBe(before);
  });

  it("shows the same totals as the plain summary", async () => {
    const total = summarize((await app.getSnapshot()).messages);
    const s = await app.show({ cols: 100, rows: 30 });
    await s.until("Plot twist");
    await s.press("2");
    expect(s.text()).toContain(`${fmtUSD(total.cost)} at API list prices, not your bill · ${fmtCompact(total.totalTokens)} tokens · ${total.activeDays} active days`);
  });

  it("draws no picture without the colors for it", async () => {
    const s = await app.show({ cols: 100, rows: 30, depth: 4 });
    await s.until("Each bar is a week");
    expect(s.text()).not.toContain("▀");
  });
});

describe("a total that Claude Code adds to", () => {
  const LINE = "reported by Claude Code for days whose logs are gone.";
  const days = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10), { "claude-opus-4-8": 1e8 + (i % 7) * 3e8 }]));
  const stats = statsText({ days, undated: { "claude-opus-4-8": 5e9 }, since: "2026-06-20", upto: "2026-12-30" });
  // The words alone, without the picture beside them.
  const flat = (s: Shown) => s.text().replace(/[▀┃│]/g, " ").replace(/\s+/g, " ");

  it.each(SIZES.flatMap(([c, r]) => [[c, r, "with logs"], [c, r, "without any"]] as const))("fits at %i by %i, %s", async (cols, rows, how) => {
    const app = await at(new Map([...(how === "with logs" ? files("small") : []), [".claude/stats-cache.json", stats]]));
    const s = await app.show({ cols, rows });
    await s.until("tokens");
    for (const key of ["1", "2", "\r", "\u001b", "3", "\r", "\u001b", "4", "\r", "\u001b", "5", "?", "\u001b", "!", "\u001b", "l", "\u001b", "1"]) {
      await s.press(key);
      expectWhole(s, cols, rows);
      expect(s.text()).not.toMatch(/undefined|NaN|Infinity|\[object/);
    }
  });

  it("is the same total in the dashboard as in the plain summary, and says what is in it", async () => {
    const app = await at(new Map([...files("small"), [".claude/stats-cache.json", stats]]));
    const counted = summarize((await app.getSnapshot()).messages);
    const reported = 5e9 + Object.values(days).reduce((n, d) => n + d["claude-opus-4-8"], 0);
    const s = await app.show({ cols: 150, rows: 42 });
    await s.until("Plot twist");
    expect(flat(s)).toContain(`${fmtCompact(counted.totalTokens + reported)} tokens`);
    expect(flat(s)).toContain(`Includes ${fmtCompact(reported)} ${LINE}`);
    await s.press("2", "m");
    expect(flat(s)).toContain(`${fmtCompact(counted.totalTokens + reported)} tokens`);
    expect(flat(s)).toContain(`Includes ${fmtCompact(reported)} ${LINE}`);
    // The money is what it was.
    expect(flat(s)).toContain(fmtUSD(counted.cost));
    await s.press("5");
    expect(flat(s)).toContain(`which hold ${fmtCompact(counted.totalTokens)} of the`);
  });

  it("says why there is nothing to see where only logs can tell", async () => {
    const app = await at(new Map([[".claude/stats-cache.json", stats]]));
    const s = await app.show({ cols: 100, rows: 30 });
    await s.until(LINE.slice(0, 20));
    // The Type and the Receipt need logs. The days alone can make a Poster and tell a twist.
    expect(s.rows()[1]).toMatch(/Poster/);
    expect(s.rows()[1]).not.toMatch(/Type|Receipt/);
    await s.press("3");
    expect(flat(s)).toMatch(/logs/);
    expect(flat(s)).not.toContain("No Claude Code, Codex or OpenCode history was found");
  });
});

describe("getting around", () => {
  let app: Awaited<ReturnType<typeof at>>;
  beforeAll(async () => {
    app = await at(files("small"));
  });
  const start = async (cols = 100, rows = 30) => {
    const s = await app.show({ cols, rows });
    await s.until("Plot twist");
    return s;
  };

  it("searches a list, and lets go of the search with Esc", async () => {
    const s = await start();
    await s.press("3", "/", "q", "u", "i", "t");
    expect(s.text()).toMatch(/\/ quit▏ +0 of \d+ sessions/);
    await s.press("\u0015", "dry run");
    expect(s.text()).toMatch(/\/ dry run▏ +\d+ of \d+ sessions/);
    expect(s.rows().filter((r) => r.includes("add a dry run flag")).length).toBeGreaterThan(1);
    expect(s.text()).not.toContain("tidy the settings form");
    await s.press("\r", "\u001b");
    expect(s.text()).toContain("sessions, most recent first");
  });

  it("filters by what is chosen, on every section, until told to stop", async () => {
    const s = await start();
    await s.press("2", "f");
    expect(s.rows()[1]).toMatch(/only Opus [\d.]+ ×/);
    await s.press("3");
    expect(s.rows()[1]).toMatch(/only Opus [\d.]+ ×/);
    await s.press("x");
    expect(s.rows()[1]).not.toContain("only");
  });

  it("changes the period and says when nothing is in it", async () => {
    const s = await start();
    await s.press("2", "d");
    expect(s.rows()[1]).toMatch(/d (Today|Last 7 days)/);
  });

  it("shows the cards of a month, and goes back to the year", async () => {
    const s = await start();
    expect(s.text()).toContain("d Token Year 2026");
    await s.press("d");
    expect(s.text()).toContain("d December 2026");
    expect(s.text()).toContain("in December 2026");
    await s.press("\u000b", "november", "\r");
    expect(s.text()).toContain("d November 2026");
    // The numbers on the other sections are not the cards' to change.
    await s.press("2");
    expect(s.text()).toContain("d All time");
    await s.press("\u000b", "token year 2026", "\r");
    expect(s.text()).toContain("d Token Year 2026");
  });

  it("finds a session by name and opens it, whatever the filters were", async () => {
    const s = await start();
    await s.press("2", "c", "c");
    expect(s.rows()[1]).toContain("Subagents");
    await s.press("\u000b", "dry run");
    expect(s.text()).toContain("add a dry run flag");
    await s.press("\r");
    expect(s.text()).toContain("All sessions");
    expect(s.text()).toContain("add a dry run flag");
    expect(s.rows()[1]).toContain("Main and subagents");
  });

  it("lists every match, newest first, and says how many there are", async () => {
    const s = await start();
    await s.press("\u000b", "dry run");
    const found = s.rows().filter((r) => r.includes("add a dry run flag")).map((r) => Date.parse(`${r.trim().split(/\s{2,}/).at(-1)} 2026`));
    expect(found.length).toBeGreaterThan(1);
    expect(found).toEqual([...found].sort((a, b) => b - a));
    expect(s.text()).toMatch(new RegExp(`dry run▏.* ${found.length} matches`));
  });

  it("goes from a project to its sessions", async () => {
    const s = await start();
    // Whatever was open or searched for there before is about something else.
    await s.press("3", "/", "dry", "\r", "\r", "4", "\r");
    expect(s.rows().at(-1)).toContain("enter its sessions");
    await s.press("\r");
    expect(s.rows()[1]).toMatch(/only recipe-box ×/);
    expect(s.text()).toMatch(/\d+ sessions, most recent first/);
  });

  it("names the colors of the chart, and shows the days on Year at every size", async () => {
    const wide = await start(120, 36);
    await wide.press("2", "j");
    const name = wide.rows().find((r) => r.trimStart().startsWith("›"))!.trim().split(/\s{2,}/)[0].slice(2);
    expect(wide.text()).toContain(`■ ${name}`);
    expect(wide.text()).toContain("■ the rest");
    const small = await start(60, 16);
    expect(small.rows()[0]).toMatch(/1 Year .*5 Habits/);
    expect(small.text()).toMatch(/[▁▂▃▄▅▆▇█]{3}/);
  });

  it("answers clicks on what is there", async () => {
    const s = await start();
    await s.clickOn("Spend");
    expect(s.text()).toContain("at API list prices");
    await s.clickOn("Agent ");
    expect(s.text()).toContain("1 agent");
    await s.clickOn("Tokens  ");
    expect(s.text()).toContain("▾ Tokens");
    expect(s.rows()[1]).toContain("m Tokens");
    await s.clickOn("Projects");
    await s.clickOn("recipe-box");
    expect(s.text()).toContain("All projects");
    await s.clickOn("All projects");
    expect(s.text()).not.toContain("All projects");
  });

  it("takes several keys that arrive at once one by one", async () => {
    const s = await start();
    await s.press("3jj");
    const all = s.rows();
    const at = all.findIndex((r) => r.trimStart().startsWith("›"));
    expect(at - all.findIndex((r) => r.includes("Last used"))).toBe(3);
  });

  it("keeps a pasted text in the search and out of the commands", async () => {
    const s = await start();
    await s.press("3", "/", "\u001b[200~q\nx dry\u001b[201~");
    expect(s.text()).toContain("/ q x dry▏");
    await s.press("\u001b", "\u001b[200~q\u001b[201~");
    expect(s.text()).toContain("sessions, most recent first");
  });

  it("shows what a link would hold before it is copied", async () => {
    const s = await start();
    await s.press("l");
    expect(s.text()).toContain("This is everything the link would hold:");
    expect(s.text()).toMatch(/Tokens +114M/);
    expect(s.text()).toContain("Not in it: prompts, code, project names");
  });

  it("puts what to know about the total on the Year screen", async () => {
    const s = await start(150, 42);
    expect(s.text()).toContain("Before you trust the total");
  });
});

describe("logs that are not nice", () => {
  it("shows titles and folders of any script and length without breaking a row", async () => {
    const nasty = new Map([...files("small")].map(([k, v]) => [k, v.replaceAll("tidy the settings form", JSON.stringify(NASTY).slice(1, -1)).replaceAll("recipe-box", NASTY_PROJECT)]));
    const app = await at(nasty);
    for (const [cols, rows] of SIZES) {
      const s = await app.show({ cols, rows });
      await s.until("Plot twist");
      for (const key of ["3", "\r", "\u001b", "4", "\r", "\u001b", "f", "2", "\r", "\u001b", "\u000b", "red"]) {
        await s.press(key);
        expectWhole(s, cols, rows);
        expect(s.text()).not.toContain("title");
        expect(s.raw()).not.toMatch(/\u202e|\u001b\]0;/);
      }
      expect(s.text()).toContain("red gnp.exe 修复");
    }
  });

  it("is of some use with no history at all", async () => {
    const app = await at(null);
    const s = await app.show({ cols: 80, rows: 24 });
    await s.until("No activity in");
    for (const key of ["2", "3", "4", "5"]) {
      await s.press(key);
      expectWhole(s, 80, 24);
      expect(s.text()).toContain("No Claude Code, Codex or OpenCode history was found");
    }
    await s.press("1", "e", "p", "l", "\r");
    expectWhole(s, 80, 24);
  });

  it("puts a dollar figure that leaves something out as the least it can be", async () => {
    const secret = new Map([...files("small")].map(([k, v]) => [k, v.replaceAll("claude-haiku-5-5", "claude-secret-9")]));
    const app = await at(secret);
    const s = await app.show({ cols: 100, rows: 30 });
    await s.until("Plot twist");
    expect(s.rows()[0]).toMatch(/! \d+ notes?/);
    await s.press("2");
    expect(s.text()).toMatch(/At least \$[\d.,]+ at API list prices/);
    expect(s.text()).toMatch(/! [\d.]+[MK] tokens have no known price, so no dollar figure includes them\./);
    expect(s.text()).toContain("no price");
  });
});
