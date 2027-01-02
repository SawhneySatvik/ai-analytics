import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PROFILES, synthesize, writeHome } from "../../scripts/synth";
import { leaks, writeHostileHome } from "../../test/support/hostile";
import { connect, contents, newHome, remove, run, type Client } from "./home";

const META = "io.modelcontextprotocol";
const modern = (version = "2026-07-28") => ({ _meta: { [`${META}/protocolVersion`]: version, [`${META}/clientCapabilities`]: {} } });

let home: string;
let c: Client;
beforeAll(() => {
  home = newHome();
  writeHome(synthesize(PROFILES.typical), home);
  c = connect(home);
});
afterAll(async () => {
  expect(await c.close()).toEqual({ code: 0, err: "" });
  remove(home);
});

describe("the protocol", () => {
  it("shakes hands with older clients, in their version when it knows it", async () => {
    const hello = async (protocolVersion: string) => (await c.ask("initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "t", version: "0" } })).result;
    expect(await hello("2025-06-18")).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "agentmon" } });
    expect((await hello("1999-01-01")).protocolVersion).toBe("2025-11-25");
    expect((await c.ask("ping")).result).toEqual({});
  });

  it("answers newer clients without a handshake", async () => {
    expect((await c.ask("server/discover", modern())).result).toMatchObject({ resultType: "complete", supportedVersions: ["2026-07-28"], cacheScope: "public" });
    expect((await c.ask("tools/list", modern())).result).toMatchObject({ resultType: "complete", tools: expect.any(Array) });
    expect((await c.ask("tools/list", modern("2030-01-01"))).error).toMatchObject({ code: -32022, data: { supported: ["2026-07-28"], requested: "2030-01-01" } });
    expect((await c.ask("server/discover")).error.code).toBe(-32602);
  });

  it("describes itself in the first 512 characters, which is all Codex reads", async () => {
    const { instructions } = (await c.ask("server/discover", modern())).result;
    expect(instructions.length).toBeLessThanOrEqual(512);
  });

  it("marks only the drawing tool as one that writes", async () => {
    const { tools } = (await c.ask("tools/list")).result;
    expect(tools.map((t: any) => [t.name, t.annotations.readOnlyHint])).toEqual([
      ["token_year", true], ["render_card", false], ["share_link", true], ["usage_summary", true], ["what_drove_spend", true], ["compare_periods", true], ["ask_sessions", true], ["list_sessions", true], ["pick_up", true],
    ]);
    for (const t of tools) expect(t.inputSchema, t.name).toMatchObject({ type: "object", additionalProperties: false });
  });

  it("turns away what it cannot use and carries on", async () => {
    expect((await c.raw("{nope")).error.code).toBe(-32700);
    expect((await c.raw("[1]")).error.code).toBe(-32600);
    expect((await c.ask("resources/list")).error.code).toBe(-32601);
    expect((await c.ask("tools/call", { name: "rm" })).error.code).toBe(-32602);
    expect(await c.call("usage_summary", { days: 3 })).toEqual({ isError: true, text: 'arguments has no "days". It takes period.' });
    expect(await c.call("compare_periods", { from: "2026-01" })).toMatchObject({ isError: true, text: '"to" is missing.' });
    expect(await c.call("usage_summary", { period: 2026 })).toMatchObject({ isError: true });
    expect(await c.call("usage_summary", { period: "soon" })).toMatchObject({ isError: true, text: expect.stringContaining("period cannot be") });
    expect((await c.ask("ping")).result).toEqual({});
  });
});

describe("the tools", () => {
  it("give the same totals as the command", async () => {
    const d = JSON.parse(run(home, ["year", "--period", "2026", "--json"]).out);
    const { text } = await c.call("token_year", { period: "2026" });
    expect(text).toContain(`{{tokens}}              ${d.placeholders.tokens}\n`);
    expect((await c.call("usage_summary", { period: "2026" })).text).toContain(`${d.placeholders.tokens} tokens on ${d.placeholders.activeDays} days`);
    expect((await c.call("what_drove_spend", { period: "2026" })).text).toContain(`${d.placeholders.listPrice} at API list prices`);
  });

  it("draw a card with the agent's words and say where it is", async () => {
    const r = await c.call("render_card", { period: "2026", card: "roast", handle: "mia_builds", story: { by: "codex", roast: ["{{streakDays}} days in a row. Even I was tired."] } });
    expect(r.isError).toBe(false);
    expect(r.text).toContain("roasted by Codex, who was there");
    const path = r.text.match(/^Roast: (.*)$/m)![1];
    expect(path).toBe(join(home, "token-year-2026", "roast.png"));
    expect(existsSync(path)).toBe(true);
  });

  it("refuse a story with a figure or an unknown placeholder", async () => {
    for (const roast of [["Nine hundred prompts."], ["{{salary}} later."]]) {
      expect(await c.call("render_card", { period: "2026", story: { roast } })).toMatchObject({ isError: true, text: expect.stringContaining("No cards were made") });
    }
  });

  it("show what a link holds before making it, and answer a friend's", async () => {
    const asked = await c.call("share_link", { period: "2026", handle: "mia_builds" });
    expect(asked.text).toContain("@mia_builds");
    expect(asked.text).not.toContain("https://");
    const link = (await c.call("share_link", { period: "2026", handle: "mia_builds", agreed: true })).text.match(/https:\S+/)![0];
    const match = await c.call("render_card", { card: "versus", handle: "leo", vs: link });
    expect(match).toMatchObject({ isError: false, text: expect.stringMatching(/Dead heat: @leo 0, @mia_builds 0/) });
    expect(match.text).toContain(`/${link.split("/y/")[1]}\n`);
    expect(await c.call("render_card", { card: "versus" })).toMatchObject({ isError: true, text: expect.stringContaining("pass vs") });
    expect(await c.call("render_card", { vs: "https://evil.example/y/1abc" })).toMatchObject({ isError: true, text: expect.stringContaining("not a complete") });
  });

  it("compare two months", async () => {
    const { text } = await c.call("compare_periods", { from: "2026-09", to: "2026-10" });
    expect(text).toMatch(/^Tokens: \S+ then \S+ \(\+\d+%\)$/m);
    expect(text).toMatch(/^Top model: /m);
  });
});

describe("a history full of private text", () => {
  it("stays private, except the names that are asked for", async () => {
    const hostile = newHome();
    writeHostileHome(hostile);
    const h = connect(hostile);
    const period = "2026";
    const answers = [
      await h.call("token_year", { period }),
      await h.call("usage_summary", { period }),
      await h.call("what_drove_spend", { period }),
      await h.call("compare_periods", { from: "2026-10", to: "2026-11" }),
      await h.call("render_card", { period }),
      await h.call("render_card", { period, story: { roast: ["The acme-merger saga."] } }),
    ];
    expect(answers.map((a) => a.isError)).toEqual([false, false, false, false, false, true]);
    expect(answers[1].text).toContain("8 replies");
    expect(leaks(answers)).toEqual([]);
    expect(leaks(contents(join(hostile, "token-year-2026")))).toEqual([]);
    expect(readdirSync(hostile).sort()).toEqual([".agentmon", ".claude", ".codex", "token-year-2026"]);
    expect(leaks(await h.call("what_drove_spend", { period, names: true })).sort()).toEqual(["acme-merger", "zebra-agent", "zebra-server", "zebra-skill"]);
    expect(await h.close()).toEqual({ code: 0, err: "" });
    remove(hostile);
  });
});
