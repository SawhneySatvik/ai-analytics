// Parse many files at once. The published CLI registers a worker script, which
// spreads parsing over the machine's cores; without one, files are read in turn.

import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import fsp from "node:fs/promises";

import type { Source } from "../types";
import { parseFile, type ParseJob } from "./parseFile";
import type { ParsedFile, UnreadFile } from "./types";

export type WorkerReply = { ok: true; file: ParsedFile } | { ok: false; error: string };

export interface ParseProgress {
  source: Source;
  done: number;
  total: number;
  bytes: number;
  totalBytes: number;
}

let workerUrl: URL | null = null;
let onProgress: ((p: ParseProgress) => void) | null = null;

export function setParseWorker(url: URL | null): void {
  workerUrl = url;
}

export function setParseProgress(fn: typeof onProgress): void {
  onProgress = fn;
}

/** Starting a worker costs more than reading a few small files. */
const MIN_BYTES_FOR_WORKERS = 24 * 1024 * 1024;

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function parseAll(
  source: Source,
  jobs: ParseJob[],
  minBytesForWorkers = MIN_BYTES_FOR_WORKERS,
): Promise<{ files: ParsedFile[]; unread: UnreadFile[] }> {
  const sized = await Promise.all(
    jobs.map(async (job) => ({ job, bytes: await fsp.stat(job.path).then((s) => s.size, () => 0) })),
  );
  // Largest first, so the last worker is not left alone with a 4 GB file.
  sized.sort((a, b) => b.bytes - a.bytes || a.job.path.localeCompare(b.job.path));
  const totalBytes = sized.reduce((n, s) => n + s.bytes, 0);

  const files: ParsedFile[] = [];
  const unread: UnreadFile[] = [];
  let done = 0;
  let bytes = 0;
  const settle = (i: number, r: WorkerReply) => {
    const { job, bytes: size } = sized[i];
    if (r.ok) files.push(r.file);
    else unread.push({ source, file: job.path, bytes: size, reason: r.error });
    done++;
    bytes += size;
    onProgress?.({ source, done, total: sized.length, bytes, totalBytes });
  };
  const inProcess = async (i: number) => {
    try {
      settle(i, { ok: true, file: await parseFile(sized[i].job) });
    } catch (e) {
      settle(i, { ok: false, error: reason(e) });
    }
  };

  let next = 0;
  const url = workerUrl;
  if (!url || totalBytes < minBytesForWorkers) {
    while (next < sized.length) await inProcess(next++);
    return { files, unread };
  }

  const count = Math.min(sized.length, Math.max(1, Math.min(8, availableParallelism() - 1)));
  await Promise.all(
    Array.from({ length: count }, async () => {
      let worker: Worker | null = new Worker(url);
      const ask = (job: ParseJob) =>
        new Promise<WorkerReply>((resolve, reject) => {
          const w = worker!;
          const off = () => {
            w.off("message", onMessage);
            w.off("error", onError);
            w.off("exit", onExit);
          };
          const onMessage = (m: WorkerReply) => (off(), resolve(m));
          const onError = (e: Error) => (off(), reject(e));
          const onExit = () => (off(), reject(new Error("worker stopped")));
          w.on("message", onMessage);
          w.on("error", onError);
          w.on("exit", onExit);
          w.postMessage(job);
        });
      while (next < sized.length) {
        const i = next++;
        if (!worker) {
          await inProcess(i);
          continue;
        }
        try {
          settle(i, await ask(sized[i].job));
        } catch {
          // The worker itself died. Finish on this thread instead of losing the file.
          worker = null;
          await inProcess(i);
        }
      }
      await worker?.terminate();
    }),
  );
  return { files, unread };
}
