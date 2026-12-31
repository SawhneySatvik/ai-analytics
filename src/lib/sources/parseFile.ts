// Read one log file from disk and parse it. Runs in a worker when one is
// available (see pool.ts) and in-process otherwise.

import { createReadStream } from "node:fs";
import { pipeline } from "node:stream";
import zlib from "node:zlib";

import { ClaudeParser, type ClaudeFileCtx } from "./claudeParse";
import { CodexParser } from "./codexParse";
import { parseStream } from "./lines";
import type { ParsedFile } from "./types";

export type ParseJob =
  | { kind: "claude"; path: string; ctx: ClaudeFileCtx }
  | { kind: "codex"; path: string; name: string };

const CHUNK = 1 << 20;

export async function parseFile(job: ParseJob): Promise<ParsedFile> {
  const file = createReadStream(job.path, { highWaterMark: CHUNK });
  const parser = job.kind === "claude" ? new ClaudeParser(job.ctx) : new CodexParser(job.name);
  if (!job.path.endsWith(".zst")) return parseStream(file, parser);
  if (typeof zlib.createZstdDecompress !== "function") {
    file.destroy();
    throw new Error("compressed session: needs Node 22.15 or newer");
  }
  const unzip = zlib.createZstdDecompress({ chunkSize: CHUNK });
  pipeline(file, unzip, () => {}); // errors surface through the async iterator
  return parseStream(unzip, parser);
}
