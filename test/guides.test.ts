// What the guides promise, as far as a page can be read. That their commands work is
// checked where the command is: cli/test/guides.test.ts.

import { describe, expect, it } from "vitest";

import { guidePage, GUIDES } from "@/lib/guides/page";
import { landingPage } from "@/lib/landing/page";
import { lostPage } from "@/lib/share/lost";
import config from "../next.config";

const pages = [null, ...GUIDES.map((g) => g.id)].map((id) => [id ?? "the list", guidePage(id).html] as const);
const words = (html: string) => html.slice(html.indexOf("<main")).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");

describe.each(pages)("%s", (_, html) => {
  it("is one page with a heading, found by search engines, and asks nobody for anything", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).not.toMatch(/noindex| style=|<form/);
    expect(html).toMatch(/<link rel="canonical" href="https:[^"]+\/guides/);
    for (const [, src] of html.matchAll(/ src="([^"]*)"/g)) expect(src).toMatch(/^\/(app|example)\//);
  });

  it("links only to pages that exist", () => {
    for (const [, to] of html.matchAll(/href="(\/guides[^"]*)"/g)) expect(["/guides", ...GUIDES.map((g) => `/guides/${g.id}`)]).toContain(to);
  });

  it("claims no more than is so", () => {
    for (const no of [/subscription/i, /\blocal(ly)? (model|llm)/i, /nothing (ever )?leaves/i, /\bmemory\b/i, /remembers/i]) expect(words(html)).not.toMatch(no);
    expect(words(html)).toContain("in these examples are invented");
    expect(html).not.toMatch(/sk-ant-|\/Users\/|\/private\//);
  });
});

it("every guide says what goes where, and how to end it", () => {
  for (const g of GUIDES) {
    const html = guidePage(g.id).html;
    for (const title of ["Where the text goes", "Turn it off"]) expect(html, g.id).toContain(`<h2>${title}</h2>`);
    expect(words(html)).toContain("the company behind");
    expect(html).toContain(g.command.replace(/"/g, "&quot;"));
  }
  const handing = words(guidePage("switch").html);
  for (const [name, company] of [["Codex", "OpenAI"], ["Claude Code", "Anthropic"]]) expect(handing).toContain(`${company} for ${name}`);
  expect(words(guidePage("test-address").html)).toContain("Only the address is on your computer.");
});

it("can be reached from every page", () => {
  expect(landingPage().html).toContain('href="/guides"');
  for (const [, html] of pages) expect(html).toContain('href="/guides"');
});

it("an address that leads nowhere says so, is not listed anywhere, and offers ways on", async () => {
  const { status, html } = lostPage();
  expect(status).toBe(404);
  expect(html).toContain("noindex");
  expect(html.match(/<h1/g)).toHaveLength(1);
  for (const to of ["/", "/guides", "/year"]) expect(html).toContain(`href="${to}"`);
  // Only after every real page and file was tried.
  expect(await config.rewrites!()).toMatchObject({ afterFiles: [], fallback: [{ source: "/:path*", destination: "/lost" }] });
});
