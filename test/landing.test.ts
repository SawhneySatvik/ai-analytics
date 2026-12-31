// The front page: what it shows is counted, what it asks for works, and it stays light.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { countExamples } from "../scripts/gen-examples";
import { TEMPLATES } from "@/lib/cards";
import { exampleCard, handleOf, PEOPLE, PICTURES, yearOf } from "@/lib/landing/people";
import { landingImageAlt } from "@/lib/landing/image";
import { landingPage } from "@/lib/landing/page";
import { GITHUB_REPO } from "../src/lib/links";
import { SITE_URL } from "@/lib/site";
import { PASTE_PROMPT } from "@/lib/tokenYear/prompt";

const { html, headers, status } = landingPage();
const all = (r: RegExp) => [...html.matchAll(r)].map((m) => m[1]);

describe("the invented years", () => {
  it("are what the invented logs add up to today", async () => {
    const counted = JSON.parse(JSON.stringify(await countExamples()));
    for (const p of PEOPLE) expect(counted[p.id], `${p.id}: run npm run gen:examples`).toEqual(yearOf(p.id));
  }, 30_000);

  it("belong to nobody: every name says so, and so does every description", () => {
    for (const p of PEOPLE) {
      expect(handleOf(p.id)).toMatch(/^example_[a-z]{1,7}$/);
      for (const t of TEMPLATES) expect(exampleCard(p, t.id, "wide").alt).toMatch(/^An invented example\. /);
    }
    expect(landingImageAlt(yearOf("ana"))).toMatch(/^An invented example\. /);
  });

  it("give three different types, so three differently coloured pages", () => {
    expect(new Set(PEOPLE.map((p) => yearOf(p.id).type!.id)).size).toBe(PEOPLE.length);
  });
});

describe("the front page", () => {
  it("opens with a card and the line to paste, before anything else", () => {
    expect(status).toBe(200);
    const at = (s: string) => html.indexOf(s);
    expect(at("data-draw")).toBeGreaterThan(0);
    expect(at("data-draw")).toBeLessThan(at('id="line"'));
    expect(at('id="line"')).toBeLessThan(at("<h2"));
    const line = html.match(/<p id="line">([\s\S]*?)<\/p>/)![1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
    expect(line).toBe(PASTE_PROMPT);
  });

  it("can be played: every card of every person, each a picture we serve", () => {
    for (const p of PEOPLE) for (const t of TEMPLATES) {
      expect(all(/<figure id="([^"]+)"/g)).toContain(`${p.id}-${t.id}`);
      expect(all(/<a href="#([^"]+)"/g)).toContain(`${p.id}-${t.id}`);
    }
    const asked = [...all(/<img [^>]*src="([^"]+)"/g), ...all(/srcset="([^"]+)"/g)];
    expect(asked).toHaveLength((PEOPLE.length * TEMPLATES.length - 1) * 2);
    for (const src of asked) expect(PICTURES.get(src.replace("/example/", ""))?.(), src).toMatch(/^<svg /);
  });

  it("loads no framework, and other cards only when they are near", () => {
    expect(html).not.toMatch(/_next|<script [^>]*src=|<iframe|<form| on[a-z]+=| style=/);
    expect(html.match(/<img /g)).toHaveLength(html.match(/<img loading="lazy"/g)!.length);
    expect(html.length).toBeLessThan(200_000);
  });

  it("names its style and scripts in its policy", () => {
    const policy = headers["content-security-policy"];
    for (const s of [...all(/<script>([\s\S]*?)<\/script>/g), ...all(/<style>([\s\S]*?)<\/style>/g)]) {
      expect(policy).toContain(createHash("sha256").update(s).digest("base64"));
    }
    expect(new Set(all(/<a href="(https?:[^"]*)"/g))).toEqual(new Set([GITHUB_REPO]));
  });

  it("can be found, and unfurls with a picture that exists", () => {
    expect(html).not.toContain("noindex");
    expect(headers["x-robots-tag"]).toBeUndefined();
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}/">`);
    expect(html).toContain(`<meta property="og:image" content="${SITE_URL}/opengraph-image.png">`);
    const png = readFileSync(join(__dirname, "..", "app", "opengraph-image.png"));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.equals(readFileSync(join(__dirname, "..", "app", "twitter-image.png")))).toBe(true);
  });
});
