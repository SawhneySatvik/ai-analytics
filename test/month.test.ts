// The same recap for a month, or for the last days: the same figures and cards, and
// never the word "year" where it is not one.

import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../scripts/synth";
import { renderCard, TEMPLATES, toShared } from "@/lib/cards";
import { readLink, yearLink } from "@/lib/share/link";
import { sharePage } from "@/lib/share/page";
import { buildTokenYear, periodsIn } from "@/lib/tokenYear/build";
import { called, defaultMonth, parsePeriod } from "@/lib/tokenYear/period";
import { versusPrompt } from "@/lib/tokenYear/prompt";
import { reportText } from "@/lib/tokenYear/report";
import { roastLines } from "@/lib/tokenYear/words";
import type { Snapshot } from "@/lib/types";
import { newHome, readHome } from "./support/homes";

let home: string;
let snap: Snapshot;
beforeAll(async () => {
  home = newHome();
  writeHome(synthesize(PROFILES.typical), home);
  ({ snap } = await readHome());
});
afterAll(() => rmSync(home, { recursive: true, force: true }));

describe("a recap that is not of a year", () => {
  const NOW = new Date(2026, 11, 31, 20).getTime();
  const of = (id: string) => buildTokenYear(snap, parsePeriod(id, NOW)!);

  it.each(["2026-10", "last-30d"])("never calls %s a year", (id) => {
    const y = of(id);
    const s = toShared(y, "mia_builds")!;
    const said = TEMPLATES.flatMap((t) => {
      const c = renderCard(t.id, y, { size: "wide", handle: "mia_builds", rival: s, link: "https://example.com" })!;
      return [c.alt, c.post];
    });
    said.push(reportText(y), ...roastLines(y), ...Object.values(called(id)).slice(0, 4), versusPrompt("", "this", id));
    // The command for the last days is the one for a year, with a period.
    expect(said.filter((l) => /\byear\b/i.test(l.replace(/agentmon(@latest)? year|\/year\.md/g, "")))).toEqual([]);
  });

  it("names the day and not the month to answer for", () => {
    const post = (id: string) => renderCard("poster", of(id), { size: "wide" })!.post;
    expect(post("2026")).toMatch(/a day\. [A-Z][a-z]+ has some explaining to do\./);
    expect(post("2026-10")).toMatch(/a day\. \d+ Oct has some explaining to do\.\n\nMake yours: npx agentmon month$/);
  });

  it("says a month and not a year to someone who was there for a day", () => {
    const y = structuredClone(of("2026-10"));
    y.totals.activeDays = 1;
    expect(roastLines(y)[1]).toBe("That is not a month with coding agents. That is a first date.");
  });

  it("is offered for every month with something in it, after the years", () => {
    expect(periodsIn(snap)).toEqual(["2026", "2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06", "2026-05", "2026-04", "2026-03", "2026-02", "2026-01"]);
  });

  it("is never matched with a different stretch of time", () => {
    const [october, all] = [toShared(of("2026-10"))!, toShared(of("2026"))!];
    expect(readLink(yearLink(october, october)!)).not.toBeNull();
    expect(readLink(yearLink(october, all)!)).toBeNull();
    expect(sharePage(yearLink(october, all)!.split("/y/")[1].split("/")).status).toBe(404);
  });

  it("is called by its name on the page behind a link", () => {
    const [one, two] = [yearLink(toShared(of("2026-10"))!)!, yearLink(toShared(of("2026-10"))!, toShared(of("2026-10"))!)!].map((l) => sharePage(l.split("/y/")[1].split("/")).html);
    expect(one).toContain("October 2026 with Claude Code and Codex, drawn from its days.");
    expect(one).toContain("Put my October with coding agents next to this one.");
    expect(two).toContain("Two people with coding agents, seven rounds.");
  });

  it("is about last month in the first week of the next", () => {
    const month = (m: number, d: number) => defaultMonth(new Date(2027, m, d, 9).getTime()).id;
    expect([month(0, 1), month(0, 7), month(0, 8), month(2, 1), month(2, 31)]).toEqual(["2026-12", "2026-12", "2027-01", "2027-02", "2027-03"]);
  });
});
