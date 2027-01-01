// Split a byte stream into lines without ever holding a whole file. Works on
// Node Buffers and browser Uint8Arrays, so a 5 GB transcript reads the same way
// in both. (A single string cannot hold more than about 512 MB in V8, which is
// why whole-file reads used to lose the largest sessions.)

import type { FileParser, Line, ParsedFile } from "./types";

const NEWLINE = 10;
const CARRIAGE_RETURN = 13;
const CLOSE_BRACE = 125;
const decoder = new TextDecoder();
const encoder = new TextEncoder();
const needles = new Map<string, Uint8Array>();

function bytesOf(needle: string): Uint8Array {
  let b = needles.get(needle);
  if (!b) needles.set(needle, (b = encoder.encode(needle)));
  return b;
}

// Reached through globalThis so browser bundles do not pull in a Buffer polyfill.
interface NodeBuffer {
  isBuffer(b: unknown): boolean;
  concat(parts: Uint8Array[]): Uint8Array;
}
const NodeBuf = (globalThis as { Buffer?: NodeBuffer }).Buffer;

type Searchable = Uint8Array & { includes(v: unknown): boolean; indexOf(v: unknown, from?: number): number; latin1Slice(from: number, to: number): string };
const isNodeBuffer = (b: Uint8Array): b is Searchable => !!NodeBuf?.isBuffer(b);

class ByteLine implements Line {
  private decoded: string | null = null;
  constructor(private bytes: Uint8Array) {}
  has(needle: string): boolean {
    if (isNodeBuffer(this.bytes)) return this.bytes.includes(bytesOf(needle));
    return this.text().includes(needle);
  }
  text(): string {
    return (this.decoded ??= decoder.decode(this.bytes));
  }
  whole(): boolean {
    return this.bytes[this.bytes.length - 1] === CLOSE_BRACE;
  }
  start(length: number): string {
    return isNodeBuffer(this.bytes) ? this.bytes.latin1Slice(0, Math.min(length, this.bytes.length)) : this.text().slice(0, length);
  }
  after(needle: string): string | null | undefined {
    // Both search native code. A piece cut out of the whole text would keep all of it in memory.
    const all = isNodeBuffer(this.bytes) ? this.bytes : this.text();
    const find = typeof all === "string" ? needle : bytesOf(needle);
    const at = (all as string).indexOf(find as string);
    if (at < 0) return undefined;
    const from = at + find.length;
    if ((all as string).indexOf(find as string, from) >= 0) return null;
    const to = (all as string).indexOf('"', from);
    if (to < 0) return null;
    return typeof all === "string" ? all.slice(from, to) : all.latin1Slice(from, to);
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  if (NodeBuf) return NodeBuf.concat(parts);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Cuts a stream of chunks, split anywhere, into lines. */
export class LineSplitter<T = ParsedFile> {
  private carry: Uint8Array[] = [];
  private seen = 0;
  /** Bytes up to the end of the last whole line. */
  at = 0;
  constructor(private parser: FileParser<T>) {}

  push(chunk: Uint8Array): void {
    let start = 0;
    for (let end = chunk.indexOf(NEWLINE); end >= 0; end = chunk.indexOf(NEWLINE, start)) {
      const part = chunk.subarray(start, end);
      if (this.carry.length) {
        this.carry.push(part);
        this.emit(concat(this.carry));
        this.carry = [];
      } else this.emit(part);
      start = end + 1;
    }
    if (start) this.at = this.seen + start;
    this.seen += chunk.length;
    // Copy the tail (Buffer.slice would only make a view): streams reuse memory.
    if (start < chunk.length) this.carry.push(Uint8Array.prototype.slice.call(chunk, start));
  }

  end(): T {
    if (this.carry.length) {
      // No closing newline. A complete object is a normal last line; anything else
      // is a line the agent is still writing, which the next read will pick up.
      const tail = concat(this.carry);
      if (tail[tail.length - 1] === CLOSE_BRACE) this.emit(tail);
    }
    return this.parser.finish();
  }

  private emit(b: Uint8Array): void {
    if (b[b.length - 1] === CARRIAGE_RETURN) b = b.subarray(0, b.length - 1);
    if (b.length) this.parser.line(new ByteLine(b));
  }
}

export async function parseStream<T = ParsedFile>(chunks: AsyncIterable<Uint8Array>, parser: FileParser<T>): Promise<T> {
  const splitter = new LineSplitter(parser);
  for await (const chunk of chunks) splitter.push(chunk);
  return splitter.end();
}
