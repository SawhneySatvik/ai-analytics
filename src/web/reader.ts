// The worker that reads logs for the hosted site, so that gigabytes of them do not hold
// up the page. Stopping it is ending it: nothing it has read is kept anywhere else.

import { collectHandles, type Collected, type Seen, type SourceFile } from "../lib/browser/collect";
import { readSourceFiles, type Progress } from "../lib/browser/loaders";
import { Tally, type DaySum } from "../lib/browser/tally";
import { finalizeSnapshot } from "../lib/snapshot";
import type { DataHealth } from "../lib/types";
import { hasUse } from "../lib/view";
import { toWire, type Wire } from "../lib/wire";

export type ReadableSource = "claude" | "codex";

/** Folders to look through, or files that the page has already picked out. */
export interface Job {
  handles?: FileSystemHandle[];
  files?: { relPath: string; blob: Blob }[];
  seen?: Seen;
  /** Folders read before. They are read again with these when both hold the same tool's logs. */
  before?: FileSystemHandle[];
  have?: ReadableSource[];
}
export type Told =
  | { at: "looking"; files: number }
  | { at: "reading"; progress: Progress; days: DaySum[] }
  | { at: "done"; parts: Partial<Record<ReadableSource, Wire>>; seen: Seen; logs: number; sources: ReadableSource[]; unread: DataHealth["unread"]; again: boolean }
  | { at: "failed"; why: string };

const say = (m: Told) => postMessage(m);
const EVERY = 100;
/** No more often than the page can show it. */
function nowAndThen(work: () => void): () => void {
  let last = 0;
  return () => {
    const now = performance.now();
    if (now - last < EVERY) return;
    last = now;
    work();
  };
}

const sourceOf = (path: string): ReadableSource => (/(^|\/)(\.claude|projects)(\/|$)/.test(path) ? "claude" : /(^|\/)(\.codex|sessions|archived_sessions)(\/|$)/.test(path) ? "codex" : "claude");
const sourcesIn = (files: SourceFile[]) => new Set(files.filter((f) => /(\.jsonl(\.zst)?|\/stats-cache\.json)$/.test(f.relPath) && f.relPath.includes("/")).map((f) => sourceOf(f.relPath)));

async function read(job: Job): Promise<void> {
  let count = 0;
  const looking = nowAndThen(() => say({ at: "looking", files: count }));
  const look = (handles: FileSystemHandle[]) => collectHandles(handles, () => (count++, looking()));
  const found: Collected = job.handles ? await look(job.handles) : { files: job.files!.map(({ relPath, blob }) => ({ relPath, open: async () => blob })), seen: job.seen! };

  // A second folder of one tool can hold copies of the first one's sessions, so the two are counted together.
  const both = new Set([...sourcesIn(found.files)].filter((s) => job.have?.includes(s)));
  const again = both.size > 0 && !!job.before?.length;
  if (again) found.files.push(...(await look(job.before!)).files.filter((f) => both.has(sourceOf(f.relPath))));

  const tally = new Tally();
  let progress: Progress = { bytes: 0, total: 0, files: 0, of: 0 };
  const tell = () => say({ at: "reading", progress, days: tally.take() });
  const reading = nowAndThen(tell);
  const results = await readSourceFiles(found.files, {
    onProgress: (p) => ((progress = p), reading()),
    onLog: (log) => tally.add(log),
  });
  tell();

  // Missing from the numbers, wherever they are shown.
  const refused = found.seen.refused.map((path) => ({ source: sourceOf(path), file: path, bytes: 0, reason: "the browser could not open the folder they are in" }));
  results[0]?.result.unread.push(...refused);
  const parts: Partial<Record<ReadableSource, Wire>> = {};
  const lost: DataHealth["unread"] = [];
  let logs = 0;
  for (const { source, result } of results) {
    const snap = finalizeSnapshot([result]);
    lost.push(...snap.health.unread);
    logs += snap.fileCount + result.unread.length;
    if (hasUse(snap)) parts[source] = toWire(snap);
  }
  say({ at: "done", parts, seen: found.seen, logs, sources: results.map((r) => r.source), unread: lost, again });
}

addEventListener("message", (e: MessageEvent<Job>) => {
  read(e.data).catch((err: unknown) => say({ at: "failed", why: err instanceof Error ? err.message : String(err) }));
});
