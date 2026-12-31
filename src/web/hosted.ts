// The hosted site's numbers: logs read by this browser from a folder someone
// chose, files they handed over, or the invented demo. Nothing here sends them
// anywhere. The counts are kept in the browser so that a reload shows them again.

import { forgetAll, keep, kept, mayRead } from "../lib/browser/idb";
import { ingestFromFiles, ingestFromHandles, ingestFromSourceFiles, pickDirectory, type IngestProgress, type SourceFile } from "../lib/browser/ingest";
import type { Snapshot } from "../lib/types";
import { fromWire, toWire, type Wire } from "../lib/wire";
import { current, set, type Data } from "./data";

const FOLDERS = "data-dir";
const COUNTS = "counts";
interface Counts {
  wire: Wire;
  from: "folder" | "files";
  readAt: number;
}

const NOTHING = "There were no Claude Code or Codex logs in there. Choose the .claude or .codex folder itself, or the home folder they are in.";
let folders: FileSystemDirectoryHandle[] = [];

const show = (snap: Snapshot, from: Data["from"], readAt = Date.now()) => set({ state: "ready", snap, from, readAt, error: null });

/** Do something that ends in numbers, and say so if it does not. */
async function work(from: "folder" | "files" | "demo", read: () => Promise<Snapshot | null>): Promise<void> {
  if (current().busy) return;
  set({ busy: true, error: null, progress: null });
  try {
    const snap = await read();
    if (!snap) return;
    if (!snap.messages.length) throw new Error(NOTHING);
    show(snap, from);
    if (from !== "demo") void keep(COUNTS, { wire: toWire(snap), from, readAt: Date.now() } satisfies Counts);
  } catch (e) {
    // Closing the picker is not a failure.
    if ((e as DOMException)?.name !== "AbortError") set({ error: e instanceof Error ? e.message : "That could not be read." });
  } finally {
    set({ busy: false, progress: null });
  }
}
const onProgress = (p: IngestProgress) => set({ progress: p.total ? { done: p.done, total: p.total } : null });

async function readFolders(from: FileSystemDirectoryHandle[]): Promise<Snapshot> {
  for (const f of from) if (!(await mayRead(f))) throw new Error("The browser was not allowed to read that folder.");
  const snap = await ingestFromHandles(from, onProgress);
  if (snap.messages.length) {
    folders = from;
    void keep(FOLDERS, folders);
  }
  return snap;
}

export const chooseFolder = (add = false) =>
  work("folder", async () => {
    const chosen = await pickDirectory();
    const known = add ? folders : [];
    for (const f of known) if (await f.isSameEntry(chosen)) return null;
    return readFolders([...known, chosen]);
  });
export const readFiles = (files: File[] | FileList) => work("files", () => ingestFromFiles(files, onProgress));
export const readDropped = (files: SourceFile[]) => work("files", () => ingestFromSourceFiles(files, onProgress));
export const openDemo = () =>
  work("demo", async () => {
    const res = await fetch("/app/demo.json");
    if (!res.ok) throw new Error("The demo could not be loaded. Try again in a moment.");
    return fromWire((await res.json()) as Wire);
  });

/** Files are handed over once, so only a folder can be read again. */
export const canReadAgain = () => current().from === "folder" && folders.length > 0;
export const canAddFolder = () => current().from === "folder" && "showDirectoryPicker" in window;
export const readAgain = () => work("folder", () => readFolders(folders));

export async function forget(): Promise<void> {
  folders = [];
  await forgetAll();
  set({ state: "connect", snap: null, error: null });
}

/** Whatever this browser had last time, or the page that asks for a folder. */
export async function start(demo: boolean): Promise<void> {
  if (demo) {
    await openDemo();
    return current().snap ? undefined : set({ state: "connect" });
  }
  // One folder used to be kept on its own.
  const known = await kept<FileSystemDirectoryHandle[] | FileSystemDirectoryHandle>(FOLDERS);
  folders = known ? [known].flat() : [];
  const last = await kept<Counts>(COUNTS);
  if (last?.wire?.wire === 1) show(fromWire(last.wire), last.from, last.readAt);
  else set({ state: "connect" });
}
