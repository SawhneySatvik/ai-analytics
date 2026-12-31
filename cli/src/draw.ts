// What `agentmon year` and `agentmon mcp` do the same way: read a period and a
// handle, and put the cards and their page in a folder.

import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { HANDLE } from "@core/cards";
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

export async function drawCards(year: TokenYear, dir: string | undefined, o: MakeOptions, summary: string | null): Promise<{ folder: string; cards: MadeCard[]; page: string }> {
  const wanted = dir ? resolve(dir) : defaultFolder(year.period.id);
  const make = async (folder: string) => {
    const cards = await makeCards(year, folder, o);
    return { folder, cards, page: await writeGallery(year, cards, folder, summary) };
  };
  try {
    return await make(wanted);
  } catch (e) {
    // An agent's sandbox may not let us write in the home folder.
    if (dir) throw new UsageError(`Could not write to ${wanted}: ${(e as Error).message}`);
    return make(join(tmpdir(), `token-year-${year.period.id}`));
  }
}
