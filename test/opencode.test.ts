import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "agentmon-oc-"));
  vi.stubEnv("OPENCODE_HOME", home);
  vi.resetModules();
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function database(messages: { session?: string; data: object }[], sessions: [string, string | null][] = [["s1", null]]) {
  const db = new DatabaseSync(join(home, "opencode.db"));
  db.exec(`CREATE TABLE session (id TEXT, parent_id TEXT, directory TEXT, title TEXT, time_created INT, time_updated INT);
    CREATE TABLE message (id TEXT, session_id TEXT, time_created INT, data TEXT);
    CREATE TABLE part (message_id TEXT, data TEXT)`);
  for (const [id, parent] of sessions) db.prepare("INSERT INTO session VALUES (?,?,?,?,1,2)").run(id, parent, "/work/shop", `Title ${id}`);
  messages.forEach((m, i) => db.prepare("INSERT INTO message VALUES (?,?,?,?)").run(`m${i}`, m.session ?? "s1", i + 1, JSON.stringify(m.data)));
  db.prepare("INSERT INTO part VALUES ('m0', ?)").run(JSON.stringify({ type: "tool", tool: "bash" }));
  db.close();
}
const assistant = (modelID: string, providerID: string, cost: number, agent?: string) => ({
  role: "assistant", modelID, providerID, cost, agent,
  tokens: { input: 1_000_000, output: 100, reasoning: 50, cache: { read: 10, write: 5 } },
});
async function load() {
  const { opencodeLoader } = await import("@/lib/sources/opencode");
  const { finalizeSnapshot } = await import("@/lib/snapshot");
  return finalizeSnapshot([await opencodeLoader.load()]);
}

it("keeps a recorded cost, estimates a missing one, and leaves free models free", async () => {
  database([
    { data: assistant("claude-opus-5-6", "anthropic", 1.25) },
    { data: assistant("claude-opus-5-6", "anthropic", 0) },
    { data: assistant("qwen-coder", "ollama", 0) },
    { data: assistant("minimax-m3-free", "opencode", 0) },
  ]);
  const snap = await load();
  expect(snap.messages.map((m) => m.cost)).toEqual([1.25, expect.closeTo(4.003027, 6), 0, 0]);
  expect(snap.warnings).toEqual([]);
  expect(snap.messages[0]).toMatchObject({ model: "opus-5-6", toolCalls: ["bash"], usage: { output: 150, reasoning: 50 } });
});

it("files subagent sessions under the one the person opened", async () => {
  database([{ data: { role: "user" } }, { session: "child", data: { role: "user" } }, { session: "child", data: assistant("gpt-6-sol", "openai", 1, "explore") }], [["s1", null], ["child", "s1"]]);
  const snap = await load();
  expect(snap.messages[0]).toMatchObject({ sessionId: "s1", isSidechain: true, agentType: "explore" });
  expect(snap.prompts).toHaveLength(1);
  expect(Object.keys(snap.sessionMeta)).toEqual(["s1"]);
});

it("says so when the database cannot be opened", async () => {
  writeFileSync(join(home, "opencode.db"), "this is not a database");
  expect((await load()).warnings[0]).toMatch(/1 file from OpenCode could not be read/);
});
