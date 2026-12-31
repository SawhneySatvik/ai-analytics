// What reaches the dashboard as typing, as a click, and not at all.

import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";

import { readRgb, TerminalInput, type Pointer } from "../src/terminal";
import { modeFor, modeFromEnv } from "../src/ui/theme";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function terminal() {
  const tty = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => {} });
  const written: string[] = [];
  const input = new TerminalInput(tty, (s) => written.push(s));
  const keys: string[] = [];
  const pointer: Pointer[] = [];
  input.on("data", (d) => keys.push(d));
  input.pointer.on("pointer", (p) => pointer.push(p));
  return { tty, input, written, pointer, typed: () => keys.join("") };
}

describe("the mouse", () => {
  it("never leaks into typing, wherever a report is cut in two", async () => {
    const text = "a\u001b[<0;10;5M\u001b[<0;10;5mb\u001b[<65;3;4Mc\u001b[<64;3;4Md";
    for (let i = 1; i < text.length; i++) {
      const t = terminal();
      t.tty.write(text.slice(0, i));
      await wait(1);
      t.tty.write(text.slice(i));
      await wait(25);
      expect(t.typed(), `cut at ${i}`).toBe("abcd");
      expect(t.pointer, `cut at ${i}`).toEqual([{ kind: "click", x: 9, y: 4 }, { kind: "down", x: 2, y: 3 }, { kind: "up", x: 2, y: 3 }]);
      t.input.close();
    }
  });

  it("counts the left button only, and only when it goes down", async () => {
    const t = terminal();
    t.tty.write("\u001b[<2;1;1M\u001b[<1;1;1M\u001b[<32;1;1M\u001b[<35;1;1M\u001b[<0;1;1m");
    await wait(5);
    expect(t.pointer).toEqual([]);
    expect(t.typed()).toBe("");
  });
});

describe("keys", () => {
  it("come through as they were, Esc on its own included", async () => {
    for (const key of ["\u001b", "\u001b[A", "\u001b[5~", "\u001bOP", "\u001bx", "é", "修", "\u001b[200~two\nlines\u001b[201~"]) {
      const t = terminal();
      for (const byte of Buffer.from(key)) t.tty.write(Buffer.from([byte]));
      await wait(30);
      expect(t.typed()).toBe(key);
      t.input.close();
    }
  });
});

describe("the color behind the text", () => {
  it("is read from the answer, which is then not taken for typing", async () => {
    const answer = "\u001b]11;rgb:ffff/ffff/f0f0\u001b\\\u001b[?62;22c";
    for (let i = 1; i < answer.length; i++) {
      const t = terminal();
      const asked = t.input.background(500);
      t.tty.write(answer.slice(0, i));
      await wait(1);
      t.tty.write(`${answer.slice(i)}q`);
      expect(await asked, `cut at ${i}`).toEqual([1, 1, 0xf0 / 0xff]);
      await wait(20);
      expect(t.typed(), `cut at ${i}`).toBe("q");
      t.input.close();
    }
  });

  it("is given up on soon, and a late answer still does no harm", async () => {
    const t = terminal();
    const start = Date.now();
    expect(await t.input.background(50)).toBeNull();
    expect(Date.now() - start).toBeLessThan(200);
    t.tty.write("\u001b]11;rgb:00/00/00\u0007\u001b[?1;2cx");
    await wait(20);
    expect(t.typed()).toBe("x");
  });

  it("is null at once from a terminal that answers only the other question", async () => {
    const t = terminal();
    const asked = t.input.background(5000);
    t.tty.write("\u001b[?1;2c");
    expect(await asked).toBeNull();
  });

  it("decides between dark and light", () => {
    expect(modeFor(readRgb("rgb:1e1e/1e1e/2e2e")!)).toBe("dark");
    expect(modeFor(readRgb("rgb:00/2b/36")!)).toBe("dark"); // Solarized dark
    expect(modeFor(readRgb("rgb:fdfd/f6f6/e3e3")!)).toBe("light"); // Solarized light
    expect(modeFor(readRgb("rgb:f/f/f")!)).toBe("light");
    expect(readRgb("cornflowerblue")).toBeNull();
    expect([modeFromEnv({ COLORFGBG: "0;15" }), modeFromEnv({ COLORFGBG: "15;default;0" }), modeFromEnv({})]).toEqual(["light", "dark", null]);
  });
});
