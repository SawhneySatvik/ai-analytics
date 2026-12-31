// What `agentmon year` and `agentmon mcp` do the same way: read a period and a
// handle, and put the cards and their page in a folder.

import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { HANDLE, toShared, type SharedYear } from "@core/cards";
import { readLink, yearLink } from "@core/share/link";
import { defaultPeriod, parsePeriod, type Period } from "@core/tokenYear/period";
import { projectNames, readStory, type Story } from "@core/tokenYear/story";
import type { TokenYear } from "@core/tokenYear/types";
import type { Snapshot } from "@core/types";
import { UsageError } from "./args.js";
import { defaultFolder, makeCards, type MadeCard, type MakeOptions } from "./cards.js";
import { writeGallery } from "./gallery.js";

export function readPeriod(text: string | undefined, name = "--period"): Period {
  if (text === undefined) return defaultPeriod();
  const p = parsePeriod(text.toLowerCase());
  if (!p) throw new UsageError(`${name} cannot be "${text.slice(0, 40)}". Use a year like 2026, a month like 2026-12, or last-90d.`);
  if (!p.days) throw new UsageError(`${p.label} has not started yet.`);
  return p;
}

/** A match is over one stretch of time, so a friend's link is answered with the period it is about. */
export function readPeriodWith(rival: SharedYear | null, text: string | undefined, otherwise?: Period, name?: string): Period {
  const p = text === undefined && !rival && otherwise ? otherwise : readPeriod(text ?? rival?.period, name);
  if (rival && p.id !== rival.period) throw new UsageError(`That link is about ${parsePeriod(rival.period)?.label ?? rival.period}, and a match needs the same period on both sides. Leave out ${name ?? "--period"}.`);
  return p;
}

export function readHandle(text: string | undefined, name = "--handle"): string | null {
  if (text === undefined) return null;
  const handle = text.replace(/^@/, "");
  if (!HANDLE.test(handle)) throw new UsageError(`${name} cannot be "${text.slice(0, 40)}". Use up to 15 letters, digits or underscores.`);
  return handle;
}

/** The year someone else shared, from their link. Read here; nothing is fetched. */
export function readRival(text: string | undefined, name = "--vs"): SharedYear | null {
  if (text === undefined) return null;
  const shared = readLink(text);
  if (!shared) throw new UsageError(`${name}: that is not a complete Token Year link. Part of it may have been cut off, so copy it again from the page it opens.`);
  return shared.mine;
}

/** The link to this year, or to the match. Null when the period is too long for one. */
export function linkFor(year: TokenYear, handle: string | null, rival: SharedYear | null = null): string | null {
  const mine = toShared(year, handle);
  return mine && yearLink(mine, rival);
}

const folderFor = (year: TokenYear, dir: string | undefined) => (dir ? resolve(dir) : defaultFolder(year.period.id));

/** Why nothing could be drawn. */
export const noCards = (year: TokenYear) =>
  year.totals.counted
    ? "There is no receipt for this period, because none of its models has a public price."
    : "That card is made from logs, and none are left for this period. The Poster needs only Claude Code's own count.";

/** A story as it was written, with its placeholders, and as it reads today. */
export interface Told extends Story {
  source: unknown;
}

const KEPT = "story.json";

/** The words kept with the cards last time, so drawing them again does not lose them. */
export async function keptStory(year: TokenYear, dir: string | undefined, snap: Snapshot): Promise<Told | null> {
  try {
    const source: unknown = JSON.parse(await readFile(join(folderFor(year, dir), KEPT), "utf8"));
    const { story } = readStory(source, year, projectNames(snap));
    return story && { ...story, source };
  } catch {
    return null;
  }
}

/** The lines that went on cards, for whoever cannot look at the pictures. */
export function saidOnCards(story: Story | null): string[] {
  const { type, twist, roast } = story?.words ?? {};
  return [...(type ? [`Type: ${type}`] : []), ...(twist ? [`Plot twist: ${twist}`] : []), ...(roast?.lines.map((l) => `Roast: ${l}`) ?? [])];
}

export interface Drawn {
  folder: string;
  cards: MadeCard[];
  page: string;
  link: string | null;
}

export async function drawCards(year: TokenYear, dir: string | undefined, o: Omit<MakeOptions, "words">, told: Told | null): Promise<Drawn> {
  const wanted = folderFor(year, dir);
  const link = linkFor(year, o.handle ?? null, o.rival);
  const make = async (folder: string) => {
    const cards = await makeCards(year, folder, { ...o, link, words: told?.words });
    if (told) await writeFile(join(folder, KEPT), `${JSON.stringify(told.source, null, 2)}\n`);
    return { folder, cards, link, page: await writeGallery(year, cards, folder, { summary: told?.summary ?? null, link, versus: !!o.rival }) };
  };
  try {
    return await make(wanted);
  } catch (e) {
    // An agent's sandbox may not let us write in the home folder.
    if (dir) throw new UsageError(`Could not write to ${wanted}: ${(e as Error).message}`);
    return make(join(tmpdir(), `token-year-${year.period.id}`));
  }
}
