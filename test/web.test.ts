// The dashboard's addresses, and the snapshot it is sent.

import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../scripts/synth";
import { GROUPINGS } from "@/lib/explore";
import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import type { Snapshot } from "@/lib/types";
import { chartSpan, look } from "@/lib/view";
import { fromWire, toWire } from "@/lib/wire";
import { codeOf, filtersOf, formatAddress, HOME, isFiltered, moved, parseAddress, type Address } from "@/web/address";
import { newHome, readHome } from "./support/homes";
import { hostileSnapshot, leaks } from "./support/hostile";

const at = (url: string) => parseAddress(...(url.split("#") as [string, string]).concat("").slice(0, 2) as [string, string]);

describe("an address", () => {
  const full: Address = {
    section: "sessions", range: "30d", days: ["2026-10-01", "2026-10-07"], agent: "codex", who: "subagent", model: "opus-5-6", project: "abc123", measure: "tokens", demo: true,
    by: "agent", sort: "-tokens", find: "tidy & form #2", open: "s/1", year: "2026", card: "roast", size: "tall", vs: "eyJ2IjoxfQ", over: "coverage", at: "0f9b2c@16:20",
  };

  it("holds everything the dashboard is showing", () => {
    expect(at(formatAddress(full))).toEqual(full);
    expect(Object.keys(full).sort()).toEqual(Object.keys(HOME).sort());
  });

  it("is short when nothing is chosen", () => {
    expect(formatAddress({ ...HOME, section: "spend" })).toBe("/spend");
    expect(at("/")).toEqual(HOME);
  });

  it("keeps what is counted and drops what was on show when the section changes", () => {
    expect(moved(full, { section: "habits" })).toEqual({ ...full, section: "habits", by: "model", sort: null, find: "", open: null, year: null, card: null, size: null, vs: null, over: null, at: null });
    expect(moved(full, { find: "x" })).toEqual({ ...full, find: "x" });
    expect(moved(full, { over: "handoff" })).toEqual({ ...full, over: "handoff", at: null });
  });

  it("opens an old page's bookmark at what it became", () => {
    expect(["overview", "tools", "share", "nothing"].map((p) => at(`/${p}`).section)).toEqual(["spend", "habits", "year", "year"]);
  });

  it("holds a place in a session by id and time, and no words", () => {
    for (const good of ["0f9b2c", "0f9b2c@16:20", "0f9b2c@2026-10-14T16:20"]) expect(at(`/sessions#over=ask&at=${good}`).at).toBe(good);
    for (const bad of ["why did we", "0f9b2c@noon", "x"]) expect(at(`/sessions#over=ask&at=${encodeURIComponent(bad)}`).at).toBeNull();
  });

  it("ignores what it does not know", () => {
    expect(at("/spend#range=7y&agent=gemini&who=me&in=euros&by=mood&over=cookies&x=1&days=yesterday")).toEqual({ ...HOME, section: "spend" });
  });

  it("names a project by a code and never by its folder", () => {
    const folder = "/Users/jane.doe/clients/acme-merger";
    expect(codeOf(folder)).toMatch(/^[a-z0-9]{6,16}$/);
    expect(codeOf(folder)).toBe(codeOf(folder));
    expect(new Set(Array.from({ length: 20_000 }, (_, i) => codeOf(`/work/p${i}`))).size).toBe(20_000);
    expect(leaks(formatAddress({ ...HOME, section: "projects", project: codeOf(folder), open: codeOf(folder) }))).toEqual([]);
  });

  it("counts nothing for a project that is not on this computer", () => {
    const a = at("/spend#project=abc123");
    expect(isFiltered(a)).toBe(true);
    expect(filtersOf(a, () => undefined, Date.now()).filters.project).toBe("\0");
  });
});

describe("the snapshot a browser is sent", () => {
  let home: string;
  let snap: Snapshot;
  let sent: Snapshot;
  beforeAll(async () => {
    home = newHome();
    writeHome(synthesize(PROFILES.typical), home);
    ({ snap } = await readHome());
    sent = fromWire(JSON.parse(JSON.stringify(toWire(snap))));
  });
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  it("makes the same Token Year", () => {
    const period = parsePeriod("2026", Date.UTC(2026, 11, 31, 20))!;
    expect(buildTokenYear(sent, period)).toEqual(buildTokenYear(snap, period));
    expect(buildTokenYear(sent, period).totals.replies).toBeGreaterThan(1000);
  });

  it.each(["", "agent=codex", "who=subagent&in=tokens", "days=2026-10-01..2026-10-31"])("gives every section the terminal's rows (%s)", (q) => {
    const { filters, before } = filtersOf(at(`/spend#${q}`), () => undefined, Date.UTC(2026, 11, 31, 20));
    const [a, b] = [snap, sent].map((s) => look(s, filters, before));
    expect(b.messages.length).toBeGreaterThan(0);
    for (const rows of ["summary", "days", "projects", "sessions", "tools", "subagents", "habits", "replies"] as const) expect(b[rows](), rows).toEqual(a[rows]());
    for (const g of GROUPINGS) expect(b.groups(g.id), g.id).toEqual(a.groups(g.id));
  });

  it.each([
    ["", "2026-01-", "2026-12-31"],
    ["range=30d", "2026-12-02", "2026-12-31"],
    ["days=2026-10-01..2026-10-07", "2026-10-01", "2026-10-07"],
  ])("draws the days that were asked for, quiet ones included (%s)", (q, first, last) => {
    const now = new Date(2026, 11, 31, 12).getTime();
    const { filters, before } = filtersOf(at(`/spend#${q}`), () => undefined, now);
    const [from, to] = chartSpan(look(snap, filters, before), now)!;
    expect([from.startsWith(first), to]).toEqual([true, last]);
  });

  it("survives a history with nothing in it", () => {
    const empty: Snapshot = { ...snap, messages: [], prompts: [], sessionMeta: {} };
    expect(fromWire(JSON.parse(JSON.stringify(toWire(empty))))).toEqual(empty);
  });

  it("carries no prompt, no answer and no branch", () => {
    const found = leaks(toWire(hostileSnapshot()));
    expect(found).toContain("zebra-title"); // it does carry titles, to show them
    expect(found.filter((s) => ["zebra-prompt", "zebra-reply", "zebra-history", "zebra-branch"].includes(s))).toEqual([]);
  });
});
