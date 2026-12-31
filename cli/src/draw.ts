// What `agentmon year` and `agentmon mcp` do the same way: read a period and a
// handle, and put the cards and their page in a folder.

import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { HANDLE, toShared, type SharedYear } from "@core/cards";
import { readLink, yearLink } from "@core/share/link";
import { defaultPeriod, parsePeriod, type Period } from "@core/tokenYear/period";
import type { TokenYear } from "@core/tokenYear/types";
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

export interface Drawn {
  folder: string;
  cards: MadeCard[];
  page: string;
  link: string | null;
}

export async function drawCards(year: TokenYear, dir: string | undefined, o: MakeOptions, summary: string | null): Promise<Drawn> {
  const wanted = dir ? resolve(dir) : defaultFolder(year.period.id);
  const link = linkFor(year, o.handle ?? null, o.rival);
  const make = async (folder: string) => {
    const cards = await makeCards(year, folder, { ...o, link });
    return { folder, cards, link, page: await writeGallery(year, cards, folder, { summary, link, versus: !!o.rival }) };
  };
  try {
    return await make(wanted);
  } catch (e) {
    // An agent's sandbox may not let us write in the home folder.
    if (dir) throw new UsageError(`Could not write to ${wanted}: ${(e as Error).message}`);
    return make(join(tmpdir(), `token-year-${year.period.id}`));
  }
}
