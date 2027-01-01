// agentmon repeats, as the built command, and the same through the local API.

import { mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { writeClaude, writeCodex, type Talk } from "../../test/support/sessions";
import { newHome, remove, run } from "./home";

const NOON = Date.UTC(2026, 9, 14, 18, 0, 0);
const YES = "2026-12-30T00:00:00.000Z";
let home: string;
let shop: string;
let api: string;
beforeEach(() => {
  home = realpathSync(newHome());
  [shop, api] = ["shop", "api"].map((d) => join(home, "work", d));
  for (const d of [shop, api]) mkdirSync(join(d, ".git"), { recursive: true });
});
afterEach(() => remove(home));

function allow(...dirs: string[]) {
  mkdirSync(join(home, ".agentmon"), { recursive: true });
  writeFileSync(join(home, ".agentmon/handoff.json"), JSON.stringify({ version: 2, projects: Object.fromEntries(dirs.map((d) => [d, { handoff: YES, ask: YES }])) }));
}
const here = (...args: string[]) => run(home, ["repeats", ...args], { cwd: shop });
const talk = (n: number, text: string, cwd = shop): Talk => ({ id: `${n}f3a21c4-1111-4222-8333-44445555666${n}`, cwd, at: NOON + n * 864e5, steps: [{ ask: `Task ${n}` }, { say: `Done ${n}` }, { ask: text }, { say: `Right ${n}` }] });
const pnpm = () => {
  writeClaude(home, talk(1, "Always use pnpm here."));
  writeClaude(home, talk(2, "use pnpm"));
  writeCodex(home, talk(3, "Use pnpm please"));
};

describe("the command", () => {
  it("lists what was typed in three sessions, with the words, where they are and a line to copy", () => {
    pnpm();
    writeClaude(home, talk(4, "Draw a lemon"));
    allow(shop);
    const r = here();
    expect(r).toMatchObject({ code: 0, err: "" });
    expect(r.out).toMatch(/^1 instruction typed in 3 or more sessions of shop\n\n1\. In 3 sessions, 3 times, 15 Oct.* to 17 Oct.*: 2 of Claude Code, 1 of Codex\.\n/);
    for (const words of ["Always use pnpm here.", "use pnpm", "Use pnpm please"]) expect(r.out).toContain(`\n> ${words}\n`);
    expect(r.out).toContain("A line to copy into CLAUDE.md and AGENTS.md:\n- Use pnpm\n");
    expect(r.out).toContain("wrote to no file");
    const place = /\[(?:claude|codex) [^\]]+\]/.exec(r.out)![0];
    expect(run(home, ["ask", "--open", place], { cwd: shop }).code).toBe(0);
  });

  it("prints JSON with the same in it, and keeps nothing", () => {
    pnpm();
    allow(shop);
    writeFileSync(join(shop, "CLAUDE.md"), "- Use pnpm\n");
    const r = JSON.parse(here("--json").out);
    expect(r).toMatchObject({ version: 1, projects: [shop], repeats: [{ line: "Use pnpm", sessions: 3, times: 3, byAgent: { claude: 2, codex: 1 }, files: [{ path: "CLAUDE.md", sentence: "Use pnpm" }] }] });
    expect(here().out).toContain("CLAUDE.md has this line already:\n> Use pnpm\nThat does not reach Codex here. A line to copy into AGENTS.md:\n- Use pnpm");
    for (const f of readdirSync(join(home, ".agentmon"), { recursive: true, withFileTypes: true })) if (f.isFile()) expect(readFileSync(join(f.parentPath, f.name), "latin1"), f.name).not.toMatch(/pnpm/i);
    expect(readdirSync(shop).sort()).toEqual([".git", "CLAUDE.md"]);
    expect(readFileSync(join(shop, "CLAUDE.md"), "utf8")).toBe("- Use pnpm\n");
  });

  it("takes only the allowed projects with --all, and says which a repeat is from", () => {
    writeClaude(home, talk(1, "Use pnpm"));
    writeClaude(home, talk(2, "Use pnpm"));
    writeClaude(home, talk(3, "Use pnpm", api));
    allow(shop);
    expect(here("--all")).toMatchObject({ code: 1, out: expect.stringContaining("No instruction was typed in 3 or more sessions of shop.") });
    allow(shop, api);
    expect(here("--all").out).toMatch(/^1 instruction typed in 3 or more sessions of 2 projects\n\n1\. In 3 sessions.*In api, shop\.\n/);
    expect(here().code).toBe(1);
  });

  it("is off without permission, and nothing else turns it on", () => {
    pnpm();
    for (const args of [[], ["--all"]]) {
      const r = here(...args);
      expect(r).toMatchObject({ code: 1, out: "" });
      expect(r.err).toContain("npx agentmon handoff on");
      expect(r.err).not.toMatch(/pnpm/i);
    }
    for (const sneaky of ["--yes", "--allow", "--write", "--force"]) expect(here(sneaky)).toMatchObject({ code: 2, out: "" });
  });

  it("says what to do when it cannot use what it was given", () => {
    allow(shop);
    expect(here("pnpm")).toMatchObject({ code: 2, err: expect.stringContaining('agentmon ask "pnpm"') });
    expect(here("--since", "someday")).toMatchObject({ code: 2, err: expect.stringContaining("--since cannot be") });
    expect(here("--help").out).toMatch(/^agentmon repeats: /);
    expect(here("--help").out).toContain("never writes");
  });
});
