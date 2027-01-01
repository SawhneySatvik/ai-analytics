// Whose year the front page shows. Ana's comes with the page, the two other invented ones
// when they are asked for, and the visitor's own once they have opened a folder.

import { unpack, type PackedYear, type PictureYear } from "../lib/picture/year";

export type Who = "ana" | "mia" | "kai" | "own";

const ana = unpack(JSON.parse(document.getElementById("ana")!.textContent) as PackedYear);
const known = new Map<Who, PictureYear>([["ana", ana]]);
let now: Who = "ana";
/** Whose was shown when a folder was opened, and whether it is still being read. */
let before: Who = "ana";
let reading = false;

export const example = ana;
export const who = () => now;
/** Whether the visitor's own year is here, also while another one is shown. */
export const hasOwn = () => known.has("own");
export const year = () => known.get(now)!;

/** `rising` while a folder is still being read, when the same year comes again a little fuller. */
type Draw = (y: PictureYear, who: Who, rising: boolean) => void;
const draws = new Set<Draw>();
/** Called at once, and again whenever the year is another one. */
export function onYear(draw: Draw): void {
  draws.add(draw);
  draw(year(), now, false);
}

let offer = (): void => {};
/** Called when the visitor's own year comes or goes, also while another one is shown and stays. */
export function onOwn(f: () => void): void {
  offer = f;
  f();
}

/** It was forgotten, or reading it came to nothing. */
export function dropOwn(): void {
  known.delete("own");
  offer();
  reading = false;
  if (now === "own") void showYear(before === "own" ? "ana" : before);
}

/** Reading another folder came to nothing: the visitor's year is what it was, and whoever was shown is shown again. */
export function backTo(own: PictureYear): Promise<void> {
  known.set("own", own);
  reading = false;
  // Somebody else was chosen in the meantime.
  if (now !== "own") return Promise.resolve();
  return before === "own" ? showYear("own", own) : showYear(before);
}

export async function showYear(id: Who, own?: PictureYear, rising = false): Promise<void> {
  if (own) {
    known.set(id, own);
    offer();
  }
  if (!known.has(id)) {
    const all = (await import("../lib/landing/pictures.json")).default as unknown as Record<string, PackedYear>;
    for (const k of ["mia", "kai"] as const) known.set(k, unpack(all[k]));
  }
  if (now === id && !own) return;
  if (id === "own" && (now !== "own" || (rising && !reading))) before = now;
  reading = rising;
  now = id;
  for (const draw of draws) draw(year(), now, rising);
}
