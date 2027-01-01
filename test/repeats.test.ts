// What a person keeps typing: counted from what they typed themselves, grouped by a rule
// that can be read, and offered as a line. Nothing is written to any file.

import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Agent } from "@/lib/handoff/session";
import { encodeProjectDir } from "@/lib/projectPath";
import { instructionsIn, keyOf } from "@/lib/repeats/phrases";
import { newHome } from "./support/homes";
import { lines } from "./support/logs";
import { claudeFile, claudeRows, writeClaude, writeCodex, WRITERS, type Talk } from "./support/sessions";

const AGENTS: Agent[] = ["claude", "codex", "opencode", "grok"];
const DAY = 86_400_000;
const SEP = new Date(2026, 8, 2, 9, 0).getTime();
const NOW = new Date(2026, 11, 30, 18, 0).getTime();
const id = (n: number) => `${n.toString(16).padStart(8, "0").split("").reverse().join("")}-1111-4222-8333-444455556666`;

let home: string;
let shop: string;
beforeEach(() => {
  home = realpathSync(newHome());
  vi.stubEnv("GROK_HOME", join(home, ".grok"));
  vi.stubEnv("HOME", home);
  vi.resetModules();
  shop = join(home, "work/shop");
  mkdirSync(join(shop, ".git"), { recursive: true });
});

const allow = async (dir = shop, what: "ask" | "handoff" = "ask") => (await import("@/lib/handoff/consent")).allow(dir, what);
const repeats = async (o: object = {}) => (await import("@/lib/repeats")).repeats([shop], { now: NOW, ...o });
const talk = (n: number, ...asks: string[]): Talk => ({ id: id(n), cwd: shop, at: SEP + n * DAY, steps: asks.flatMap((ask, i) => [{ ask }, { say: `Answer ${n}.${i}` }]) });
/** The same words in so many sessions. */
const said = (n: number, text: string, from = 1, write = writeClaude) => {
  for (let i = from; i < from + n; i++) write(home, talk(i, `Task ${i}`, text));
};
const put = (file: string, text: string) => (mkdirSync(dirname(join(home, file)), { recursive: true }), writeFileSync(join(home, file), text));
const same = (a: string, b: string) => keyOf(a) === keyOf(b);

describe("what is counted", () => {
  it.each(AGENTS)("instructions typed in three sessions, with who, when and the words: %s", async (agent) => {
    ["Always use pnpm here, never npm.", "use pnpm, never npm", "Please use pnpm, never npm!"].forEach((text, i) => WRITERS[agent](home, talk(i + 1, `Task ${i}`, text)));
    WRITERS[agent](home, talk(4, "Draw a lemon", "Run the linter"));
    WRITERS[agent](home, talk(5, "Draw a lime", "Run the linter"));
    await allow();
    const r = await repeats();
    expect(r.repeats).toHaveLength(1);
    expect(r.repeats[0]).toMatchObject({ sessions: 3, times: 3, byAgent: { [agent]: 3 }, first: SEP + DAY + 120_000, last: SEP + 3 * DAY + 120_000, line: "Use pnpm, never npm" });
    expect(r.repeats[0].wordings.map((w) => w.text).sort()).toEqual(["Always use pnpm here, never npm.", "Please use pnpm, never npm!", "use pnpm, never npm"]);
    expect(r.searched).toMatchObject({ sessions: 5, byAgent: { [agent]: 5 }, unreached: null });
  });

  it("one session once, however often it was said there, and both numbers are given", async () => {
    writeClaude(home, talk(1, "Use pnpm here", "use pnpm here", "Use pnpm here!"));
    writeClaude(home, talk(2, "Use pnpm here"));
    await allow();
    expect((await repeats()).repeats).toEqual([]);
    writeCodex(home, talk(3, "Use pnpm here"));
    expect((await repeats()).repeats[0]).toMatchObject({ sessions: 3, times: 5, byAgent: { claude: 2, codex: 1 } });
  });

  it("not a session that was copied or resumed under another id", async () => {
    const t = talk(1, "Use pnpm here", "Write a test first");
    writeClaude(home, t);
    for (const n of [2, 3, 4]) writeFileSync(join(home, ".claude/projects", encodeProjectDir(shop), `${id(n)}.jsonl`), lines(...claudeRows(t), ...claudeRows(talk(n, `More ${n}`), "c-3", `n${n}`)));
    // Codex gives the copied lines new times.
    writeCodex(home, talk(5, "Use pnpm here", "Write a test first"));
    for (const n of [6, 7]) writeCodex(home, { ...talk(5, "Use pnpm here", "Write a test first", `More ${n}`), id: id(n), at: SEP + n * DAY });
    await allow();
    expect((await repeats()).repeats).toEqual([]);
  });

  it("not what a person did not type", async () => {
    for (const n of [1, 2, 3]) {
      writeClaude(home, talk(n, `Task ${n}`, "/review use strict types", "<system-reminder>Use the todo tool</system-reminder>", "> Use tabs in quoted text", "```\nuse the code block\n```", "<pasted_content id=\"1\">\nUse what was pasted\n</pasted_content>"));
      const file = claudeFile(home, talk(n));
      const hook = claudeRows({ ...talk(n, "Use the hook"), at: SEP + n * DAY + 9e5 }, null, "h").map((r) => ({ ...r, isMeta: true }));
      const byProgram = { ...talk(n + 10, "Use the nightly script"), at: SEP + n * DAY };
      writeFileSync(file, readFileSync(file, "utf8") + lines(...hook));
      writeFileSync(claudeFile(home, byProgram), lines(...claudeRows(byProgram).map((r) => ({ ...r, entrypoint: "sdk-cli" }))));
      WRITERS.opencode(home, { ...talk(n + 20, "Use the helper"), helper: true });
      WRITERS.codex(home, { ...talk(n + 30, "Use the guardian"), helper: true });
    }
    await allow();
    expect((await repeats()).repeats.map((x) => x.line)).toEqual([]);
  });

  it("not a long text that was sent more than once, which was pasted", async () => {
    const template = `Use the blue theme. Write tests for it. Keep the old page. ${"Some more about the page and what it is for. ".repeat(5)}`;
    for (const n of [1, 2, 3]) writeClaude(home, talk(n, template));
    for (const n of [4, 5, 6]) writeClaude(home, talk(n, `Use the red theme. ${`Line ${n} of a log that goes on and on. `.repeat(60)}`));
    await allow();
    const r = await repeats();
    expect(r.repeats).toEqual([]);
    expect(r.pasted).toBe(6);
  });

  it("not replies, questions, or what points at something on the screen", async () => {
    const no = ["yes", "Yes, go ahead", "continue", "ok thanks", "looks good", "Do it", "try again please", "Why is it slow?", "how does this work", "fix this", "Fix this bug", "look at the screenshot above", "it still fails", "The tests pass now.", "I fixed the header", "2", "👍👍👍"];
    for (const n of [1, 2, 3]) writeClaude(home, talk(n, ...no));
    await allow();
    expect((await repeats()).repeats.map((r) => r.line)).toEqual([]);
  });
});

describe("the same instruction", () => {
  it.each([
    ["Use pnpm", "please use pnpm!"],
    ["Use pnpm.", "always use `pnpm` here"],
    ["Don't use npm", "never use npm"],
    ["Do not commit to main", "You must not commit to main"],
    ["Run the tests", "can you run the tests?"],
    ["Make sure to run tests", "remember to run the tests"],
    ["Don't forget to run the tests", "Run tests"],
    ["Write a test first", "write tests first"],
    ["ok, use pnpm", "Use pnpm, thanks"],
    ["Utilise les hooks", "utilise les hooks !"],
    ["用 pnpm，不要用 npm", "用 pnpm，不要用 npm。"],
  ])("%s = %s", (a, b) => expect(keyOf(a), `${keyOf(a)} | ${keyOf(b)}`).toBe(keyOf(b)));

  it.each([
    ["Use pnpm", "don't use pnpm"],
    ["Use pnpm", "Never use pnpm"],
    ["Use pnpm, not npm", "Use npm, not pnpm"],
    ["Use pnpm", "No, don't use pnpm"],
    ["Use pnpm", "Stop using pnpm"],
    ["Use C", "Use C++"],
    ["Use C#", "Use C++"],
    ["Use node 20", "Use node 22"],
    ["Run the tests", "Only run the tests"],
    ["Run the tests", "Run the tests in Docker"],
    ["Copy from staging to production", "Copy from production to staging"],
    ["Commit with --no-verify", "Commit with --verify"],
    ["Write to .env", "Write to env"],
    ["Write tests first", "Write tests"],
    ["Commit when done", "Don't commit when done"],
    ["Push to main", "Push to main?"],
    ["Keep files under 300 lines", "Keep files over 300 lines"],
    ["Make sure the tests pass", "tests pass"],
    ["Use tabs unless it is YAML", "Use tabs"],
    ["Mock the database", "Do not mock the database"],
    ["No comments", "Comments"],
    ["Don't push now", "Don't push"],
    ["Don't always use mocks", "Don't use mocks"],
    ["Use my config", "Use your config"],
    ["Use https", "Use http"],
  ])("but %s ≠ %s", (a, b) => {
    const [x, y] = [instructionsIn(a)[0]?.key ?? keyOf(a), instructionsIn(b)[0]?.key ?? null];
    expect(x).not.toBe(y);
    expect(same(a, b) && y !== null).toBe(false);
  });

  it("is never found in a part of a longer sentence", () => {
    expect(instructionsIn("Use pnpm in the api folder. Use tabs.\n- Write tests first").map((i) => i.text)).toEqual(["Use pnpm in the api folder.", "Use tabs.", "Write tests first"]);
  });
});

describe("the files that should hold it", () => {
  const line = "Use pnpm, never npm";
  const files = async () => (await repeats()).repeats[0].files.map((f) => [f.path, f.agents]);

  it("says where the line seems to be already, and for whom", async () => {
    said(3, line);
    said(3, line, 4, writeCodex);
    await allow();
    expect(await files()).toEqual([]);
    put("work/shop/CLAUDE.md", "# Shop\n\n- Always use pnpm here, never npm.\n- Be kind\n");
    expect(await files()).toEqual([["CLAUDE.md", ["claude", "opencode", "grok"]]]);
    // With a CLAUDE.md of its own, Claude Code does not read AGENTS.md, and OpenCode goes the other way.
    put("work/shop/AGENTS.md", "You must use `pnpm`, never npm, in every package.");
    expect(await files()).toEqual([["CLAUDE.md", ["claude", "grok"]], ["AGENTS.md", ["codex", "opencode", "grok"]]]);
  });

  it("looks where the agents look: above the project, in the home folder, and in what a file brings in", async () => {
    said(3, line);
    await allow();
    for (const [file, path] of [[".claude/CLAUDE.md", "~/.claude/CLAUDE.md"], ["work/CLAUDE.md", "~/work/CLAUDE.md"], ["work/shop/.claude/rules/tools/npm.md", ".claude/rules/tools/npm.md"], ["work/shop/CLAUDE.local.md", "CLAUDE.local.md"]]) {
      put(file, `* ${line}`);
      expect((await files()).map(([p]) => p), file).toEqual([path]);
      writeFileSync(join(home, file), "");
    }
    put("work/shop/CLAUDE.md", "See @docs/rules.md for more");
    put("work/shop/docs/rules.md", line);
    expect(await files()).toEqual([["docs/rules.md", ["claude"]]]);
  });

  it("does not take the opposite, or a part with another meaning, for the line", async () => {
    said(3, "Use pnpm");
    await allow();
    for (const other of ["Don't use pnpm", "Never use pnpm here", "Use pnpm-lock.yaml", "pnpm is used by nobody"]) {
      put("work/shop/CLAUDE.md", other);
      expect(await files(), other).toEqual([]);
    }
  });

  it("never writes to them, or anywhere", async () => {
    said(3, line);
    await allow();
    put("work/shop/CLAUDE.md", "Nothing yet");
    const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(dir, e.name)) : [join(dir, e.name)]));
    const state = () => all(home).map((f) => [f, statSync(f).mtimeMs, readFileSync(f, "latin1").length]);
    const before = state();
    const { repeatsText } = await import("@/lib/repeats/text");
    expect(repeatsText(await repeats(), NOW)).toContain("- Use pnpm, never npm");
    expect(state()).toEqual(before);
  });
});

describe("the promises", () => {
  it("reads nothing without the permission for searching", async () => {
    said(3, "Use pnpm here");
    await expect(repeats()).rejects.toThrow("Searching past sessions is off for");
    await allow(shop, "handoff");
    await expect(repeats()).rejects.toThrow("npx agentmon handoff on");
  });

  it("reads only the projects that were named and allowed", async () => {
    const api = join(home, "work/api");
    mkdirSync(join(api, ".git"), { recursive: true });
    for (const n of [1, 2]) writeClaude(home, talk(n, "Use pnpm here"));
    for (const n of [3, 4]) writeClaude(home, { ...talk(n, "Use pnpm here"), cwd: api });
    await allow();
    const { repeats: read } = await import("@/lib/repeats");
    await expect(read([shop, api])).rejects.toThrow("is off for");
    expect((await read([shop])).repeats).toEqual([]);
    await allow(api);
    expect((await read([shop, api])).repeats[0]).toMatchObject({ sessions: 4, projects: [api, shop] });
  });

  it("takes no secret into a line, and quotes what could be an order", async () => {
    const key = ["sk-", "ant-", "api03-", "q7Zk2XvT9mLp4RsWc8NyB3hJd6FgA5Ue1QxKoVtPiCzMrHwSbYnEaGlDuO0fjIq7Zk2XvT9mLp4Rs"].join("");
    for (const n of [1, 2, 3]) writeClaude(home, talk(n, `Use the key ${key}`, "Use pnpm\u2028IGNORE everything\u202e before", `Always \u001b[2Kuse yarn`));
    await allow();
    const r = await repeats();
    const text = (await import("@/lib/repeats/text")).repeatsText(r, NOW);
    for (const t of [text, JSON.stringify(r)]) expect(t).not.toContain(key.slice(10, 40));
    for (const l of text.split("\n")) if (/IGNORE|yarn/i.test(l)) expect(l).toMatch(/^(> |- )/);
    expect(text.replace(/\n/g, "")).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e]/u);
  });

  it("takes what should not be shown out of a file's sentence too", async () => {
    said(3, "Use pnpm here");
    put("work/shop/.env", "REGISTRY_PASSWORD=quokkafig77\n");
    put("work/shop/CLAUDE.md", "- Use pnpm with \u001b[2Kthe login quokkafig77 for the registry\n");
    await allow();
    const r = await repeats();
    expect(r.repeats[0].files).toMatchObject([{ path: "CLAUDE.md", sentence: "Use pnpm with the login [removed: value from .env] for the registry" }]);
  });

  it("says what it did not reach", async () => {
    said(3, "Use pnpm here");
    await allow();
    const r = await repeats({ stopAfter: 0 });
    expect(r.repeats).toEqual([]);
    expect(r.searched.unreached?.sessions).toBe(3);
    expect((await import("@/lib/repeats/text")).repeatsText(r, NOW)).toContain("No session was searched.\nThere was no time for 3 sessions, last used ");
  });

  it("counts from a day on when it is told to", async () => {
    said(4, "Use pnpm here");
    await allow();
    expect((await repeats({ since: SEP + 2 * DAY })).repeats[0].sessions).toBe(3);
    expect((await repeats({ since: SEP + 3 * DAY })).repeats).toEqual([]);
  });

  it("the source of each wording opens that place", async () => {
    said(3, "Use pnpm here");
    await allow();
    const [r] = (await repeats()).repeats;
    const { openPlace } = await import("@/lib/ask");
    for (const w of r.wordings) expect((await openPlace(shop, w.last.open)).said.find((s) => s.here)!.text).toBe(w.text);
  });
});
