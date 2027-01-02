import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

import { mergeFiles } from "@core/sources/merge";
import type { ParseJob } from "@core/sources/parseFile";
import { parseAll, setParseWorker } from "@core/sources/pool";
import { PROFILES, synthesize, writeHome } from "../../scripts/synth";

const WORKER = pathToFileURL(join(process.cwd(), "dist/worker.js"));
let jobs: ParseJob[];
let home: string;

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "agentmon-pool-"));
  const files = synthesize({ ...PROFILES.small, codex: 1 });
  writeHome(files, home);
  jobs = [...files.keys()].filter((f) => f.includes("rollout-")).map((f) => ({ kind: "codex", path: join(home, f), name: f.split("/").at(-1)! }));
});
afterEach(() => setParseWorker(null));
afterAll(() => rmSync(home, { recursive: true, force: true }));

const totals = async (list = jobs) => {
  const { read, unread } = await parseAll("codex", list, 0);
  const { messages } = mergeFiles([...read.values()].map((r) => r.file));
  return { calls: messages.length, input: messages.reduce((n, m) => n + m.usage.input + m.usage.cacheRead, 0), order: messages.map((m) => m.messageId), unread };
};

it("reads the same data in workers as in one thread, in the same order", async () => {
  const alone = await totals();
  setParseWorker(WORKER);
  expect(alone.calls).toBeGreaterThan(100);
  expect(await totals()).toEqual(alone);
});

it("reports a missing file by name and keeps the rest", async () => {
  setParseWorker(WORKER);
  const gone: ParseJob = { kind: "codex", path: join(home, "gone.jsonl"), name: "gone.jsonl" };
  const r = await totals([...jobs, gone]);
  expect(r.unread).toEqual([expect.objectContaining({ file: gone.path, reason: expect.stringContaining("ENOENT") })]);
  expect(r.calls).toBe((await totals()).calls);
});

it("finishes on its own when workers cannot run", async () => {
  const alone = await totals();
  const broken = join(home, "broken.mjs");
  writeFileSync(broken, "throw new Error('no workers here')");
  setParseWorker(pathToFileURL(broken));
  expect(await totals()).toEqual(alone);
});
