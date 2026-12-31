// Worker entry for pool.ts. Bundled by the CLI as dist/worker.js.

import { parentPort } from "node:worker_threads";

import { parseFile, type ParseJob } from "./parseFile";
import type { WorkerReply } from "./pool";

parentPort?.on("message", (job: ParseJob) => {
  parseFile(job).then(
    (read) => parentPort!.postMessage({ ok: true, read } satisfies WorkerReply),
    (e) => parentPort!.postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) } satisfies WorkerReply),
  );
});
