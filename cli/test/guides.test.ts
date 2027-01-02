// The guides of the site: every command on them is one that works, and what they show as
// printed is what the built command prints, for the invented shop that the front page is
// about. Needs python3, for its `pty` module, and git.
//
//   npx vitest run test/guides.test.ts -u   ->  src/lib/guides/shown.json

import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { writeClaude, writeCodex, writeOpenCode } from "../../test/support/sessions";
import { DECIDED, half, HALF_AT, id, talkOf } from "../../test/support/shop";
import { guidePage, GUIDES } from "@/lib/guides/page";
import { landingPage } from "@/lib/landing/page";
import { newHome } from "./home";

const DIST = join(import.meta.dirname, "../dist/index.js");
/** Sessions of long ago have their year with the date, so the examples are all from one evening. */
const NOW = new Date(2026, 11, 17, 18).getTime();
const CLOCK = `--import=data:text/javascript,Date.now=()=>${NOW}`;
const WRITE = { claude: writeClaude, codex: writeCodex, opencode: writeOpenCode };

const unescape = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const pages = [landingPage().html, ...[null, ...GUIDES.map((g) => g.id)].map((g) => guidePage(g).html)];
/** Whatever stands on a page as code and is a command of ours, or of an agent about us. */
const commands = [...new Set(pages.flatMap((html) => [...html.matchAll(/<code[^>]*>([\s\S]*?)<\/code>/g)].map((m) => unescape(m[1]))).filter((c) => /^(npx agentmon|agentmon |curl |(claude|codex) mcp )/.test(c)))];

/** A brief says how long it is, and the path of its log stands in it. So the home is as long on every computer. */
const HOME_LENGTH = 96;
let home: string;
let shop: string;
/** Without colors and the moves of the cursor, and as if the home were anybody's. */
const tidy = (text: string) => text.replace(/\x1b\[[\d;?]*[A-Za-z]/g, "").replaceAll(home.replace(/[^a-zA-Z0-9]/g, "-"), "-Users-ana").replaceAll(home, "~").replace(/\r+\n/g, "\n");
const env = (): NodeJS.ProcessEnv => ({ PATH: `${join(home, "bin")}${delimiter}${process.env.PATH}`, HOME: home, REAL_HOME: home, USERPROFILE: home, TZ: "America/Los_Angeles", TERM: "xterm-256color", NODE_OPTIONS: CLOCK });

function printed(args: string[]) {
  const r = spawnSync(process.execPath, [DIST, ...args], { cwd: shop, encoding: "utf8", env: env() });
  expect({ code: r.status, err: r.stderr }, args.join(" ")).toEqual({ code: 0, err: "" });
  return tidy(r.stdout);
}
function inTerminal(args: string[], steps: object[]) {
  const r = spawnSync("python3", [join(import.meta.dirname, "support/in_terminal.py"), "400", "60", JSON.stringify(steps), process.execPath, DIST, ...args], { cwd: shop, encoding: "utf8", maxBuffer: 1 << 26, env: env() });
  if (r.status !== 0) throw new Error(r.stderr);
  const { code, out } = JSON.parse(r.stdout) as { code: number; out: string };
  return { code, text: tidy(Buffer.from(out, "base64").toString("utf8")) };
}
const started = () => JSON.parse(readFileSync(join(home, "started.json"), "utf8")) as { name: string; args: string[] };

const running: ChildProcess[] = [];
/** `agentmon serve` with a stand-in for Codex and for OpenCode, on a port of its own. */
async function serve(args: string[]) {
  const child = spawn(process.execPath, [DIST, ...args, "--port", "0"], { cwd: shop, env: { ...env(), NODE_OPTIONS: "", PATH: `${join(home, "served")}:/usr/bin:/bin` } });
  running.push(child);
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  for (const end = Date.now() + 15_000; !/Ctrl-C to stop|None of them/.test(out) && Date.now() < end; ) await new Promise((r) => setTimeout(r, 25));
  const port = /127\.0\.0\.1:(\d+)/.exec(out)![1];
  return { port, text: tidy(out).replaceAll(`:${port}`, ":4479"), stop: () => (child.kill("SIGINT"), new Promise((done) => child.once("exit", done))) };
}

beforeAll(() => {
  const outer = realpathSync(newHome());
  home = join(outer, "h".repeat(HOME_LENGTH - outer.length - 1));
  shop = join(home, "work/lemonade-shop");
  mkdirSync(join(shop, "src"), { recursive: true });
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", "-C", shop, ...args], { env: { ...env(), NODE_OPTIONS: "", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_DATE: "2026-12-17T15:20:00-0800", GIT_COMMITTER_DATE: "2026-12-17T15:20:00-0800" } });
  git("init", "-q", "-b", "discount-codes");
  writeFileSync(join(shop, "src/checkout.ts"), "export const total = 0;\n");
  git("add", ".");
  git("commit", "-q", "-m", "Add the checkout");
  writeFileSync(join(shop, "src/checkout.ts"), "export const total = 1;\n");
  writeFileSync(join(shop, "src/discount.ts"), "export const off = 0;\n");

  const files = DECIDED.map((told) => WRITE[told[0]](home, talkOf(shop, told)));
  files.push(WRITE.claude(home, { id: id("0f9b2c1e"), cwd: shop, at: HALF_AT, title: "Discount codes", steps: half(shop) }));
  // Nobody is at work in them any more.
  for (const f of files) utimesSync(f, (NOW - 36e5) / 1000, (NOW - 36e5) / 1000);

  mkdirSync(join(home, "bin"));
  for (const name of ["claude", "codex", "opencode"]) {
    writeFileSync(join(home, "bin", name), `#!${process.execPath}\nrequire("fs").writeFileSync(${JSON.stringify(join(home, "started.json"))}, JSON.stringify({ name: ${JSON.stringify(name)}, args: process.argv.slice(2) }));\n`);
    chmodSync(join(home, "bin", name), 0o755);
  }
  mkdirSync(join(home, "served"));
  for (const name of ["codex", "opencode"]) writeFileSync(join(home, "served", name), `#!${process.execPath}\n${readFileSync(join(import.meta.dirname, "support/fake_agent.mjs"), "utf8")}`, { mode: 0o755 });
  writeFileSync(join(home, "served/package.json"), '{"type":"module"}');
  writeFileSync(join(home, "state.json"), "{}");
});
afterAll(() => {
  for (const c of running) if (c.exitCode === null) c.kill("SIGKILL");
});

describe("what the guides tell people to type", () => {
  const word = (c: string) => c.replace(/^npx agentmon ?/, "");
  const args = (c: string) => [...word(c).matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
  const shown: Record<string, string> = {};
  const tried = new Set<string>();
  const trying = (c: string) => (expect(commands, "is on a page").toContain(c), tried.add(c), args(c));

  it("handing over is off until a person allows it, and then on", () => {
    const r = inTerminal(trying("npx agentmon handoff on"), [{ until: "handoffs alone, type", reply: "lemonade-shop\r" }]);
    expect(r.code).toBe(0);
    expect(r.text).toContain("Handoffs and searching are on for lemonade-shop.");
  });

  it("starts the next agent with the brief, in every direction", () => {
    for (const to of ["claude", "opencode", "codex"] as const) {
      const c = `npx agentmon handoff --to ${to}`;
      // The last session is one of Claude Code's, so Claude Code gets the last of another agent.
      const r = inTerminal(trying(c), [{ until: "[y/N]", reply: "y\r" }]);
      expect(r.code, c).toBe(0);
      expect(started().name).toBe(to);
      expect(started().args.at(-1)).toMatch(to === "claude" ? /^Handoff from Codex\n/ : /^Handoff from Claude Code\n/);
      shown.handoff = r.text;
    }
  });

  it("prints a brief, lists the sessions, and takes the one it is told to", () => {
    expect(printed(trying("npx agentmon handoff"))).toMatch(/^Handoff from Claude Code\n/);
    const r = spawnSync(process.execPath, [DIST, ...trying("npx agentmon handoff list")], { cwd: shop, encoding: "utf8", env: env() });
    expect(r.stdout.trim().split("\n")).toHaveLength(DECIDED.length + 1);
    expect(printed(trying("npx agentmon handoff --from codex"))).toMatch(/^Handoff from Codex\n/);
    expect(printed(trying("npx agentmon handoff --tokens 4000"))).toMatch(/^Handoff from Claude Code\n/);
  });

  it("finds what was decided, and opens the place", () => {
    for (const c of commands.filter((c) => c.startsWith("npx agentmon ask "))) {
      const text = printed(trying(c));
      if (c === 'npx agentmon ask "why did we drop redis"') shown.ask = text;
      if (c.includes("--open")) shown.open = text;
      expect(text, c).toMatch(/^\[(codex|claude|opencode) /m);
    }
    expect(shown.ask).toContain("Then let's drop Redis.");
    expect(shown.open).toContain("the place you asked for");
  });

  it("looks for what is typed again and again", () => {
    const r = spawnSync(process.execPath, [DIST, ...trying("npx agentmon repeats")], { cwd: shop, encoding: "utf8", env: env() });
    expect(r.stdout + r.stderr).toMatch(/^No instruction was typed in 3 or more sessions of lemonade-shop\./);
  });

  it("answers an app at the address it says, with the key from the file", async () => {
    const s = await serve(trying("npx agentmon serve"));
    // Whichever agent is found first is named first.
    shown.serve = s.text.replace(/(  OpenCode .*\n)(  Codex .*\n)/, "$2$1");
    const curl = commands.find((c) => c.startsWith("curl "))!;
    tried.add(curl);
    const said = execFileSync("/bin/sh", ["-c", curl.replace(":4479", `:${s.port}`)], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home } });
    expect(JSON.parse(said).choices[0].message.content).toBe("Hello there.");
    await s.stop();
    expect(printed(trying("npx agentmon serve --help"))).toContain("--claude");
  }, 30_000);

  it("adds the tools to an agent with the line that the command itself gives", () => {
    const help = printed(["mcp", "--help"]);
    for (const c of commands.filter((c) => / mcp add /.test(c))) {
      tried.add(c);
      expect(help, c).toContain(`\n  ${c}\n`);
    }
    for (const c of commands.filter((c) => / mcp remove /.test(c))) {
      tried.add(c);
      expect(c).toMatch(/^(claude|codex) mcp remove agentmon$/);
    }
  });

  it("turns it off again", () => {
    const r = spawnSync(process.execPath, [DIST, ...trying("npx agentmon handoff off")], { cwd: shop, encoding: "utf8", env: env() });
    expect(r.stderr).toContain("Handoffs and searching are now off for ~/work/lemonade-shop.");
    expect(spawnSync(process.execPath, [DIST, "ask", "redis"], { cwd: shop, encoding: "utf8", env: env() }).status).toBe(1);
  });

  it("opens the dashboard and the year, which other tests look at", () => {
    for (const c of ["npx agentmon", "npx agentmon@latest", "npx agentmon web", "npx agentmon year"].filter((c) => commands.includes(c))) tried.add(c);
    expect(existsSync(DIST)).toBe(true);
  });

  it("is all of it: no command on a page is left out here", () => {
    expect(commands.filter((c) => !tried.has(c))).toEqual([]);
  });

  it("shows what it prints, word for word", async () => {
    const order = Object.fromEntries(["handoff", "ask", "open", "serve"].map((k) => [k, shown[k]]));
    await expect(`${JSON.stringify(order, null, 1)}\n`).toMatchFileSnapshot("../../src/lib/guides/shown.json");
  });
});
