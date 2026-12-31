import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { LOOKS, THEME_CSS } from "@/lib/themes";

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe.each(LOOKS.map((l) => [l.name, l.colors] as const))("%s", (_, c) => {
  it("has text that can be read on every surface", () => {
    for (const ground of [c.bg, c.panel]) {
      for (const [name, ink] of Object.entries({ fg: c.fg, muted: c.muted, accent: c.accent, good: c.good, warn: c.warn, bad: c.bad })) {
        expect(contrast(ink, ground), `${name} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("has marks and edges of controls that can be told from the page and from each other", () => {
    expect(contrast(c.rest, c.bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(c.accent, c.rest)).toBeGreaterThanOrEqual(1.5);
  });
});

it("uses only colours a look defines", () => {
  const css = readFileSync("src/web/style.css", "utf8");
  expect(css.match(/#[0-9a-f]{3,8}\b(?![^{]*\{)/gi) ?? []).toEqual([]);
  const own = new Set([...css.matchAll(/(--[a-z-]+):/g)].map((m) => m[1]));
  for (const [, name] of css.matchAll(/var\((--[a-z-]+)/g)) expect(own.has(name) || THEME_CSS.includes(`${name}:`), name).toBe(true);
});
