// The front page: what it shows is counted, what it quotes is what agentmon says, what it
// claims is true, and it can be read without a script.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { countExamples } from "../scripts/gen-examples";
import { countPictures } from "../scripts/gen-pictures";
import { askInvented, QUESTIONS } from "../scripts/gen-said";
import { TEMPLATES } from "@/lib/cards";
import { exampleCard, handleOf, PEOPLE, yearOf } from "@/lib/landing/people";
import shown from "@/lib/guides/shown.json";
import { landingPage } from "@/lib/landing/page";
import pictures from "@/lib/landing/pictures.json";
import { PICTURES } from "@/lib/landing/posters";
import { said } from "@/lib/landing/said";
import { dayIndex, INVENTED } from "@/lib/landing/words";
import { planFor } from "@/lib/picture";
import { busiest, unpack, type PackedYear } from "@/lib/picture/year";
import { PREVIEWS } from "@/lib/previews";
import { SITE_URL } from "@/lib/site";
import { LOOKS } from "@/lib/themes";
import { GITHUB_REPO } from "../src/lib/links";

const { html, headers, status } = landingPage();
const all = (r: RegExp, from = html) => [...from.matchAll(r)].map((m) => m[1]);
/** What someone reads, on one line. */
const body = html.slice(html.indexOf("<main"));
const words = body.replace(/<script[\s\S]*?<\/script>|<noscript>[\s\S]*?<\/noscript>/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/\s+/g, " ");

describe("the invented people", () => {
  it("have the years that the invented logs add up to today", async () => {
    const counted = JSON.parse(JSON.stringify(await countExamples()));
    for (const p of PEOPLE) expect(counted[p.id], `${p.id}: run npm run gen:examples`).toEqual(yearOf(p.id));
  }, 30_000);

  it("have pictures of those years, with the same totals as their Token Years", async () => {
    expect(JSON.parse(JSON.stringify(await countPictures())), "run npm run gen:pictures").toEqual(pictures);
    for (const id of ["ana", "mia"] as const) {
      const y = unpack((pictures as unknown as Record<string, PackedYear>)[id]);
      const { totals: { tokens, activeDays }, models } = yearOf(id);
      expect([y.tokens, y.active, y.models.length]).toEqual([tokens, activeDays, models.length]);
      expect(y.days.reduce((n, d) => n + (d?.t ?? 0), 0)).toBe(tokens);
    }
  }, 60_000);

  it("say what agentmon says about their sessions, word for word", async () => {
    expect(await askInvented(), "run npm run gen:said").toEqual(said);
    expect(said.asked.map((q) => q.question)).toEqual(QUESTIONS);
    // The key they typed is never on the page, only that one was taken out.
    expect(words).toContain("removed: Stripe key");
    expect(html).not.toMatch(/sk[-_](ant|test|live)/);
  }, 60_000);

  it("are nobody: every name and every description says so", () => {
    for (const p of PEOPLE) {
      expect(handleOf(p.id)).toMatch(/^example_[a-z]{1,7}$/);
      for (const t of TEMPLATES) expect(exampleCard(p, t.id, "wide").alt).toMatch(/^An invented example\. /);
    }
    for (const label of ["An invented example, Ana’s year", "The year below is invented", "Invented questions and answers", "An example reply", "Example replies, written for this page", "An example, not a recording", "Ana’s invented year", "Drawn from Ana’s invented year", "everything they say on this page are invented"]) expect(words).toContain(label);
    for (const { name } of INVENTED) expect(words).toContain(name);
  });

  it("have answers on days whose buildings are tall enough to stand in front of", () => {
    const ana = unpack((pictures as unknown as Record<string, PackedYear>).ana);
    const { buildings } = planFor(ana);
    const top = buildings.find((b) => b.day === busiest(ana))!.h;
    for (const { question, answers } of said.asked) for (const a of answers) {
      const b = buildings.find((x) => x.day === dayIndex(ana, a.date));
      expect(b && b.h / top, `${question} ${a.date}`).toBeGreaterThan(0.2);
    }
  });
});

describe("the front page", () => {
  it("can name another agent at the head of the brief, since the rest of it stays the same", () => {
    for (const agent of ["codex", "opencode"] as const) expect(said.briefs[agent]).toEqual({ ...said.briefs.claude, from: said.briefs.claude.from.replace(/^\[\w+/, `[${agent}`) });
    // The session that is handed over ends when the guide says it does.
    expect(shown.handoff).toContain("17 Dec 2026, 15:30 to 15:37");
    expect(words).toContain("17 Dec, 15:37. The session ends here.");
  });

  it("names all that is read, also when a brief is made", () => {
    const answer = html.match(/What does it read\?<\/summary><p>([\s\S]*?)<\/p>/)![1];
    for (const file of ["git", ".env", "CLAUDE.md", "AGENTS.md"]) expect(answer).toContain(file);
  });

  it("says a change once to who listens to the page", () => {
    // The slider says its day itself, and a bar says how far reading has got.
    expect(html).toMatch(/<output [^>]*data-day aria-live="off">/);
    expect(html).toContain('<p data-far aria-hidden="true">');
  });

  it("has ten scenes in the order they are told", () => {
    expect(status).toBe(200);
    const heads = all(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g, body).map((h) => h.replace(/<select[\s\S]*?<\/select>|<span [^>]*aria-hidden="true">[^<]*<\/span>|<span class="(creature|roll)">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
    expect(heads.slice(0, 10)).toEqual([
      "Start in Claude Code. Finish in Codex.", "Every day you worked is a building.", "Your agents already know this. Now they can tell each other.", "Stop explaining your project twice.",
      "Test your AI app with the agents you have.", "See where the tokens went.", "Try it on.", "Post it.", "Questions", "It stays on your computer.",
    ]);
  });

  it("can be read, and its commands copied, without a script", () => {
    for (const command of ["npx agentmon", 'npx agentmon ask "why did we drop redis"', "npx agentmon handoff on", "npx agentmon handoff --to codex"]) expect(all(/<code[^>]*>([\s\S]*?)<\/code>/g).map((c) => c.replace(/<\/?span>/g, "").replace(/&quot;/g, '"'))).toContain(command);
    for (const { asked } of [said]) expect(words).toContain(asked[0].answers[0].quote);
    for (const l of LOOKS) expect(words).toContain(l.name);
    // Whatever takes a script is taken away with it, by this one class.
    expect(html).toContain('d.classList.add("js")');
    expect(html).toContain("html:not(.js) .js-only{display:none}");
    for (const src of all(/<noscript>[\s\S]*?(?:srcset|src)="([^"]+)"/g)) expect(PICTURES.has(src.replace("/example/", "")), src).toBe(true);
  });

  it("promises nothing that is not so", () => {
    for (const no of [/subscription/i, /\blocal(ly)? (model|llm)/i, /models? (that )?(run|runs|running) (locally|on your)/i, /nothing (ever )?leaves/i, /\bmemory\b/i, /trusted by|loved by|join \d/i, /\bfastest\b|\bbest\b|#1/i, /rmmbr/i]) expect(words).not.toMatch(no);
    expect(words).toContain("The address is on your computer, the model is not: prompts go to the company behind it and count against your plan.");
    expect(words).toContain("These are API list prices, not a bill.");
    expect(words).toContain("This page only counts a folder you open. To search it, use the command.");
    // Only these two answer at the test address unless someone turns on a third.
    expect(words).toContain("Codex or OpenCode answers.");
  });

  it("asks nobody else for anything", () => {
    expect(html).not.toMatch(/_next|<iframe|<form (?!method="dialog")| on[a-z]+=| style=|https?:\/\/[^"]+\.(js|css|woff2?)/);
    expect(new Set(all(/<a [^>]*href="(https?:[^"]*)"/g))).toEqual(new Set([GITHUB_REPO]));
    for (const src of [...all(/<(?:img|script)[^>]* src="([^"]+)"/g), ...all(/srcset="([^"]+)"/g)]) expect(src).toMatch(/^\/(example|app)\//);
    for (const src of all(/src="\/example\/([^"]+)"/g)) expect(PICTURES.get(src)?.(), src).toMatch(/^<svg /);
    // No word of a log, and no more than a phone can take in at once.
    expect(html.length).toBeLessThan(130_000);
  });

  it("names its style and scripts in its policy, and allows no others", () => {
    const policy = headers["content-security-policy"];
    for (const s of [...all(/<script>([\s\S]*?)<\/script>/g), ...all(/<style>([\s\S]*?)<\/style>/g)]) expect(policy).toContain(createHash("sha256").update(s).digest("base64"));
    expect(policy).toMatch(/^default-src 'none'; /);
    expect(policy).not.toMatch(/unsafe|https?:|\*|connect-src/);
    // A folder is read in a worker of our own, and a poster is a picture made here.
    expect(policy).toContain("img-src 'self' blob:; worker-src 'self'");
  });

  it("can be found, and unfurls in the look of its address with a picture that exists", () => {
    expect(html).not.toContain("noindex");
    expect(headers["x-robots-tag"]).toBeUndefined();
    const size = (file: string) => { const png = readFileSync(join(__dirname, "..", file)); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
    for (const look of PREVIEWS) {
      const page = landingPage(look).html;
      expect(page).toContain(`<link rel="canonical" href="${SITE_URL}/">`);
      expect(page).toContain(`<meta property="og:image" content="${SITE_URL}/preview/${look}.png">`);
      expect(size(`public/preview/${look}.png`)).toEqual([1200, 630]);
      // The rest is the same page: it takes its look from the address by itself.
      expect(page.replaceAll(`/preview/${look}.png`, "/preview/model.png")).toBe(html);
    }
    // Where links that were posted before ask for it.
    for (const file of ["opengraph-image.png", "twitter-image.png"]) expect(size(`app/${file}`)).toEqual([1200, 630]);
  });
});

it("offers no folder on a phone, where there is none, and needs no script to know it", () => {
  const { html } = landingPage();
  const buttons = [...html.matchAll(/<a class="button[^"]*" href="\/spend" data-open>(.*?)<\/a>/g)].map((m) => m[1]);
  expect(buttons.length).toBeGreaterThan(1);
  for (const b of buttons) expect(b).toBe('<span class="here">See my own year</span><span class="away">Send to my computer</span>');
  expect(html).toContain("@media (hover:none) and (pointer:coarse){.here{display:none}.away{display:inline}}");
});

it("keeps its looks at hand without standing on the words: the bar folds into one button", () => {
  const { html } = landingPage();
  expect(html).toMatch(/<button class="folded-looks js-only" type="button" data-unfold aria-label="Looks of this site"/);
  // Of the two, one is in sight, and the other is not reached with the keyboard either.
  expect(html).toContain(".folded .looks{visibility:hidden;");
  expect(html).toContain("html:not(.folded) .folded-looks{visibility:hidden;");
  // It starts open, and without a script there is nothing to press.
  expect(html).not.toMatch(/<html[^>]*folded/);
});

it("shows what was typed three times in the order it was typed", () => {
  const day = (source: string) => Date.parse(`${/, (\d+ \w+) /.exec(source)![1]} 2026`);
  const days = said.repeat.typed.map((t) => day(t.source));
  expect(days).toEqual([...days].sort((a, b) => a - b));
});
