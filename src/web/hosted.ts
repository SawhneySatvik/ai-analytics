// The hosted site's numbers: logs read by this browser from a folder someone
// opened, files they handed over, or the invented demo. Nothing here sends them
// anywhere. The counts are kept in the browser so that a reload shows them again.
//
// Every try ends in something to see: numbers, how far it has got, or a sentence that
// says what was found (lib/browser/finding.ts).

import { collectEntries, collectUpload, type Collected, type handedOver } from "../lib/browser/collect";
import { CLOSED, explain, namesOf, STOPPED, type Finding } from "../lib/browser/finding";
import { forgetAll, keep, kept, mayRead } from "../lib/browser/idb";
import { sourceLabel } from "../lib/models";
import { joinSnapshots, onlySource } from "../lib/snapshot";
import type { Snapshot } from "../lib/types";
import { fromWire, toWire, type Wire } from "../lib/wire";
import { current, set, type Data, type Reading } from "./state";
import { where } from "./places";
import type { Job, ReadableSource, Told } from "./reader";

const FOLDERS = "data-dir";
const COUNTS = "counts";
type From = "folder" | "files";
type Parts<T> = Partial<Record<ReadableSource, T>>;
interface Counts {
  parts: Parts<Wire>;
  from: From;
  readAt: number;
}
/** How they were kept before each agent's were kept apart. */
interface OldCounts extends Omit<Counts, "parts"> {
  wire: Wire;
}

const ARRIVE_MS = 700;
let folders: FileSystemHandle[] = [];
/** What each agent's logs came to, so that a second folder adds to the first. */
let parts: Parts<Snapshot> = {};
/** The same as it was sent, which is how it is kept. */
let wires: Parts<Wire> = {};
let worker: Worker | null = null;
/** Goes up when a read is stopped, so that nothing it still does is shown. */
let turn = 0;
/** What was handed over while something else was being read. */
let then: (() => Promise<void>) | null = null;

export const supportsPicker = () => "showDirectoryPicker" in window;
const sources = () => Object.keys(parts) as ReadableSource[];
/** Agents a browser can count that are not counted yet. None while the numbers are not someone's own. */
export const missing = (): ReadableSource[] => (current().from === "demo" || !sources().length ? [] : (["claude", "codex"] as const).filter((s) => !parts[s]));

function show(from: Data["from"], snap: Snapshot, readAt = Date.now()): void {
  set({ state: "ready", snap, from, readAt, error: null, finding: null });
}

const found = (finding: Finding) => set({ finding });
const tell = (reading: Partial<Reading>) => set({ reading: { ...current().reading!, ...reading } });

function runWorker(job: Job): Promise<Extract<Told, { at: "done" }>> {
  return new Promise((ok, no) => {
    worker = new Worker("/app/reader.js", { type: "module" });
    // The days so far. Kept in one map that is replaced, so that what draws it sees a change.
    const days = new Map<string, [tokens: number, late: number]>();
    worker.onmessage = ({ data }: MessageEvent<Told>) => {
      if (data.at === "looking") tell({ found: data.files });
      else if (data.at === "reading") {
        for (const [date, tokens, late] of data.days) days.set(date, [tokens, late]);
        tell({ ...data.progress, days: new Map(days) });
      } else if (data.at === "done") ok(data);
      else no(new Error(data.why));
    };
    worker.onerror = (e) => {
      e.preventDefault();
      no(new Error("This browser could not start reading. Reload the page and try again, or use the command."));
    };
    worker.postMessage(job);
  });
}
const endWorker = () => (worker?.terminate(), (worker = null));

/** Do something that ends in numbers, and say so if it does not. */
async function work(name: string, read: (stopped: () => boolean) => Promise<void>): Promise<void> {
  if (current().busy) {
    then = () => work(name, read);
    return void found({ said: `${name} is next.`, next: "It is read when this one is done.", quiet: true });
  }
  const mine = ++turn;
  set({ busy: true, error: null, finding: null, reading: { name, found: 0, bytes: 0, total: 0, files: 0, of: 0, days: new Map() } });
  try {
    await read(() => mine !== turn);
  } catch (e) {
    if (mine === turn) found({ said: "That could not be read.", next: e instanceof Error && e.message ? e.message : "Try it again, or use the command.", show: "command" });
  } finally {
    if (mine === turn) {
      endWorker();
      set({ busy: false, reading: null });
      const waiting = then;
      then = null;
      void waiting?.();
    }
  }
}

export function stop(): void {
  turn++;
  then = null;
  endWorker();
  set({ busy: false, reading: null });
  found(STOPPED);
}

/** Read what was collected or what the worker is to look through, and add it to what is already counted. */
async function count(job: Job, from: From, stopped: () => boolean, others: FileSystemHandle[] = []): Promise<void> {
  const told = await runWorker({ ...job, have: sources() });
  if (stopped()) return;
  const now = Object.keys(told.parts) as ReadableSource[];
  if (!now.length) return void found(explain(told, where));
  // The last days are still on their way up. Let them arrive before the page changes, and before anything is kept.
  if (current().state === "connect" && !matchMedia("(prefers-reduced-motion: reduce)").matches) await new Promise((r) => setTimeout(r, ARRIVE_MS));
  if (stopped()) return;
  // Files are handed over once, so an agent's earlier ones cannot be counted again with these.
  const replaced = told.again ? [] : now.filter((s) => parts[s]);
  wires = { ...wires, ...told.parts };
  parts = { ...parts, ...Object.fromEntries(now.map((s) => [s, fromWire(told.parts[s]!)])) };
  if (job.handles) {
    folders = [...(replaced.length ? [] : others), ...job.handles];
    void keep(FOLDERS, folders);
  }
  const readAt = Date.now();
  show(folders.length ? "folder" : from, joinSnapshots(Object.values(parts)), readAt);
  if (replaced.length && !job.handles) found({ said: `These replace the ${replaced.map(sourceLabel).join(" and ")} logs that were counted before.`, next: "To count both together, open their folders instead.", quiet: true });
  void keep(COUNTS, { parts: wires, from, readAt } satisfies Counts);
}

async function readHandles(handles: FileSystemHandle[], stopped: () => boolean): Promise<void> {
  for (const h of handles) if (!(await mayRead(h as FileSystemDirectoryHandle))) return void found({ said: `The browser was not allowed to read ${h.name}.`, next: "Open it again and allow it, or hand it over another way.", show: "other" });
  if (stopped()) return;
  // One folder opened twice is read once.
  const others: FileSystemHandle[] = [];
  for (const f of folders) if (!(await Promise.all(handles.map((h) => h.isSameEntry(f)))).includes(true)) others.push(f);
  const before: FileSystemHandle[] = [];
  for (const f of others) if (await mayRead(f as FileSystemDirectoryHandle)) before.push(f);
  await count({ handles, before }, "folder", stopped, others);
}

export async function chooseFolder(): Promise<void> {
  if (current().busy) return;
  let chosen: FileSystemDirectoryHandle;
  try {
    // No `startIn`: there is no name for the home folder, and any other makes it throw.
    // With an id, the browser opens where someone was the last time.
    chosen = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: "read", id: "agentmon-data" });
  } catch (e) {
    const refused = (e as DOMException)?.name === "NotAllowedError" || (e as DOMException)?.name === "SecurityError";
    return found(refused ? { said: "The browser would not open its folder window.", next: "Use one of the other ways below.", show: "other" } : CLOSED);
  }
  await work(chosen.name, (stopped) => readHandles([chosen], stopped));
}

const collected = async ({ files, seen }: Collected, stopped: () => boolean) => {
  if (!files.length) return void found(explain({ seen, logs: 0, sources: [], unread: [] }, where));
  const blobs: { relPath: string; blob: Blob }[] = [];
  for (const f of files) {
    if (stopped()) return;
    blobs.push({ relPath: f.relPath, blob: await f.open().catch(() => new Blob()) });
    if (blobs.length % 50 === 0) tell({ found: blobs.length });
  }
  await count({ files: blobs, seen }, "files", stopped);
};

/** Files from a file field. An empty list means an empty folder. */
export function readFiles(files: File[] | FileList): Promise<void> {
  const list = collectUpload(files);
  return work(namesOf(list.seen.names) || "that folder", async (stopped) => {
    if (!files.length) return void found({ said: "That folder is empty.", next: `The logs are in ${where(".claude")} and ${where(".codex")}.` });
    await collected(list, stopped);
  });
}

/** What was dropped, as `handedOver` took it while the drop was still going on. */
export function readDropped({ entries, files, handles }: ReturnType<typeof handedOver>): Promise<void> {
  const names = entries.length ? entries.map((e) => e.name) : files.map((f) => f.name);
  return work(namesOf(names) || "that", async (stopped) => {
    const known = await handles;
    if (stopped()) return;
    if (known) return readHandles(known, stopped);
    await collected(entries.length ? await collectEntries(entries, (n) => stopped() || tell({ found: n })) : collectUpload(files), stopped);
  });
}

export const openDemo = () =>
  work("the demo", async (stopped) => {
    const res = await fetch("/app/demo.json").catch(() => null);
    if (!res?.ok) return void found({ said: "The demo could not be loaded.", next: "Try again in a moment.", quiet: true });
    const wire = (await res.json()) as Wire;
    if (!stopped()) show("demo", fromWire(wire));
  });

/** Files are handed over once, so only a folder can be read again. */
export const canReadAgain = () => current().from === "folder" && folders.length > 0;
export const readAgain = () => work("your folders", (stopped) => readHandles(folders, stopped));

export async function forget(): Promise<void> {
  folders = [];
  parts = {};
  wires = {};
  await forgetAll();
  set({ state: "connect", snap: null, error: null, finding: null });
}

/** Whatever this browser had last time, or the page that asks for a folder. */
export async function start(demo: boolean): Promise<void> {
  if (demo) {
    await openDemo();
    return current().snap ? undefined : set({ state: "connect" });
  }
  // One folder used to be kept on its own.
  const known = await kept<FileSystemHandle[] | FileSystemHandle>(FOLDERS);
  folders = known ? [known].flat() : [];
  const last = await kept<Counts | OldCounts>(COUNTS);
  wires = last ? wiresOf(last) : {};
  parts = Object.fromEntries(Object.entries(wires).map(([s, wire]) => [s, fromWire(wire)]));
  if (last && sources().length) show(last.from, joinSnapshots(Object.values(parts)), last.readAt);
  else set({ state: "connect", snap: null });
}

function wiresOf(last: Counts | OldCounts): Parts<Wire> {
  if ("parts" in last) return Object.fromEntries(Object.entries(last.parts).filter(([, wire]) => wire?.wire === 1));
  if (last.wire?.wire !== 1) return {};
  const snap = fromWire(last.wire);
  return Object.fromEntries((["claude", "codex"] as const).filter((s) => snap.messages.some((m) => m.source === s)).map((s) => [s, toWire(onlySource(snap, s))]));
}
