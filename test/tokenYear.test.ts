import { describe, expect, it } from "vitest";

import { fmtCompact } from "@/lib/format";
import { finalizeSnapshot } from "@/lib/snapshot";
import { mergeFiles } from "@/lib/sources/merge";
import { agentType, peakShare } from "@/lib/tokenYear/agentType";
import { buildTokenYear } from "@/lib/tokenYear/build";
import { defaultPeriod, parsePeriod } from "@/lib/tokenYear/period";
import { findTwists, tightest, type TwistFacts } from "@/lib/tokenYear/twists";
import { coverageDates, coverageNotes, pct, spanLabel, TYPE_WORDS, twistWords } from "@/lib/tokenYear/words";
import type { HistoryEntry } from "@/lib/types";
import { claudeFile, claudeUsage, codexFile, codexUsage, event, lines, prompt, reply } from "./support/logs";

const local = (day: string, hour = 12, minute = 0) => new Date(`${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`);
const NOW = local("2026-12-31").getTime();
const YEAR = parsePeriod("2026", NOW)!;

let id = 0;
interface Work {
  day: string;
  hour?: number;
  tokens?: number;
  replies?: number;
  prompts?: number;
  model?: string;
  session?: string;
}
/** One Claude Code session file per entry. */
const work = (w: Work) => {
  const at = local(w.day, w.hour);
  const rows: unknown[] = [];
  for (let i = 0; i < (w.prompts ?? 1); i++) rows.push(prompt("do it", { timestamp: at.toISOString() }));
  for (let i = 0; i < (w.replies ?? 1); i++) {
    rows.push(reply(`m${++id}`, claudeUsage({ in: w.tokens ?? 100 }), { model: w.model, line: { timestamp: new Date(at.getTime() + (i + 1) * 1000).toISOString() } }));
  }
  return claudeFile(`-work-shop/${w.session ?? `s${++id}`}.jsonl`, lines(...rows));
};
const year = (files: ReturnType<typeof work>[], history: HistoryEntry[] = [], period = YEAR) =>
  buildTokenYear(finalizeSnapshot([mergeFiles(files, { history })]), period);

describe("periods", () => {
  it("reads years, months and rolling spans, and ends them today", () => {
    expect(YEAR).toMatchObject({ from: "2026-01-01", to: "2026-12-31", days: 365, ongoing: true });
    expect(parsePeriod("2026-02", NOW)).toMatchObject({ label: "February 2026", from: "2026-02-01", to: "2026-02-28", days: 28, ongoing: false });
    expect(parsePeriod("last-365d", NOW)).toMatchObject({ from: "2026-01-01", to: "2026-12-31", days: 365 });
    expect(parsePeriod("last-7d", NOW)).toMatchObject({ from: "2026-12-25", days: 7 });
    expect(parsePeriod("2026", local("2026-03-10").getTime())).toMatchObject({ to: "2026-03-10", days: 69 });
    expect(parsePeriod("2028", NOW)!.days).toBe(0);
  });
  it("refuses anything else", () => {
    for (const bad of ["", "26", "2026-13", "2026-1", "last-0d", "last-99999d", "last-7", "1999", "2026 "]) expect(parsePeriod(bad, NOW), bad).toBeNull();
  });
  it("means the year that just ended until March", () => {
    expect(defaultPeriod(local("2027-01-04").getTime()).id).toBe("2026");
    expect(defaultPeriod(local("2027-03-01").getTime()).id).toBe("2027");
  });
});

describe("totals", () => {
  const y = year([
    work({ day: "2025-12-31", tokens: 999 }),
    work({ day: "2026-01-02", hour: 22, tokens: 10, replies: 3, prompts: 2 }),
    work({ day: "2026-01-03", hour: 9, tokens: 50 }),
    work({ day: "2026-01-05", hour: 4, tokens: 7, model: "claude-haiku-5-5" }),
  ]);
  it("counts the period and nothing outside it", () => {
    expect(y.totals).toMatchObject({ tokens: 87, replies: 5, prompts: 4, sessions: 3, projects: 1, activeDays: 3 });
    expect(y.days).toHaveLength(365);
    expect(y.days.reduce((n, d) => n + d.tokens, 0)).toBe(y.totals.tokens);
    expect(y.models.reduce((n, m) => n + m.tokens, 0)).toBe(y.totals.tokens);
  });
  it("knows evenings from mornings", () => {
    expect(y.days.filter((d) => d.tokens).map((d) => [d.date, d.late])).toEqual([["2026-01-02", 30], ["2026-01-03", 0], ["2026-01-05", 7]]);
    expect(y.hours[22]).toBe(2);
  });
  it("finds the streak and the busiest day", () => {
    expect(y.streak).toEqual({ days: 2, from: "2026-01-02", to: "2026-01-03" });
    expect(y.busiest?.date).toBe("2026-01-03");
  });
  it("is empty, not broken, for a period with nothing in it", () => {
    const none = year([], []);
    expect(none).toMatchObject({ type: null, busiest: null, twists: [], longestRun: null, coverage: { first: null, complete: false } });
    expect(spanLabel(none)).toBe("2026");
  });
});

describe("honest coverage", () => {
  it("says since when, and never a whole year, when logs start late", () => {
    const y = year([work({ day: "2026-11-18" }), work({ day: "2026-12-30" })]);
    expect(y.coverage).toMatchObject({ first: "2026-11-18", last: "2026-12-30", complete: false });
    expect(spanLabel(y)).toBe("since 18 Nov 2026");
    expect(coverageDates(y)).toBe("18 Nov to 30 Dec 2026");
  });
  it("names the year when logs reach its first week", () => {
    expect(spanLabel(year([work({ day: "2026-01-05" })]))).toBe("2026");
  });

  const typed = (day: string, n: number, display = "do it"): HistoryEntry[] =>
    Array.from({ length: n }, (_, i) => ({ source: "claude", display, timestamp: local(day).getTime() + i, project: "", sessionId: "deleted" }));

  it("counts prompts whose sessions were deleted, and says the total is short", () => {
    const y = year([work({ day: "2026-11-18" })], [...typed("2026-06-01", 40), ...typed("2026-06-01", 5, "/clear"), ...typed("2025-06-01", 9)]);
    expect(y.coverage).toMatchObject({ lostPrompts: 40, gaps: false });
    expect(coverageNotes(y)[0]).toContain("40 earlier prompts had their session logs deleted");
  });

  it("does not call someone absent while their logs were being deleted", () => {
    const files = [work({ day: "2026-01-02" }), work({ day: "2026-06-01" })];
    const gone = (y: ReturnType<typeof year>) => y.twists.some((t) => t.id === "vanished");
    expect(gone(year(files))).toBe(true);
    expect(gone(year(files, typed("2026-03-15", 3)))).toBe(false);
  });

  it("lists models without a price and tools whose logs start later", () => {
    const y = year([
      work({ day: "2026-02-01" }),
      codexFile("rollout-a.jsonl", { ...event("session_meta", { id: "a", cwd: "/w" }), timestamp: local("2026-05-01").toISOString() }, { ...event("turn_context", { model: "codex-auto-review" }), timestamp: local("2026-05-01").toISOString() }, { ...event("token_usage_record", { response_id: "r", usage: codexUsage(2_000_000, 0, 0) }), timestamp: local("2026-05-01").toISOString() }),
    ]);
    expect(coverageNotes(y).join(" ")).toMatch(/The first activity is 1 May for Codex.*1 Feb for Claude Code.*2\.00M tokens have no public price \(Codex Auto Review\)/s);
    expect(y.models[0].listPrice).toBeNull();
  });

  it("does not mention tools that all start within a week of the period", () => {
    const codex = (day: string) => {
      const timestamp = local(day).toISOString();
      return codexFile("rollout-a.jsonl", { ...event("session_meta", { id: "a", cwd: "/w" }), timestamp }, { ...event("turn_context", { model: "gpt-6-sol" }), timestamp }, { ...event("token_usage_record", { response_id: "r", usage: codexUsage(2_000, 0, 0) }), timestamp });
    };
    expect(coverageNotes(year([work({ day: "2026-01-01" }), codex("2026-01-06")]))).toEqual([]);
    expect(coverageNotes(year([work({ day: "2026-01-01" }), codex("2026-01-09")]))).toHaveLength(1);
  });
});

describe("agent type", () => {
  it("covers all eight combinations", () => {
    const ids = new Set<string>();
    for (const repliesPerPrompt of [3, 40]) for (const peak of [0.1, 0.8]) for (const lateShare of [0.05, 0.9]) ids.add(agentType({ repliesPerPrompt, peakShare: peak, lateShare }).id);
    expect(ids).toEqual(new Set(Object.keys(TYPE_WORDS)));
  });
  it("measures the busiest tenth of days", () => {
    expect(peakShare([...new Array(18).fill(1), 41, 41])).toBeCloseTo(0.82, 5);
    expect(peakShare([5])).toBe(1);
    expect(peakShare([])).toBe(0);
  });
});

describe("plot twist", () => {
  const quiet: TwistFacts = {
    days: Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i, 12)).toISOString().slice(0, 10), tokens: 100, reported: 0, late: 0, replies: 1, prompts: 1, tools: 1 })),
    lostDays: new Set(), present: 60, gaps: false, partial: false, hours: new Array(24).fill(10), weekdays: new Array(7).fill(10), tokens: 6000, prompts: 240, cacheRead: 5000, output: 100,
    helperTokens: 0, longestRun: null, streak: { days: 3, from: null, to: null }, modelShares: [], modelSwitches: 0, bothToolsDays: 0, fullestDay: null,
  };
  it("falls back to something true of anyone when nothing stands out", () => {
    expect(findTwists({ ...quiet, hours: quiet.hours.map((_, h) => (h > 6 ? 10 : 0)) })[0]).toMatchObject({ id: "rereading", values: { ratio: 50 } });
  });
  it("finds the fewest hours that hold nearly every prompt, across midnight too", () => {
    const at = (list: number[]) => Array.from({ length: 24 }, (_, h) => (list.includes(h) ? 10 : 0));
    expect(tightest(at([19, 20, 21, 22, 23, 0]), 0.95)).toEqual({ hours: 6, from: 19, to: 1, share: 1 });
    const evenings = findTwists({ ...quiet, hours: at([19, 20, 21, 22, 23, 0]) })[0];
    expect(evenings.id).toBe("window");
    expect(twistWords(evenings, "me").headline).toBe("Every prompt it counted came between 7pm and 1am.");
    // Nine to six is a job, not a twist.
    expect(findTwists({ ...quiet, hours: at([9, 10, 11, 12, 13, 14, 15, 16, 17]) }).find((t) => t.id === "window")!.score).toBeLessThan(0.2);
    expect(tightest(new Array(24).fill(10), 0.95).hours).toBe(23);
  });
  it("makes no claim about shares of the whole when logs are patchy", () => {
    const spiky = { ...quiet, days: quiet.days.map((d, i) => (i === 50 ? { ...d, tokens: 9000 } : d)), tokens: 14_900 };
    expect(findTwists(spiky)[0].id).toBe("oneDay");
    expect(findTwists({ ...spiky, gaps: true }).map((t) => t.id)).not.toContain("oneDay");
  });
  it("has words for every fact, with the figures filled in", () => {
    const loud = findTwists({
      ...quiet, days: quiet.days.map((d, i) => ({ ...d, tokens: i === 0 ? 100 : i < 25 ? 0 : i === 59 ? 90_000 : 100 })), tokens: 93_500,
      hours: [90, 30, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 30, 30], weekdays: [80, 10, 10, 10, 10, 10, 90], helperTokens: 60_000,
      longestRun: { replies: 900, minutes: 200, date: "2026-02-10" }, streak: { days: 70, from: "2026-01-01", to: "2026-03-11" }, bothToolsDays: 30,
      modelShares: [{ key: "opus-5-6", share: 0.96 }, { key: "a", share: 0.02 }, { key: "b", share: 0.01 }, { key: "c", share: 0.01 }], modelSwitches: 9, fullestDay: { hours: 24, date: "2026-02-10" },
    });
    expect(loud.length).toBe(16);
    for (const t of [...loud, ...findTwists({ ...quiet, days: quiet.days.slice(0, 1) })]) {
      const { headline, detail } = twistWords(t);
      expect(`${headline} ${detail}`, t.id).not.toMatch(/undefined|NaN|Infinity|null/);
      expect(headline.length, t.id).toBeLessThan(75);
    }
  });
});

describe("numbers on cards", () => {
  it.each([[0, "0"], [999, "999"], [999.6, "1.0K"], [12_345, "12.3K"], [999_999, "1.00M"], [340_400_000, "340M"], [999_950_000, "1.00B"], [21_791_127_026, "21.8B"], [1.2e12, "1.20T"]])("%d is %s", (n, text) => {
    expect(fmtCompact(n)).toBe(text);
  });
  it("never rounds a share up to all or down to none", () => {
    expect([pct(0.996), pct(1), pct(0.004), pct(0), pct(0.43)]).toEqual(["99%", "100%", "under 1%", "0%", "43%"]);
  });
});
