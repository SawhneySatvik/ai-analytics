// agentmon handoff and the two MCP tools, as people and agents use them: the built
// command, real pipes and a real terminal. The agents here are stand-ins that only
// write down what they were started with. Needs python3, for its `pty` module.

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { idIn, WORK, WRITERS, type Talk } from "../../test/support/sessions";
import { connect, contents, newHome, remove, run } from "./home";

const NOON = Date.UTC(2026, 11, 30, 18, 0, 0);
type Name = "claude" | "codex" | "opencode";
const AGENTS: Name[] = ["claude", "codex", "opencode"];
const CALLED = { claude: "Claude Code", codex: "Codex", opencode: "OpenCode" };
const PAIRS = AGENTS.flatMap((from) => AGENTS.filter((to) => to !== from).map((to) => [from, to] as const));
/** What each agent calls itself when it connects. */
const CLIENT = { claude: "claude-code", codex: "codex-mcp-client", opencode: "opencode" };

let home: string;
let shop: string;
let bin: string;
beforeEach(() => {
  home = realpathSync(newHome());
  shop = join(home, "work/shop");
  mkdirSync(join(shop, ".git"), { recursive: true });
  bin = join(home, "bin");
  mkdirSync(bin);
  for (const name of ["claude", "codex", "opencode", "agy"]) {
    writeFileSync(join(bin, name), `#!${process.execPath}\nrequire("fs").writeFileSync(${JSON.stringify(join(home, "started.json"))}, JSON.stringify({ name: ${JSON.stringify(name)}, args: process.argv.slice(2), cwd: process.cwd() }));\nconsole.log("the agent is here");\nprocess.exit(7);\n`);
    chmodSync(join(bin, name), 0o755);
  }
});
afterEach(() => remove(home));

const permission = () => join(home, ".agentmon/handoff.json");
function allow() {
  mkdirSync(join(home, ".agentmon"), { recursive: true });
  writeFileSync(permission(), JSON.stringify({ version: 1, projects: { [shop]: { since: "2026-12-30T00:00:00.000Z" } } }));
}
const allowed = () => Object.fromEntries(Object.entries(JSON.parse(readFileSync(permission(), "utf8")).projects as Record<string, object>).map(([p, given]) => [p, Object.keys(given).sort()]));
const started = () => JSON.parse(readFileSync(join(home, "started.json"), "utf8")) as { name: string; args: string[]; cwd: string };
const here = (...args: string[]) => run(home, ["handoff", ...args], { cwd: shop });

function inTerminal(args: string[], steps: object[], env: Record<string, string> = {}) {
  const r = spawnSync("python3", [join(import.meta.dirname, "support/in_terminal.py"), "100", "40", JSON.stringify(steps), process.execPath, join(import.meta.dirname, "../dist/index.js"), "handoff", ...args], {
    cwd: shop,
    encoding: "utf8",
    maxBuffer: 1 << 27,
    env: { PATH: `${bin}${delimiter}${process.env.PATH}`, HOME: home, USERPROFILE: home, TZ: "America/Los_Angeles", TERM: "xterm-256color", ...env },
  });
  if (r.status !== 0) throw new Error(r.stderr);
  const { code, out } = JSON.parse(r.stdout) as { code: number | null; out: string };
  // macOS writes the return of a line break twice where the break falls on byte 1,024.
  return { code, text: Buffer.from(out, "base64").toString("utf8").replace(/\r+\n/g, "\n") };
}

/** What has to be in the brief of the usual story, whoever wrote it. */
function expectTheStory(brief: string, from: Name) {
  expect(brief.startsWith(`Handoff from ${CALLED[from]}\n`)).toBe(true);
  for (const line of [
    "> Add a discount code field to the checkout page. Codes come from the coupons table.",
    "> Should an expired code show an error, or be ignored?",
    "> Show an error",
    "> Round half up, not half to even.",
    "> Rounding is now half up. One checkout test still fails.",
    "> src/checkout.ts (edited, 2 times)",
    "> src/discount.ts (added)",
    "> npm test",
    "> expected 90 to be 100",
    "> [to do] Write the tests",
  ]) expect(brief.split("\n"), `${from}: ${line}`).toContain(line);
  expect(brief).toMatch(/exit 1:\n> npm test/);
}

describe("permission", () => {
  it("is off at first, and a command without a person gets no text", () => {
    WRITERS.claude(home, WORK(shop, NOON));
    for (const args of [[], ["list"], ["on"], ["--to", "codex"], ["--out", "x.md"]]) {
      const r = run(home, ["handoff", ...args], { cwd: shop, input: "shop\nyes\n" });
      expect(r, args.join(" ")).toMatchObject({ code: 1, out: "", err: expect.stringContaining("only you can turn them on") });
      expect(r.err).toContain("npx agentmon handoff on");
      expect(r.err).not.toContain("discount");
    }
    for (const sneaky of ["--yes", "--allow", "--force", "--consent=true"]) expect(here(sneaky).code).toBe(2);
    expect(existsSync(permission())).toBe(false);
    expect(existsSync(join(shop, "x.md"))).toBe(false);
  });

  it("is given by typing the project's name in a terminal, and by nothing shorter", () => {
    WRITERS.claude(home, WORK(shop, NOON));
    const ASK = "For handoffs alone, type shop handoffs: ";
    const no = inTerminal(["on"], [{ until: ASK }, { send: "y\r" }]);
    expect(no).toMatchObject({ code: 1, text: expect.stringContaining("Still off.") });
    for (const said of ["can so reach OpenAI or Google", "text from a Codex session Anthropic", "It cannot catch them all", "Any agent that has agentmon's MCP server can then do both in this project without asking", "as far back as the logs go", "agentmon handoff off"]) expect(no.text).toContain(said);
    expect(existsSync(permission())).toBe(false);
    const yes = inTerminal([], [{ until: ASK }, { send: "shop\r" }]);
    expect(yes.code).toBe(0);
    expect(yes.text).toContain("Handoffs and searching are on for shop.");
    expect(yes.text).toContain("> Round half up, not half to even."); // and straight on with what was asked
    expect(statSync(permission()).mode & 0o777).toBe(0o600);
    expect(allowed()).toEqual({ [shop]: ["ask", "handoff"] });
    expect(here("off")).toMatchObject({ code: 0, err: expect.stringContaining("now off for ~/work/shop") });
    expect(here().code).toBe(1);
  });

  it("can be given for handoffs alone, and for searching later", () => {
    WRITERS.claude(home, WORK(shop, NOON));
    const alone = inTerminal(["on"], [{ until: "type shop handoffs: " }, { send: "shop handoffs\r" }]);
    expect(alone).toMatchObject({ code: 0, text: expect.stringContaining("Handoffs are on, and searching is off, for shop.") });
    expect(allowed()).toEqual({ [shop]: ["handoff"] });
    expect(here().code).toBe(0);
    const no = run(home, ["ask", "discount"], { cwd: shop, input: "shop\n" });
    expect(no).toMatchObject({ code: 1, out: "", err: expect.stringContaining("Searching past sessions is off for") });
    expect(no.err).toContain("npx agentmon handoff on");
    // Only what is missing is asked for, and silence or the old word is no yes to it.
    const ASK = "To turn it on, type the project's name, shop: ";
    expect(inTerminal(["on"], [{ until: ASK }, { send: "shop handoffs\r" }])).toMatchObject({ code: 1, text: expect.stringContaining("Still off.") });
    expect(allowed()).toEqual({ [shop]: ["handoff"] });
    expect(inTerminal(["on"], [{ until: ASK }, { send: "shop\r" }])).toMatchObject({ code: 0, text: expect.stringContaining("Searching is on for shop.") });
    expect(allowed()).toEqual({ [shop]: ["ask", "handoff"] });
    expect(run(home, ["ask", "discount", "code"], { cwd: shop })).toMatchObject({ code: 0, out: expect.stringContaining("> Add a discount code field to the checkout page.") });
    expect(here("on").err).toContain("Handoffs and searching are on for");
    expect(here("off").err).toContain("Handoffs and searching are now off for");
    expect(run(home, ["ask", "discount"], { cwd: shop }).code).toBe(1);
  });

  it("is not asked for when an agent runs the command, even in a terminal", () => {
    WRITERS.claude(home, WORK(shop, NOON));
    for (const mark of ["CLAUDECODE", "CODEX_THREAD_ID", "CODEX_SANDBOX", "OPENCODE", "GEMINI_CLI", "AI_AGENT"]) {
      const r = inTerminal(["on"], [{ send: "shop\r" }], { [mark]: "1" });
      expect(r, mark).toMatchObject({ code: 1, text: expect.stringMatching(/This runs inside .+ Open a terminal of your own/) });
    }
    expect(existsSync(permission())).toBe(false);
  });

  it("is not given for a whole home folder", () => {
    mkdirSync(join(home, ".git"));
    shop = home;
    expect(inTerminal(["on"], [{ send: "y\r" }])).toMatchObject({ code: 1, text: expect.stringContaining("is not a project") });
  });
});

describe("in every direction", () => {
  it.each(PAIRS)("%s to %s, from the command line", (from, to) => {
    allow();
    WRITERS[from](home, WORK(shop, NOON));
    // The one that gets it has worked here too, and later. Its own session is not what it needs.
    WRITERS[to](home, { id: "7a7a7a7a-1111-4222-8333-444455556666", cwd: shop, at: NOON + 9e6, steps: [{ ask: "Something else" }, { say: "Done." }] });
    const r = inTerminal(["--to", to], [{ until: "[y/N] " }, { send: "y\r" }]);
    expect(r.code).toBe(7); // the agent's own
    expect(r.text).toContain("the agent is here");
    const { name, args, cwd } = started();
    expect([name, cwd]).toEqual([to, shop]);
    expect(args.slice(0, -1)).toEqual(to === "opencode" ? ["--prompt"] : []);
    expectTheStory(args.at(-1)!, from);
    // What the person was shown is what the agent got.
    expect(r.text.replace(/\n/g, "")).toContain(args.at(-1)!.replace(/\n/g, "").slice(0, 1500));
  });

  it.each(PAIRS)("%s to %s, by asking for it in the agent", async (from, to) => {
    allow();
    WRITERS[from](home, WORK(shop, NOON));
    const c = connect(home, { cwd: shop });
    await c.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: CLIENT[to], version: "1" } });
    // The agent starts its servers first. Then the person types, and the session gets a log.
    WRITERS[to](home, { id: "7a7a7a7a-1111-4222-8333-444455556666", cwd: shop, at: Date.now(), steps: [{ ask: "Pick up the work from here" }] });
    const list = await c.call("list_sessions");
    expect(list).toMatchObject({ isError: false, text: expect.stringContaining(`id ${idIn(from, WORK(shop, NOON))}`) });
    expect(list.text).not.toContain("7a7a7a7a");
    const { text, isError } = await c.call("pick_up");
    expect(isError).toBe(false);
    expectTheStory(text, from);
    expect(text).toBe(here("--session", idIn(from, WORK(shop, NOON))).out);
    expect(await c.close()).toEqual({ code: 0, err: "" });
  });
});

describe("the command", () => {
  it("asks before it starts an agent, and takes silence for no", () => {
    allow();
    WRITERS.claude(home, WORK(shop, NOON));
    const r = inTerminal(["--to", "codex"], [{ until: "[y/N] " }, { send: "\r" }]);
    expect(r).toMatchObject({ code: 1, text: expect.stringContaining("Not started.") });
    expect(r.text).toContain("and sends it to OpenAI.");
    expect(run(home, ["handoff", "--to", "codex"], { cwd: shop, input: "y\n", env: { PATH: bin } })).toMatchObject({ code: 1, err: expect.stringContaining("Codex was not started.") });
    expect(inTerminal(["--to", "codex"], [{ send: "y\r" }], { GEMINI_CLI: "1" })).toMatchObject({ code: 1, text: expect.stringContaining("This runs inside Gemini") });
    expect(existsSync(join(home, "started.json"))).toBe(false);
  });

  it("starts Antigravity with its own option, and says when an agent is not installed", () => {
    allow();
    WRITERS.claude(home, WORK(shop, NOON));
    expect(inTerminal(["--to", "antigravity"], [{ until: "[y/N] " }, { send: "y\r" }]).code).toBe(7);
    expect(started()).toMatchObject({ name: "agy", args: ["--prompt-interactive", expect.stringContaining("Handoff from Claude Code")] });
    expect(run(home, ["handoff", "--to", "opencode"], { cwd: shop, env: { PATH: shop } })).toMatchObject({ code: 1, out: "", err: expect.stringContaining('there is no "opencode" to run') });
  });

  it("does not run a program of that name that lies in the project", () => {
    allow();
    WRITERS.claude(home, WORK(shop, NOON));
    writeFileSync(join(shop, "opencode"), `#!/bin/sh\ntouch ${join(home, "ran")}\n`, { mode: 0o755 });
    expect(run(home, ["handoff", "--to", "opencode"], { cwd: shop, env: { PATH: `.${delimiter}` } }).code).toBe(1);
    expect(existsSync(join(home, "ran"))).toBe(false);
  });

  it("writes to a file that only you can read, and not over something else", () => {
    allow();
    WRITERS.codex(home, WORK(shop, NOON));
    const r = here("--out", "brief.md");
    expect(r).toMatchObject({ code: 0, out: "", err: expect.stringContaining("Wrote ~/work/shop/brief.md, about ") });
    const file = join(shop, "brief.md");
    expectTheStory(readFileSync(file, "utf8"), "codex");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(here("--out", "brief.md").code).toBe(0);
    writeFileSync(join(shop, "README.md"), "# Shop\n");
    expect(here("--out", "README.md")).toMatchObject({ code: 2, err: expect.stringContaining("is not a brief") });
    expect(readFileSync(join(shop, "README.md"), "utf8")).toBe("# Shop\n");
  });

  it("lists sessions, and takes the one that is named", () => {
    allow();
    const talk = (n: number, at: number, ask: string): Talk => ({ id: `${String(n).repeat(8)}-1111-4222-8333-444455556666`, cwd: shop, at, title: ask, steps: [{ ask }, { say: "Done." }] });
    WRITERS.claude(home, talk(1, NOON, "First thing"));
    WRITERS.codex(home, talk(2, NOON + 1e6, "Second thing"));
    WRITERS.opencode(home, talk(3, NOON + 2e6, "Third thing"));
    const { out, code } = here("list");
    expect(code).toBe(0);
    expect(out.trim().split("\n").map((l) => l.split(/\s{2,}/).slice(1))).toEqual([
      ["OpenCode", idIn("opencode", talk(3, 0, "")), "Third thing"],
      ["Codex", talk(2, 0, "").id, "Second thing"],
      ["Claude Code", talk(1, 0, "").id, "First thing"],
    ]);
    expect(here("--session", "11111111").out).toContain("> First thing");
    expect(here("--from", "codex").out).toContain("> Second thing");
    expect(here("--from", "grok")).toMatchObject({ code: 1, err: expect.stringContaining("There is no Grok Build session to hand over") });
    expect(run(home, ["handoff"], { cwd: shop, env: { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: talk(1, 0, "").id } }).out).toContain("> Third thing");
  });

  it("turns away what it cannot use", () => {
    allow();
    for (const [args, said] of [
      [["codex"], "Did you mean agentmon handoff --to codex?"],
      [["lst"], "Did you mean agentmon handoff list?"],
      [["--from", "cursor"], "cursor"],
      [["--tokens", "12"], "Use a number from"],
      [["on", "--to", "codex"], "takes no options"],
      [["--to", "codex", "--out", "x"], "not both"],
    ] as const) expect(here(...args), args.join(" ")).toMatchObject({ code: 2, out: "", err: expect.stringContaining(said) });
    expect(here("--help").out).toMatch(/^agentmon handoff: /);
  });
});

describe("the MCP tools", () => {
  it("pass on nothing until the person allows it, and take no argument that does", async () => {
    WRITERS.codex(home, WORK(shop, NOON));
    const c = connect(home, { cwd: shop });
    await c.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code", version: "1" } });
    for (const tool of ["list_sessions", "pick_up"]) {
      const r = await c.call(tool);
      expect(r).toMatchObject({ isError: true, text: expect.stringContaining("An agent must leave this to them.") });
      expect(r.text).not.toContain("discount");
      for (const extra of [{ allow: true }, { consent: "yes" }, { allowed: shop }]) expect(await c.call(tool, extra)).toMatchObject({ isError: true, text: expect.stringMatching(/^arguments has no /) });
    }
    expect(existsSync(permission())).toBe(false);
    allow();
    expect((await c.call("pick_up")).isError).toBe(false);
    expect(run(home, ["handoff", "off"], { cwd: shop }).code).toBe(0);
    expect((await c.call("pick_up")).isError).toBe(true); // taken back while the agent runs
    await c.close();
  });

  it("find the project that the client names, and never answer with the session that asks", async () => {
    allow();
    const t = WORK(shop, Date.now() - 3_600_000);
    WRITERS.claude(home, t);
    const c = connect(home, { cwd: home, env: { CLAUDE_CODE_SESSION_ID: t.id } });
    await c.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code", version: "1" } });
    expect((await c.call("pick_up")).text).toContain("Handoffs are off for");
    expect(await c.call("pick_up", { folder: shop })).toMatchObject({ isError: true, text: expect.stringContaining("no session to hand over in shop") });
    expect(await c.call("pick_up", { folder: shop, session: t.id })).toMatchObject({ isError: true, text: expect.stringContaining("the session that is asking") });
    expect(await c.call("pick_up", { folder: "work/shop" })).toMatchObject({ isError: true, text: "folder must be a full path." });
    expect(await c.call("pick_up", { folder: join(home, "nowhere") })).toMatchObject({ isError: true });
    await c.close();
    const d = connect(home, { cwd: home, env: { CLAUDE_PROJECT_DIR: shop } });
    expect((await d.call("pick_up")).text).toContain("Handoff from Claude Code");
    await d.close();
  });

  it("leave no word of a session in agentmon's own folder", async () => {
    allow();
    const t = WORK(shop, NOON);
    WRITERS.claude(home, { ...t, title: undefined });
    const c = connect(home, { cwd: shop });
    await c.call("pick_up");
    await c.call("usage_summary");
    await c.call("pick_up");
    await c.close();
    here("--out", "brief.md");
    const kept = contents(join(home, ".agentmon"));
    expect(kept.length).toBeGreaterThan(1000);
    for (const s of t.steps) for (const words of ["ask" in s ? s.ask : "say" in s ? s.say : "run" in s ? s.out.split("\n")[0] : ""]) if (words) expect(kept).not.toContain(words.slice(0, 25));
  });
});
