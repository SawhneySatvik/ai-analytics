// From a folder someone handed over to the logs in it, and what else was seen on the way,
// so that a folder with no logs can be told apart from an empty or a wrong one.

import { isDataFolder, isLog, isStats, mayOpen, mayTake } from "./places";

export interface SourceFile {
  /** From the folder that was handed over down, itself first, with "/" between. */
  relPath: string;
  /** Asked for again when it is read: a log still being written cannot be read from an older copy. */
  open: () => Promise<Blob>;
}

export interface Seen {
  /** What was handed over, by name. */
  names: string[];
  /** There was a folder among it. */
  folder: boolean;
  /** Something was in there, whatever it was. */
  anything: boolean;
  /** A .claude or .codex folder, and whether it had anything in it. */
  data: { name: string; empty: boolean } | null;
  opencode: boolean;
  /** Folders the browser would not list, by their paths. */
  refused: string[];
  /** Files it did list, of any kind. */
  files: number;
}
export interface Collected {
  files: SourceFile[];
  seen: Seen;
}
const nothing = (): Seen => ({ names: [], folder: false, anything: false, data: null, opencode: false, refused: [], files: 0 });
const OPENCODE = /^opencode(\.db.*)?$/;

/** The two ways a browser hands over a folder, as one. */
interface Node {
  name: string;
  /** Folders have this one, files the other. */
  list?: () => AsyncIterable<Node>;
  open?: () => Promise<Blob>;
}

export const handleNode = (h: FileSystemHandle): Node =>
  h.kind === "file"
    ? { name: h.name, open: () => (h as FileSystemFileHandle).getFile() }
    : {
        name: h.name,
        async *list() {
          for await (const child of (h as FileSystemDirectoryHandle).values()) yield handleNode(child);
        },
      };

const entryNode = (e: FileSystemEntry): Node =>
  e.isFile
    ? { name: e.name, open: () => new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)) }
    : {
        name: e.name,
        async *list() {
          const reader = (e as FileSystemDirectoryEntry).createReader();
          // It gives a hundred or so at a time, and nothing when it is done.
          for (;;) {
            const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
            if (!some.length) return;
            for (const child of some) yield entryNode(child);
          }
        },
      };

async function walk(node: Node, path: string[], holds: boolean, out: Collected, onFile: (count: number) => void): Promise<void> {
  const { files, seen } = out;
  const inside: Node[] = [];
  try {
    for await (const child of node.list!()) inside.push(child);
  } catch {
    seen.refused.push(path.join("/"));
    return;
  }
  if (inside.length) seen.anything = true;
  if (isDataFolder(node.name) && path.length <= 2) seen.data = { name: node.name, empty: !inside.length && (seen.data?.empty ?? true) };
  if (path.length === 1) {
    holds = inside.some((c) => c.list && isDataFolder(c.name));
    if (inside.some((c) => OPENCODE.test(c.name))) seen.opencode = true;
  }
  for (const child of inside) {
    const at = [...path, child.name];
    if (child.list) {
      if (mayOpen(at, holds)) await walk(child, at, holds, out, onFile);
      continue;
    }
    seen.files++;
    if (!mayTake(at, holds)) continue;
    files.push({ relPath: at.join("/"), open: child.open! });
    onFile(files.length);
  }
}

async function collect(nodes: Node[], onFile: (count: number) => void = () => {}): Promise<Collected> {
  const out: Collected = { files: [], seen: nothing() };
  for (const node of nodes) {
    out.seen.names.push(node.name);
    if (OPENCODE.test(node.name)) out.seen.opencode = true;
    if (node.list) {
      out.seen.folder = true;
      await walk(node, [node.name], false, out, onFile);
    } else {
      out.seen.anything = true;
      out.seen.files++;
      if (isLog(node.name) || isStats(node.name)) out.files.push({ relPath: node.name, open: node.open! });
    }
  }
  return out;
}

export const collectHandles = (handles: FileSystemHandle[], onFile?: (count: number) => void) => collect(handles.map(handleNode), onFile);
export const collectEntries = (entries: FileSystemEntry[], onFile?: (count: number) => void) => collect(entries.map(entryNode), onFile);

/** An upload lists every file under the folder at once, so here the rule is applied to their paths. */
export function collectUpload(list: File[] | FileList): Collected {
  const all = Array.from(list as ArrayLike<File>, (file) => ({ file, path: (file.webkitRelativePath || file.name).replace(/\\/g, "/").split("/") }));
  const seen = nothing();
  seen.names = [...new Set(all.map(({ path }) => path[0]))];
  seen.folder = all.some(({ path }) => path.length > 1);
  seen.anything = all.length > 0;
  seen.files = all.length;
  seen.opencode = all.some(({ path }) => path.slice(0, 2).some((name) => OPENCODE.test(name)));
  const data = all.flatMap(({ path }) => path.slice(0, 2).filter((name, i) => i < path.length - 1 && isDataFolder(name)))[0];
  if (data) seen.data = { name: data, empty: false };
  const holds = all.some(({ path }) => path.length > 2 && isDataFolder(path[1]));
  return { files: all.filter(({ path }) => mayTake(path, holds)).map(({ file, path }) => ({ relPath: path.join("/"), open: async () => file })), seen };
}

/** What a drop holds. A handle can be read again later, but Chrome answers nothing for a folder it guards, such as the home folder, so only the data folders are asked for one. */
export function handedOver(dt: DataTransfer): { entries: FileSystemEntry[]; files: File[]; handles: Promise<FileSystemHandle[] | null> } {
  // All of this has to be asked before the drop is over.
  const items = [...dt.items].filter((i) => i.kind === "file") as (DataTransferItem & { getAsFileSystemHandle?(): Promise<FileSystemHandle | null> })[];
  const entries = items.map((i) => i.webkitGetAsEntry?.()).filter((e) => e != null);
  const plain = entries.length > 0 && entries.every((e) => e.isDirectory && isDataFolder(e.name)) && items.every((i) => i.getAsFileSystemHandle);
  const asked = plain ? Promise.all(items.map((i) => i.getAsFileSystemHandle!())) : Promise.resolve(null);
  const late = new Promise<null>((ok) => setTimeout(() => ok(null), 2000));
  const handles = Promise.race([asked, late]).then((all) => (all?.every((h) => h != null) ? all : null), () => null);
  return { entries, files: [...dt.files], handles };
}
