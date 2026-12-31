import { describe, expect, it } from "vitest";

import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import { coverageNotes, twistWords } from "@/lib/tokenYear/words";
import { hostileSnapshot, leaks, SECRETS } from "./support/hostile";

const snap = hostileSnapshot();
const year = buildTokenYear(snap, parsePeriod("2026", Date.UTC(2026, 11, 31, 20))!);

describe("the hostile history", () => {
  it("really does carry the secrets into the snapshot", () => {
    // Without this, a parser that drops a field would make the next test prove nothing.
    expect(leaks(snap)).toEqual(expect.arrayContaining(["acme-merger", "zebra-title", "zebra-branch", "zebra-agent", "zebra-tool", "zebra-skill", "zebra-server", "zebra-effort", "zebra-model", "zebra-session", "jane.doe"]));
    expect(SECRETS.length).toBeGreaterThan(10);
  });

  it("stops at the snapshot with anything that was typed or answered", () => {
    expect(leaks(snap).filter((s) => ["zebra-prompt", "zebra-reply", "zebra-history"].includes(s))).toEqual([]);
    expect(snap.lostPrompts).toHaveLength(1); // so the list of prompts was read
  });
});

describe("a Token Year", () => {
  it("counts everything in it and repeats none of its names", () => {
    expect(year.totals).toMatchObject({ replies: 8, projects: 1 });
    expect(year.coverage.lostPrompts).toBe(1);
    expect(leaks(year)).toEqual([]);
  });

  it("files models with private names under one public label", () => {
    expect(year.models.map((m) => m.label).sort()).toEqual(["Opus 5.6", "Other models"]);
    expect(year.coverage.unpriced).toEqual([{ label: "Other models", tokens: expect.any(Number) }]);
  });

  it("has exactly these fields, so adding one is a decision", () => {
    const shape = (v: unknown): unknown =>
      Array.isArray(v) ? (v.length ? [shape(v[0])] : []) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
    const { twists: _twists, ...rest } = year;
    expect(shape(rest)).toMatchSnapshot();
  });

  it("repeats no name that Claude Code's own count holds either", () => {
    const more = hostileSnapshot(true);
    expect(leaks(more.reported)).toEqual(expect.arrayContaining(["zebra-model", "jane.doe"]));
    const y = buildTokenYear(more, year.period);
    expect(y.totals).toMatchObject({ reported: 95_000_000, undated: 5_000_000 });
    expect(leaks([y, ...coverageNotes(y), ...y.twists.map((t) => twistWords(t))])).toEqual([]);
    expect(y.models.map((m) => m.label).sort()).toEqual(["Opus 5.6", "Other models"]);
  });

  it("writes no names in its sentences either", () => {
    expect(leaks([...coverageNotes(year), ...year.twists.flatMap((t) => Object.values(twistWords(t)))])).toEqual([]);
  });
});
