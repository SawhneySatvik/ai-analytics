// The published dashboard in a real terminal: it starts, answers keys, and leaves
// the terminal as it found it however it ends. Needs python3, for its `pty` module.

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { newHome, remove } from "./home";
import { newTerminal, rowsOf } from "./support/screen";

type Step = { until: string; reply?: string } | { send: string } | { size: [number, number] } | { signal: string } | { wait: number };

let home: string;
beforeAll(() => {
  home = newHome();
  writeHome(synthesize(PROFILES.small), home);
});
afterAll(() => remove(home));

async function inTerminal(steps: Step[], o: { cols?: number; rows?: number; env?: Record<string, string>; args?: string[]; node?: string[] } = {}) {
  const [cols, rows] = [o.cols ?? 100, o.rows ?? 30];
  const r = spawnSync("python3", [join(import.meta.dirname, "support/in_terminal.py"), String(cols), String(rows), JSON.stringify(steps), process.execPath, ...(o.node ?? []), join(import.meta.dirname, "../dist/index.js"), ...(o.args ?? [])], {
    cwd: home,
    encoding: "utf8",
    maxBuffer: 1 << 27,
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, TZ: "America/Los_Angeles", TERM: "xterm-256color", COLORTERM: "truecolor", ...o.env },
  });
  if (r.status !== 0) throw new Error(r.stderr);
  const { code, out, restored } = JSON.parse(r.stdout) as { code: number | null; out: string; restored: boolean };
  const bytes = Buffer.from(out, "base64");
  const term = newTerminal(cols, rows);
  const text = bytes.toString("utf8");
  // What was on screen just before the dashboard gave it back.
  await new Promise<void>((done) => term.write(text.split("\u001b[?1049l")[0], done));
  const last = rowsOf(term).join("\n");
  await new Promise<void>((done) => term.write(text.slice(text.split("\u001b[?1049l")[0].length), done));
  return { code, text, last, after: rowsOf(term).join("\n").trim(), screen: term.buffer.active.type, restored };
}

const READY = { until: "Token Year" };
const LIGHT = "\u001b]11;rgb:ffff/ffff/ffff\u0007\u001b[?1;2c";

/** Nothing left behind: the first screen is back, and the mouse and the keys are the shell's again. */
function expectClean(r: Awaited<ReturnType<typeof inTerminal>>) {
  expect(r.screen).toBe("normal");
  expect(r.restored).toBe(true);
  const at = (code: string) => r.text.lastIndexOf(code);
  expect(at("\u001b[?1000l")).toBeGreaterThan(at("\u001b[?1000h"));
  expect(at("\u001b[?1006l")).toBeGreaterThan(at("\u001b[?1006h"));
  expect(at("\u001b[?1049l")).toBeGreaterThan(at("\u001b[?1049h"));
  expect(at("\u001b[?25h")).toBeGreaterThan(at("\u001b[?25l"));
  expect(at("\u001b[?2004l")).toBeGreaterThanOrEqual(at("\u001b[?2004h"));
}

describe("the dashboard in a real terminal", () => {
  it("opens on the year, answers keys and clicks, and quits", async () => {
    const r = await inTerminal([READY, { send: "2" }, { send: "\u001b[<0;33;1M\u001b[<0;33;1m" }, { send: "q" }]);
    expect(r.last).toContain("sessions, most recent first");
    expect(r.code).toBe(0);
    expect(r.after).toBe("");
    expectClean(r);
  });

  it.each([["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]] as const)("puts the terminal back on %s", async (signal, code) => {
    const r = await inTerminal([READY, { signal }]);
    expect(r.code).toBe(code);
    expectClean(r);
  });

  it("puts the terminal back on Ctrl-C", async () => {
    const r = await inTerminal([READY, { send: "\u0003" }]);
    expect(r.code).toBe(0);
    expectClean(r);
  });

  it("puts the terminal back when it crashes, and shows why", async () => {
    const crash = "data:text/javascript,setTimeout(()=>{throw new Error('it broke')},2500)";
    const r = await inTerminal([READY, { wait: 3 }], { node: ["--import", crash] });
    expect(r.code).not.toBe(0);
    expect(r.after).toContain("it broke");
    expectClean(r);
  });

  it("follows the window", async () => {
    const r = await inTerminal([READY, { send: "3" }, { size: [70, 18] }, { send: "q" }]);
    expect(r.code).toBe(0);
    expect(r.text).toContain("\u001b[?1049l");
  });

  it("asks the terminal for its background and dresses for it", async () => {
    const light = "38;2;91;98;112";
    const dark = "38;2;154;161;174";
    const asked = await inTerminal([{ until: "\u001b]11;?", reply: LIGHT }, READY, { send: "q" }]);
    expect([asked.text.includes(light), asked.text.includes(dark)]).toEqual([true, false]);
    const told = await inTerminal([READY, { send: "q" }], { args: ["--theme", "light"] });
    expect([told.text.includes(light), told.text.includes("\u001b]11;?")]).toEqual([true, false]);
    expect((await inTerminal([READY, { send: "q" }], { env: { AGENTMON_THEME: "dark" } })).text.includes(dark)).toBe(true);
  });

  it.each([[{ NO_COLOR: "1" }, []], [{}, ["--no-color"]], [{}, ["--theme", "none"]]] as [Record<string, string>, string[]][])("writes no color with %j %j", async (env, args) => {
    const r = await inTerminal([READY, { send: "2" }, { send: "q" }], { env, args });
    // eslint-disable-next-line no-control-regex
    expect(r.text).not.toMatch(/\u001b\[(?:[\d;]*;)?(?:3[0-8]|4[0-8]|9\d|10\d)(?:;[\d;]*)?m/);
    expect(r.text).toContain("\u001b[7m"); // what is chosen is still marked
    expect(r.last).toContain("at API list prices");
  });

  it("opens where CI is set too, since someone is looking", async () => {
    const r = await inTerminal([READY, { send: "q" }], { env: { CI: "true" } });
    expect(r.text).toContain("\u001b[?1049h");
    expect(r.code).toBe(0);
  });

  it("prints a plain summary in a terminal that can only print", async () => {
    const r = await inTerminal([], { env: { TERM: "dumb" } });
    expect(r.text).not.toContain("\u001b[?1049h");
    expect(r.text).toMatch(/Tokens +114M/);
    expect(r.code).toBe(0);
  });

  it("refuses a look it does not have", async () => {
    const r = await inTerminal([], { args: ["--theme", "sepia"] });
    expect(r.code).toBe(2);
    expect(r.text).toContain("sepia");
  });
});
