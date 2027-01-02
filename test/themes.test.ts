import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

import { AUTO_LOOKS, LOOKS, MOVED_LOOKS, THEME_CSS, THEME_KEY, THEME_SCRIPT, VISIT_KEY } from "@/lib/themes";

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex: string) => {
  const [r, g, b] = channels(hex).map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** What a colour looks like over another when it is `part` there. */
const over = (ink: string, ground: string, part: number) => `#${channels(ink).map((v, i) => Math.round(v * part + channels(ground)[i] * (1 - part)).toString(16).padStart(2, "0")).join("")}`;
const landOf = (id: string) => new RegExp(`data-theme="${id}"\\]\\{[^}]*--land:(#[0-9A-Fa-f]{6})`).exec(THEME_CSS)![1];

it("has nine looks, three of them in sight, one for light computers and one for dark ones", () => {
  expect(LOOKS.map((l) => l.id)).toEqual(["model", "dark", "city", "plain", "blueprint", "night", "print", "hatch", "tune"]);
  expect(LOOKS.filter((l) => "lead" in l && l.lead).map((l) => l.id)).toEqual(["model", "dark", "city"]);
  expect(AUTO_LOOKS).toEqual({ light: "model", dark: "dark" });
  expect(THEME_CSS).toMatch(/@media \(prefers-color-scheme: ?dark\)/);
});

describe.each(LOOKS.map((l) => [l.name, l] as const))("%s", (_, { id, colors: c }) => {
  it("has text that can be read on every surface", () => {
    for (const ground of [c.bg, c.panel]) {
      for (const [name, ink] of Object.entries({ fg: c.fg, muted: c.muted, accent: c.accent, good: c.good, warn: c.warn, bad: c.bad })) {
        expect(contrast(ink, ground), `${name} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onSpot, c.spot), "on a chosen row").toBeGreaterThanOrEqual(4.5);
    // The months and the end of the front page stand on what the picture stands on.
    for (const [name, ink] of Object.entries({ fg: c.fg, muted: c.muted })) expect(contrast(ink, landOf(id)), `${name} on the ground of the picture`).toBeGreaterThanOrEqual(4.5);
    // Some of the front page is the other way around, with its smaller text a little fainter (.86 and more in landing/style.ts).
    expect(contrast(over(c.bg, c.fg, 0.86), c.fg), "small text the other way around").toBeGreaterThanOrEqual(4.5);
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

describe("which look a page opens in", () => {
  /** Runs the script of the page's head, before anything is drawn. */
  function open(search: string, kept: Record<string, string> = {}, visit: Record<string, string> = {}, blocked = false) {
    const store = (o: Record<string, string>) => ({ getItem: (k: string) => { if (blocked) throw new Error("no"); return o[k] ?? null; }, setItem: (k: string, v: string) => { if (blocked) throw new Error("no"); o[k] = v; } });
    const root = { dataset: {} as Record<string, string>, classList: { add: () => {} } };
    runInNewContext(THEME_SCRIPT, { document: { documentElement: root }, location: { search }, localStorage: store(kept), sessionStorage: store(visit), URLSearchParams });
    return { look: root.dataset.theme, kept, visit };
  }

  it("is the computer's own until one is chosen, and then that one", () => {
    expect(open("").look).toBeUndefined();
    expect(open("", { [THEME_KEY]: "hatch" }).look).toBe("hatch");
    expect(open("", { [THEME_KEY]: "system" }).look).toBeUndefined();
    expect(open("", {}, {}, true).look).toBeUndefined();
  });

  it("is the one in the address for this visit, and what was chosen before stays chosen", () => {
    const first = open("?look=city", { [THEME_KEY]: "dark" });
    expect([first.look, first.kept]).toEqual(["city", { [THEME_KEY]: "dark" }]);
    // The next page of the same visit, and the next visit.
    expect(open("", first.kept, first.visit).look).toBe("city");
    expect(open("", first.kept).look).toBe("dark");
    expect(open("?look=city", {}, {}, true).look).toBe("city");
  });

  it("is never one that does not exist", () => {
    for (const bad of ["?look=nope", "?look=", "?look=__proto__", "?look=constructor", '?look="><script>']) expect(open(bad).look, bad).toBeUndefined();
    for (const bad of ["__proto__", "toString", "x"]) expect(open("", { [THEME_KEY]: bad }).look, bad).toBeUndefined();
  });

  it("takes an old look to the one it became, and keeps that", () => {
    expect(MOVED_LOOKS).toEqual({ midnight: "dark", nord: "dark", mono: "dark", paper: "model", solar: "model", rose: "model" });
    for (const [from, to] of Object.entries(MOVED_LOOKS)) {
      const { look, kept } = open("", { [THEME_KEY]: from });
      expect([look, kept[THEME_KEY]]).toEqual([to, to]);
    }
    expect(VISIT_KEY).not.toBe(THEME_KEY);
  });
});

describe("how a look arrives", async () => {
  const [W, H] = [1440, 900];
  const query = { matches: false, addEventListener: () => {} };
  vi.stubGlobal("document", { documentElement: { dataset: {} }, fonts: {} });
  vi.stubGlobal("matchMedia", () => query);
  vi.stubGlobal("innerWidth", W);
  vi.stubGlobal("innerHeight", H);
  vi.stubGlobal("addEventListener", () => {});
  const { arrival } = await import("@/web/looks");

  /** Whether a place on the page is already in the new look. */
  function there(clip: string, x: number, y: number): boolean {
    const circle = /^circle\(([\d.]+)px at ([\d.]+)px ([\d.]+)px\)$/.exec(clip);
    if (circle) return Math.hypot(x - +circle[2], y - +circle[3]) <= +circle[1];
    const unit = clip.includes("%") ? [W / 100, H / 100] : [1, 1];
    const points = clip.slice("polygon(".length, -1).split(",").map((p) => p.split(" ").map((v, i) => parseFloat(v) * unit[i]));
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [[a, b], [c, d]] = [points[i], points[j]];
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
    }
    return inside;
  }
  const spots = Array.from({ length: 40 * 25 }, (_, i) => [((i % 40) + 0.5) * (W / 40), (Math.floor(i / 40) + 0.5) * (H / 25)] as const);
  const PRESS = [900, 850] as const;
  const covered = (clip: string) => spots.filter(([x, y]) => there(clip, x, y)).length / spots.length;

  it.each(LOOKS.map((l) => l.id))("%s: from nothing to the whole page, without going back, in the time there is", (id) => {
    for (const quick of [false, true]) {
      const { frames, ms } = arrival(id, ...PRESS, quick);
      const part = frames.map((f) => covered(f.clipPath as string));
      expect(part[0]).toBeLessThan(0.03);
      expect(part.at(-1)).toBe(1);
      for (let i = 1; i < part.length; i++) expect(part[i], `frame ${i}`).toBeGreaterThanOrEqual(part[i - 1]);
      expect(quick ? ms === 250 : ms >= 750 && ms <= 950).toBe(true);
      // A browser only draws what lies between two frames if they have as many corners. Hatch goes in steps.
      if (id !== "hatch") expect(new Set(frames.map((f) => (f.clipPath as string).split(",").length)).size).toBe(1);
      else expect(frames.every((f) => f.easing === "step-end")).toBe(true);
    }
  });

  it("has an edge of its own in every look", () => {
    const half = LOOKS.map(({ id }) => {
      const { frames } = arrival(id, ...PRESS, false);
      const clip = frames.map((f) => f.clipPath as string).reduce((best, c) => (Math.abs(covered(c) - 0.5) < Math.abs(covered(best) - 0.5) ? c : best));
      return spots.map(([x, y]) => (there(clip, x, y) ? 1 : 0)).join("");
    });
    for (const [i, a] of half.entries()) for (const b of half.slice(i + 1)) expect([...a].filter((v, k) => v !== b[k]).length / a.length).toBeGreaterThan(0.05);
  });
});
