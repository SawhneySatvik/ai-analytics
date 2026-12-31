// The text inside a share link: it says what the cards say, and nothing else gets in.

import { describe, expect, it } from "vitest";

import { rng } from "../scripts/synth";
import { SIZE_IDS } from "@/lib/cards";
import { decodeYear, encodeYear, MAX_CODE, MAX_DAYS } from "@/lib/cards/code";
import { poster } from "@/lib/cards/poster";
import { toShared, type SharedYear } from "@/lib/cards/shared";
import { versus, versusCard } from "@/lib/cards/versus";
import { fmtCompact } from "@/lib/format";
import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import { pct } from "@/lib/tokenYear/words";
import { hostileSnapshot, leaks } from "./support/hostile";
import { CHARS, reseal, someone } from "./support/people";

const people = Array.from({ length: 400 }, (_, i) => someone(i + 1));

describe("a year in a link", () => {
  it("reads back as every figure a card prints", () => {
    for (const s of people) {
      const back = decodeYear(encodeYear(s)!)!;
      const print = (x: SharedYear) => ({ ...x, tokens: fmtCompact(x.tokens), busiestTokens: fmtCompact(x.busiestTokens), lateShare: pct(x.lateShare), cacheHitRate: pct(x.cacheHitRate) });
      expect(print(back)).toEqual(print(s));
    }
  });

  it("settles after one trip, so a card made from a link is the card it came from", () => {
    for (const s of people.slice(0, 40)) {
      const once = decodeYear(encodeYear(s)!)!;
      expect(decodeYear(encodeYear(once)!)).toEqual(once);
    }
    const y = buildTokenYear(hostileSnapshot(), parsePeriod("2026", Date.UTC(2026, 11, 31, 20))!);
    const local = toShared(y, "ana")!;
    expect(poster(decodeYear(encodeYear(local)!)!, "wide", "x")).toBe(poster(local, "wide", "x"));
  });

  it("is short, and fits any URL", () => {
    const longest = Math.max(...people.map((s) => encodeYear(s)!.length));
    expect(longest).toBeLessThanOrEqual(MAX_CODE);
    expect(MAX_CODE).toBeLessThan(420);
    const days = Array.from({ length: MAX_DAYS }, () => ({ level: 31, late: true }));
    const full = encodeYear({ ...people[0], handle: "fifteen_letters", period: "2028", start: "2028-01-01", complete: true, days, tokens: 1e6, busiestTokens: 1e6 })!;
    expect(full.length).toBe(MAX_CODE);
    expect(decodeYear(full)).toMatchObject({ handle: "fifteen_letters", activeDays: MAX_DAYS });
    for (const s of people) expect(encodeYear(s)).toMatch(/^1[A-Za-z0-9_-]+$/);
  });

  it("holds months and leap years, and says no to anything longer", () => {
    const base = people.find((s) => !s.complete)!;
    const days = (n: number) => Array.from({ length: n }, () => ({ level: 31, late: false }));
    const span = (period: string, start: string, n: number, complete = true) => encodeYear({ ...base, handle: null, period, start, days: days(n), complete, tokens: 1e6, busiestTokens: 1e6 });
    expect(decodeYear(span("2028", "2028-01-01", 366)!)).toMatchObject({ last: "2028-12-31", activeDays: 366, streak: 366 });
    expect(decodeYear(span("2026-02", "2026-02-01", 28)!)).toMatchObject({ period: "2026-02", last: "2026-02-28" });
    expect(decodeYear(span("last-90d", "2026-10-03", 90)!)).toMatchObject({ period: "last-90d" });
    expect(span("last-400d", "2025-10-03", MAX_DAYS + 1)).toBeNull();
    // More days than the period has.
    expect(decodeYear(span("2026-02", "2026-02-01", 29)!)).toBeNull();
    expect(decodeYear(span("2027", "2027-01-01", 366)!)).toBeNull();
    expect(decodeYear(span("last-10d", "2026-10-03", 11)!)).toBeNull();
    // Outside it, or not starting where a card would.
    expect(decodeYear(span("2026", "2025-12-31", 10, false)!)).toBeNull();
    expect(decodeYear(span("2026", "2026-01-05", 10, true)!)).toBeNull();
  });

  it("carries nothing private, whatever the history held", () => {
    const y = buildTokenYear(hostileSnapshot(), parsePeriod("2026", Date.UTC(2026, 11, 31, 20))!);
    const code = encodeYear(toShared(y, "ana")!)!;
    expect(leaks(code)).toEqual([]);
    expect(leaks(Buffer.from(code, "base64url").toString("latin1"))).toEqual([]);
    // Everything but the version, check and days: the fields listed at the top of code.ts.
    expect(code.length).toBe(1 + 2 + 24 + "ana".length + toShared(y)!.days.length);

    const more = toShared(buildTokenYear(hostileSnapshot(true), y.period), "ana")!;
    const longer = encodeYear(more)!;
    expect(leaks(longer)).toEqual([]);
    expect(leaks(Buffer.from(longer, "base64url").toString("latin1"))).toEqual([]);
    // And two figures, how far in the first day is, and one character for every six days.
    expect(longer.length).toBe(1 + 2 + 24 + "ana".length + 7 + Math.ceil(more.days.length / 6) + more.days.length);
  });
});

describe("a link that is not ours", () => {
  const good = encodeYear(people[0])!;
  const forge = (over: Partial<SharedYear>) => encodeYear({ ...decodeYear(good)!, ...over });

  it("is refused when it lost its end, gained one, or changed on the way", () => {
    let passed = 0;
    for (let i = 0; i < good.length; i++) {
      expect(decodeYear(good.slice(0, i))).toBeNull();
      const other = CHARS[(CHARS.indexOf(good[i]) + 7) % 64];
      if (decodeYear(good.slice(0, i) + other + good.slice(i + 1))) passed++;
    }
    // Two characters of check let about one change in four thousand through.
    expect(passed).toBeLessThanOrEqual(1);
    expect(decodeYear(good + "A")).toBeNull();
  });

  it("cannot carry a figure that could not be, even with a valid check", () => {
    expect(forge({ tokens: 1e15 * 0.9 })).not.toBeNull();
    for (const over of [
      { tokens: 9e14, busiestTokens: 1000 },
      { tokens: 1000, busiestTokens: 9e14 },
      { busiestTokens: 0, tokens: 0 },
      { models: 0 },
      { days: people[0].days.map((d) => ({ ...d, level: Math.min(d.level, 30) })) },
      { days: people[0].days.map(() => ({ level: 0, late: false })) },
      { handle: "way_too_long_for_a_handle" },
      { handle: "a-b" },
    ] as Partial<SharedYear>[]) {
      expect(decodeYear(forge(over) ?? ""), JSON.stringify(over).slice(0, 60)).toBeNull();
    }
  });

  it("never throws, and whatever it accepts can be drawn", () => {
    const r = rng(99);
    const any = (n: number) => Array.from({ length: n }, () => CHARS[Math.floor(r() * 64)]).join("");
    const inputs = [
      "", "1", "2" + good.slice(1), "<script>alert(1)</script>", "../../etc/passwd", "%00", "1" + "A".repeat(500_000), "1é", good.toLowerCase(), "constructor", "__proto__",
      ...Array.from({ length: 3000 }, () => `1${any(Math.floor(r() * MAX_CODE))}`),
      // Valid checks around random fields, which is what someone forging links would send.
      ...Array.from({ length: 3000 }, () => {
        const i = 3 + Math.floor(r() * (good.length - 3));
        return reseal(good.slice(0, i) + any(1 + Math.floor(r() * 4)) + good.slice(i + 1 + Math.floor(r() * 4)));
      }),
    ];
    let accepted = 0;
    for (const input of inputs) {
      const s = decodeYear(input);
      if (!s) continue;
      accepted++;
      if (accepted % 12) continue;
      for (const size of SIZE_IDS) {
        expect(poster(s, size, "npx agentmon year")).not.toMatch(/NaN|undefined|Infinity/);
        expect(versusCard(s, people[1], size, "npx agentmon year")).not.toMatch(/NaN|undefined|Infinity/);
      }
      expect(versus(s, people[2]).rounds).toHaveLength(7);
    }
    // Enough got through for the drawing above to mean something.
    expect(accepted).toBeGreaterThan(100);
    for (const bad of [null, undefined, 1, {}, []]) expect(decodeYear(bad as unknown as string)).toBeNull();
  });
});
