import { describe, expect, it } from "vitest";
import { commandFor, HANDLE, renderCard, SIZE_IDS, SIZES, TEMPLATES, toShared, type SharedYear } from "../src/lib/cards";
import { drawSwell, TOP_LEVEL } from "../src/lib/cards/lettering";
import { PALETTES } from "../src/lib/cards/palette";
import { dollars } from "../src/lib/cards/parts";
import { itemise } from "../src/lib/cards/receipt";
import { dayAt, dayLevel } from "../src/lib/cards/shared";
import { canDraw, measure, wrap } from "../src/lib/cards/type";
import { evidence } from "../src/lib/cards/twist";
import { axisPosition } from "../src/lib/cards/typeCard";
import { BOARD, boardColours, palettesFor, versus, versusAlt, versusCard } from "../src/lib/cards/versus";
import { buildTokenYear } from "../src/lib/tokenYear/build";
import { parsePeriod } from "../src/lib/tokenYear/period";
import type { AgentTypeId, TokenYear } from "../src/lib/tokenYear/types";
import { roastLines, twistWords, TYPE_WORDS } from "../src/lib/tokenYear/words";
import { hostileSnapshot, leaks } from "./support/hostile";

const year = (): TokenYear => buildTokenYear(hostileSnapshot(), parsePeriod("2026")!);

/** A made-up year with the parts of interest replaced. */
function vary(change: (y: TokenYear) => void): TokenYear {
  const y = structuredClone(year());
  change(y);
  return y;
}
const shared = (over: Partial<SharedYear> = {}): SharedYear => ({ ...toShared(year(), "ana")!, ...over });

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const distance = (a: string, b: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

describe("palettes", () => {
  for (const [type, p] of Object.entries(PALETTES)) {
    it(`${type}: text and both bar colours stand out`, () => {
      expect(contrast(p.ink, p.paper)).toBeGreaterThanOrEqual(7);
      expect(contrast(p.day, p.paper)).toBeGreaterThanOrEqual(3);
      expect(contrast(p.night, p.paper)).toBeGreaterThanOrEqual(3);
      expect(contrast(p.gone, p.paper)).toBeGreaterThanOrEqual(3);
      // Bars must not be mistaken for the lettering they stand on.
      for (const bar of [p.day, p.night]) expect(distance(bar, p.ink)).toBeGreaterThan(100);
      expect(distance(p.day, p.night)).toBeGreaterThan(100);
    });
  }
});

describe("every card in every size", () => {
  const rival = shared({ handle: "Rival_15_chars_" });
  for (const { id } of TEMPLATES) {
    for (const size of SIZE_IDS) {
      it(`${id}, ${size}`, () => {
        const card = renderCard(id, year(), { size, handle: "ana", rival })!;
        const { w, h } = SIZES[size];
        expect(card.svg).toContain(`viewBox="0 0 ${w} ${h}"`);
        expect(card.svg).not.toMatch(/NaN|undefined|Infinity/);
        // Outlines only: no fonts to miss, nothing to load, nothing to run.
        expect(card.svg).not.toMatch(/<text|<image|<script|<foreignObject|href=|url\(/);
        expect(card.svg.length).toBeLessThan(200_000);
        expect(leaks(card)).toEqual([]);
      });
    }
    it(`${id} has a text alternative and a post that fits`, () => {
      const card = renderCard(id, year(), { size: "wide", handle: "Fifteen_letters", rival })!;
      expect(card.alt.length).toBeGreaterThan(40);
      expect(card.post.length).toBeLessThan(280);
      expect(card.post).toContain("npx agentmon year");
      expect(card.post).not.toMatch(/undefined|NaN|\u2014/);
    });
  }

  it("draws nothing for an empty period, and no Versus without a rival", () => {
    expect(renderCard("poster", buildTokenYear(hostileSnapshot(), parsePeriod("2019")!), { size: "wide" })).toBeNull();
    expect(renderCard("versus", year(), { size: "wide" })).toBeNull();
  });

  it("prints one command, which makes every card", () => {
    expect(commandFor("2026")).toBe("npx agentmon year");
    expect(commandFor("2026-10")).toBe("npx agentmon month");
    for (const id of ["2026", "2026-10"]) expect(canDraw(commandFor(id))).toBe(true);
  });
});

describe("the same picture for everyone", () => {
  it("draws every active day, and only those", () => {
    const y = year();
    const s = toShared(y)!;
    expect(s.days.filter((d) => d.level > 0)).toHaveLength(y.totals.activeDays);
    s.days.forEach((d, i) => expect(d.level > 0).toBe((y.days.find((x) => x.date === dayAt(s, i))?.tokens ?? 0) > 0));
  });

  it("draws bars that add up to the printed total", () => {
    const s = toShared(year())!;
    const bars = s.days.reduce((n, d) => n + d.level, 0) / TOP_LEVEL;
    expect((bars * s.busiestTokens) / s.tokens).toBeCloseTo(1, 1);
  });

  it("gives the full height to the busiest day alone", () => {
    expect(dayLevel(100, 100)).toBe(TOP_LEVEL);
    expect(dayLevel(99.99, 100)).toBe(TOP_LEVEL - 1);
    expect(dayLevel(1, 1e12)).toBe(1);
    expect(dayLevel(0, 100)).toBe(0);
  });

  it("puts every bar on one scale, so a taller day is a busier day", () => {
    const days = [31, 4, 12, 1, 30, 22, 0, 9].map((level) => ({ level, late: false }));
    const { tips } = drawSwell("1.97B", days, { x: 0, width: 800, base: 500, low: 100, rise: 200 });
    // Levels that clear the letters keep their order.
    const clear = days.map((d, i) => ({ ...d, y: tips[i].y })).filter((d) => d.level >= 22).sort((a, b) => b.level - a.level);
    expect(clear.map((d) => d.y)).toEqual([...clear.map((d) => d.y)].sort((a, b) => a - b));
    expect(Math.min(...tips.map((t) => t.y))).toBeCloseTo(500 - 300, 0);
  });

  it("has lettering for every figure and every type name", () => {
    const words = [...Object.values(TYPE_WORDS).map((t) => t.name.replace(/^The /, "").toUpperCase()), "0123456789.KMBT", "$1,848"];
    for (const w of words) expect(() => drawSwell(w, [{ level: 1, late: false }], { x: 0, width: 100, base: 100, low: 50, rise: 10 })).not.toThrow();
    expect(() => drawSwell("é", [], { x: 0, width: 1, base: 1, low: 1, rise: 1 })).toThrow();
  });
});

describe("receipt", () => {
  it("adds up to the cent, however the lines round", () => {
    const y = vary((v) => {
      const m = v.models[0];
      v.models = [1.005, 2.335, 3.336, 0.004, 0.333, 0.333, 0.334, 7.7777, 1.1].map((listPrice, i) => ({ ...m, key: `m${i}`, label: `Model ${i}`, listPrice }));
      v.totals.listPrice = v.models.reduce((n, x) => n + x.listPrice!, 0);
    });
    for (const rows of [2, 4, 6, 20]) {
      const { items, total } = itemise(y, rows);
      expect(items.length).toBeLessThanOrEqual(rows);
      expect(items.reduce((n, i) => n + (i.cents ?? 0), 0)).toBe(total);
      expect(total).toBe(Math.round(y.totals.listPrice * 100));
    }
  });

  it("draws no receipt when no model has a price, because $0.00 would be false", () => {
    const y = vary((v) => {
      v.models = v.models.map((m) => ({ ...m, listPrice: null }));
      v.totals.listPrice = v.totals.listPriceUncached = 0;
    });
    expect(itemise(y, 6).items.every((i) => i.cents === null)).toBe(true);
    for (const size of SIZE_IDS) expect(renderCard("receipt", y, { size })).toBeNull();
    expect(renderCard("poster", y, { size: "wide" })).not.toBeNull();
  });

  it("names the gap when only some models have a price", () => {
    const y = vary((v) => { v.totals.listPrice -= v.models[0].listPrice ?? 0; v.models[0].listPrice = null; });
    const { items, total } = itemise(y, 6);
    expect(items.reduce((n, i) => n + (i.cents ?? 0), 0)).toBe(total);
    const card = renderCard("receipt", y, { size: "wide" })!;
    expect(card.alt).toContain("no public price");
    expect(card.post).toContain("at least $");
    expect(card.svg).not.toContain("NaN");
  });

  it("never says it was paid", () => {
    const card = renderCard("receipt", year(), { size: "tall" })!;
    expect(card.alt).toContain("not a bill");
    expect(card.post).toContain("not my bill");
  });

  it("writes dollars that fit the lettering", () => {
    expect([1.04, 112.4, 1847.96, 24624.81, 1_234_567].map(dollars)).toEqual(["$1.04", "$112", "$1,848", "$24.6K", "$1.23M"]);
  });
});

describe("plot twist", () => {
  it("has a picture for every fact, and lights what the sentence is about", () => {
    const y = year();
    const s = toShared(y)!;
    const [from, to] = [dayAt(s, 0), dayAt(s, 4)];
    const values = { date: from, from, back: to, to, days: 2, active: 5, share: 0.4, ratio: 60, hour: 9, times: 3, models: 4, model: "x", tokens: 5, replies: 100, minutes: 9, hours: 15, oneIn: 5 };
    const ids = ["singleDay", "oneDay", "halfInDays", "lateBloom", "vanished", "afterMidnight", "weekends", "oneHour", "longestRun", "helpers", "bothSides", "loyal", "switches", "unbroken", "roundTheClock", "rereading"] as const;
    for (const id of ids) {
      const e = evidence({ id, score: 1, values }, y, s);
      if (e.kind === "bars") expect(e.levels.some((_, i) => e.on(i)), id).toBe(true);
      else expect(e.parts.reduce((n, p) => n + p.share, 0), id).toBeCloseTo(1, 5);
      const card = renderCard("twist", vary((v) => void (v.twists = [{ id, score: 1, values }])), { size: "wide" })!;
      expect(card.svg, id).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
});

describe("type", () => {
  it("puts the cut-off in the middle", () => {
    expect(axisPosition({ id: "leash", value: 15, high: true })).toBeCloseTo(0.5);
    expect(axisPosition({ id: "clock", value: 0.35, high: true })).toBeCloseTo(0.5);
    expect(axisPosition({ id: "clock", value: 0, high: false })).toBeGreaterThan(0);
    expect(axisPosition({ id: "leash", value: 1e6, high: true })).toBeLessThan(1);
  });

  it("fits every name on every size", () => {
    for (const id of Object.keys(TYPE_WORDS) as AgentTypeId[])
      for (const size of SIZE_IDS) {
        const card = renderCard("type", vary((v) => void (v.type!.id = id)), { size, handle: "Fifteen_letters" })!;
        expect(card.svg).not.toMatch(/NaN|undefined/);
        expect(card.alt).toContain(TYPE_WORDS[id].name);
      }
  });
});

describe("versus", () => {
  it("counts the rounds it shows", () => {
    const v = versus(shared(), shared({ handle: "bo", tokens: 1, streak: 99, lateShare: 0.01 }));
    expect(v.rounds).toHaveLength(7);
    expect(v.a).toBe(v.rounds.filter((r) => r.winner === "a").length);
    expect(v.b).toBe(v.rounds.filter((r) => r.winner === "b").length);
  });

  it("calls figures that read the same a tie", () => {
    const v = versus(shared({ cacheHitRate: 0.951 }), shared({ cacheHitRate: 0.954 }));
    expect(v.rounds.every((r) => r.winner === 0)).toBe(true);
    expect(v.line).toBe("Dead heat: @ana 0, @ana 0");
  });

  it("swaps sides without changing the result", () => {
    const [a, b] = [shared({ streak: 5, models: 9 }), shared({ handle: "bo", streak: 7, tokens: 9e9 })];
    const [x, y] = [versus(a, b), versus(b, a)];
    expect([x.a, x.b]).toEqual([y.b, y.a]);
    expect(x.line).toBe(y.line);
  });

  it("counts days off over the dates it prints, not up to today", () => {
    // Ten days on the calendar, active on the first five; the last five are still to come.
    const days = Array.from({ length: 10 }, (_, i) => ({ level: i < 5 && i !== 2 ? 9 : 0, late: false }));
    const s = shared({ start: "2026-12-01", first: "2026-12-01", last: "2026-12-05", days, activeDays: 4, gaps: false });
    expect(versus(s, shared({ handle: "bo" })).rounds.find((r) => r.label === "Touched grass")!.a).toBe("20%");
  });

  it("puts the winner first, whoever made the card", () => {
    const [win, lose] = [shared({ handle: "win", streak: 99, models: 40 }), shared({ handle: "lose", streak: 1, models: 1 })];
    const mine = versusCard(win, lose, "wide", "x");
    expect(versusCard(lose, win, "wide", "x")).toBe(mine);
    expect(versusAlt(lose, win)).toMatch(/^@win beats @lose, 2 to 0/);
  });

  it("does not call missing logs days off", () => {
    const v = versus(shared({ gaps: true, activeDays: 1 }), shared({ handle: "bo" }));
    expect(v.rounds.find((r) => r.label === "Touched grass")).toMatchObject({ a: "unknown", winner: 0 });
  });

  it("has one round about volume and is won without it", () => {
    const big = shared({ tokens: 9e12, streak: 1, cacheHitRate: 0.1, lateShare: 0.9 });
    const small = shared({ handle: "bo", tokens: 1000, streak: 9, cacheHitRate: 0.95, lateShare: 0.05 });
    expect(versus(big, small).line).toMatch(/^@bo beats @ana/);
  });
});

describe("words", () => {
  it("speaks as the person on a card, and to them elsewhere", () => {
    const y = year();
    expect(renderCard("twist", y, { size: "wide" })!.alt).not.toMatch(/\b[Yy]our?\b/);
    expect(twistWords({ id: "vanished", score: 1, values: { days: 20, from: "2026-07-01", back: "2026-07-22" } }).headline).toBe("You vanished for 20 days.");
    expect(twistWords({ id: "vanished", score: 1, values: { days: 20, from: "2026-07-01", back: "2026-07-22" } }, "me").headline).toBe("I vanished for 20 days.");
  });

  it("teases nobody for a habit they do not have, and does not tell everyone one joke", () => {
    const calm = vary((y) => { y.totals.prompts = 259; y.totals.activeDays = 28; });
    expect(roastLines(calm).join(" ")).not.toMatch(/keyboard|punctuation/);
    const firsts = new Set(Array.from({ length: 40 }, (_, i) => roastLines(vary((y) => { y.totals.activeDays = 28; y.totals.tokens += i * 7; }))[0]));
    expect(firsts.size).toBeGreaterThanOrEqual(3);
  });
  it("writes three roast lines that are true of the year", () => {
    const lines = roastLines(year());
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l).not.toMatch(/NaN|undefined|\u2014/);
  });

  it("takes only plain handles", () => {
    for (const ok of ["a", "Fifteen_letters", "x_1"]) expect(HANDLE.test(ok)).toBe(true);
    for (const bad of ["", "sixteen_letters_", "a b", "<b>", "é", "a\n"]) expect(HANDLE.test(bad)).toBe(false);
  });

  it("wraps text inside its width", () => {
    const lines = wrap("Long silence. One instruction. Then everything leaves the ground.", "bold", 40, 400);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(measure(l, "bold", 40)).toBeLessThanOrEqual(400);
  });

  it("never ends a line inside a name", () => {
    for (const [name, text] of [["Player one", "Dead heat: Player one 3, @leo 3"], ["Claude Code", "You keep Claude Code and Codex on the same days and hope"], ["Claude Code", "It was all Claude Code again"]]) {
      for (let width = 240; width < 900; width += 10) {
        const lines = wrap(text, "bold", 40, width);
        expect(lines.join(" ")).toBe(text);
        expect(lines.some((l) => l.includes(name)), `${width}: ${lines.join(" / ")}`).toBe(true);
      }
    }
  });
});

describe("two people on one card", () => {
  const types = Object.keys(PALETTES) as AgentTypeId[];
  it("gives each a colour that is readable and their own, for all 64 pairs", () => {
    for (const a of types) for (const b of types) {
      const [pa, pb] = palettesFor(a, b);
      const [ta, tb] = boardColours(pa, pb);
      expect(distance(ta, tb), `${a} against ${b}`).toBeGreaterThan(60);
      expect(pa.paper, `${a} against ${b}`).not.toBe(pb.paper);
      for (const c of [ta, tb]) expect(contrast(c, BOARD), `${a} against ${b}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
