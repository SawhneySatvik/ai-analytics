// Sits between the terminal and Ink. Mouse reports and the terminal's answers
// arrive mixed in with the keys; they are taken out here, however they are split
// up on the way, so none is ever mistaken for typing.

import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";

/** Clicks and the wheel, in SGR form. Movement is left off: nothing here needs it. */
const MOUSE_ON = "\u001b[?1000h\u001b[?1006h";
export const MOUSE_OFF = "\u001b[?1006l\u001b[?1000l";
/** Ask for the background color, then for something every terminal answers, so silence is short. */
const ASK_BACKGROUND = "\u001b]11;?\u0007\u001b[c";

/* eslint-disable no-control-regex */
const MOUSE = /\u001b\[<(\d+);(\d+);(\d+)([Mm])/g;
const COLOR = /\u001b\]11;([^\u0007\u001b]*)(?:\u0007|\u001b\\)/;
const IDENTITY = /\u001b\[\?[\d;]*c/;
/** The start of a mouse report, which no key begins with. */
const HALF_MOUSE = /\u001b\[<[\d;]*$/;
/** The same, or Esc itself: only time can tell. */
const HALF_ANY = /\u001b\[?$/;
const HALF_ANSWER = /\u001b(?:\](?:1?1?;?[^\u0007\u001b]*)(?:\u001b)?|\[\?[\d;]*)$/;
/* eslint-enable no-control-regex */
const SPLIT_MS = 15;

export type Pointer = { kind: "click" | "up" | "down"; x: number; y: number };

export interface Tty extends NodeJS.EventEmitter {
  isTTY?: boolean;
  setRawMode?: (on: boolean) => unknown;
  ref?: () => unknown;
  unref?: () => unknown;
  resume: () => unknown;
  pause: () => unknown;
}

/** Read "rgb:1e1e/1e1e/2e2e", one to four digits a part, as 0 to 1. */
export function readRgb(text: string): [number, number, number] | null {
  const m = text.match(/^rgba?:([\da-f]{1,4})\/([\da-f]{1,4})\/([\da-f]{1,4})/i);
  return m && (m.slice(1, 4).map((p) => parseInt(p, 16) / (16 ** p.length - 1)) as [number, number, number]);
}

export class TerminalInput extends Readable {
  readonly isTTY = true;
  readonly pointer = new EventEmitter();
  private readonly decoder = new StringDecoder("utf8");
  private held = "";
  private timer: NodeJS.Timeout | null = null;
  private asked = false;
  private color: string | null = null;
  private answered: ((color: string | null) => void) | null = null;
  private readonly onData: (b: Buffer | string) => void;

  constructor(private readonly tty: Tty, private readonly write: (s: string) => void) {
    super({ encoding: "utf8", highWaterMark: 1 << 16 });
    this.onData = (b) => this.receive(typeof b === "string" ? b : this.decoder.write(b));
    tty.on("data", this.onData);
  }

  override _read(): void {}
  setRawMode(on: boolean): this {
    this.tty.setRawMode?.(on);
    return this;
  }
  ref(): this {
    this.tty.ref?.();
    return this;
  }
  unref(): this {
    this.tty.unref?.();
    return this;
  }

  mouse(on: boolean): void {
    this.write(on ? MOUSE_ON : MOUSE_OFF);
  }

  /** The color behind the text, or null from a terminal that does not say within `wait` ms. */
  async background(wait = 250): Promise<[number, number, number] | null> {
    this.setRawMode(true);
    this.asked = true;
    const color = await new Promise<string | null>((resolve) => {
      const late = setTimeout(() => resolve(null), wait);
      this.answered = (c) => {
        clearTimeout(late);
        resolve(c);
      };
      this.write(ASK_BACKGROUND);
    });
    this.answered = null;
    return color ? readRgb(color) : null;
  }

  close(): void {
    if (this.timer) clearTimeout(this.timer);
    this.tty.off("data", this.onData);
    this.tty.setRawMode?.(false);
    this.tty.pause();
  }

  private receive(chunk: string): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    let text = (this.held + chunk).replace(MOUSE, (_, button: string, x: string, y: string, end: string) => {
      this.point(Number(button), Number(x) - 1, Number(y) - 1, end === "M");
      return "";
    });
    if (this.asked) {
      // Taken out even when it comes too late to be of use: it is still not typing.
      const color = text.match(COLOR);
      if (color) this.color = color[1];
      const done = IDENTITY.test(text);
      text = text.replace(COLOR, "").replace(IDENTITY, "");
      if (done) this.answered?.(this.color);
    }
    const half = text.match(HALF_MOUSE) ?? (this.answered ? text.match(HALF_ANSWER) : null);
    const maybe = half ?? text.match(HALF_ANY);
    this.held = maybe ? maybe[0] : "";
    if (maybe) text = text.slice(0, -maybe[0].length);
    if (maybe && !half) {
      this.timer = setTimeout(() => {
        const keys = this.held;
        this.held = "";
        this.push(keys);
      }, SPLIT_MS);
    }
    if (text) this.push(text);
  }

  private point(button: number, x: number, y: number, press: boolean): void {
    if (button & 64) this.pointer.emit("pointer", { kind: button & 1 ? "down" : "up", x, y } satisfies Pointer);
    else if (press && !(button & 32) && (button & 3) === 0) this.pointer.emit("pointer", { kind: "click", x, y } satisfies Pointer);
  }
}
