// What the numbers on a page are and where they came from, for whoever draws them. Apart
// from data.ts so that the front page can read a folder without React.

import type { Finding } from "../lib/browser/finding";
import type { Snapshot } from "../lib/types";

/** A folder being read in this browser. */
export interface Reading {
  name: string;
  /** Logs come across while still looking through it. */
  found: number;
  /** Bytes read of those there are, and logs. `total` is 0 until they are all found. */
  bytes: number;
  total: number;
  files: number;
  of: number;
  /** The days counted so far, for the page to draw. */
  days: Map<string, [tokens: number, late: number]>;
}

export interface Data {
  /** opening: before the first numbers. connect: the hosted site has nothing to count yet. */
  state: "opening" | "connect" | "ready";
  snap: Snapshot | null;
  from: "computer" | "folder" | "files" | "demo";
  /** When the logs were last read. */
  readAt: number;
  busy: boolean;
  progress: { done: number; total: number } | null;
  /** The two below are the hosted site's: how far a folder has got, and what the last try came to when not to numbers. */
  reading: Reading | null;
  finding: Finding | null;
  error: string | null;
  /** The ledger is on, so deleted logs still count. */
  remembers: boolean;
}

const EMPTY: Data = { state: "opening", snap: null, from: "computer", readAt: 0, busy: false, progress: null, reading: null, finding: null, error: null, remembers: false };
let data = EMPTY;
const listeners = new Set<() => void>();

export const current = () => data;
export function set(change: Partial<Data>): void {
  data = { ...data, ...change };
  for (const tell of listeners) tell();
}
export const subscribe = (tell: () => void) => (listeners.add(tell), () => void listeners.delete(tell));
