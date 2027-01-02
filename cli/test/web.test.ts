// `agentmon web`, started as a person would start it and asked as a browser would,
// then asked the way another website, another address or a curious script might.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { fromWire } from "../../src/lib/wire";
import { dashboard, listen } from "../src/web/server";
import { newHome, remove, run } from "./home";
import { ask, start, stopAll } from "./support/server";

let home: string;
let port: number;
beforeAll(async () => {
  home = newHome();
  writeHome(synthesize(PROFILES.small), home);
  ({ port } = await start(home, "--port", "0"));
});
afterAll(() => {
  stopAll();
  remove(home);
});

describe("the page and its files", () => {
  it("serves the five sections as one page, with a policy", async () => {
    const pages = await Promise.all(["year", "spend", "sessions", "projects", "habits"].map((s) => ask(port, `/${s}`)));
    for (const p of pages) {
      expect([p.status, p.body]).toEqual([200, pages[0].body]);
      expect(p.headers).toMatchObject({ "content-security-policy": expect.stringContaining("default-src 'none'"), "x-content-type-options": "nosniff", "cache-control": "no-store" });
    }
    for (const [, file] of pages[0].body.matchAll(/(?:src|href)="([^"]+)"/g)) expect((await ask(port, file)).status, file).toBe(200);
  });

  it("sends / and the old pages to where they are now", async () => {
    const to = await Promise.all(["/", "/overview", "/tools", "/share"].map((p) => ask(port, p)));
    expect(to.map((r) => [r.status, r.headers.location])).toEqual([[302, "/year"], [302, "/spend"], [302, "/habits"], [302, "/year"]]);
  });

  it("serves nothing else", async () => {
    writeFileSync(join(home, "secret.txt"), "secret");
    const paths = ["/nothing", "/app/nothing.js", "/app/", "/api/", "/api/toString", "/__proto__", "/../package.json", "/..%2f..%2fpackage.json", "/app/..%2f..%2findex.js", "/app/%2e%2e/%2e%2e/index.js", "/%00", "//etc/passwd", "/app/..\\..\\index.js", "/secret.txt", "/%"];
    for (const p of paths) expect((await ask(port, p)).status, p).toBe(404);
  });

  it("has the licences of what is bundled into it, and no folder of the computer that built it", () => {
    const dist = join(import.meta.dirname, "../dist");
    const files = readdirSync(join(dist, "web")).filter((f) => f.endsWith(".js"));
    expect(files.length).toBeGreaterThan(1);
    for (const f of files) expect(readFileSync(join(dist, "web", f), "utf8").includes(join(dist, "../..")), f).toBe(false);
    const licences = readdirSync(dist, { recursive: true }).map(String).filter((f) => /licen[cs]e/i.test(f)).join(" ");
    for (const name of ["react", "react-dom", "scheduler"]) expect(licences).toContain(name);
  });
});

describe("the numbers", () => {
  it("are the ones agentmon --json prints", async () => {
    const r = await ask(port, "/api/snapshot");
    const snap = fromWire(JSON.parse(r.body));
    const { summary } = JSON.parse(run(home, ["--json"]).out);
    const sum = (f: (m: (typeof snap.messages)[number]) => number) => snap.messages.reduce((n, m) => n + f(m), 0);
    expect(sum((m) => m.usage.input + m.usage.output + m.usage.cacheRead + m.usage.cacheCreate5m + m.usage.cacheCreate1h)).toBe(summary.totalTokens);
    expect(sum((m) => m.cost)).toBeCloseTo(summary.cost, 6);
    expect(summary.totalTokens).toBeGreaterThan(0);
  });

  it("are not sent again until a log changes", async () => {
    const etag = (await ask(port, "/api/snapshot")).headers.etag as string;
    expect(await ask(port, "/api/snapshot", { "if-none-match": etag })).toMatchObject({ status: 304, body: "" });
    expect((await ask(port, "/api/snapshot", { "if-none-match": '"another"' })).status).toBe(200);
  });

  it("come with how far a read has got, what is missing, and an agent's words when there are some", async () => {
    const [progress, coverage, words, bad] = await Promise.all(["progress", "coverage", "words?period=2026", "words?period=soon"].map((p) => ask(port, `/api/${p}`)));
    expect(JSON.parse(progress.body)).toEqual({ done: expect.any(Number), total: expect.any(Number) });
    expect(JSON.parse(coverage.body)).toMatchObject({ groups: expect.arrayContaining([expect.objectContaining({ title: "What could be missing" })]) });
    expect([words.status, words.body, bad.status]).toEqual([200, "null", 400]);
  });
});

describe("everyone else", () => {
  const me = () => `127.0.0.1:${port}`;

  it.each([
    ["another name for this address", { host: "evil.example" }],
    ["another website", { "sec-fetch-site": "cross-site" }],
    ["another program's page on this computer", { origin: "http://localhost:3000" }],
    ["a page with no origin", { origin: "null" }],
  ])("%s gets no numbers", async (_, headers) => {
    for (const p of ["/api/snapshot", "/api/coverage", "/api/words?period=2026", "/api/progress"]) {
      const r = await ask(port, p, { host: me(), ...headers });
      expect([r.status, r.body.startsWith("agentmon ")], p).toEqual([403, true]);
      expect(r.headers["access-control-allow-origin"]).toBeUndefined();
    }
  });

  it.each(["POST", "PUT", "DELETE", "OPTIONS"])("cannot %s", async (method) => {
    expect((await ask(port, "/api/snapshot", {}, method)).status).toBe(405);
  });

  it("cannot reach it from another computer", async () => {
    const outside = Object.values(networkInterfaces()).flat().find((n) => n?.family === "IPv4" && !n.internal)?.address;
    if (!outside) return expect(readFileSync(join(import.meta.dirname, "../src/web/server.ts"), "utf8")).toContain('const HOST = "127.0.0.1"');
    await expect(fetch(`http://${outside}:${port}/year`)).rejects.toThrow();
  });
});

describe("starting and stopping", () => {
  const hold = (p: number) => new Promise<Server>((done) => {
    const s = createServer().listen({ host: "127.0.0.1", port: p }, () => done(s));
  });

  it("says where it is, and stops cleanly when told to", async () => {
    const { child, said } = await start(home, "--port", "0");
    const code = new Promise((done) => child.once("exit", done));
    child.kill("SIGINT");
    expect(await code).toBe(0);
    expect(said()).toMatch(/^agentmon is running at http:\/\/127\.0\.0\.1:\d+\/year#key=agentmon_[\w-]{43}\nOnly this computer can reach it\. Programs on it can use http:\/\/127\.0\.0\.1:\d+\/api\/v1; the key is in ~\/\.agentmon\/api-token\.\nPress Ctrl-C to stop\.\n\nStopped\.\n$/);
  });

  it("gives the page its key once, for the code that the browser was opened with", async () => {
    const code = "agentmon_".padEnd(52, "c");
    const { server, port } = await listen(0, true, dashboard({ api: "agentmon_api", page: "agentmon_page", code }, join(import.meta.dirname, "../dist/web")));
    try {
      expect((await ask(port, "/api/page-key")).status).toBe(403);
      expect((await ask(port, "/api/page-key?code=agentmon_page")).status).toBe(403);
      expect((await ask(port, `/api/page-key?code=${code}`, { "sec-fetch-site": "cross-site" })).status).toBe(403);
      const given = await ask(port, `/api/page-key?code=${code}`);
      expect([given.status, JSON.parse(given.body)]).toEqual([200, { key: "agentmon_page" }]);
      const again = await ask(port, `/api/page-key?code=${code}`);
      expect([again.status, again.body]).toEqual([403, expect.not.stringContaining("agentmon_page")]);
    } finally {
      server.close();
    }
  });

  it("refuses a port that is taken when it was asked for by number", async () => {
    const s = await hold(0);
    const taken = (s.address() as { port: number }).port;
    const r = run(home, ["web", "--no-open", "--port", String(taken)]);
    s.close();
    expect([r.code, r.err]).toEqual([2, expect.stringContaining(`Port ${taken} is in use`)]);
  });

  it.each([["--port", "http"], ["--port", "70000"], ["--port", "-1"], ["--prot", "1"], ["now"]])("refuses %s %s", (...args) => {
    expect(run(home, ["web", ...args]).code).toBe(2);
  });
});
