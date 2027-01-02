// /api/v1, asked by a program that has the key, by programs that do not, and by other
// websites. Every answer is held against docs/openapi.json, which is what people build on.

import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import openapi from "../../docs/openapi.json";
import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { claudeFile, idIn, WORK, writeClaude, writeCodex, writeOpenCode } from "../../test/support/sessions";
import { connect, newHome, remove, run } from "./home";
import { ask, start, stopAll } from "./support/server";

// ── the description, as a check ──────────────────────────────────────────────

type Schema = { $ref?: string; type?: string | string[]; enum?: unknown[]; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean; items?: Schema; format?: string };
const schemas = openapi.components.schemas as Record<string, Schema>;
const kind = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" && Number.isInteger(v) ? "integer" : typeof v);

/** What is wrong with a value, by the description. */
function wrong(v: unknown, s: Schema, at = "answer"): string[] {
  if (s.$ref) return wrong(v, schemas[s.$ref.split("/").at(-1)!], at);
  const types = s.type ? [s.type].flat() : [];
  const is = kind(v);
  if (types.length && !types.includes(is) && !(is === "integer" && types.includes("number"))) return [`${at} is ${is}, not ${types}`];
  if (s.enum && !s.enum.includes(v)) return [`${at} is ${v}`];
  if (s.format === "date-time" && v !== null && new Date(v as string).toISOString() !== v) return [`${at} is not a time`];
  if (is === "array") return (v as unknown[]).flatMap((x, i) => wrong(x, s.items!, `${at}[${i}]`));
  if (is !== "object") return [];
  const o = v as Record<string, unknown>;
  return [
    ...(s.required ?? []).filter((k) => !(k in o)).map((k) => `${at}.${k} is missing`),
    ...Object.keys(o).flatMap((k) => (s.properties?.[k] ? wrong(o[k], s.properties[k], `${at}.${k}`) : s.additionalProperties === false ? [`${at}.${k} is not described`] : [])),
  ];
}
const described = (path: string, status: number): Schema => {
  const at = Object.keys(openapi.paths).find((p) => new RegExp(`^${p.replace(/\{\w+\}/g, "[^/]+")}$`).test(path.split("?")[0]))!;
  return (openapi.paths as any)[at].get.responses[status].content["application/json"].schema;
};

// ── a home with three agents in two projects ─────────────────────────────────

const NOON = Date.UTC(2026, 11, 30, 18, 0, 0);
let home: string;
let shop: string;
let port: number;
let key: string;
const talk = (agent: number) => ({ ...WORK(shop, NOON + agent * 1e6), id: `${agent}f9b2c1e-1111-4222-8333-444455556666` });
const allow = (what: "handoff" | "ask" = "handoff") =>
  writeFileSync(join(home, ".agentmon/handoff.json"), JSON.stringify(what === "ask" ? { version: 2, projects: { [shop]: { handoff: "2026-12-30T00:00:00.000Z", ask: "2026-12-30T00:00:00.000Z" } } } : { version: 1, projects: { [shop]: { since: "2026-12-30T00:00:00.000Z" } } }));

beforeAll(async () => {
  home = realpathSync(newHome());
  writeHome(synthesize(PROFILES.small), home);
  shop = join(home, "work/shop");
  mkdirSync(join(shop, ".git"), { recursive: true });
  writeClaude(home, talk(1));
  writeCodex(home, talk(2));
  writeOpenCode(home, talk(3));
  ({ port } = await start(home, "--port", "0"));
  key = readFileSync(join(home, ".agentmon/api-token"), "utf8").trim();
});
afterAll(() => {
  stopAll();
  remove(home);
});

/** With the key, and held against the description. */
async function get(path: string, status = 200): Promise<any> {
  const r = await ask(port, `/api/v1${path}`, { authorization: `Bearer ${key}` });
  expect(r.status, r.body).toBe(status);
  const body = JSON.parse(r.body);
  expect(wrong(body, described(path, status)), path).toEqual([]);
  return body;
}

describe("who gets an answer", () => {
  const ALL = ["/sessions", "/sessions/x", "/usage", "/handoff/x", "/ask?q=x&project=/x", "/ask/x?project=/x", "/repeats", "/repeats?project=/x", "/events", "/nothing"];

  it("nobody without the key", async () => {
    for (const path of ALL) {
      for (const authorization of [undefined, "", key, "Bearer", "Bearer ", `Bearer ${key.slice(0, -1)}`, `Bearer ${key}x`, `Basic ${key}`, "Bearer undefined"]) {
        const r = await ask(port, `/api/v1${path}`, authorization === undefined ? {} : { authorization });
        expect([r.status, r.headers["www-authenticate"]], `${path} ${authorization}`).toEqual([401, 'Bearer realm="agentmon"']);
        expect(wrong(JSON.parse(r.body), schemas.Error)).toEqual([]);
        expect(r.body).not.toContain(key);
      }
      expect((await ask(port, `/api/v1${path}?key=${key}&token=${key}&access_token=${key}`)).status).toBe(401); // an address is kept in too many places
    }
  });

  it("no other website and no other name for this computer, even with it", async () => {
    const me = `127.0.0.1:${port}`;
    for (const path of [...ALL, "/openapi.json"]) {
      const others: Record<string, string>[] = [{ host: "evil.example" }, { host: me, "sec-fetch-site": "cross-site" }, { host: me, "sec-fetch-site": "same-site" }, { host: me, origin: "http://localhost:3000" }, { host: me, origin: "null" }, { host: me, origin: "https://agentmon.satviksawhney.in" }];
      for (const headers of others) {
        const r = await ask(port, `/api/v1${path}`, { ...headers, authorization: `Bearer ${key}` });
        expect(r.status, `${path} ${JSON.stringify(headers)}`).toBe(403);
        expect(r.headers["access-control-allow-origin"]).toBeUndefined();
      }
    }
  });

  it("nobody who wants to change something", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) expect((await ask(port, "/api/v1/sessions", { authorization: `Bearer ${key}` }, method)).status).toBe(405);
  });

  it("with a key that only this account can read, which stays the same", async () => {
    const file = join(home, ".agentmon/api-token");
    expect(key).toMatch(/^agentmon_[\w-]{43}$/);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    chmodSync(file, 0o644);
    const again = await start(home, "--port", "0");
    expect(readFileSync(file, "utf8").trim()).toBe(key);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    // The page's own key is another one, and good for that run only.
    const page = again.said().match(/#key=(\S+)/)![1];
    expect(page).not.toBe(key);
    expect(again.said()).not.toContain(key);
    expect((await ask(again.port, "/api/v1/usage", { authorization: `Bearer ${page}` })).status).toBe(200);
    expect((await ask(port, "/api/v1/usage", { authorization: `Bearer ${page}` })).status).toBe(401);
    for (const at of ["/year", "/app/app.js"]) expect((await ask(again.port, at)).body.includes(page), at).toBe(false);
  });
});

describe("the answers", () => {
  it("are described in a file that anybody here can read, and all of it is there", async () => {
    const r = await ask(port, "/api/v1/openapi.json");
    expect(JSON.parse(r.body)).toEqual(openapi);
    expect(openapi.openapi).toBe("3.1.0");
    expect(Object.keys(openapi.paths)).toEqual(["/sessions", "/sessions/{id}", "/usage", "/handoff/{id}", "/ask", "/ask/{place}", "/repeats", "/events", "/openapi.json"]);
    for (const [, name] of JSON.stringify(openapi).matchAll(/#\/components\/schemas\/(\w+)/g)) expect(schemas).toHaveProperty(name);
    const ids = Object.values(openapi.paths).map((p) => p.get.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    // No way to write is described, because there is none.
    for (const p of Object.values(openapi.paths)) expect(Object.keys(p)).toEqual(["get"]);
  });

  it("give sessions, the last one first, in pages", async () => {
    const all = await get("/sessions?limit=200");
    expect(all.sessions.map((s: any) => s.lastUsedAt)).toEqual(all.sessions.map((s: any) => s.lastUsedAt).sort().reverse());
    const first = await get("/sessions?limit=2");
    const next = await get("/sessions?limit=2&offset=2");
    expect([...first.sessions, ...next.sessions]).toEqual(all.sessions.slice(0, 4));
    expect(first.total).toBe(all.total);
    const here = await get(`/sessions?project=${encodeURIComponent(shop)}`);
    expect(here.sessions.map((s: any) => [s.agent, s.id])).toEqual([["opencode", idIn("opencode", talk(3))], ["codex", talk(2).id], ["claude", talk(1).id]]);
    expect(here.sessions[2]).toMatchObject({ title: "Add a discount code to checkout", project: shop, startedAt: new Date(talk(1).at).toISOString(), prompts: 2, handoffAllowed: false });
    expect((await get("/sessions?agent=codex")).sessions.every((s: any) => s.agent === "codex")).toBe(true);
    expect((await get("/sessions?from=2026-12-30&to=2026-12-30")).sessions.map((s: any) => s.project)).toContain(shop);
  });

  it("give one session, with the totals of the list", async () => {
    const one = await get(`/sessions/${talk(1).id}`);
    const { byModel, tools, subagentReplies, ...same } = one;
    expect((await get(`/sessions?project=${encodeURIComponent(shop)}&agent=claude`)).sessions).toEqual([same]);
    expect(byModel.reduce((n: number, m: any) => n + m.tokens.total, 0)).toBe(one.tokens.total);
    expect(tools).toContainEqual({ name: "Bash", calls: 3 });
    expect(subagentReplies).toBe(0);
    await get("/sessions/nobody", 404);
  });

  it("give the totals that the command gives, and rows that add up to them", async () => {
    const d = JSON.parse(run(home, ["--json"]).out);
    const all = await get("/usage");
    expect(all.tokens).toEqual(d.tokens);
    expect(all.listPrice.usd).toBeCloseTo(d.summary.cost, 6);
    expect([all.sessions, all.replies, all.by, all.rows]).toEqual([d.summary.sessionCount, d.summary.messageCount, null, []]);
    for (const by of ["day", "month", "model", "agent", "project"]) {
      const { rows } = await get(`/usage?by=${by}`);
      expect(rows.length, by).toBeGreaterThan(0);
      expect(rows.reduce((n: number, r: any) => n + r.tokens, 0), by).toBe(all.tokens.total);
      expect(rows.reduce((n: number, r: any) => n + r.usd, 0), by).toBeCloseTo(all.listPrice.usd, 6);
    }
    const day = await get("/usage?from=2026-12-30&to=2026-12-30&by=day");
    expect(day.rows.map((r: any) => r.key)).toEqual(["2026-12-30"]);
    expect(day.from).toBe("2026-12-30T08:00:00.000Z"); // midnight where this computer is
  });

  it("turn away what they cannot use", async () => {
    for (const path of ["/sessions?limit=0", "/sessions?limit=1000", "/sessions?limit=ten", "/sessions?offset=-1", "/sessions?agent=cursor", "/sessions?source=claude", "/usage?by=hour", "/usage?from=soon", "/usage?from=2026-02-30", "/sessions/x?by=day", "/handoff/x?tokens=5", "/handoff/x?allow=true", "/ask", "/ask?q=redis", "/ask?project=/x", "/ask?q=redis&project=shop", "/ask?q=redis&project=/x&allow=true", "/ask?q=redis&project=/x&agent=cursor", "/ask?q=redis&project=/x&from=soon", "/ask/x", "/ask/x?project=/x&q=redis", "/repeats?project=shop", "/repeats?project=/x&from=soon", "/repeats?project=/x&write=true"]) {
      const { error } = await get(path, 400);
      expect(error.code, path).toBe("bad_request");
    }
    for (const path of ["/", "/session", "/sessions/a/b", "/usage/x", "/events/x", "/handoff", "/ask/a/b", "/repeats/x", "/__proto__"]) expect((await ask(port, `/api/v1${path}`, { authorization: `Bearer ${key}` })).status, path).toBe(404);
    expect((await ask(port, "/api/v1/sessions/%E0%A4%A", { authorization: `Bearer ${key}` })).status).toBe(400);
  });
});

describe("a handoff", () => {
  it("is refused until the person allows it in a terminal, with the key or without", async () => {
    rmSync(join(home, ".agentmon/handoff.json"), { force: true });
    const { error } = await get(`/handoff/${talk(1).id}`, 403);
    expect(error).toMatchObject({ code: "handoff_not_allowed", project: shop, howToAllow: [`cd ${JSON.stringify(shop)}`, "npx agentmon handoff on"] });
    expect(JSON.stringify(error)).not.toContain("discount code field");
    expect(existsSync(join(home, ".agentmon/handoff.json"))).toBe(false);
  });

  it("is the brief that the command and the MCP tool give", async () => {
    allow();
    const c = connect(home, { cwd: shop });
    for (const id of [talk(1).id, talk(2).id, idIn("opencode", talk(3))]) {
      const b = await get(`/handoff/${id}`);
      expect(b.text).toContain("> Round half up, not half to even.");
      expect(b.text).toBe(run(home, ["handoff", "--session", id], { cwd: shop }).out);
      expect(b.text).toBe((await c.call("pick_up", { session: id })).text);
    }
    await c.close();
    const long = { ...talk(4), steps: [{ ask: "Go over every page. ".repeat(900) }, { say: "All of them are fine. ".repeat(900) }] };
    writeClaude(home, long);
    const [short, usual] = [await get(`/handoff/${long.id}?tokens=1000`), await get(`/handoff/${long.id}`)];
    expect(short.tokens).toBeLessThan(1100);
    expect(usual.tokens).toBeGreaterThan(1500);
    expect((await get(`/sessions/${talk(1).id}`)).handoffAllowed).toBe(true);
    await get("/handoff/nobody", 404);
  });

  it("says so when the log is gone and only its totals are left", async () => {
    allow();
    const t = { ...WORK(shop, NOON - 1e6), id: "9f9b2c1e-1111-4222-8333-444455556666" };
    writeClaude(home, t);
    await get(`/handoff/${t.id}`);
    rmSync(claudeFile(home, t));
    expect((await get(`/handoff/${t.id}`, 404)).error).toMatchObject({ code: "no_log", message: expect.stringContaining("is gone") });
  });
});

describe("asking past sessions", () => {
  const at = (path: string, q: Record<string, string>) => `${path}?${new URLSearchParams({ project: shop, ...q })}`;

  it("is refused until the person allows it in a terminal, also where handoffs are allowed", async () => {
    allow();
    const { error } = await get(at("/ask", { q: "discount code" }), 403);
    expect(error).toMatchObject({ code: "ask_not_allowed", project: shop, howToAllow: [`cd ${JSON.stringify(shop)}`, "npx agentmon handoff on"] });
    expect(JSON.stringify(error)).not.toContain("discount");
    rmSync(join(home, ".agentmon/handoff.json"));
    expect((await get(at("/ask/1f9b2c@10:00", {}), 403)).error.code).toBe("handoff_not_allowed");
  });

  it("gives what the command and the MCP tool give", async () => {
    allow("ask");
    const r = await get(at("/ask", { q: "round half up" }));
    const { version, ...command } = JSON.parse(run(home, ["ask", "round half up", "--json"], { cwd: shop }).out);
    expect(version).toBe(1);
    expect(r.answers.map((a: any) => [a.source, a.who, a.quote])).toEqual(command.answers.map((a: any) => [a.source, a.who, a.quote]));
    expect(r.answers[0]).toMatchObject({ who: "person", quote: "Round half up, not half to even." });
    expect(r.answers[0].also).toHaveLength(2); // the same words to the other two agents
    expect(r.searched.sessions).toBe(command.searched.sessions);
    const c = connect(home, { cwd: shop });
    const { text } = await c.call("ask_sessions", { question: "round half up" });
    for (const a of r.answers) expect(text).toContain(`${a.source} `);
    await c.close();
    expect((await get(at("/ask", { q: "round half up", agent: "codex" }))).answers.map((a: any) => a.agent)).toEqual(["codex", "codex"]);
    const none = await get(at("/ask", { q: "flamingo", from: "2026-12-30" }));
    expect([none.answers, none.searched.sessions > 0]).toEqual([[], true]);
    expect((await get(at("/ask", { q: "why did we?" }), 400)).error.message).toContain("Add one that would have been said at the time");
  });

  it("opens the place of an answer", async () => {
    allow("ask");
    const { answers } = await get(at("/ask", { q: "coupons table", agent: "claude" }));
    const p = await get(at(`/ask/${encodeURIComponent(answers[0].place)}`, {}));
    expect(p).toMatchObject({ agent: "claude", session: answers[0].session, project: shop });
    expect(p.said.find((s: any) => s.here).text).toBe("Add a discount code field to the checkout page. Codes come from the coupons table.");
    await get(at("/ask/ffffff@10:00", {}), 404);
  });
});

describe("what is typed again and again", () => {
  const at = (q: Record<string, string>) => `/repeats?${new URLSearchParams(q)}`;

  it("is refused until the person allows searching, for one project and for all", async () => {
    allow();
    expect((await get(at({ project: shop }), 403)).error).toMatchObject({ code: "ask_not_allowed", project: shop, howToAllow: [`cd ${JSON.stringify(shop)}`, "npx agentmon handoff on"] });
    const { error } = await get("/repeats", 403);
    expect(error).toMatchObject({ code: "ask_not_allowed", howToAllow: ["npx agentmon handoff on"] });
    expect(JSON.stringify(error)).not.toMatch(/discount|round half/i);
  });

  it("gives what the command gives, with places that open", async () => {
    allow("ask");
    // The usual three were typed to three agents with the same words, and so are three sessions.
    const usual = (await get(at({ project: shop }))).repeats;
    expect(usual.map((x: any) => [x.line, x.sessions])).toContainEqual(["Round half up, not half to even", 3]);
    for (const [n, write] of [[6, writeClaude], [7, writeCodex], [8, writeOpenCode]] as const) write(home, { ...talk(n), steps: [{ ask: `Look at page ${n}` }, { say: `Page ${n} is fine.` }, { ask: "Keep the lemons yellow" }, { say: `They are, on page ${n}.` }] });
    const r = await get(at({ project: shop }));
    const command = JSON.parse(run(home, ["repeats", "--json"], { cwd: shop }).out);
    expect(r.repeats.map((x: any) => [x.line, x.sessions, x.times])).toEqual(command.repeats.map((x: any) => [x.line, x.sessions, x.times]));
    const lemons = { line: "Keep the lemons yellow", sessions: 3, times: 3, projects: [{ project: shop, agents: ["claude", "codex", "opencode"] }], wordings: [{ text: "Keep the lemons yellow", times: 3 }], moreWordings: 0, alreadyIn: [] };
    expect(r.repeats).toHaveLength(usual.length + 1);
    const found = r.repeats.find((x: any) => x.line === lemons.line);
    expect(found).toMatchObject(lemons);
    expect(found.agents.map((a: any) => a.agent).sort()).toEqual(["claude", "codex", "opencode"]);
    const p = await get(`/ask/${encodeURIComponent(found.wordings[0].last.place)}?${new URLSearchParams({ project: shop })}`);
    expect(p.said.find((s: any) => s.here).text).toBe("Keep the lemons yellow");
    expect(await get("/repeats")).toMatchObject({ projects: [shop], repeats: r.repeats }); // the only project that allows it
    expect(await get(at({ project: shop, from: "2026-12-31T12:00:00Z" }))).toMatchObject({ repeats: [] });
  });
});

describe("the stream of changes", () => {
  const listen = () => {
    const events: { event: string; data: any }[] = [];
    const wait: { n: number; done: () => void }[] = [];
    let status = 0;
    let rest = "";
    const req = request({ host: "127.0.0.1", port, path: "/api/v1/events", headers: { authorization: `Bearer ${key}` } }, (res) => {
      status = res.statusCode!;
      expect(res.headers["content-type"]).toBe(status === 200 ? "text/event-stream" : "application/json");
      res.on("error", () => {});
      res.on("data", (d) => {
        rest += d;
        const parts = rest.split("\n\n");
        rest = parts.pop()!;
        for (const p of parts) {
          const m = p.match(/^event: (\w+)\ndata: (.*)$/);
          if (m) events.push({ event: m[1], data: JSON.parse(m[2]) });
        }
        for (const w of wait) if (events.length >= w.n) w.done();
      });
      res.on("end", () => wait.forEach((w) => w.done()));
    });
    req.on("error", () => {});
    req.end();
    return { events, until: (n: number) => new Promise<void>((done) => (events.length >= n || (status && status !== 200) ? done() : wait.push({ n, done }))), stop: () => req.destroy(), status: () => status };
  };

  it("names the sessions that were written to, and only those", async () => {
    const l = listen();
    await l.until(1);
    expect(l.events[0]).toEqual({ event: "ready", data: { at: expect.any(String), agentmon: expect.any(String) } });
    await new Promise((r) => setTimeout(r, 2500)); // after its first look
    const t = { ...WORK(shop, NOON + 5e6), id: "5f9b2c1e-1111-4222-8333-444455556666" };
    writeClaude(home, t);
    await l.until(2);
    expect(l.events[1]).toEqual({ event: "change", data: { at: expect.any(String), sessions: [t.id], more: 0 } });
    expect((await get(`/sessions/${t.id}`)).project).toBe(shop);
    l.stop();
  });

  it("has room for eight, and takes another when one leaves", async () => {
    const eight = Array.from({ length: 8 }, listen);
    await Promise.all(eight.map((l) => l.until(1)));
    await get("/events", 429);
    eight[0].stop();
    await new Promise((r) => setTimeout(r, 200));
    const ninth = listen();
    await ninth.until(1);
    expect(ninth.status()).toBe(200);
    for (const l of [...eight, ninth]) l.stop();
  });

  it("does not keep the command from stopping", async () => {
    const own = await start(home, "--port", "0");
    const req = request({ host: "127.0.0.1", port: own.port, path: "/api/v1/events", headers: { authorization: `Bearer ${key}` } });
    req.on("error", () => {});
    req.on("response", (r) => r.on("error", () => {}));
    req.end();
    await new Promise((r) => req.once("response", r));
    const over = new Promise((r) => own.child.once("exit", r));
    own.child.kill("SIGINT");
    expect(await over).toBe(0);
  });
});
