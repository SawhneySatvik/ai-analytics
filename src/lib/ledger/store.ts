// The ledger: what each log held, kept in ~/.agentmon so it still counts after the
// log is deleted, and so an unchanged log is not read twice. It is a convenience
// and a memory, never a requirement: whatever goes wrong here, the logs are read
// in full instead and the numbers are the same.

import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { zstdCompressSync, zstdDecompressSync } from "node:zlib";

import { AGENTMON_HOME } from "../paths";
import { openDatabase, type Database } from "../sources/sqlite";
import type { ParsedFile, Place } from "../sources/types";
import type { Source } from "../types";
import { isLife, type Row } from "../reported";
import { decode, encode } from "./codec";

/** Raise this when a parser starts to read something differently. Logs still on disk are then read again. */
export const READER = 1;
const SCHEMA = 1;
export const LEDGER_FILE = path.join(AGENTMON_HOME, "ledger.db");
const SETTINGS_FILE = path.join(AGENTMON_HOME, "settings.json");

export interface Entry {
  key: string;
  size: number;
  mtime: number;
  reader: number;
  /** When we first found the log missing, or null while it is there. */
  gone: number | null;
  /** The parsed log. Null when the row could not be read back. */
  file: ParsedFile | null;
}

export type LedgerStatus = { state: "on"; created: boolean } | { state: "off"; by: "setting" | "environment" } | { state: "unavailable"; why: string };

let status: LedgerStatus | null = null;
/** What happened the last time the ledger was opened. */
export const ledgerStatus = (): LedgerStatus | null => status;

export function ledgerSetting(): { on: boolean; by: "setting" | "environment" } {
  const env = process.env.AGENTMON_LEDGER?.trim().toLowerCase();
  if (env) return { on: !["off", "0", "false", "no"].includes(env), by: "environment" };
  try {
    return { on: (JSON.parse(readFileSync(SETTINGS_FILE, "utf8")) as { ledger?: unknown }).ledger !== false, by: "setting" };
  } catch {
    return { on: true, by: "setting" };
  }
}

export function setLedger(on: boolean): void {
  mkdirSync(AGENTMON_HOME, { recursive: true, mode: 0o700 });
  writeFileSync(SETTINGS_FILE, `${JSON.stringify({ ledger: on }, null, 2)}\n`, { mode: 0o600 });
}

const FILES = ["", "-wal", "-shm"].map((end) => `${LEDGER_FILE}${end}`);
export function deleteLedger(): boolean {
  const had = existsSync(LEDGER_FILE);
  for (const f of FILES) rmSync(f, { force: true });
  return had;
}
export const ledgerBytes = () => FILES.reduce((n, f) => n + (statSync(f, { throwIfNoEntry: false })?.size ?? 0), 0);

/** SQLite's own codes for a damaged file and for one that is not a database. */
const isDamage = (e: unknown) => [11, 26].includes((e as { errcode?: number }).errcode ?? 0);

/** Keep a damaged ledger for whoever wants to rescue it, and start again. */
function setAside(): void {
  const stamp = new Date().toISOString().slice(0, 19).replace(/\D/g, "");
  renameSync(LEDGER_FILE, path.join(AGENTMON_HOME, `ledger.damaged-${stamp}.db`));
  for (const f of FILES.slice(1)) rmSync(f, { force: true });
}

async function connect(): Promise<{ db: Database; created: boolean }> {
  mkdirSync(AGENTMON_HOME, { recursive: true, mode: 0o700 });
  const created = !existsSync(LEDGER_FILE);
  if (created) closeSync(openSync(LEDGER_FILE, "a", 0o600));
  const db = await openDatabase(LEDGER_FILE);
  try {
    // Two copies of agentmon may run at once: let one wait for the other.
    db.exec("PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL");
    const version = Number(db.prepare("PRAGMA user_version").all()[0].user_version);
    if (version > SCHEMA) throw new Error("it was written by a newer agentmon");
    if (version < SCHEMA) {
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS logs (
          source TEXT, root TEXT, key TEXT, size INTEGER, mtime REAL, reader INTEGER, gone INTEGER, body BLOB,
          PRIMARY KEY (source, root, key));
        CREATE TABLE IF NOT EXISTS places (
          source TEXT, root TEXT, key TEXT, reader INTEGER, at INTEGER, mark TEXT, state BLOB,
          PRIMARY KEY (source, root, key));
        PRAGMA user_version = ${SCHEMA};
        COMMIT`);
    }
    // Added in 0.4.0. Versions before it pass over a table they do not know, so the number
    // above stays as it is and both can use one ledger.
    db.exec("CREATE TABLE IF NOT EXISTS reported (source TEXT, root TEXT, day TEXT, at INTEGER, format TEXT, body TEXT, PRIMARY KEY (source, root, day, at))");
    return { db, created };
  } catch (e) {
    db.close();
    throw e;
  }
}

/** Run `work` with the ledger, or return null when there is none to use. */
export async function withLedger<T>(work: (l: Ledger) => T | Promise<T>): Promise<T | null> {
  const setting = ledgerSetting();
  if (!setting.on) {
    status = { state: "off", by: setting.by };
    return null;
  }
  for (let attempt = 0; ; attempt++) {
    let db: Database | null = null;
    try {
      const opened = await connect();
      db = opened.db;
      const result = await work(new Ledger(db));
      if (opened.created || status?.state !== "on") status = { state: "on", created: opened.created };
      return result;
    } catch (e) {
      if (isDamage(e) && !attempt) {
        try {
          db?.close();
          db = null;
          setAside();
          continue;
        } catch {
          /* cannot even move it: go without */
        }
      }
      status = { state: "unavailable", why: e instanceof Error ? e.message : String(e) };
      return null;
    } finally {
      db?.close();
    }
  }
}

export const ledgerContents = () => withLedger((l) => l.count());

export class Ledger {
  constructor(private db: Database) {}

  /** Logs on record, and how many of them are gone from disk. */
  count(): { logs: number; gone: number } {
    const [r] = this.db.prepare("SELECT count(*) AS logs, count(gone) AS gone FROM logs").all();
    return { logs: r.logs as number, gone: r.gone as number };
  }

  entries(source: Source, root: string): Entry[] {
    const rows = this.db.prepare("SELECT key, size, mtime, reader, gone, body FROM logs WHERE source = ? AND root = ?").all(source, root);
    return rows.map((r) => {
      let file: ParsedFile | null = null;
      try {
        file = decode(zstdDecompressSync(r.body as Uint8Array).toString("utf8"));
      } catch {
        /* one bad row: its log is read again if it is still there */
      }
      return { key: r.key as string, size: r.size as number, mtime: r.mtime as number, reader: r.reader as number, gone: r.gone as number | null, file };
    });
  }

  place(source: Source, root: string, key: string): Place | null {
    const [r] = this.db.prepare("SELECT at, mark, state FROM places WHERE source = ? AND root = ? AND key = ? AND reader = ?").all(source, root, key, READER);
    return r ? { at: r.at as number, mark: r.mark as string, state: r.state as Uint8Array } : null;
  }

  /** A tool's own figures, every reading that differed from the one before it. */
  reported(source: Source, root: string): Row[] {
    return this.db.prepare("SELECT day, at, format, body FROM reported WHERE source = ? AND root = ? ORDER BY at").all(source, root) as unknown as Row[];
  }

  /** Keep what is new. A day that changed keeps its earlier figure too; of lifetime totals the latest is enough. */
  report(source: Source, root: string, rows: Row[]): void {
    const last = new Map(this.reported(source, root).map((r) => [r.day, r.body]));
    const fresh = rows.filter((r) => last.get(r.day) !== r.body);
    if (!fresh.length) return;
    const drop = this.db.prepare("DELETE FROM reported WHERE source = ? AND root = ? AND day = ?");
    const add = this.db.prepare("INSERT OR REPLACE INTO reported (source, root, day, at, format, body) VALUES (?, ?, ?, ?, ?, ?)");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const r of fresh) {
        if (isLife(r)) drop.run(source, root, r.day);
        add.run(source, root, r.day, r.at, r.format, r.body);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  save(source: Source, root: string, entries: Entry[], places: Map<string, Place | null>): void {
    if (!entries.length && !places.size) return;
    const log = this.db.prepare("INSERT OR REPLACE INTO logs (source, root, key, size, mtime, reader, gone, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    const keep = this.db.prepare("INSERT OR REPLACE INTO places (source, root, key, reader, at, mark, state) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const drop = this.db.prepare("DELETE FROM places WHERE source = ? AND root = ? AND key = ?");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const e of entries) if (e.file) log.run(source, root, e.key, e.size, e.mtime, e.reader, e.gone, zstdCompressSync(encode(e.file)));
      for (const [key, p] of places) {
        if (p) keep.run(source, root, key, READER, p.at, p.mark, p.state);
        else drop.run(source, root, key);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
}
