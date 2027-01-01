// Handing a folder to the site: what is opened, how far it says it has got, and what is
// said when it comes to nothing.

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { collectEntries, collectHandles, collectUpload, type Collected, type SourceFile } from "@/lib/browser/collect";
import { CLOSED, explain, type Tried } from "@/lib/browser/finding";
import { ingestSourceFiles, readSourceFiles, type Progress } from "@/lib/browser/loaders";
import { Tally } from "@/lib/browser/tally";
import { finalizeSnapshot, joinSnapshots, onlySource } from "@/lib/snapshot";
import { totalTokens } from "@/lib/usage";
import { claudeUsage, codexUsage, event, lines, prompt, reply, sum } from "./support/logs";

afterEach(() => vi.unstubAllGlobals());

/** A folder as a browser hands it over in a drop. Every folder that is listed and every file that is opened is noted. */
type Tree = { [name: string]: string | Tree };
const NO = () => new DOMException("no", "NotReadableError");
function dropped(name: string, tree: Tree | string, seen: string[] = [], path = name): FileSystemEntry {
  if (typeof tree === "string")
    return { name, isFile: true, isDirectory: false, file: (ok: (f: File) => void) => (seen.push(path), ok(new File([tree], name))) } as unknown as FileSystemEntry;
  return {
    name,
    isFile: false,
    isDirectory: true,
    createReader: () => {
      const all = Object.entries(tree).map(([n, t]) => dropped(n, t, seen, `${path}/${n}`));
      return { readEntries: (ok: (e: FileSystemEntry[]) => void) => (seen.push(`${path}/`), ok(all.splice(0, 2))) }; // a few at a time, as browsers do
    },
  } as unknown as FileSystemEntry;
}
const HOME: Tree = {
  ".claude": { "settings.json": "{}", "history.jsonl": "", projects: { "-work-shop": { "s1.jsonl": "", s1: { subagents: { "agent-a.jsonl": "", "agent-a.meta.json": "" } } } }, plugins: { cache: { "x.jsonl": "" } } },
  ".codex": { "auth.json": "{}", sessions: { "2026": { "11": { "18": { "rollout-a.jsonl": "" } } } }, archived_sessions: { "rollout-b.jsonl.zst": "" }, tmp: { "y.jsonl": "" } },
  Documents: { "diary.jsonl": "", taxes: {} },
  projects: { shop: { "data.jsonl": "", node_modules: {} } },
  "loose.jsonl": "",
};
const LOGS = [
  ".claude/history.jsonl",
  ".claude/projects/-work-shop/s1.jsonl",
  ".claude/projects/-work-shop/s1/subagents/agent-a.jsonl",
  ".claude/projects/-work-shop/s1/subagents/agent-a.meta.json",
  ".codex/archived_sessions/rollout-b.jsonl.zst",
  ".codex/sessions/2026/11/18/rollout-a.jsonl",
];

const paths = ({ files }: Collected) => files.map((f) => f.relPath).sort();

/** The same tree the other two ways a browser gives one. */
const picked = (name: string, tree: Tree | string): FileSystemHandle =>
  (typeof tree === "string"
    ? { name, kind: "file", getFile: async () => new File([tree], name) }
    : {
        name,
        kind: "directory",
        async *values() {
          for (const [n, t] of Object.entries(tree)) yield picked(n, t);
        },
      }) as unknown as FileSystemHandle;
function uploaded(name: string, tree: Tree | string): File[] {
  if (typeof tree !== "string") return Object.entries(tree).flatMap(([n, t]) => uploaded(`${name}/${n}`, t));
  return [Object.defineProperty(new File([tree], name.split("/").at(-1)!), "webkitRelativePath", { value: name })];
}
const everyWay = async (name: string, tree: Tree): Promise<Collected[]> => [await collectHandles([picked(name, tree)]), await collectEntries([dropped(name, tree)]), collectUpload(uploaded(name, tree))];

describe("a folder", () => {
  it("is searched only where the logs are, even when it is the home folder", async () => {
    const seen: string[] = [];
    const home = await collectEntries([dropped("jane", HOME, seen)]);
    expect(paths(home)).toEqual(LOGS.map((l) => `jane/${l}`));
    // Not one folder more is opened, and no file until it is read.
    expect(seen.filter((p) => p.endsWith("/")).sort().filter((p, i, all) => p !== all[i - 1])).toEqual([
      "jane/", "jane/.claude/", "jane/.claude/projects/", "jane/.claude/projects/-work-shop/", "jane/.claude/projects/-work-shop/s1/", "jane/.claude/projects/-work-shop/s1/subagents/",
      "jane/.codex/", "jane/.codex/archived_sessions/", "jane/.codex/sessions/", "jane/.codex/sessions/2026/", "jane/.codex/sessions/2026/11/", "jane/.codex/sessions/2026/11/18/",
    ]);
    expect(seen.filter((p) => !p.endsWith("/"))).toEqual([]);
  });

  it("gives the same logs whichever way it is handed over", async () => {
    const claude = HOME[".claude"] as Tree;
    const codex = HOME[".codex"] as Tree;
    const cases: [string, Tree, string[]][] = [
      ["jane", HOME, LOGS.map((l) => `jane/${l}`)],
      [".claude", claude, LOGS.filter((l) => l.startsWith(".claude"))],
      [".codex", codex, LOGS.filter((l) => l.startsWith(".codex"))],
      // Copied somewhere under another name, or only the part with the logs.
      ["claude-backup", claude, LOGS.filter((l) => l.startsWith(".claude")).map((l) => l.replace(".claude", "claude-backup"))],
      ["projects", claude.projects as Tree, LOGS.filter((l) => l.includes("projects")).map((l) => l.replace(".claude/", ""))],
      ["sessions", codex.sessions as Tree, ["sessions/2026/11/18/rollout-a.jsonl"]],
    ];
    for (const [name, tree, logs] of cases) for (const way of await everyWay(name, tree)) expect(paths(way), name).toEqual(logs);
  });

  it("leaves someone's own projects folder alone", async () => {
    for (const way of await everyWay("projects", { shop: { "data.jsonl": "" }, "my-app": { "log.jsonl": "" } })) expect(paths(way)).toEqual([]);
  });

  it("is still read when one folder in it cannot be listed", async () => {
    const tree = dropped(".claude", { projects: { "-a": { "s1.jsonl": "" }, "-b": {} } });
    const locked = { name: "-b", isFile: false, isDirectory: true, createReader: () => ({ readEntries: (_: unknown, no: (e: unknown) => void) => no(NO()) }) } as unknown as FileSystemEntry;
    const projects = { name: "projects", isFile: false, isDirectory: true, createReader: () => { const all = [dropped("-a", { "s1.jsonl": "" }), locked]; return { readEntries: (ok: (e: FileSystemEntry[]) => void) => ok(all.splice(0)) }; } } as unknown as FileSystemEntry;
    const root = { ...tree, createReader: () => { const all = [projects]; return { readEntries: (ok: (e: FileSystemEntry[]) => void) => ok(all.splice(0)) }; } } as unknown as FileSystemEntry;
    const got = await collectEntries([root]);
    expect(paths(got)).toEqual([".claude/projects/-a/s1.jsonl"]);
    expect(got.seen.refused).toEqual([".claude/projects/-b"]);
  });
});

describe("what is said when there is nothing to count", () => {
  const where = (folder: string) => `~/${folder}`;
  const said = ({ seen }: Collected, over: Partial<Tried> = {}) => explain({ seen, logs: 0, sources: [], unread: [], ...over }, where);

  it("tells an empty, a wrong and a settings-only folder apart, whichever way each is handed over", async () => {
    const cases: [string, Tree, RegExp][] = [
      ["holiday", { "beach.png": "", more: { "sea.png": "" } }, /no Claude Code or Codex logs in “holiday”\./],
      [".claude", { "settings.json": "{}", agents: { "a.md": "" } }, /holds settings and no logs.*~\/\.claude/s],
      ["shop", { ".claude": { "settings.json": "{}" }, "index.ts": "" }, /\.claude in “shop” holds settings and no logs/],
      ["opencode", { "opencode.db": "" }, /OpenCode.*database/],
    ];
    for (const [name, tree, words] of cases)
      for (const way of await everyWay(name, tree)) {
        const f = said(way);
        expect(`${f.said} ${f.next}`, name).toMatch(words);
      }
    // An empty folder has no files to upload, so the page answers that one itself.
    for (const way of (await everyWay(".claude", {})).slice(0, 2)) expect(said(way).said).toBe(".claude is empty.");
    for (const way of (await everyWay("new folder", {})).slice(0, 2)) expect(said(way).said).toBe("“new folder” is empty.");
  });

  it("says that something was not a folder, not a log, or could not be opened", async () => {
    expect(said(await collectEntries([])).said).toBe("That was not a folder or a file.");
    expect(said(await collectEntries([dropped("cat.png", "")]))).toMatchObject({ said: "“cat.png” is not a log.", next: expect.stringContaining("end in .jsonl") });
    expect(said(await collectEntries([dropped("mine.jsonl", "")]))).toMatchObject({ said: "“mine.jsonl” is not a Claude Code or Codex log.", next: expect.not.stringContaining("end in .jsonl") });
    const locked = { name: ".claude", isFile: false, isDirectory: true, createReader: () => ({ readEntries: (_: unknown, no: (e: unknown) => void) => no(NO()) }) } as unknown as FileSystemEntry;
    expect(said(await collectEntries([locked]))).toMatchObject({ said: "The browser was not allowed to look inside .claude.", show: "command" });
  });

  it("says so when there are logs that cannot be read or hold no replies", async () => {
    const got = await collectEntries([dropped(".claude", { projects: { "-a": { "s1.jsonl": "", "s2.jsonl": "" } } })]);
    const unread = [{ source: "claude" as const, count: 2, bytes: 9, reason: "the browser could not open it" }];
    expect(said(got, { logs: 2, unread }).said).toBe("2 logs in .claude, and none could be read: the browser could not open it.");
    expect(said(got, { logs: 2, sources: ["claude"] }).said).toBe("2 logs from Claude Code, with no replies in them yet.");
    const zipped = [{ ...unread[0], source: "codex" as const, reason: "this browser cannot open Codex's compressed sessions; `npx agentmon` can" }];
    expect(said(got, { logs: 2, unread: zipped })).toMatchObject({ show: "command", next: "The command can read them:" });
  });

  it("does not call a closed window an error, and offers the other ways", () => {
    expect(CLOSED).toMatchObject({ quiet: true, show: "other" });
  });

  it("tells nobody to choose their home folder, which Chrome refuses", () => {
    for (const file of ["README.md", "cli/README.md", "src/web/Connect.tsx", "src/web/Opener.tsx", "src/web/places.ts", "src/web/hosted.ts", "src/lib/browser/collect.ts", "src/lib/browser/finding.ts", "src/lib/browser/loaders.ts"])
      expect(readFileSync(file, "utf8").replace(/\s+/g, " ").match(/(choose|pick|picking|navigate to)( the| your| their)?( \(visible\))? home( folder)?/i)?.[0], file).toBeUndefined();
  });
});

const log = (relPath: string, body: string, written = 0, open?: () => Promise<Blob>): SourceFile => ({ relPath, open: open ?? (async () => new File([body], relPath, { lastModified: written })) });
const DAY = 86_400_000;
const first = lines(prompt("hi"), reply("m1", claudeUsage({ in: 10, out: 5 })));
const second = lines(reply("m1", claudeUsage({ in: 10, out: 5 })), reply("m2", claudeUsage({ out: 7 }), { at: DAY }));
const codex = lines(event("session_meta", { id: "c", session_id: "c", cwd: "/work/api" }), event("turn_context", { model: "gpt-6-sol" }), event("token_usage_record", { response_id: "r1", usage: codexUsage(100, 0, 1) }));
const ROLLOUT = ".codex/sessions/2026/11/18/rollout-2026-11-18T10-00-00-c.jsonl";

describe("reading", () => {
  it("counts bytes up to all of them, the oldest log first", async () => {
    const steps: Progress[] = [];
    const order: string[] = [];
    await readSourceFiles([log(".claude/projects/-a/new.jsonl", second, 2000), log(".claude/projects/-a/old.jsonl", first, 1000)], { onProgress: (p) => steps.push(p), onLog: (l) => order.push(l.messages.at(-1)!.messageId) });
    const total = first.length + second.length;
    expect(steps[0]).toEqual({ bytes: 0, total, files: 0, of: 2 });
    expect(steps.at(-1)).toEqual({ bytes: total, total, files: 2, of: 2 });
    expect(steps.every((p, i) => !i || p.bytes >= steps[i - 1].bytes)).toBe(true);
    expect(order).toEqual(["m1", "m2"]);
  });

  it("adds up the days as they come, and ends on the same total", async () => {
    const tally = new Tally();
    const files = [log(".claude/projects/-a/s1.jsonl", first, 1), log(".claude/projects/-a/s2.jsonl", second, 2), log(ROLLOUT, codex, 3)];
    const days = new Map<string, number>();
    const results = await readSourceFiles(files, { onLog: (l) => (tally.add(l), tally.take().forEach(([d, n]) => days.set(d, n))) });
    expect(tally.take()).toEqual([]);
    expect([...days.values()].reduce((a, b) => a + b)).toBe(sum(finalizeSnapshot(results.map((r) => r.result)).messages));
    expect(days.size).toBe(2);
  });

  it("goes on past a log that cannot be opened, and says which kind of trouble it was", async () => {
    // Chrome hands over a file it may not read, and streaming it only says "network error".
    const locked = Object.assign(new File(["x"], "s3.jsonl"), { stream: () => new ReadableStream({ start: (c) => c.error(new TypeError("network error")) }), slice: () => ({ arrayBuffer: () => Promise.reject(NO()) }) });
    expect((await ingestSourceFiles([log(".claude/projects/-a/s3.jsonl", "", 0, async () => locked)])).health.unread).toMatchObject([{ reason: "the browser could not open it" }]);
    const snap = await ingestSourceFiles([log(".claude/projects/-a/s1.jsonl", first), log(".claude/projects/-a/s2.jsonl", "", 0, () => Promise.reject(NO()))]);
    expect(sum(snap.messages)).toBe(15);
    expect(snap.health.unread).toMatchObject([{ source: "claude", count: 1, reason: "the browser could not open it" }]);
  });

  it("can add Codex to Claude Code later, with the result of reading both at once", async () => {
    const claudeLogs = [log(".claude/projects/-a/s1.jsonl", first), log(".claude/projects/-a/s2.jsonl", second)];
    const both = await ingestSourceFiles([...claudeLogs, log(ROLLOUT, codex)]);
    const joined = joinSnapshots([await ingestSourceFiles(claudeLogs), await ingestSourceFiles([log(ROLLOUT, codex)])]);
    const same = ({ builtAt: _, buildMs: __, ...rest }: typeof both) => rest;
    expect(same(joined)).toEqual(same(both));
    expect(onlySource(both, "codex").messages.map((m) => totalTokens(m.usage))).toEqual([101]);
    expect(Object.keys(onlySource(both, "claude").sessionMeta)).toEqual(Object.keys(both.sessionMeta).filter((id) => both.sessionMeta[id].source === "claude"));
  });
});
