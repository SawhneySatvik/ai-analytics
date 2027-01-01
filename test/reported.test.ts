// Counted and reported tokens: what Claude Code says it used, added to what the logs
// show, and never twice, never priced and never put on a day it does not belong to.

import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { decodeYear, encodeYear, MAX_REPORTED_CODE } from "@/lib/cards/code";
import { renderCard as render, toShared, type CardOptions, type TemplateId } from "@/lib/cards";
import { ingestSourceFiles } from "@/lib/browser/loaders";
import { collectUpload } from "@/lib/browser/collect";
import { readStats } from "@/lib/reported";
import { tieNote, versus } from "@/lib/cards/versus";
import { linkContents, matchText } from "@/lib/share/contents";
import { yearLink } from "@/lib/share/link";
import { sharePage } from "@/lib/share/page";
import { buildTokenYear, periodsIn } from "@/lib/tokenYear/build";
import { countedOnly } from "@/lib/tokenYear/counted";
import { parsePeriod } from "@/lib/tokenYear/period";
import { coverageNotes } from "@/lib/tokenYear/words";
import { highlights, reportText, usageText } from "@/lib/tokenYear/report";
import { spendIn, spendText } from "@/lib/tokenYear/spend";
import type { Snapshot } from "@/lib/types";
import { look } from "@/lib/view";
import { fromWire, toWire } from "@/lib/wire";
import { gapsIn } from "@/lib/gaps";
import { rowsNote, spendWords } from "@/lib/phrases";
import { newHome, readHome } from "./support/homes";
import { claudeUsage, codexUsage, event, iso, lines, prompt, reply, T0 } from "./support/logs";
import { statsText, type Stats } from "./support/stats";
import oldLinks from "./fixtures/links-v1.json";

const OPUS = "claude-opus-5-6";
const HAIKU = "claude-haiku-5-5";
const DAY = 86_400_000;
const day = (back: number) => iso(-back * DAY).slice(0, 10);
const TODAY = day(0);
const usage = claudeUsage({ in: 100, out: 50, read: 1000 }); // 1,150 tokens

let home: string;
beforeEach(() => {
  home = newHome();
});
const at = (path: string) => join(home, path);
const write = (path: string, text: string) => {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
};
const LOG = ".claude/projects/-work-shop/a.jsonl";
const STATS = ".claude/stats-cache.json";
const log = (...replies: unknown[]) => write(LOG, lines(prompt("go"), ...replies));
const stats = (s: Partial<Stats> = {}) => write(STATS, statsText({ days: {}, since: "2026-03-02", upto: TODAY, ...s }));
const read = async (): Promise<Snapshot> => (await readHome()).snap;
const year = (snap: Snapshot, period = "2026", now = T0) => buildTokenYear(snap, parsePeriod(period, now)!);
const renderCard = (id: TemplateId, y: ReturnType<typeof year>, o: Partial<CardOptions> = {}) => render(id, y, { size: "wide", ...o });
const totals = async (period?: string) => year(await read(), period).totals;

describe("counted plus reported", () => {
  it("adds only what is reported beyond the logs, for each day and model", async () => {
    log(reply("m1", usage), reply("m2", usage, { model: HAIKU }));
    stats({ days: { [TODAY]: { [OPUS]: 5000, [HAIKU]: 1150 }, [day(40)]: { [OPUS]: 70_000 } } });
    expect(await totals()).toMatchObject({ counted: 2300, reported: 3850 + 70_000, undated: 0, tokens: 76_150 });
  });

  it("never counts a day twice, however often it is read", async () => {
    log(reply("m1", usage));
    stats({ days: { [TODAY]: { [OPUS]: 1150 } } });
    for (let run = 0; run < 3; run++) expect(await totals()).toMatchObject({ tokens: 1150, reported: 0 });
  });

  it("keeps what the logs show when Claude Code reports less", async () => {
    log(reply("m1", usage), reply("m2", usage));
    stats({ days: { [TODAY]: { [OPUS]: 1150 } } });
    const snap = await read();
    expect(year(snap).totals).toMatchObject({ tokens: 2300, reported: 0 });
    expect(gapsIn(snap).map((c) => c.label)).toContain("Higher in the logs");
  });

  describe("dates its days by another clock than ours", () => {
    // A reply every 3 hours for 20 days, each of its own size, and what a clock some hours ahead of UTC says of them.
    const replies = Array.from({ length: 160 }, (_, i) => ({ at: -i * 3 * 3_600_000, size: 1000 + ((i * 7919) % 5000) }));
    const dated = (hours: (i: number) => number) => {
      const days: Stats["days"] = {};
      replies.forEach((r, i) => {
        const date = new Date(T0 + r.at + hours(i) * 3_600_000).toISOString().slice(0, 10);
        days[date] = { [OPUS]: (days[date]?.[OPUS] ?? 0) + r.size };
      });
      return days;
    };
    const all = replies.reduce((n, r) => n + r.size, 0);
    const written = () => log(...replies.map((r, i) => reply(`m${i}`, claudeUsage({ in: r.size }), { at: r.at })));

    it.each([[-11], [0], [5.5], [9], [13]])("%i hours ahead of UTC, and none of it counts twice", async (hours) => {
      written();
      stats({ days: { ...dated(() => hours), [day(60)]: { [OPUS]: 70_000 } }, upto: "2026-11-20" });
      expect(await totals()).toMatchObject({ counted: all, reported: 70_000, undated: 0 });
    });

    it("after a journey, when no single clock is right for all of them", async () => {
      written();
      stats({ days: dated((i) => (i < 40 ? 5.5 : -8)), upto: "2026-11-20" });
      const t = await totals();
      expect(t.counted).toBe(all);
      // At most the one day that was half in each place.
      expect(t.reported).toBeLessThan(6000 * 8);
      expect((await read()).reported!.days.length).toBeLessThanOrEqual(1);
    });
  });

  it("takes two names of one model for one", async () => {
    log(reply("m1", usage, { model: "claude-haiku-4-5" }));
    stats({ days: { [TODAY]: { "claude-haiku-4-5-20251001": 1150 } } });
    expect(await totals()).toMatchObject({ tokens: 1150, reported: 0 });
  });

  it("leaves other agents' tokens out of the sum it takes away from", async () => {
    log(reply("m1", usage));
    write(".codex/sessions/2026/11/18/rollout-2026-11-18T10-00-00-c.jsonl", lines(event("session_meta", { id: "c", cwd: "/work/shop" }), event("turn_context", { model: OPUS, cwd: "/work/shop" }), event("token_usage_record", { response_id: "r", usage: codexUsage(9000, 0, 1000) })));
    stats({ days: { [TODAY]: { [OPUS]: 3000 } } });
    expect(await totals()).toMatchObject({ counted: 11_150, reported: 1850 });
  });

  it("has a year for someone with no logs left, without a type, a twist or a receipt", async () => {
    stats({ days: { [day(40)]: { [OPUS]: 70_000 }, [day(41)]: { [OPUS]: 10_000 } } });
    const snap = await read();
    const y = year(snap);
    expect(y).toMatchObject({ type: null, twists: [], totals: { tokens: 80_000, counted: 0, activeDays: 2 }, streak: { days: 2 } });
    expect(periodsIn(snap)[0]).toBe("2026");
    expect(renderCard("poster", y)!.alt).toContain("80.0K");
    for (const card of ["type", "twist", "receipt"] as const) expect(renderCard(card, y), card).toBeNull();
    expect(highlights(y)!.rows.map((r) => r.label)).not.toContain("Agent type");
  });
});

describe("tokens without a date", () => {
  const undated = { [OPUS]: 900_000 };
  it("join the year they must all be from, and no month or day of it", async () => {
    log(reply("m1", usage));
    stats({ days: { [day(40)]: { [OPUS]: 70_000 } }, undated });
    const snap = await read();
    const y = year(snap);
    // What today used is in the lifetime total too, so it is not without a date.
    expect(y.totals).toMatchObject({ undated: 900_000 - 1150, reported: 970_000 - 1150, tokens: 970_000 });
    expect(y.days.reduce((n, d) => n + d.tokens, 0)).toBe(71_150);
    expect(coverageNotes(y).join(" ")).toMatch(/no date\. They are in the total, but in no bar, day or month/);
    for (const p of [TODAY.slice(0, 7), day(40).slice(0, 7), "last-30d", "last-90d"]) {
      expect(year(snap, p).totals.undated, p).toBe(0);
      expect(year(snap, p).coverage.undatedElsewhere, p).toBeGreaterThan(0);
    }
  });

  it("join no year when they may be from another one", async () => {
    stats({ days: { [day(40)]: { [OPUS]: 70_000 } }, undated, since: "2025-11-30" });
    const snap = await read();
    expect(year(snap).totals).toMatchObject({ tokens: 70_000, undated: 0 });
    expect(coverageNotes(year(snap)).join(" ")).toMatch(/Nothing proves that they are from this period/);
    // Over all time there is nothing to prove.
    expect(look(snap, {}, null).tokens()).toBe(970_000);
  });

  it("are not from before the first day that Claude Code calls active", async () => {
    stats({ days: {}, undated, since: "2026-01-01", bare: ["2025-12-31"] });
    expect((await totals()).tokens).toBe(0);
  });

  it("stay in their year when next year's reading can no longer prove it", async () => {
    stats({ days: { "2026-12-30": { [OPUS]: 70_000 } }, undated, upto: "2026-12-31" });
    await read();
    stats({ days: { "2026-12-30": { [OPUS]: 70_000 }, "2027-01-05": { [OPUS]: 5000 } }, undated, upto: "2027-01-05" });
    const snap = await read();
    const now = Date.UTC(2027, 0, 5, 20);
    expect(year(snap, "2026", now).totals).toMatchObject({ undated: 900_000, tokens: 970_000 });
    expect(year(snap, "2027", now).totals).toMatchObject({ undated: 0, tokens: 5000 });
    expect(look(snap, {}, null).tokens()).toBe(975_000);
  });
});

describe("what a price, a project or an hour can be told from", () => {
  it("is counted tokens alone", async () => {
    const large = claudeUsage({ in: 1000, out: 5000, read: 100_000 });
    log(reply("m1", large), reply("m2", large, { model: HAIKU }));
    const before = year(await read());
    stats({ days: { [TODAY]: { [OPUS]: 150_000 }, [day(40)]: { [OPUS]: 7e6, "claude-opus-5": 2e6 } }, undated: { [OPUS]: 1e6 } });
    const snap = await read();
    const y = year(snap);
    expect(y.totals.tokens).toBeGreaterThan(9e6);
    for (const of of ["listPrice", "listPriceUncached", "prompts", "sessions", "projects", "replies", "helperTokens", "cacheHitRate", "input", "output", "cacheRead"] as const) expect(y.totals[of], of).toBe(before.totals[of]);
    expect(y.hours).toEqual(before.hours);
    expect(y.models.find((m) => m.label === "Opus 5")).toMatchObject({ replies: 0, tokens: 2e6, reported: 2e6 });
    expect(renderCard("receipt", y)!.svg.match(/\$[\d.,]+/g)).toEqual(renderCard("receipt", before)!.svg.match(/\$[\d.,]+/g));
    expect(countedOnly(y)).toMatchObject({ totals: { tokens: 212_000, reported: 0 }, busiest: { date: TODAY, tokens: 212_000 }, streak: { days: 1 } });
    const spent = spendText(spendIn(snap, y.period), y, true);
    expect(spent).toContain("those have no price");
    expect(usageText(y)).toMatch(/Opus 5: .*no price, as no logs are left/);
    expect(usageText(y)).toMatch(/at least \$/);
  });

  it("is left out when the view is of a project, a subagent or another agent", async () => {
    log(reply("m1", usage));
    stats({ days: { [day(3)]: { [OPUS]: 70_000, [HAIKU]: 500 } }, undated: { [OPUS]: 9 } });
    const snap = await read();
    const seen = (f: Parameters<typeof look>[1]) => look(snap, f, null).tokens();
    expect(seen({})).toBe(71_650); // the 9 without a date are among what today's log holds
    expect(seen({ source: "claude" })).toBe(seen({}));
    expect(seen({ project: "/work/shop" })).toBe(1150);
    expect(seen({ scope: "main" })).toBe(1150);
    expect(seen({ source: "codex" })).toBe(0);
    const haiku = snap.reported!.days.find((d) => d.tokens === 500)!.model;
    expect(seen({ model: haiku })).toBe(500);
    const local = (date: string, time = "T00:00:00") => new Date(`${date}${time}`).getTime();
    expect(look(snap, { from: local(day(3)), to: local(day(3), "T23:59:59.999") }, null).tokens()).toBe(70_500);
    // Half a day cannot be told from a whole one.
    expect(look(snap, { from: local(day(3), "T09:00:00") }, null).tokens()).toBe(1150);
    const view = look(snap, {}, null);
    const sum = (list: { tokens: number }[]) => list.reduce((n, g) => n + g.tokens, 0);
    expect(sum(view.groups("model"))).toBe(view.tokens());
    expect(sum(view.groups("agent"))).toBe(view.tokens());
    expect(sum(view.groups("who"))).toBe(1150);
    expect([...view.days().values()].reduce((n, d) => n + d.tokens, 0)).toBe(71_650);
    // What was counted is not changed by it.
    expect(view.summary().totalTokens).toBe(1150);
    expect([...view.habits().days.keys()]).toEqual([TODAY]);
  });
});

describe("keeping Claude Code's figures", () => {
  const rows = () => {
    const db = new DatabaseSync(at(".agentmon/ledger.db"));
    const all = db.prepare("SELECT day, at, format, body FROM reported ORDER BY day, at").all() as { day: string; at: number; format: string; body: string }[];
    db.close();
    return all;
  };
  const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

  it("outlives the file, and says how old they are", async () => {
    stats({ days: { [day(40)]: { [OPUS]: 70_000 } }, undated: { [OPUS]: 5 } });
    await read();
    for (const [spoil, says] of [
      [() => writeFileSync(at(STATS), "{ not json"), "is damaged"],
      [() => stats({ days: { [day(40)]: { [OPUS]: 1 } }, version: 9 }), "is in a format this agentmon does not know"],
      [() => stats({ days: { [day(40)]: { [OPUS]: -1 } } }), "is damaged"],
      [() => rmSync(at(STATS)), "is gone"],
    ] as const) {
      spoil();
      const snap = await read();
      expect(year(snap).totals.tokens, says).toBe(70_005);
      expect(coverageNotes(year(snap)).join(" ")).toContain(`statistics file ${says}, so its count is the one agentmon saved on`);
      expect(gapsIn(snap).find((c) => c.label === "Claude Code's file")!.text).toContain(says);
    }
  });

  it("keeps a day that Claude Code has dropped", async () => {
    stats({ days: { [day(40)]: { [OPUS]: 70_000 }, [day(39)]: { [OPUS]: 1000 } } });
    await read();
    stats({ days: { [day(39)]: { [OPUS]: 1000 } }, life: { [OPUS]: 71_000 } });
    expect(await totals()).toMatchObject({ tokens: 71_000, undated: 0 });
  });

  it("uses a correction, and remembers what it was", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      stats({ days: { [day(40)]: { [OPUS]: 70_000 } } });
      await read();
      later(60_000);
      stats({ days: { [day(40)]: { [OPUS]: 30_000 } } });
      const snap = await read();
      expect(year(snap).totals.tokens).toBe(30_000);
      expect(snap.reported!.corrected).toEqual({ days: 1, was: 70_000, now: 30_000 });
      expect(gapsIn(snap).find((c) => c.label === "Corrected")!.text).toContain("from 70.0K to 30.0K");
      expect(rows().filter((r) => r.day === day(40))).toHaveLength(2);
      expect(rows().every((r) => r.format === "5.6" && r.at > 0)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes nothing new when nothing changed, and never to Claude Code's own file", async () => {
    stats({ days: { [day(40)]: { [OPUS]: 70_000 } } });
    const [text, time] = [readFileSync(at(STATS), "utf8"), statSync(at(STATS)).mtimeMs];
    await read();
    const first = rows().filter((r) => !r.day.startsWith("life"));
    await read();
    expect(rows().filter((r) => !r.day.startsWith("life"))).toEqual(first);
    expect(readFileSync(at(STATS), "utf8")).toBe(text);
    expect(statSync(at(STATS)).mtimeMs).toBe(time);
  });

  it("stops with the ledger, and still shows what the file says today", async () => {
    stats({ days: { [day(40)]: { [OPUS]: 70_000 } } });
    vi.stubEnv("AGENTMON_LEDGER", "off");
    expect((await totals()).tokens).toBe(70_000);
    expect(() => statSync(at(".agentmon"))).toThrow();
    rmSync(at(STATS));
    expect((await totals()).tokens).toBe(0);
  });

  it("says nothing of a file that was never there", async () => {
    log(reply("m1", usage));
    const snap = await read();
    expect(snap.reported).toBeNull();
    expect(coverageNotes(year(snap)).join(" ")).not.toContain("statistics");
  });

  it("does not trust a file with one wrong part", () => {
    const good = { days: { [TODAY]: { [OPUS]: 5 } }, since: "2026-03-02", upto: TODAY };
    expect(readStats(statsText(good), 1)).toMatchObject({ since: "2026-03-02", upto: TODAY, days: good.days });
    const with_ = (change: object) => readStats(JSON.stringify({ ...JSON.parse(statsText(good)), ...change }), 1);
    for (const bad of [{ firstSessionDate: null }, { lastComputedDate: "31-12-2026" }, { dailyModelTokens: null }, { modelUsage: [] }, { modelUsage: { x: { inputTokens: "5" } } }, { dailyModelTokens: [{ date: "2026-13-01", tokensByModel: {} }] }]) {
      expect(with_(bad), JSON.stringify(bad)).toEqual({ problem: "is damaged" });
    }
    for (const text of ["", "[]", "null", "5"]) expect(readStats(text, 1)).toEqual({ problem: "is damaged" });
    expect(with_({ dailyModelTokensVersion: 7 })).toEqual({ problem: "is in a format this agentmon does not know" });
  });
});

describe("one total, wherever it is shown", () => {
  const build = async () => {
    log(reply("m1", claudeUsage({ in: 1e6, out: 2e5, read: 3e7 })), reply("m2", claudeUsage({ in: 1e6, read: 1e7 }), { at: -2 * DAY }));
    stats({ days: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [day(30 + i), { [OPUS]: 1e8 + i * 1e6 }])), undated: { [OPUS]: 5e9 } });
    return read();
  };
  it("is the same on cards, links, pages, lists and in words", async () => {
    const snap = await build();
    const y = year(snap);
    const s = toShared(y, "ana")!;
    const total = "12.8B";
    const line = "reported by Claude Code for days whose logs are gone";
    expect(look(snap, {}, null).tokens()).toBe(y.totals.tokens);
    expect(y.totals.tokens).toBe(y.totals.counted + y.totals.reported);
    expect(renderCard("poster", y)!.alt).toMatch(new RegExp(`${total} tokens since 2 Mar 2026.*${line}`));
    expect(renderCard("poster", y)!.post).toContain("with Claude Code, 12.7B of it by Claude Code's own count. Every bar is a day.");
    expect(highlights(y)).toMatchObject({ title: expect.stringContaining(total), includes: expect.stringContaining(line) });
    for (const text of [reportText(y), usageText(y)]) {
      expect(text).toContain(total);
      expect(text).toContain(line);
    }
    const link = yearLink(s)!;
    expect(linkContents(link).find((r) => r.label === "Reported")!.text).toMatch(/by Claude Code.*without a date/);
    const page = sharePage([encodeYear(s)!]).html;
    expect(page).toContain(total);
    expect(page).toContain(line);
    expect(page).toContain("have no date, so no bar shows them");
    // Going from a page to another program keeps it too.
    expect(look(fromWire(JSON.parse(JSON.stringify(toWire(snap)))), {}, null).tokens()).toBe(y.totals.tokens);
    // It never says that anyone checked it.
    for (const text of [page, reportText(y), usageText(y)]) expect(text).not.toMatch(/\bverified|\bexact\b/i);
  });

  it("says which figure holds the reported part, beside a price that does not", async () => {
    const view = look(await build(), {}, null);
    // Under a large dollar figure "Includes 11.8B" reads as if the dollars did.
    expect(spendWords(view, "All time", "cost").includes).toMatch(/^The 12\.8B tokens include 12\.7B reported by Claude Code/);
    expect(spendWords(view, "All time", "tokens")).toMatchObject({ lead: "12.8B tokens", includes: expect.stringMatching(/^Includes 12\.7B reported/) });
    // Rows of models hold both parts, so their replies and prices are of less than their tokens.
    expect(rowsNote(view, "model")).toMatch(/Tokens include what Claude Code reports\. Replies and prices are from logs alone/);
    expect(rowsNote(view, "kind")).toMatch(/^These rows are of the .* in logs/);
  });

  it("is marked on Versus, and the rounds that need every log are not played on it", async () => {
    const mine = year(await build());
    log(reply("m1", usage));
    rmSync(at(STATS));
    rmSync(at(".agentmon"), { recursive: true });
    const theirs = toShared(year(await read()), "ben")!;
    const card = renderCard("versus", mine, { handle: "ana", rival: theirs })!;
    // Undated days may have filled the free ones, so nobody can say who took more days off. That is no tie.
    expect(tieNote(versus(toShared(mine, "ana")!, theirs))).toMatch(/3 rounds tied, 1 not played/);
    const words = matchText(toShared(mine, "ana")!, theirs);
    expect(words.rows.find((r) => r.label === "Touched grass")!.text).toMatch(/unknown.*, not played/);
    expect(words.note).toContain("Claude Code reports");
    expect(card.alt).toMatch(/Tokens: 12\.8B\* to .*\* includes tokens Claude Code reports for days without logs/);
  });

  it("goes through a link and back", async () => {
    const s = toShared(year(await build()), "ana")!;
    const code = encodeYear(s)!;
    const back = decodeYear(code)!;
    expect(code[0]).toBe("2");
    expect(back.reported / s.reported).toBeCloseTo(1, 2);
    expect(back.undated / s.undated).toBeCloseTo(1, 2);
    expect(back.days.map((d) => !!d.gone)).toEqual(s.days.map((d) => !!d.gone));
    expect(encodeYear(back)).toBe(code);
    expect(MAX_REPORTED_CODE).toBeLessThan(500);
    expect(code.length).toBeLessThanOrEqual(MAX_REPORTED_CODE);
    // Two characters of check let about one change in four thousand through.
    const changed = Array.from(code, (c, i) => code.slice(0, i) + (c === "A" ? "B" : "A") + code.slice(i + 1));
    expect(changed.filter((c) => decodeYear(c)).length).toBeLessThan(3);
    expect(decodeYear(code.slice(0, -1))).toBeNull();
    expect(decodeYear(`1${code.slice(1)}`)).toBeNull();
  });

  it("opens every link made before there was a reported part", () => {
    for (const { code, year: was } of oldLinks) {
      const { days, ...rest } = decodeYear(code)!;
      expect({ ...rest, days: days.map((d) => (d.late ? -d.level : d.level)).join(" ") }).toEqual({ ...was, reported: 0, undated: 0 });
      expect(encodeYear(decodeYear(code)!)).toBe(code);
      expect(sharePage([code]).status).toBe(200);
    }
  });
});

describe("in a browser", () => {
  const file = (path: string, text: string) => Object.assign(new File([text], path.split("/").at(-1)!), { webkitRelativePath: path });
  const text = statsText({ days: { [day(40)]: { [OPUS]: 70_000 } }, undated: { [OPUS]: 5 }, since: "2026-03-02", upto: TODAY });

  it("is read from the folder that was chosen, with or without logs beside it", async () => {
    const logs = file(".claude/projects/-work-shop/a.jsonl", lines(prompt("go"), reply("m1", usage)));
    const both = await ingestSourceFiles(collectUpload([logs, file(".claude/stats-cache.json", text)]).files);
    expect(year(both).totals).toMatchObject({ counted: 1150, reported: 70_000, tokens: 71_150 });
    const alone = await ingestSourceFiles(collectUpload([file(".claude/stats-cache.json", text), file(".claude/settings.json", "{}")]).files);
    expect(year(alone).totals.tokens).toBe(70_005);
  });

  it("is taken from Claude Code's own folder and from nowhere else", () => {
    const taken = (...paths: string[]) => collectUpload(paths.map((p) => file(p, text))).files.map((f) => f.relPath);
    expect(taken(".claude/stats-cache.json", ".claude/settings.json", ".claude/.credentials.json", ".claude/plugins/stats-cache.json")).toEqual([".claude/stats-cache.json"]);
    expect(taken("me/.claude/stats-cache.json", "me/stats-cache.json", "me/work/stats-cache.json")).toEqual(["me/.claude/stats-cache.json"]);
    expect(taken(".codex/stats-cache.json")).toEqual([]);
  });

  it("does not stop the logs from counting when it is damaged", async () => {
    const snap = await ingestSourceFiles(collectUpload([file(".claude/projects/-work-shop/a.jsonl", lines(reply("m1", usage))), file(".claude/stats-cache.json", "{")]).files);
    expect(year(snap).totals.tokens).toBe(1150);
    expect(gapsIn(snap).find((c) => c.label === "Claude Code's file")!.text).toContain("Nothing was saved from it before");
  });
});
