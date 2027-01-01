// The page and the picture behind a shared link, from the outside: whatever is in
// the address, only checked figures come back out.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { rng } from "../scripts/synth";
import { CARD_LOOKS } from "@/lib/cards";
import { decodeYear, encodeYear, MAX_CODE } from "@/lib/cards/code";
import { pictureOfShared } from "@/lib/picture/from";
import { pack, type PackedYear } from "@/lib/picture/year";
import { linkContents } from "@/lib/share/contents";
import { linkImage } from "@/lib/share/image";
import { readLink, yearLink } from "@/lib/share/link";
import { lookOf } from "@/lib/themes";
import { sharePage } from "@/lib/share/page";
import { SITE_URL } from "@/lib/site";
import { GITHUB_REPO } from "../src/lib/links";
import { CHARS, reseal, someone } from "./support/people";

const [ana, ben] = [{ ...someone(1), handle: "ana" }, { ...someone(2), handle: null }];
const [a, b] = [ana, ben].map((s) => encodeYear(s)!);
const scripts = (html: string) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const copied = (html: string) => html.match(/<p id="line">([\s\S]*?)<\/p>/)![1].replace(/<[^>]+>/g, "").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");

describe("a shared page", () => {
  const one = sharePage([a]);
  const two = sharePage([a, b]);

  it("asks for one thing, and the line it copies answers this very link", () => {
    const main = one.html.slice(one.html.indexOf("<main"), one.html.indexOf("</main>"));
    expect(main.match(/<button/g)).toHaveLength(2); // the second, for phones, sends the page to a computer
    expect(one.html).toContain("Put yours next to mine");
    expect(copied(one.html)).toContain(`npx -y agentmon@latest year --vs '${SITE_URL}/y/${a}'`);
    // On a match, the next person answers whoever made it.
    expect(copied(two.html)).toContain(`--vs '${SITE_URL}/y/${a}'`);
    expect(two.html).toContain("Put yours next to @ana's");
  });

  it("says what its picture is without naming one that only some looks have", () => {
    const labels = [one, two].flatMap(({ html }) => [...html.matchAll(/<canvas role="img" aria-label="([^"]*)"/g)].map((m) => m[1]));
    expect(labels).toHaveLength(3);
    for (const l of labels) {
      expect(l).toMatch(/active days?\. .*Drawn day by day\. The busiest was/);
      expect(l).not.toMatch(/bar|building|groove/);
    }
  });

  it("explains days without hours on a match, whoever of the two has them", () => {
    const half = encodeYear({ ...ben, reported: Math.round(ben.tokens / 2) })!;
    for (const codes of [[a, half], [half, a]]) expect(sharePage(codes).html).toContain("Nobody knows the hours of the days that only Claude Code reports");
  });

  it("unfurls as the sender's card, and stays out of search", () => {
    for (const [page, path] of [[one, a], [two, `${a}/${b}`]] as const) {
      expect(page.html).toContain(`<meta property="og:image" content="${SITE_URL}/card/${path}">`);
      expect(page.html).toContain('<meta name="twitter:card" content="summary_large_image">');
      expect(page.html).toContain('<meta name="robots" content="noindex">');
      expect(page.headers["x-robots-tag"]).toBe("noindex");
      expect(page.html).toContain("self-reported");
      expect(page.html).toContain("it passes through our host, Vercel");
    }
  });

  it("runs only its own scripts and loads nothing from elsewhere", () => {
    for (const { html, headers } of [one, two, sharePage(["x"])]) {
      const policy = headers["content-security-policy"];
      const used = scripts(html);
      expect(used.length).toBeGreaterThan(0);
      for (const s of used) expect(policy).toContain(createHash("sha256").update(s).digest("base64"));
      expect(policy).toContain(createHash("sha256").update(html.match(/<style>([\s\S]*?)<\/style>/)![1]).digest("base64"));
      expect(policy).toMatch(/^default-src 'none'/);
      expect(html).not.toMatch(/ on[a-z]+=| style=|<iframe|<form|javascript:/i);
      for (const [, src] of html.matchAll(/ src="([^"]*)"/g)) expect(src).toMatch(/^\/(app\/looks\.js$|card\/)/);
      expect(html).not.toMatch(/<link[^>]* href="(?:https?:)?\/\//);
      expect(policy).not.toMatch(/unsafe|https?:|\*|connect-src|blob:/);
      // One way off the page, to the source code, and it does not carry the address along.
      const away = [...html.matchAll(/<a href="(https?:[^"]*)"/g)].map((m) => m[1]);
      expect(new Set(away)).toEqual(new Set([GITHUB_REPO]));
      expect(headers["referrer-policy"]).toBe("no-referrer");
    }
  });

  it("is light enough for a phone", () => {
    expect(two.html.length).toBeLessThan(160_000);
    expect(one.html.length).toBeLessThan(160_000);
  });

  it("draws the days that are in the link, and nothing else about anyone", () => {
    for (const [{ html }, codes] of [[one, [a]], [two, [a, b]]] as const) {
      const packed = [...html.matchAll(/<script type="application\/json" data-year="\w+">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]) as PackedYear);
      const first = (y: { start: string }, z: { start: string }) => y.start.localeCompare(z.start);
      const shown = packed.sort(first);
      const inLink = codes.map((c) => JSON.parse(JSON.stringify(pack(pictureOfShared(decodeYear(c)!)))) as PackedYear).sort(first);
      expect(packed).toHaveLength(codes.length);
      for (const [i, s] of inLink.entries()) {
        expect(shown[i]).toEqual(s);
        // A link has no names of models, so neither has its picture.
        expect(s.models.every(([name]) => name === "")).toBe(true);
      }
      // For who has no script: the card that the link unfurls as.
      expect(html).toMatch(/<noscript><img src="\/card\//);
    }
  });
});

describe("an address someone made up", () => {
  const broken = sharePage(["nope"]).html;

  it("gets one page that repeats nothing from it", () => {
    for (const codes of [[], [""], [a, "nope"], ["nope", a], [a, b, a], ["<script>alert(1)</script>"], ["%3Cscript%3E"], ["../../etc/passwd"], ["1".repeat(1e6)], [a.slice(0, -1)], ["\0"], ["__proto__"]]) {
      const page = sharePage(codes);
      expect([page.status, page.html === broken]).toEqual([404, true]);
      expect(page.headers["cache-control"]).toBe("no-store");
      expect(linkImage(codes)).toBeNull();
    }
  });

  it("cannot put anything on a page but figures and a name", () => {
    const r = rng(7);
    const any = (n: number) => Array.from({ length: n }, () => CHARS[Math.floor(r() * 64)]).join("");
    let shown = 0;
    for (let i = 0; i < 1500; i++) {
      const at = 3 + Math.floor(r() * 30);
      const code = reseal(a.slice(0, at) + any(1 + Math.floor(r() * 3)) + a.slice(at + 1 + Math.floor(r() * 3)));
      const page = sharePage([code]);
      if (page.status !== 200) continue;
      shown++;
      expect(page.html).not.toMatch(/NaN|undefined|Infinity|\[object/);
      expect(scripts(page.html)).toEqual(scripts(sharePage([a]).html));
      if (shown % 20 === 0) expect(linkImage([code])).toMatch(/^<svg[^>]* width="1200" height="630"/);
    }
    expect(shown).toBeGreaterThan(30);
  });
});

describe("a pasted link", () => {
  const link = yearLink(ana)!;

  it("is read however it was pasted", () => {
    for (const text of [link, ` ${link}\n`, `'${link}'`, `<${link}>`, `${link}.`, `${link}/`, `${link}?utm_source=x`, `${link}#top`, a, `https://agentmon-ai-analytics.vercel.app/y/${a}`]) {
      expect(readLink(text)?.mine.handle, text.slice(0, 20)).toBe("ana");
    }
    const match = readLink(yearLink(ben, ana)!)!;
    expect([match.mine.handle, match.theirs!.handle]).toEqual([null, "ana"]);
  });

  it.each(["agentmon.satviksawhney.in", "agentmon-ai-analytics.vercel.app"])("is ours on %s, now and later", (host) => {
    expect(readLink(`https://${host}/y/${a}`)?.mine.handle).toBe("ana");
    expect(readLink(`https://${host}/y/${b}/${a}`)?.theirs?.handle).toBe("ana");
  });

  it("is refused when it is not one of ours", () => {
    for (const text of ["", link.slice(0, -4), link.replace("https://", "https://evil.example/"), `https://evil.example/y/${a}`, `https://agentmon.satviksawhney.in.evil.example/y/${a}`, `${SITE_URL}/card/${a}`, `${SITE_URL}@evil.example/y/${a}`, "javascript:alert(1)", `file:///y/${a}`, "x".repeat(1e6)]) {
      expect(readLink(text), text.slice(0, 40)).toBeNull();
    }
  });

  it("says what it holds, read back from the link", () => {
    const rows = Object.fromEntries(linkContents(link).map((r) => [r.label, r.text]));
    expect(rows.Name).toBe("@ana");
    expect(Object.keys(rows)).toHaveLength(7);
    expect(linkContents(yearLink(ben)!)[0].text).toBe("none");
  });

  it("opens in the look of the card it was sent from, says so, and is still the same year", () => {
    const looks = Object.entries(CARD_LOOKS);
    expect(looks.map(([, look]) => look)).toEqual(["city", "hatch", "tune"]);
    for (const [card, look] of looks) {
      const dressed = yearLink(ana, null, look)!;
      expect(dressed, card).toBe(`${link}?look=${look}`);
      expect(readLink(dressed)).toEqual(readLink(link));
      // What someone agrees to is all that they send.
      expect(linkContents(dressed)).toEqual([...linkContents(link), { label: "Look", text: `it opens in ${lookOf(look).name}` }]);
    }
    expect(linkContents(`${link}?look=evil`)).toEqual(linkContents(link));
  });

  it("stays short enough to send", () => {
    // Discord takes 2,000 characters in a message.
    expect(`${SITE_URL}/y/`.length + MAX_CODE * 2 + 1).toBeLessThan(1000);
  });
});
