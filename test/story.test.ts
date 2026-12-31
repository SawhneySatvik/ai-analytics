import { describe, expect, it } from "vitest";
import { renderCard, SIZE_IDS } from "../src/lib/cards";
import { buildTokenYear } from "../src/lib/tokenYear/build";
import { parsePeriod } from "../src/lib/tokenYear/period";
import { storyGuide } from "../src/lib/tokenYear/report";
import { placeholders, projectNames, readStory, STORY_LIMITS } from "../src/lib/tokenYear/story";
import { axisWords } from "../src/lib/tokenYear/words";
import { hostileSnapshot, leaks } from "./support/hostile";

const snap = hostileSnapshot();
const year = buildTokenYear(snap, parsePeriod("2026")!);
const names = projectNames(snap);
const read = (story: unknown) => readStory(story, year, names);
const problem = (twist: string) => read({ twist }).problems?.join(" ") ?? "";

describe("a story written by an agent", () => {
  it("fills in the counted figures", () => {
    const { story, problems } = read({
      by: "claude",
      type: "I was there for all {{activeDays}} days.",
      twist: "{{ topModel }} did most of the work, and {{cacheHitRate}} of it was rereading.",
      roast: ["You typed {{prompts}} prompts and thanked me in none of them.", "I kept count."],
      summary: "We worked from {{firstDay}} to {{lastDay}}.",
    });
    expect(problems).toBeNull();
    const v = placeholders(year);
    expect(story!.words.type).toBe(`I was there for all ${v.activeDays} days.`);
    expect(story!.words.roast).toEqual({ by: "Claude Code", lines: [`You typed ${v.prompts} prompts and thanked me in none of them.`, "I kept count."] });
    expect(story!.summary).toBe(`We worked from ${v.firstDay} to ${v.lastDay}.`);
  });

  it.each([
    ["digits", "It took 40 days."],
    ["digits of other scripts", "It took ४० days."],
    ["superscripts and fractions", "Twice the speed, ½ the fuss."],
    ["roman numeral characters", "Season Ⅳ of this."],
    ["spelled numbers", "Forty days of rain."],
    ["spelled amounts", "A million tokens for a typo."],
    ["shares in words", "Half of it was retries."],
    ["percent signs", "All the % you can eat."],
    ["currency", "So many $ for one bug."],
  ])("refuses %s", (_, text) => expect(problem(text)).toContain("is a figure"));

  it.each([
    ["glued to each other", "{{prompts}}{{replies}} prompts"],
    ["joined by a point", "{{prompts}}.{{replies}} prompts"],
    ["joined by a comma", "{{prompts}}, {{replies}} prompts"],
    ["next to a letter", "{{prompts}}k prompts"],
    ["after a letter", "x{{prompts}} prompts"],
  ])("refuses figures %s, which would make a new one", (_, text) => expect(problem(text)).toContain("directly against"));

  it("names an unknown placeholder and lists the real ones", () => {
    expect(problem("{{tokensSaved}} saved")).toMatch(/\{\{tokensSaved\}\} is not a figure we have.*activeDays/);
    for (const trick of ["{{constructor}}", "{{__proto__}}", "{{toString}}", "{{}}"]) expect(problem(`So ${trick} it is`)).toContain("is not a figure we have");
    expect(problem("{activeDays} days")).toContain("stray");
  });

  it.each([
    ["links", "See https://evil.example for more"],
    ["bare domains", "Visit evil.example today"],
    ["handles", "Ask @someone about it"],
    ["paths", "It lives in src/app"],
    ["markup", "<b>Bold</b> of you"],
  ])("refuses %s", (_, text) => expect(problem(text)).toContain("link, handle, path"));

  it("refuses project names from the logs, however they are written", () => {
    for (const text of ["The acme-merger saga", "The Acme Merger saga", "The ACMEMERGER saga", "The acme_merger saga"]) expect(read({ twist: text }).story).toBeNull();
    expect(problem("The Acme Merger saga")).toContain("project name");
    // The refusal does not repeat the name back into anyone's transcript.
    expect(leaks(problem("The Acme Merger saga"))).toEqual([]);
  });

  it("tells the agent how the Type card reads a figure, so the two cannot disagree", () => {
    const guide = storyGuide(year).split("\n");
    for (const [i, name] of ["repliesPerPrompt", "topDaysShare", "nightShare"].entries()) {
      expect(guide.find((l) => l.includes(`{{${name}}}`))).toContain(`the Type card says "${axisWords(year.type!.axes[i]).verdict}"`);
    }
  });

  it("refuses claims about other people", () => {
    expect(problem("More than most developers manage.")).toContain("anyone else");
    expect(problem("A top percentile grudge.")).toContain("anyone else");
  });

  it("refuses what the lettering cannot draw, instead of dropping it", () => {
    expect(problem("What a year 🔥")).toContain("cannot be drawn");
    expect(problem("Год агента")).toContain("cannot be drawn");
    expect(problem("tab\u0007bell")).toContain("cannot be drawn");
  });

  it("measures length with the figures filled in", () => {
    const long = "word ".repeat(60).trim();
    expect(problem(long)).toMatch(/is 299 characters.*at most 100/);
    expect(read({ roast: Array(4).fill("Fine.") }).problems).toEqual(["roast: must be a list of one to three lines."]);
  });

  it("refuses anything that is not a story", () => {
    for (const bad of [null, 7, "hello", [], {}, { twist: "" }, { twist: 4 }, { roast: [] }, { roast: "one" }, { by: "Satan", twist: "Fine." }, { title: "x", twist: "Fine." }]) {
      expect(readStory(bad, year).story, JSON.stringify(bad)).toBeNull();
    }
    const evil = JSON.parse('{"__proto__": {"twist": "polluted"}, "constructor": "x"}');
    expect(readStory(evil, year).story).toBeNull();
    expect(({} as Record<string, unknown>).twist).toBeUndefined();
  });

  it("reports every problem at once", () => {
    expect(read({ type: "4 days", twist: "🔥", roast: ["Fine.", "{{nope}}"] }).problems).toHaveLength(3);
  });

  it("fits at its longest on every card and size, signed by any author", () => {
    const longest = (n: number) => "Wide words, many of them, wandering on towards the margin with great resolve and no plan at all, truly none.".slice(0, n).trim();
    const { story, problems } = read({
      by: "opencode",
      type: longest(STORY_LIMITS.type),
      twist: longest(STORY_LIMITS.twist),
      roast: Array(STORY_LIMITS.roastLines).fill(longest(STORY_LIMITS.roast)),
    });
    expect(problems).toBeNull();
    for (const id of ["type", "twist", "roast"] as const) {
      for (const size of SIZE_IDS) {
        const card = renderCard(id, year, { size, words: story!.words, handle: "fifteen_letters" })!;
        expect(card.post.length).toBeLessThan(280);
        expect(card.svg).not.toMatch(/NaN|undefined/);
      }
    }
    expect(renderCard("roast", year, { size: "wide", words: story!.words })!.alt).toContain("roasted by OpenCode, who was there");
  });
});
