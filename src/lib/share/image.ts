// The picture a link unfurls as: the sender's Poster, or who won the match. It is
// seen a few hundred pixels wide, next to a link, so it asks for a visit instead of
// printing a command.

import { forLink } from "../cards/frame";
import { poster } from "../cards/poster";
import { versusCard } from "../cards/versus";
import { readCodes } from "./link";

/** 1200 × 630, or null when the link is not one of ours. */
export function linkImage(codes: readonly string[]): string | null {
  const shared = readCodes(codes);
  if (!shared) return null;
  const { mine, theirs } = shared;
  return forLink(theirs ? versusCard(mine, theirs, "wide", "Seven rounds. See who took which.", true) : poster(mine, "wide", "Put yours next to it"));
}
