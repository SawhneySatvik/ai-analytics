import { zstdCompressSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";

import type { SourceFile } from "@/lib/browser/collect";
import { ingestSourceFiles } from "@/lib/browser/loaders";
import { claudeUsage, codexUsage, event, lines, prompt, reply, sum } from "./support/logs";

const file = (relPath: string, body: string | Uint8Array): SourceFile => ({ relPath, open: async () => new Blob([body as BlobPart]) });
const claudeText = lines(prompt("hi"), reply("m1", claudeUsage({ in: 10, out: 5 })));
const codexText = lines(
  event("session_meta", { id: "c", session_id: "c", cwd: "/work/api" }),
  event("turn_context", { model: "gpt-6-sol" }),
  event("token_usage_record", { response_id: "r1", usage: codexUsage(100, 0, 1) }),
);
const ROLLOUT = "sessions/2026/11/18/rollout-2026-11-18T10-00-00-c.jsonl";

afterEach(() => vi.unstubAllGlobals());

it("reads a dropped home folder the way the server does", async () => {
  const snap = await ingestSourceFiles([
    file(".claude/projects/-work-shop/s1.jsonl", claudeText),
    file(".claude/projects/-work-shop/s1/subagents/agent-a.jsonl", lines(reply("m2", claudeUsage({ out: 1 })))),
    file(".claude/projects/-work-shop/s1/subagents/agent-a.meta.json", '{"agentType":"Explore"}'),
    file(`.codex/${ROLLOUT}`, codexText),
    file(".claude/history.jsonl", '{"display":"/help","timestamp":1,"project":"/work/shop","sessionId":"gone"}\n{"display":"fix it","timestamp":2,"project":"/work/shop","sessionId":"gone"}\n{"display":"hi","timestamp":3,"project":"/work/shop","sessionId":"s1"}\n'),
  ]);
  expect(sum(snap.messages)).toBe(117);
  expect(snap.messages.find((m) => m.isSidechain)).toMatchObject({ sessionId: "s1", agentType: "Explore" });
  // A prompt whose session is gone, and neither a command nor one that is still there.
  expect(snap.lostPrompts).toEqual([2]);
});

it("recognizes loose files by their contents", async () => {
  const snap = await ingestSourceFiles([file("a.jsonl", claudeText), file("b.jsonl", codexText)]);
  expect(new Set(snap.messages.map((m) => m.source))).toEqual(new Set(["claude", "codex"]));
});

it("counts a session once when two connected folders both contain it", async () => {
  const snap = await ingestSourceFiles([file(ROLLOUT, codexText), file(`.codex/${ROLLOUT}`, codexText)]);
  expect(sum(snap.messages)).toBe(101);
});

it("points to the command when the browser cannot open compressed sessions", async () => {
  vi.stubGlobal("DecompressionStream", class { constructor() { throw new TypeError("unsupported"); } });
  const snap = await ingestSourceFiles([file(`${ROLLOUT}.zst`, zstdCompressSync(codexText))]);
  expect(snap.messages).toHaveLength(0);
  expect(snap.warnings.join()).toMatch(/1 file from Codex could not be read.*npx agentmon/);
});

it("says when a folder holds no sessions", async () => {
  expect((await ingestSourceFiles([])).warnings[0]).toMatch(/No Claude Code .* sessions were found/);
});
