import { describe, expect, it } from "vitest";

import { TYPE_WORDS } from "@core/tokenYear/words";
import { letters } from "../src/pixelFont.js";

const drawn = (text: string, width: number, height: number) => letters(text, width, height)!.map((row) => row.map((on) => (on ? "#" : ".")).join(""));

describe("the pixel font", () => {
  it("has every letter a type name or a total needs", () => {
    for (const { name } of Object.values(TYPE_WORDS)) for (const word of name.replace(/^The /, "").toUpperCase().split(" ")) expect(letters(word, 72, 7), word).not.toBeNull();
    for (const total of ["950", "1.97B", "46.1B", "303M", "8.12K", "456789"]) expect(letters(total, 72, 9), total).not.toBeNull();
  });

  it("keeps every sign apart from every other at its smallest", () => {
    const signs = [..."0123456789ABCDEFGHIKLMNPRSTU"];
    expect(new Set(signs.map((c) => drawn(c, 5, 7).join("\n"))).size).toBe(signs.length);
  });

  it("never grows past the room it was given, and grows letters alike", () => {
    for (let width = 26; width < 130; width++)
      for (const height of [7, 9, 14, 23]) {
        const rows = drawn("88", width, height);
        expect(rows.length).toBeLessThanOrEqual(height);
        expect(new Set(rows.map((r) => r.length)).size).toBe(1);
        expect(rows[0].length).toBeLessThanOrEqual(width);
        // Mirrored, two equal eights are themselves: both grew the same way on both sides.
        if (height >= 9) for (const r of rows) expect([...r].reverse().join("")).toBe(r);
      }
  });

  it("gives up when there is no room, or no such letter", () => {
    expect(letters("LAMPLIGHTER", 40, 20)).toBeNull();
    expect(letters("1.97B", 90, 6)).toBeNull();
    expect(letters("café", 90, 20)).toBeNull();
  });
});
