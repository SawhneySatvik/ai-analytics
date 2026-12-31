// Rows of text: their width is counted in columns, not in characters.

import { describe, expect, it } from "vitest";

import { bar, dayBars } from "../src/ui/charts";
import { clean, clickAt, clip, ends, fit, line, lineWidth, pad, span, wrap, type Line } from "../src/ui/line";
import { themeOf } from "../src/ui/theme";
import { score } from "../src/ui/screens/overlays";

const text = (l: Line) => l.map((s) => s.text).join("");

describe("rows", () => {
  it("are cut and filled by the columns they take", () => {
    expect(clip("修复上传", 5)).toBe("修复…");
    expect(clip("👩‍👩‍👧‍👦👩‍👩‍👧‍👦", 3)).toBe("👩‍👩‍👧‍👦…");
    expect([pad("ab", 4), pad("ab", 4, true), pad("abcdef", 4), pad("修复", 3)]).toEqual(["ab  ", "  ab", "abc…", "修…"]);
    for (const width of [0, 1, 2, 7, 30]) expect(lineWidth(fit(line("one ", "修复 ", span("three", { bold: true })), width))).toBe(width);
    expect(text(ends(line("left"), line("right"), 12))).toBe("left   right");
    expect(text(ends(line("left"), line("right"), 9))).toBe("left     ");
    expect(text(ends(line("a rather long title"), line("$1"), 20))).toBe("a rather long t…  $1");
  });

  it("break between words, keep hard spaces, and cut only what cannot fit", () => {
    expect(wrap(line("one two three"), 8).map(text)).toEqual(["one two", "three"]);
    expect(wrap(line("a\u00a0\u00a0", " ", "one two three"), 9, 4).map(text)).toEqual(["a   one", "    two", "    three"]);
    expect(wrap(line("https://example.com/long"), 10).map(text)).toEqual(["https://ex", "ample.com/", "long"]);
    for (const l of wrap(line("修复上传竞态条件 ".repeat(5)), 9)) expect(lineWidth(l)).toBeLessThanOrEqual(9);
  });

  it("lose the codes that came with a title", () => {
    expect(clean("\u001b[31mred\u001b[0m\u001b]0;x\u0007 a\tb\u0000c \u202ed")).toBe("red a b c d");
  });

  it("know what a click lands on", () => {
    const l = line("ab", span("修复", undefined, { do: "enter" }), span("z", undefined, { do: "back" }));
    expect([0, 2, 5, 6, 7].map((x) => clickAt(l, x)?.do)).toEqual([undefined, "enter", "enter", "back", undefined]);
  });
});

describe("bars", () => {
  const theme = themeOf("dark");
  it("start at nothing and show anything above it", () => {
    expect(text(bar(theme, 0, 4))).toBe("    ");
    expect(text(bar(theme, 0.0001, 4))).toBe("╸   ");
    expect(text(bar(theme, 0.5, 4))).toBe("━━  ");
    expect(text(bar(theme, 1, 4))).toBe("━━━━");
  });

  it("keep quiet days, and say what a bar is when it is not a day", () => {
    const days = new Map([["2026-12-01", { cost: 2, tokens: 10 }], ["2026-12-04", { cost: 1, tokens: 90 }]]);
    const o = { days, first: "2026-12-01", last: "2026-12-04", height: 1, measure: "cost" } as const;
    expect(text(dayBars(theme, { ...o, width: 4 })[0])).toBe("█  ▄");
    expect(dayBars(theme, { ...o, width: 60 }).map(text).join("\n")).toContain("Most: $2.00, 1 Dec");
    expect(dayBars(theme, { ...o, first: "2026-01-01", width: 60 }).map(text).join("\n")).toContain("Each bar is a week");
  });
});

describe("finding", () => {
  it("puts a word at the start before one in the middle, and scattered letters last", () => {
    const names = ["billing-api", "the api", "a pile", "zebra"];
    expect(names.map((n) => [n, score("api", n)] as const).filter(([, n]) => n > -Infinity).sort((a, b) => b[1] - a[1]).map(([n]) => n)).toEqual(["the api", "billing-api", "a pile"]);
  });
});
