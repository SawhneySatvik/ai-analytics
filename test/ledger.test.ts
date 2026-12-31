import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { zstdCompressSync, zstdDecompressSync } from "node:zlib";
import { deserialize } from "node:v8";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { totalTokens } from "@/lib/usage";
import type { Snapshot } from "@/lib/types";
import { PROFILES, synthesize, writeHome } from "../scripts/synth";
import { newHome, readHome } from "./support/homes";
import { leaks, writeHostileHome } from "./support/hostile";
import { claudeUsage, codexUsage, event, lines, prompt, reply } from "./support/logs";

let home: string;
beforeEach(() => {
  home = newHome();
});

const at = (path: string) => join(home, path);
const write = (path: string, text: string | Uint8Array) => {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
};
const P = ".claude/projects/-work-shop";
const usage = claudeUsage({ in: 100, out: 50, read: 1000 });

/** Everything that ends up in a number, a chart or a list. */
const facts = (s: Snapshot) => ({ messages: s.messages, prompts: s.prompts, sessions: s.sessionMeta, health: { ...s.health, kept: [] } });
const tokens = (s: Snapshot) => s.messages.reduce((n, m) => n + totalTokens(m.usage), 0);
const kept = (s: Snapshot) => s.health.kept.reduce((n, k) => n + k.files, 0);
const ledger = () => new DatabaseSync(at(".agentmon/ledger.db"));

describe("the ledger", () => {
  it("gives the same answer cold, warm, off, and after every log is deleted", async () => {
    writeHome(synthesize({ ...PROFILES.small, codex: 0.5 }), home);
    vi.stubEnv("AGENTMON_LEDGER", "off");
    const without = (await readHome()).snap;
    expect(existsSync(at(".agentmon"))).toBe(false);
    vi.stubEnv("AGENTMON_LEDGER", "");

    const cold = (await readHome()).snap;
    const warm = (await readHome()).snap;
    expect(tokens(without)).toBeGreaterThan(1e6);
    expect(facts(cold)).toEqual(facts(without));
    expect(facts(warm)).toEqual(facts(without));
    expect(kept(warm)).toBe(0);

    rmSync(at(".claude/projects"), { recursive: true });
    rmSync(at(".codex/sessions"), { recursive: true });
    for (let run = 0; run < 2; run++) {
      const after = (await readHome()).snap;
      expect(facts(after)).toEqual(facts(without));
      expect(kept(after)).toBeGreaterThan(10);
    }
  });

  it("opens only the logs that changed", async () => {
    write(`${P}/a.jsonl`, lines(prompt("one"), reply("m1", usage)));
    write(`${P}/b.jsonl`, lines(prompt("two"), reply("m2", usage)));
    const time = 1_790_000_000;
    utimesSync(at(`${P}/a.jsonl`), time, time);
    await readHome();
    // Same size and time, other content: only a log that is opened again would show it.
    write(`${P}/a.jsonl`, readFileSync(at(`${P}/a.jsonl`), "utf8").replace("m1", "mX"));
    utimesSync(at(`${P}/a.jsonl`), time, time);
    appendFileSync(at(`${P}/b.jsonl`), lines(reply("m3", usage)));
    expect((await readHome()).snap.messages.map((m) => m.messageId).sort()).toEqual(["m1", "m2", "m3"]);
  });

  it("counts a resumed session once when the log it copied from is gone", async () => {
    const first = [prompt("start"), reply("m1", usage), reply("m2", usage)];
    write(`${P}/a.jsonl`, lines(...first));
    await readHome();
    rmSync(at(`${P}/a.jsonl`));
    write(`${P}/b.jsonl`, lines(...first, prompt("go on"), reply("m3", usage)));
    const { snap } = await readHome();
    expect(tokens(snap)).toBe(3 * 1150);
    expect(snap.prompts).toHaveLength(2);
    expect(kept(snap)).toBe(1);
  });

  it("counts a Codex session once while it is compressed and archived", async () => {
    const name = "rollout-2026-11-18T10-00-00-11111111-1111-4111-a111-111111111111.jsonl";
    const text = lines(event("session_meta", { id: "t", cwd: "/work/shop" }), event("turn_context", { model: "gpt-6-sol" }), event("token_usage_record", { response_id: "r", usage: codexUsage(1000, 0, 50) }));
    write(`.codex/sessions/2026/11/18/${name}`, text);
    await readHome();
    rmSync(at(`.codex/sessions/2026/11/18/${name}`));
    write(`.codex/sessions/2026/11/18/${name}.zst`, zstdCompressSync(text));
    expect(tokens((await readHome()).snap)).toBe(1050);
    mkdirSync(at(".codex/archived_sessions"));
    renameSync(at(`.codex/sessions/2026/11/18/${name}.zst`), at(`.codex/archived_sessions/${name}.zst`));
    const { snap } = await readHome();
    expect(tokens(snap)).toBe(1050);
    expect(kept(snap)).toBe(0);
  });

  it("names a Codex session as Codex does, and stores no name", async () => {
    const name = "rollout-2026-11-18T10-00-00-11111111-1111-4111-a111-111111111111.jsonl";
    write(`.codex/sessions/2026/11/18/${name}`, lines(event("session_meta", { id: "t", cwd: "/work/shop" }), event("turn_context", { model: "gpt-6-sol" }), event("event_msg", { type: "user_message", message: "fix the cart" }), event("token_usage_record", { response_id: "r", usage: codexUsage(1000, 0, 50) })));
    expect((await readHome()).snap.sessionMeta.t.title).toBeNull();
    write(".codex/session_index.jsonl", lines({ id: "t", thread_name: "Cart" }, "not json", { id: "t", thread_name: "Cart repair" }));
    expect((await readHome()).snap.sessionMeta.t.title).toBe("Cart repair");
    const [{ body }] = ledger().prepare("SELECT body FROM logs").all();
    expect(zstdDecompressSync(body as Uint8Array).toString()).not.toMatch(/cart/i);
  });

  it("forgets a log's old reading when the log comes back", async () => {
    write(`${P}/a.jsonl`, lines(prompt("one"), reply("m1", usage)));
    await readHome();
    renameSync(at(`${P}/a.jsonl`), at("aside"));
    expect(kept((await readHome()).snap)).toBe(1);
    renameSync(at("aside"), at(`${P}/a.jsonl`));
    const { snap } = await readHome();
    expect([kept(snap), tokens(snap)]).toEqual([0, 1150]);
  });
});

describe("a log that is still being written", () => {
  const padding = lines(...Array.from({ length: 1500 }, (_, i) => ({ type: "progress", n: i, text: "x".repeat(900) })));
  const places = () => ledger().prepare("SELECT at FROM places").all().map((r) => r.at as number);

  it("is read on from where it stopped, with the same result as from the top", async () => {
    write(`${P}/a.jsonl`, padding + lines(prompt("one"), reply("m1", usage), reply("m2", claudeUsage({ in: 1, out: 1 }))));
    await readHome();
    const [stopped] = places();
    expect(stopped).toBe(statSync(at(`${P}/a.jsonl`)).size);
    // m2 grows, as a response logged in several lines does, and the last line is half written.
    appendFileSync(at(`${P}/a.jsonl`), lines(reply("m2", usage), prompt("two"), reply("m3", usage)) + '{"type":"assistant","mess');
    // Damage the part already read: only a fresh reading would notice.
    const text = readFileSync(at(`${P}/a.jsonl`), "utf8");
    write(`${P}/a.jsonl`, text.replace('"n":700', '"n":7x0'));
    const { snap } = await readHome();
    expect(tokens(snap)).toBe(3 * 1150);
    expect(snap.prompts).toHaveLength(2);
    expect(places()[0]).toBeGreaterThan(stopped);

    vi.stubEnv("AGENTMON_LEDGER", "off");
    expect(facts((await readHome()).snap)).toEqual(facts(snap));
  });

  it("is read from the top when it was rewritten", async () => {
    write(`${P}/a.jsonl`, padding + lines(prompt("one"), reply("m1", usage)));
    await readHome();
    write(`${P}/a.jsonl`, padding.replace("progress", "Progress") + lines(prompt("new"), reply("m8", usage), reply("m9", usage)));
    expect((await readHome()).snap.messages.map((m) => m.messageId)).toEqual(["m8", "m9"]);
  });
});

describe("when the reader learns something new", () => {
  it("reads again what is still there, and says how much it cannot", async () => {
    write(`${P}/a.jsonl`, lines(prompt("one"), reply("m1", usage)));
    write(`${P}/b.jsonl`, lines(prompt("two"), reply("m2", usage)));
    await readHome();
    ledger().exec("UPDATE logs SET reader = 0, body = (SELECT body FROM logs WHERE key LIKE '%b.jsonl')");
    rmSync(at(`${P}/b.jsonl`));
    const { snap } = await readHome();
    expect(snap.messages.map((m) => m.messageId).sort()).toEqual(["m1", "m2"]);
    expect(snap.health.kept).toEqual([{ source: "claude", files: 1, olderReader: 1 }]);
  });
});

describe("OpenCode sessions", () => {
  const db = (sessions: string[]) => {
    rmSync(at(".local/share/opencode"), { recursive: true, force: true });
    mkdirSync(at(".local/share/opencode"), { recursive: true });
    const d = new DatabaseSync(at(".local/share/opencode/opencode.db"));
    d.exec(`CREATE TABLE session (id TEXT, parent_id TEXT, directory TEXT, title TEXT, time_created INT, time_updated INT);
      CREATE TABLE message (id TEXT, session_id TEXT, time_created INT, data TEXT);`);
    for (const s of sessions) {
      d.prepare("INSERT INTO session VALUES (?, NULL, '/work/shop', 'T', 1, 2)").run(s);
      d.prepare("INSERT INTO message VALUES (?, ?, 1, ?)").run(`m-${s}`, s, JSON.stringify({ role: "assistant", modelID: "gpt-6-sol", providerID: "openai", tokens: { input: 10, output: 5 } }));
    }
    d.close();
  };

  it("stay counted when they are deleted, and when the whole database is", async () => {
    db(["s1", "s2"]);
    await readHome();
    db(["s2"]);
    const { snap } = await readHome();
    expect([tokens(snap), kept(snap)]).toEqual([30, 1]);
    rmSync(at(".local/share/opencode"), { recursive: true });
    expect(tokens((await readHome()).snap)).toBe(30);
  });

  it("are not taken for deleted when the database cannot be read", async () => {
    db(["s1"]);
    await readHome();
    writeFileSync(at(".local/share/opencode/opencode.db"), "this is not a database");
    const { snap } = await readHome();
    expect(snap.warnings[0]).toMatch(/OpenCode could not be read/);
    expect([tokens(snap), kept(snap)]).toEqual([0, 0]);
    db(["s1"]);
    const back = (await readHome()).snap;
    expect([tokens(back), kept(back)]).toEqual([15, 0]);
  });
});

describe("what it stores", () => {
  /** Every value in the file, with the packed ones opened. */
  const everything = () =>
    JSON.stringify([
      ledger().prepare("SELECT * FROM logs").all().map((r) => ({ ...r, body: zstdDecompressSync(r.body as Uint8Array).toString("utf8") })),
      ledger().prepare("SELECT * FROM places").all().map((r) => ({ ...r, state: JSON.stringify(deserialize(r.state as Uint8Array), (_, v) => (v instanceof Map || v instanceof Set ? [...v] : v)) })),
    ]);

  it("is never what was typed or answered", async () => {
    writeHostileHome(home);
    const main = `.claude/projects/-Users-jane-doe-clients-acme-merger/zebra-session.jsonl`;
    write(main, readFileSync(at(main), "utf8") + `${"x".repeat(1 << 20)}\n`); // large enough to remember the place
    await readHome();
    const text = everything();
    expect(ledger().prepare("SELECT * FROM places").all()).toHaveLength(1);
    // The rest is what it says it keeps: folders, titles, and the names of branches, models and tools.
    for (const said of ["zebra-prompt", "zebra-history", "zebra-reply", "script", "repository_url"]) expect(text).not.toContain(said);
    expect(leaks(text)).toContain("acme-merger");
    for (const f of readdirSync(at(".agentmon"))) expect(readFileSync(at(`.agentmon/${f}`), "latin1")).not.toMatch(/zebra-(prompt|history|reply)/);
  });

  it("is for its owner only", async () => {
    write(`${P}/a.jsonl`, lines(prompt("one"), reply("m1", usage)));
    await readHome();
    const { store } = await readHome();
    store.setLedger(true);
    expect(statSync(at(".agentmon")).mode & 0o777).toBe(0o700);
    for (const f of readdirSync(at(".agentmon"))) expect([f, statSync(at(`.agentmon/${f}`)).mode & 0o777]).toEqual([f, 0o600]);
  });
});

describe("when it cannot be used", () => {
  beforeEach(() => write(`${P}/a.jsonl`, lines(prompt("one"), reply("m1", usage))));

  it("stays untouched while it is off", async () => {
    const { store } = await readHome();
    const before = readFileSync(at(".agentmon/ledger.db"));
    store.setLedger(false);
    rmSync(at(`${P}/a.jsonl`));
    write(`${P}/b.jsonl`, lines(prompt("two"), reply("m2", usage)));
    const off = await readHome();
    expect(off.snap.messages.map((m) => m.messageId)).toEqual(["m2"]);
    expect(off.store.ledgerStatus()).toEqual({ state: "off", by: "setting" });
    expect(readFileSync(at(".agentmon/ledger.db")).equals(before)).toBe(true);
  });

  it("reads the logs in full when the folder cannot be written", async () => {
    mkdirSync(at(".agentmon"));
    chmodSync(at(".agentmon"), 0o500);
    const { snap, store } = await readHome();
    chmodSync(at(".agentmon"), 0o700);
    expect(tokens(snap)).toBe(1150);
    expect(store.ledgerStatus()).toMatchObject({ state: "unavailable" });
  });

  it("puts a damaged one aside and starts again", async () => {
    mkdirSync(at(".agentmon"));
    writeFileSync(at(".agentmon/ledger.db"), "this is not a database, but it was once".repeat(200));
    const { snap, store } = await readHome();
    expect(tokens(snap)).toBe(1150);
    expect(store.ledgerStatus()).toMatchObject({ state: "on" });
    expect(readdirSync(at(".agentmon")).filter((f) => f.startsWith("ledger.damaged-"))).toHaveLength(1);
    expect(tokens((await readHome()).snap)).toBe(1150);
  });

  it("reads a log again when its row is damaged", async () => {
    await readHome();
    ledger().exec("UPDATE logs SET body = x'00'");
    expect(tokens((await readHome()).snap)).toBe(1150);
  });

  it("leaves one from a newer agentmon alone", async () => {
    await readHome();
    ledger().exec("PRAGMA user_version = 99");
    const { snap, store } = await readHome();
    expect(tokens(snap)).toBe(1150);
    expect(store.ledgerStatus()).toEqual({ state: "unavailable", why: "it was written by a newer agentmon" });
    expect(readdirSync(at(".agentmon")).filter((f) => f.includes("damaged"))).toEqual([]);
  });
});
