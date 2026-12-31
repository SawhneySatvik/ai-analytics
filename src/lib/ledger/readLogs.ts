// Read a tool's logs through the ledger: only what changed is opened, and what was
// deleted is still counted.

import { homedir } from "node:os";
import path from "node:path";

import { parseAll } from "../sources/pool";
import type { ParseJob } from "../sources/parseFile";
import type { LogFile, ParsedFile, Place, UnreadFile } from "../sources/types";
import type { KeptLogs, Source } from "../types";
import { READER, withLedger, type Entry } from "./store";

/** Logs this fresh are probably still being written, so it pays to remember where we stopped. */
const LIVELY_MS = 3 * 86_400_000;
/** Below this, reading the whole file again is as quick. */
const WORTH_RESUMING = 1 << 20;

/** The same folder, whatever the home folder is called. */
export const rootName = (dir: string) => {
  const rel = path.relative(homedir(), dir);
  return rel.startsWith("..") || path.isAbsolute(rel) ? dir : `~/${rel.split(path.sep).join("/")}`;
};

type Log = Pick<Entry, "key" | "size" | "mtime">;
const isSame = (log: Log, e: Entry | undefined): e is Entry & { file: ParsedFile } =>
  !!e?.file && e.gone == null && e.size === log.size && e.mtime === log.mtime && e.reader === READER;

/** What the ledger holds of logs that are no longer there. Marks the ones first missed now. */
function gone(source: Source, entries: Iterable<Entry>, here: Set<string>) {
  const kept: KeptLogs = { source, files: 0, olderReader: 0 };
  const files: ParsedFile[] = [];
  const missed: Entry[] = [];
  for (const e of entries) {
    if (here.has(e.key) || !e.file) continue;
    if (e.gone == null) missed.push({ ...e, gone: Date.now() });
    if (!e.file.messages.length && !e.file.prompts.length) continue;
    kept.files++;
    if (e.reader !== READER) kept.olderReader++;
    files.push(e.file);
  }
  return { kept, files, missed };
}

export interface LogsRead {
  files: ParsedFile[];
  kept: KeptLogs | null;
}

/** For a tool whose logs are files of their own. */
export async function readLogs(
  source: Source,
  dir: string,
  logs: (LogFile & { key: string })[],
  jobFor: (log: LogFile) => ParseJob | Promise<ParseJob>,
): Promise<LogsRead & { unread: UnreadFile[] }> {
  const root = rootName(dir);
  const known = await withLedger((l) => {
    const entries = new Map(l.entries(source, root).map((e) => [e.key, e]));
    const places = new Map<string, Place>();
    for (const log of logs) {
      const e = entries.get(log.key);
      if (!e || log.size <= e.size || log.size < WORTH_RESUMING) continue;
      const p = l.place(source, root, log.key);
      if (p) places.set(log.key, p);
    }
    return { entries, places };
  });

  const files: ParsedFile[] = [];
  const changed: (LogFile & { key: string })[] = [];
  for (const log of logs) {
    const e = known?.entries.get(log.key);
    if (isSame(log, e)) files.push(e.file);
    else changed.push(log);
  }

  const isLively = (log: LogFile) => log.size >= WORTH_RESUMING && Date.now() - log.mtime < LIVELY_MS && !log.path.endsWith(".zst");
  const jobs = await Promise.all(
    changed.map(async (log): Promise<ParseJob> => ({ ...(await jobFor(log)), place: known?.places.get(log.key) ?? null, keepPlace: !!known && isLively(log) })),
  );
  const { read, unread } = await parseAll(source, jobs);

  const save: Entry[] = [];
  const places = new Map<string, Place | null>();
  for (const { key, size, mtime, path: p } of changed) {
    const r = read.get(p);
    if (!r) continue;
    save.push({ key, size, mtime, reader: READER, gone: null, file: r.file });
    places.set(key, r.place);
    files.push(r.file);
  }
  if (!known) return { files, unread, kept: null };

  const past = gone(source, known.entries.values(), new Set(logs.map((l) => l.key)));
  for (const e of past.missed) places.set(e.key, null);
  // Saved before anything is merged, because merging fills these records in further.
  if (save.length || past.missed.length) await withLedger((l) => l.save(source, root, [...save, ...past.missed], places));
  return { files: [...files, ...past.files], unread, kept: past.kept };
}

/** For a tool that keeps everything in one database, which is read in full each time. Null when it could not be. */
export async function withKept(source: Source, dir: string, now: (Log & { file: ParsedFile })[] | null): Promise<LogsRead> {
  const root = rootName(dir);
  const past = await withLedger((l) => {
    const entries = new Map(l.entries(source, root).map((e) => [e.key, e]));
    // Without the database there is no telling which sessions are gone, beyond those already known to be.
    const here = new Set(now ? now.map((s) => s.key) : [...entries.values()].filter((e) => e.gone == null).map((e) => e.key));
    const p = gone(source, entries.values(), here);
    const save = (now ?? []).filter((s) => !isSame(s, entries.get(s.key))).map((s): Entry => ({ ...s, reader: READER, gone: null }));
    l.save(source, root, [...save, ...p.missed], new Map());
    return p;
  });
  return { files: [...(now ?? []).map((s) => s.file), ...(past?.files ?? [])], kept: past?.kept ?? null };
}
