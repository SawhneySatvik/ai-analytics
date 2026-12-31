import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../scripts/synth";
import { projectBreakdown, sessionList, summarize } from "@/lib/aggregate";
import { barsOf, daysOf, finder, GROUP_SORTS, GROUPINGS, groupBy, groupingsIn, habitsOf, PROJECT_SORTS, rangeBefore, rangeFrom, SESSION_SORTS, sumDays } from "@/lib/explore";
import type { MessageRecord, Snapshot } from "@/lib/types";
import { emptyUsage, totalTokens } from "@/lib/usage";
import { newHome, readHome } from "./support/homes";

let home: string;
let snap: Snapshot;
beforeAll(async () => {
  home = newHome();
  writeHome(synthesize(PROFILES.typical), home);
  ({ snap } = await readHome());
});
afterAll(() => rmSync(home, { recursive: true, force: true }));

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const say = (ts: number, tokens: number, more: Partial<MessageRecord> = {}): MessageRecord => ({
  messageId: `${ts}`, sessionId: "s", projectPath: "/p", ts, source: "claude", vendor: "anthropic", model: "opus-5-6", rawModel: "claude-opus-5-6", modelLabel: "Opus 5.6",
  usage: { ...emptyUsage(), output: tokens }, cost: tokens / 1000, priced: true, isSidechain: false, agentType: null, toolCalls: [], serviceTier: null, speed: null, version: null, gitBranch: null, ...more,
});

describe("rows of spending", () => {
  it.each(GROUPINGS.map((g) => g.id))("adds up to the total by %s", (by) => {
    const total = summarize(snap.messages);
    const groups = groupBy(snap.messages, by);
    expect(groups.reduce((n, g) => n + g.tokens, 0)).toBe(total.totalTokens);
    expect(groups.reduce((n, g) => n + g.cost, 0)).toBeCloseTo(total.cost, 4);
    for (const g of groups) {
      expect([...g.days.values()].reduce((n, d) => n + d.tokens, 0)).toBe(g.tokens);
      expect(totalTokens(g.usage)).toBe(g.tokens);
    }
  });

  it("puts whatever has no name last, however large it is", () => {
    for (const by of ["who", "skill", "server", "effort"] as const) {
      for (const sort of GROUP_SORTS) {
        const rows = groupBy(snap.messages, by).sort(sort.compare);
        expect(rows.length, by).toBeGreaterThan(2);
        expect(rows.map((g) => g.rest), `${by}, ${sort.id}`).toEqual(rows.map((_, i) => i === rows.length - 1));
      }
    }
  });

  it("offers only the ways to cut that the logs have something for", () => {
    const plain = [say(at(2026, 12, 1), 100)];
    expect(groupingsIn(plain).map((g) => g.id)).toEqual(["model", "agent", "kind"]);
    expect(groupingsIn([...plain, say(at(2026, 12, 2), 1, { effort: "high" })]).map((g) => g.id)).toEqual(["model", "agent", "kind", "effort"]);
    expect(groupingsIn(snap.messages)).toEqual([...GROUPINGS]);
  });

  it("counts a server once however its name is spelled, and shows an effort it does not know as it is", () => {
    const at1 = at(2026, 12, 1);
    expect(groupBy([say(at1, 5, { mcpServer: "claude.ai Gmail" }), say(at1, 6, { mcpServer: "claude_ai_Gmail" })], "server")).toMatchObject([{ label: "claude.ai Gmail", tokens: 11 }]);
    expect(groupBy([say(at1, 5, { effort: "xhigh" }), say(at1, 6, { effort: "colossal" }), say(at1, 7)], "effort").map((g) => g.label)).toEqual(["Extra high", "colossal", "Not recorded"]);
  });

  it("adds up to the total by project and by session", () => {
    const total = summarize(snap.messages);
    for (const rows of [projectBreakdown(snap.messages), sessionList(snap.messages, snap.sessionMeta)]) {
      expect(rows.reduce((n, r) => n + totalTokens(r.usage), 0)).toBe(total.totalTokens);
      expect(rows.reduce((n, r) => n + r.cost, 0)).toBeCloseTo(total.cost, 4);
    }
  });

  it("says how many tokens in a row have no price", () => {
    const messages = [say(at(2026, 12, 1), 100), say(at(2026, 12, 2), 40, { model: "secret", modelLabel: "Secret", cost: 0, priced: false })];
    expect(groupBy(messages, "agent")).toMatchObject([{ key: "claude", tokens: 140, unpriced: 40, cost: 0.1 }]);
    expect(groupBy(messages, "kind")).toMatchObject([{ key: "output", tokens: 140, unpriced: 40 }]);
    expect(projectBreakdown(messages)).toMatchObject([{ unpriced: 40 }]);
    expect(sessionList(messages, {})).toMatchObject([{ unpriced: 40 }]);
  });

  it("keeps a cost the tool recorded itself when it cannot be split by kind", () => {
    const groups = groupBy([say(at(2026, 12, 1), 100, { model: "secret", source: "opencode", cost: 3 })], "kind");
    expect(groups.reduce((n, g) => n + g.cost, 0)).toBe(3);
  });
});

describe("periods", () => {
  const now = at(2026, 12, 31, 15);
  it("starts whole days ago at midnight and compares with the same stretch before", () => {
    expect(rangeFrom("1d", now)).toBe(at(2026, 12, 31, 0));
    expect(rangeFrom("7d", now)).toBe(at(2026, 12, 25, 0));
    expect(rangeFrom("all", now)).toBeUndefined();
    expect(rangeBefore("7d", now)).toEqual({ from: at(2026, 12, 18, 0), to: at(2026, 12, 24, 15) });
    expect(rangeBefore("all", now)).toBeNull();
  });

  it("covers every day once, whatever the number of bars", () => {
    for (const most of [1, 5, 20, 53, 80, 365, 400]) {
      const { each, bars } = barsOf("2026-01-01", "2026-12-31", most);
      expect(bars.length).toBeLessThanOrEqual(most);
      expect(bars.flatMap((b) => b.dates)).toHaveLength(365);
      expect(bars.at(-1)).toMatchObject({ to: "2026-12-31" });
      expect(bars.slice(1).every((b) => b.dates.length === each)).toBe(true);
    }
    expect(barsOf("2026-01-01", "2026-12-31", 80).each).toBe(7);
  });

  it("keeps the total when days are put together", () => {
    const days = daysOf(snap.messages);
    const dates = [...days.keys()].sort();
    const { bars } = barsOf(dates[0], dates.at(-1)!, 40);
    expect(bars.reduce((n, b) => n + sumDays(days, b.dates).tokens, 0)).toBe(summarize(snap.messages).totalTokens);
  });
});

describe("search and sort", () => {
  it("finds every word in any order, whatever the case or accents", () => {
    const find = finder("cafe FIX");
    expect(find("Fix the Café menu", null)).toBe(true);
    expect(find("Fix", "cafe")).toBe(true);
    expect(find("Fix the menu")).toBe(false);
    expect(finder("  ")("anything")).toBe(true);
  });

  it("puts the largest first", () => {
    const sessions = sessionList(snap.messages, snap.sessionMeta);
    const by = (id: string) => [...sessions].sort(SESSION_SORTS.find((s) => s.id === id)!.compare);
    expect(by("cost")[0].cost).toBe(Math.max(...sessions.map((s) => s.cost)));
    expect(by("recent")[0].lastTs).toBe(Math.max(...sessions.map((s) => s.lastTs)));
    const names = projectBreakdown(snap.messages).sort(PROJECT_SORTS.at(-1)!.compare).map((p) => p.projectName);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});

describe("habits", () => {
  it("counts a streak that ran until yesterday, and shares by the clock", () => {
    const messages = [say(at(2026, 12, 26, 22), 60), say(at(2026, 12, 28), 10), say(at(2026, 12, 29), 10), say(at(2026, 12, 30, 2), 20)];
    const h = habitsOf(messages, at(2026, 12, 31, 9));
    expect(h).toMatchObject({ first: "2026-12-26", last: "2026-12-30", current: 3, longest: { days: 3, from: "2026-12-28", to: "2026-12-30" }, busiest: { date: "2026-12-26" }, late: 0.8, weekend: 0.6 });
    expect(h.grid.tokens[6][22]).toBe(60);
    expect(h.grid.cost.flat().reduce((a, b) => a + b, 0)).toBeCloseTo(messages.reduce((n, m) => n + m.cost, 0));
  });

  it("has nothing to say about no history", () => {
    expect(habitsOf([])).toMatchObject({ first: null, busiest: null, current: 0, longest: { days: 0 }, late: 0 });
  });
});
