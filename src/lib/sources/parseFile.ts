// Read one log file from disk and parse it. Runs in a worker when one is
// available (see pool.ts) and in-process otherwise.

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fsp from "node:fs/promises";
import { pipeline } from "node:stream";
import v8 from "node:v8";
import zlib from "node:zlib";

import { ClaudeParser, type ClaudeFileCtx } from "./claudeParse";
import { CodexParser } from "./codexParse";
import { LineSplitter } from "./lines";
import type { ParsedFile, Place } from "./types";

export type ParseJob = ({ kind: "claude"; path: string; ctx: ClaudeFileCtx } | { kind: "codex"; path: string; name: string }) & {
  /** carry on from here, if the file still starts the way it did */
  place?: Place | null;
  /** say where reading stopped */
  keepPlace?: boolean;
};

export interface FileRead {
  file: ParsedFile;
  place: Place | null;
}

const CHUNK = 1 << 20;
const MARK = 4096;

/** A print of the start of a file and of the bytes just before `at`. */
async function markAt(path: string, at: number): Promise<string | null> {
  const h = await fsp.open(path);
  try {
    if ((await h.stat()).size < at) return null;
    const hash = createHash("sha256");
    for (const from of [0, Math.max(0, at - MARK)]) {
      const { buffer, bytesRead } = await h.read(Buffer.alloc(MARK), 0, Math.min(MARK, at - from), from);
      hash.update(buffer.subarray(0, bytesRead));
    }
    return hash.digest("hex");
  } finally {
    await h.close();
  }
}

export async function parseFile(job: ParseJob): Promise<FileRead> {
  const parser = job.kind === "claude" ? new ClaudeParser(job.ctx) : new CodexParser(job.name);
  const splitter = new LineSplitter(parser);
  if (job.path.endsWith(".zst")) {
    if (typeof zlib.createZstdDecompress !== "function") throw new Error("compressed session: needs Node 22.15 or newer");
    const unzip = zlib.createZstdDecompress({ chunkSize: CHUNK });
    pipeline(createReadStream(job.path, { highWaterMark: CHUNK }), unzip, () => {}); // errors surface through the async iterator
    for await (const chunk of unzip) splitter.push(chunk);
    return { file: splitter.end(), place: null };
  }

  let start = 0;
  if (job.place && (await markAt(job.path, job.place.at)) === job.place.mark) {
    try {
      Object.assign(parser, v8.deserialize(job.place.state));
      start = job.place.at;
    } catch {
      /* written by another version of Node: read from the top */
    }
  }
  for await (const chunk of createReadStream(job.path, { start, highWaterMark: CHUNK })) splitter.push(chunk as Buffer);

  // Taken before the last, perhaps unfinished, line and before the parser closes its books.
  const at = start + splitter.at;
  const mark = job.keepPlace ? await markAt(job.path, at) : null;
  const place = mark ? { at, mark, state: v8.serialize({ ...parser }) } : null;
  return { file: splitter.end(), place };
}
