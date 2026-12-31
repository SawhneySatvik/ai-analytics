// Links to a year, and to two years side by side. The whole of what is shared is in
// the address: there is nothing to look up, and nothing is fetched to read one.

import { decodeYear, encodeYear } from "../cards/code";
import type { SharedYear } from "../cards/shared";
import { SITE_HOSTS, SITE_URL } from "../site";

export interface Shared {
  /** Whoever made the link. */
  mine: SharedYear;
  /** The year they put theirs next to. */
  theirs: SharedYear | null;
}

/** Null when a year is too long for a link. */
export function yearPath(mine: SharedYear, theirs?: SharedYear | null): string | null {
  const codes = [mine, ...(theirs ? [theirs] : [])].map(encodeYear);
  return codes.includes(null) ? null : codes.join("/");
}
export function yearLink(mine: SharedYear, theirs?: SharedYear | null): string | null {
  const path = yearPath(mine, theirs);
  return path && `${SITE_URL}/y/${path}`;
}

/** From the parts of a path. All of them have to be good. */
export function readCodes(codes: readonly string[]): Shared | null {
  if (codes.length < 1 || codes.length > 2) return null;
  const [mine, theirs] = codes.map(decodeYear);
  if (!mine || (codes.length === 2 && !theirs)) return null;
  // A month cannot lose to a year: a match is over one stretch of time.
  if (theirs && theirs.period !== mine.period) return null;
  return { mine, theirs: theirs ?? null };
}

/** From whatever someone pasted: one of our links, or the code alone. */
export function readLink(text: string): Shared | null {
  const pasted = text.slice(0, 4000).trim().replace(/^[<("'`]+|[>)"'`.,;]+$/g, "");
  if (!/^https?:\/\//i.test(pasted)) return readCodes([pasted]);
  let url: URL;
  try {
    url = new URL(pasted);
  } catch {
    return null;
  }
  if (!SITE_HOSTS.includes(url.host) || !url.pathname.startsWith("/y/")) return null;
  return readCodes(url.pathname.slice(3).replace(/\/$/, "").split("/"));
}
