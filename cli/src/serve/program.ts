// Starts an agent's own program to answer one request, in an empty folder of its own, and
// makes sure that nothing of it is left: not the program, not what it started, not the folder.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";

import { Refusal } from "./chat.js";

/** Nothing an agent sends on one line is near this long. */
const LONGEST_LINE = 16 * 1024 * 1024;
/** How long a program may take to end by itself once it is asked to. */
const GRACE_MS = 1_000;

// The program runs in a process group of its own, next to a few lines of shell that hold
// the other end of a pipe to agentmon. Should agentmon be killed without a chance to tidy
// up, the pipe closes and the shell ends the whole group and removes the folder.
const WATCHED = '(exec </dev/null >/dev/null 2>&1; trap "" TERM; cat <&3; kill -TERM 0; sleep 1; rm -rf "$0"; kill -KILL 0) & exec "$@" 3<&-';

const running = new Set<Program>();
process.on("exit", () => {
  for (const p of running) p.end();
});
/** Ends whatever is still answering. */
export const stopAll = () => Promise.all([...running].map((p) => p.stop()));

export interface Start {
  file: string;
  args: (folder: Folder) => string[];
  env: (folder: Folder) => NodeJS.ProcessEnv;
  /** Files the program needs, by name. They hold text of the request, so they go as soon as `started` is called. */
  files?: Record<string, string>;
  signal: AbortSignal;
}
export interface Folder {
  /** Where the program runs. There is nothing in it. */
  empty: string;
  /** Its temporary files, which OpenCode for one leaves behind at every start. */
  tmp: string;
  /** The full path of one of `files`, or of a place for something else. */
  at: (name: string) => string;
}

export class Program {
  /** Each line it writes. Set before anything is awaited. */
  onLine: (line: string) => void = () => {};
  onComplaint: (line: string) => void = () => {};
  /** Settles when it ends, with the last lines of what it complained about. */
  readonly ended: Promise<{ code: number | null; said: string }>;
  private readonly child: ChildProcess;
  private readonly dir: string;
  private readonly files: string[];
  private stopping: Promise<void> | null = null;

  constructor(s: Start) {
    s.signal.throwIfAborted();
    this.dir = mkdtempSync(path.join(tmpdir(), "agentmon-serve-"));
    const at = (name: string) => path.join(this.dir, name);
    const folder: Folder = { empty: at("empty"), tmp: at("tmp"), at };
    mkdirSync(folder.empty);
    mkdirSync(folder.tmp);
    this.files = Object.keys(s.files ?? {}).map(at);
    for (const [name, text] of Object.entries(s.files ?? {})) writeFileSync(at(name), text, { mode: 0o600 });

    this.child = spawn("/bin/sh", ["-c", WATCHED, this.dir, s.file, ...s.args(folder)], { cwd: folder.empty, env: { ...s.env(folder), TMPDIR: folder.tmp }, detached: true, stdio: ["pipe", "pipe", "pipe", "pipe"] });
    running.add(this);
    const abort = () => void this.stop();
    s.signal.addEventListener("abort", abort, { once: true });

    let said: string[] = [];
    const read = Promise.all([
      this.read(this.child.stdout!, (l) => this.onLine(l)),
      this.read(this.child.stderr!, (l) => {
        said = [...said.slice(-7), l.slice(0, 500)];
        this.onComplaint(l);
      }),
    ]);
    this.child.stdin!.on("error", () => {}); // it ended before it read everything; `ended` says so
    this.child.stdio[3]!.on("error", () => {});
    const exited = new Promise<number | null>((done) => {
      this.child.once("error", () => done(null));
      this.child.once("exit", done);
    });
    this.ended = exited.then(async (code) => {
      s.signal.removeEventListener("abort", abort);
      // What it wrote last may still be on its way.
      await Promise.race([read, new Promise((r) => setTimeout(r, GRACE_MS).unref())]);
      return { code, said: said.join("\n") };
    });
  }

  /** Split at line ends only. Node's own line reader also splits at U+2028, which may stand in an answer. */
  private read(from: NodeJS.ReadableStream, each: (line: string) => void): Promise<void> {
    const decoder = new StringDecoder("utf8");
    let rest = "";
    from.on("data", (d: Buffer) => {
      const parts = (rest + decoder.write(d)).split("\n");
      rest = parts.pop()!;
      for (const p of parts) if (p.trim()) each(p);
      if (rest.length > LONGEST_LINE) void this.stop();
    });
    return new Promise((done) => {
      from.once("end", () => {
        if (rest.trim()) each(rest);
        done();
      });
      from.once("error", () => done());
    });
  }

  write(text: string) {
    if (this.child.stdin!.writable) this.child.stdin!.write(text);
  }
  /** The last it gets. */
  close(text: string) {
    this.child.stdin!.end(text);
  }
  /** It has read its files. */
  started() {
    for (const f of this.files.splice(0)) rmSync(f, { force: true });
  }

  private kill(signal: NodeJS.Signals) {
    try {
      if (this.child.pid) process.kill(-this.child.pid, signal);
    } catch {
      /* all of it has ended */
    }
  }
  /** At once, for when agentmon itself is ending. */
  end() {
    this.kill("SIGKILL");
    rmSync(this.dir, { recursive: true, force: true });
    running.delete(this);
  }
  stop(): Promise<void> {
    return (this.stopping ??= (async () => {
      const soon = () => Promise.race([this.ended, new Promise((r) => setTimeout(r, GRACE_MS).unref())]);
      this.kill("SIGTERM");
      await soon();
      this.kill("SIGKILL");
      await soon();
      rmSync(this.dir, { recursive: true, force: true, maxRetries: 3 });
      running.delete(this);
    })());
  }
}

interface Message {
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}
export class RpcFailure extends Error {
  constructor(readonly failure: NonNullable<Message["error"]>) {
    super(failure.message ?? "it refused");
  }
}

/** Questions and answers as lines of JSON, which is how Codex and OpenCode are spoken to. `Note` is what it may say unasked. */
export class Rpc<Note> {
  /** What the program says without being asked. */
  onNote: (method: string, params: Note) => void = () => {};
  private next = 0;
  private readonly waiting = new Map<number, { done: (v: never) => void; fail: (e: Error) => void }>();
  private over: Error | null = null;

  /** `also` goes into every message. ACP wants a version there, and Codex does not. */
  constructor(
    private readonly program: Program,
    private readonly name: string,
    private readonly also: object = {},
  ) {
    program.onLine = (l) => this.take(l);
    void program.ended.then(({ said }) => this.fail(new Refusal(502, "agent_stopped", `${name} stopped before it answered.${said ? ` It said: ${said.slice(-400)}` : ""}`)));
  }
  /** Nothing more will come. */
  fail(e: Error) {
    this.over ??= e;
    for (const w of this.waiting.values()) w.fail(this.over);
    this.waiting.clear();
  }
  private take(line: string) {
    let m: Message;
    try {
      m = JSON.parse(line) as Message;
    } catch {
      return; // not for us
    }
    if (m.method !== undefined) {
      // It wants something: a permission, a file, a terminal. The answer is always no.
      if (m.id !== undefined) this.program.write(`${JSON.stringify({ ...this.also, id: m.id, error: { code: -32601, message: "Not available here." } })}\n`);
      return this.onNote(m.method, m.params as Note);
    }
    const w = this.waiting.get(m.id as number);
    if (!w) return;
    this.waiting.delete(m.id as number);
    if (m.error) w.fail(new RpcFailure(m.error));
    else w.done(m.result as never);
  }
  tell(method: string, params?: object) {
    this.program.write(`${JSON.stringify({ ...this.also, method, params })}\n`);
  }
  ask<T>(method: string, params: object): Promise<T> {
    if (this.over) return Promise.reject(this.over);
    const id = ++this.next;
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail });
      this.program.write(`${JSON.stringify({ ...this.also, id, method, params })}\n`);
    });
  }
}
