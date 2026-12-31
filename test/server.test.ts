import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { isLocalRequest, localOnly } from "@/lib/localOnly";
import { SITE_URL } from "@/lib/site";

const ask = (h: Record<string, string>) => isLocalRequest(new Headers(h));

describe("the local API answers this machine only", () => {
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
  ])("refuses %j", (h) => expect(ask(h as Record<string, string>)).toBe(false));

  it("does not run the handler for a refused request", async () => {
    let ran = false;
    const res = await localOnly(async () => ((ran = true), new Response()))(new Request("http://x/", { headers: { host: "evil.example" } }));
    expect([res.status, ran]).toEqual([403, false]);
  });

  it("listens on this machine only", () => {
    const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
    expect(scripts.dev).toContain("-H 127.0.0.1");
    expect(scripts.start).toContain("-H 127.0.0.1");
  });

  it("guards every route", () => {
    for (const route of readdirSync("app/api")) {
      expect(readFileSync(join("app/api", route, "route.ts"), "utf8"), route).toMatch(/= localOnly\(/);
    }
  });
});

it("points links and images at the real site", () => {
  expect(SITE_URL).toBe("https://agentmon-ai-analytics.vercel.app");
});
