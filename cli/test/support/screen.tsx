// Runs the dashboard against a terminal that exists only in memory. What it
// writes goes through a real terminal emulator, so a test sees what a person would.

import { PassThrough, Writable } from "node:stream";

import xterm from "@xterm/headless";
import { render } from "ink";

import { App } from "../../src/ui/App.js";
import { themeOf, type Mode } from "../../src/ui/theme.js";
import { TerminalInput } from "../../src/terminal.js";

export const KEYS = { enter: "\r", esc: "\u001b", up: "\u001b[A", down: "\u001b[B", right: "\u001b[C", left: "\u001b[D", tab: "\t", back: "\u007f", find: "\u000b", pageDown: "\u001b[6~" };

/** Rows of what a terminal shows, as text. */
export function rowsOf(term: InstanceType<typeof xterm.Terminal>): string[] {
  const { active } = term.buffer;
  return Array.from({ length: term.rows }, (_, y) => active.getLine(active.viewportY + y)?.translateToString(true) ?? "");
}
export const newTerminal = (cols: number, rows: number) => new xterm.Terminal({ cols, rows, allowProposedApi: true, scrollback: 500, convertEol: true });

export interface Shown {
  rows: () => string[];
  text: () => string;
  /** Everything written so far, codes included. */
  raw: () => string;
  /** Send keys one after another, waiting for the screen to settle after each. */
  press: (...keys: string[]) => Promise<void>;
  click: (x: number, y: number) => Promise<void>;
  /** Click on the first place these words are. */
  clickOn: (words: string) => Promise<void>;
  resize: (cols: number, rows: number) => Promise<void>;
  until: (words: string) => Promise<void>;
  /** Columns the emulator had to wrap or scroll away; a full-screen page never does either. */
  scrolled: () => number;
  close: () => void;
  printed: string[];
}

export async function show(o: { cols: number; rows: number; mode?: Mode; depth?: number; from?: string }): Promise<Shown> {
  const term = newTerminal(o.cols, o.rows);
  const tty = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => {} });
  const input = new TerminalInput(tty, () => {});
  let raw = "";
  let last = Date.now();
  const stdout = Object.assign(
    new Writable({
      write(chunk, _, done) {
        raw += chunk;
        last = Date.now();
        term.write(chunk as Uint8Array, () => done());
      },
    }),
    { columns: o.cols, rows: o.rows, isTTY: true },
  );
  const printed: string[] = [];
  const mode = o.mode ?? "dark";
  const app = render(<App filters={{}} from={o.from ?? "all"} theme={themeOf(mode)} depth={o.depth ?? 24} input={input} motion={false} printLater={(t) => printed.push(t)} />, {
    stdin: input as unknown as NodeJS.ReadStream,
    stdout: stdout as unknown as NodeJS.WriteStream,
    alternateScreen: true,
    interactive: true,
    patchConsole: false,
    exitOnCtrlC: false,
  });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // Quiet is a few turns in a row that the dashboard had and did not use. A clock alone
  // would call a busy computer's unfinished screen done.
  const settle = async () => {
    const start = Date.now();
    for (let quiet = 0; quiet < 4 && Date.now() - start < 20_000; ) {
      const before = last;
      await sleep(16);
      quiet = last === before ? quiet + 1 : 0;
    }
  };
  const rows = () => rowsOf(term);
  const shown: Shown = {
    rows,
    text: () => rows().join("\n"),
    raw: () => raw,
    printed,
    press: async (...keys) => {
      for (const k of keys) {
        tty.write(k);
        await settle();
      }
    },
    click: async (x, y) => {
      tty.write(`\u001b[<0;${x + 1};${y + 1}M\u001b[<0;${x + 1};${y + 1}m`);
      await settle();
    },
    clickOn: async (words) => {
      const y = rows().findIndex((r) => r.includes(words));
      if (y < 0) throw new Error(`"${words}" is not on screen:\n${rows().join("\n")}`);
      await shown.click(rows()[y].indexOf(words), y);
    },
    resize: async (cols, height) => {
      term.resize(cols, height);
      Object.assign(stdout, { columns: cols, rows: height });
      stdout.emit("resize");
      await settle();
    },
    until: async (words) => {
      const start = Date.now();
      while (!rows().join("\n").includes(words)) {
        if (Date.now() - start > 50_000) throw new Error(`"${words}" never came:\n${rows().join("\n")}`);
        await sleep(20);
      }
      await settle();
    },
    scrolled: () => term.buffer.active.baseY,
    close: () => {
      app.unmount();
      input.close();
    },
  };
  return shown;
}
