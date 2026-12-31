import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SECTIONS } from "@/lib/explore";
import { isLocalHost, isLocalRequest } from "@/lib/localOnly";
import { SITE_URL } from "@/lib/site";
import { MOVED } from "@/web/address";
import { dashboardPage } from "@/web/page";

const ask = (h: Record<string, string>) => isLocalRequest(new Headers(h));

// The server itself is asked in cli/test/web.test.ts.
describe("who may read the numbers of a local dashboard", () => {
  it.each([
    [{ host: "localhost:4477" }],
    [{ host: "127.0.0.1:4477", origin: "http://127.0.0.1:4477", "sec-fetch-site": "same-origin" }],
    [{ host: "[::1]:4477" }],
  ])("allows %j", (h) => expect(ask(h as Record<string, string>)).toBe(true));

  it.each([
    [{}],
    [{ host: "evil.example" }], // DNS rebinding: the page's own name, our address
    [{ host: "localhost.evil.example:4477" }],
    [{ host: "192.168.1.20:4477" }],
    [{ host: "localhost:4477", origin: "https://evil.example" }],
    [{ host: "localhost:4477", origin: "http://localhost:3000" }],
    [{ host: "localhost:4477", origin: "null" }],
    [{ host: "localhost:4477", "sec-fetch-site": "cross-site" }],
    [{ host: "localhost:4477", "sec-fetch-site": "same-site" }],
  ])("refuses %j", (h) => expect(ask(h as Record<string, string>)).toBe(false));

  it("lets a link on another page open the empty page, and only at this machine's address", () => {
    expect(isLocalHost(new Headers({ host: "localhost:4477", "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(isLocalHost(new Headers({ host: "evil.example" }))).toBe(false);
  });
});

describe("the page", () => {
  const { html, headers } = dashboardPage();
  const policy = headers["content-security-policy"];

  it("runs nothing but its own files and the one script it carries", () => {
    const inline = [...html.matchAll(/<(script|style)>([^]*?)<\/\1>/g)];
    expect(inline.map((m) => m[1]).sort()).toEqual(["script", "style"]);
    for (const [, tag, body] of inline) {
      expect(policy.split("; ").find((d) => d.startsWith(`${tag}-src`)), tag).toContain(createHash("sha256").update(body).digest("base64"));
    }
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("connect-src 'self'");
    expect(policy).not.toMatch(/unsafe|https?:|\*/);
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("holds no numbers, so it can be the same for everyone", () => {
    expect(html).toBe(dashboardPage().html);
    expect(html).toContain("Reading your logs");
  });
});

it("still answers every address the old dashboard had", () => {
  expect(Object.keys(MOVED).sort()).toEqual(["activity", "cache", "models", "overview", "share", "sources", "tools"]);
  const now = SECTIONS.map((s) => s.id as string);
  expect(Object.values(MOVED).every((to) => now.includes(to))).toBe(true);
  expect(Object.keys(MOVED).some((from) => now.includes(from))).toBe(false);
});

it("previews the site on this machine only", () => {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
  expect(scripts.dev).toContain("-H 127.0.0.1");
  expect(scripts.start).toContain("-H 127.0.0.1");
});

describe("where links and images point", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is the real site", () => {
    expect(SITE_URL).toBe("https://agentmon.satviksawhney.in");
  });

  // On 31 December 2026 a domain was connected in Vercel after 0.3.0 was published. Shared pages
  // moved to it at the next build, and the published command refused every link they gave out.
  it("does not move because a domain was connected to the host", async () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "new-domain.example");
    vi.resetModules();
    expect((await import("@/lib/site")).SITE_URL).toBe(SITE_URL);
  });
});
