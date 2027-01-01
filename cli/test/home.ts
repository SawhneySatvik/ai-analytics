// Runs the built command in a home folder of its own.

import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { afterAll, expect } from "vitest";

export interface Ran {
  code: number | null;
  out: string;
  err: string;
}

/** What the run that starts the ledger adds, and no other run does. */
export const FIRST_RUN = expect.stringMatching(/^\nagentmon now keeps its own record in ~\/\.agentmon[^!]+ledger off\n$/) as string;

const homes: string[] = [];
export const newHome = () => {
  homes.push(mkdtempSync(join(tmpdir(), "agentmon-home-")));
  return homes.at(-1)!;
};
export const remove = (home: string) => rmSync(home, { recursive: true, force: true, maxRetries: 3 });
afterAll(() => homes.forEach(remove)); // whatever a test file left
const envOf = (home: string, env: Record<string, string>) => ({ PATH: process.env.PATH, TZ: "America/Los_Angeles", HOME: home, USERPROFILE: home, CI: "1", ...env });

export function run(home: string, args: string[], o: { input?: string; env?: Record<string, string>; cwd?: string } = {}): Ran {
  const r = spawnSync(process.execPath, [join(import.meta.dirname, "../dist/index.js"), ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
    input: o.input ?? "",
    cwd: o.cwd ?? home,
    env: envOf(home, o.env ?? {}),
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

/** Everything in a folder as one text, names included. */
export const contents = (dir: string) => readdirSync(dir).map((f) => `${f}\n${readFileSync(join(dir, f), "latin1")}`).join("\n");

/** Width and height, from the picture's own header. */
export function pngSize(path: string): [number, number] {
  const b = readFileSync(path);
  if (b.toString("latin1", 1, 4) !== "PNG") throw new Error(`${path} is not a PNG`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

export interface Client {
  ask: (method: string, params?: object) => Promise<Record<string, any>>;
  call: (name: string, args?: object) => Promise<{ text: string; isError: boolean }>;
  raw: (line: string) => Promise<Record<string, any>>;
  close: () => Promise<{ code: number | null; err: string }>;
}

/** `agentmon mcp` with a client on the other end. Any line that is not JSON fails the test. */
export function connect(home: string, o: { cwd?: string; env?: Record<string, string> } = {}): Client {
  const child = spawn(process.execPath, [join(import.meta.dirname, "../dist/index.js"), "mcp"], { cwd: o.cwd ?? home, env: envOf(home, o.env ?? {}) });
  const waiting: ((r: Record<string, any>) => void)[] = [];
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  createInterface({ input: child.stdout }).on("line", (l) => waiting.shift()!(JSON.parse(l)));
  let id = 0;
  const raw = (line: string) => new Promise<Record<string, any>>((done) => (waiting.push(done), child.stdin.write(`${line}\n`)));
  const ask = (method: string, params: object = {}) => raw(JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }));
  return {
    raw,
    ask,
    call: async (name, args = {}) => {
      const { result } = await ask("tools/call", { name, arguments: args });
      return { text: result.content[0].text, isError: result.isError };
    },
    close: () => new Promise((done) => (child.on("close", (code) => done({ code, err })), child.stdin.end())),
  };
}
