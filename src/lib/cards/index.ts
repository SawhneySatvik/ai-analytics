// Nine cards from one Token Year.

import { called } from "../tokenYear/period";
import { countedOnly } from "../tokenYear/counted";
import type { TokenYear } from "../tokenYear/types";
import { roastLines } from "../tokenYear/words";
import type { LookId } from "../themes";
import type { Size } from "./frame";
import { cityAlt, cityCard, creatureAlt, creatureCard, discAlt, discCard } from "./pictures";
import { poster, posterAlt } from "./poster";
import { cityPost, creaturePost, discPost, posterPost, receiptPost, roastPost, twistPost, typePost, versusPost } from "./posts";
import { receipt, receiptAlt } from "./receipt";
import { roast, roastAlt, type Roast } from "./roast";
import { toShared, type SharedYear } from "./shared";
import { twist, twistAlt } from "./twist";
import { typeAlt, typeCard } from "./typeCard";
import { versusAlt, versusCard } from "./versus";

export const TEMPLATES = [
  { id: "poster", name: "Poster", about: "Your total, bent into shape by your days" },
  { id: "type", name: "Type", about: "One of eight agent types, from three measurements" },
  { id: "receipt", name: "Receipt", about: "What it came to, itemized at API list prices" },
  { id: "twist", name: "Plot twist", about: "The most unusual true thing about you" },
  { id: "roast", name: "Roast", about: "A few lines from the agent who was there" },
  { id: "city", name: "City", about: "Every day a building, and a monster over the busiest" },
  { id: "creature", name: "Creature", about: "One animal, grown from your figures" },
  { id: "disc", name: "Record", about: "The year once around, a groove for every day" },
  { id: "versus", name: "Versus", about: "You and a friend, seven rounds, one verdict" },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]["id"];
/** The cards drawn in one look. A link sent from one of them opens in it. */
export const CARD_LOOKS = { city: "city", creature: "hatch", disc: "tune" } as const satisfies Partial<Record<TemplateId, LookId>>;
export const isTemplate = (id: string): id is TemplateId => TEMPLATES.some((t) => t.id === id);

/** Words written by someone's own agent, already checked and filled in. */
export interface CardWords {
  /** Under the type's name. */
  type?: string;
  /** Under the plot twist. */
  twist?: string;
  roast?: Roast;
}

export interface CardOptions {
  size: Size;
  handle?: string | null;
  words?: CardWords;
  /** The other person, for Versus. */
  rival?: SharedYear;
  /** Where the match can be seen, for the post that goes with Versus. */
  link?: string | null;
  /** Printed on the card. Left out, it is the command that makes this card. */
  command?: string;
}

export interface Card {
  svg: string;
  alt: string;
  /** Ready to paste, under 280 characters. */
  post: string;
}

export const commandFor = (period: string) => `npx agentmon ${called(period).command}`;

/**
 * Null when there is nothing to draw: an empty period, a Receipt when no model has a
 * price ("$0.00" would be false), a Type or a twist when no log is left to tell one
 * from, or Versus with nobody to face.
 */
export function renderCard(id: TemplateId, y: TokenYear, o: CardOptions): Card | null {
  const s = toShared(y, o.handle ?? null);
  if (!s) return null;
  const { size, words } = o;
  const command = o.command ?? commandFor(s.period);
  switch (id) {
    case "poster":
      return { svg: poster(s, size, command), alt: posterAlt(s), post: posterPost(s, command) };
    case "type":
      return s.type && { svg: typeCard(y, s, size, command, words?.type), alt: typeAlt(y, s), post: typePost(y, s, command) };
    case "receipt":
      return y.totals.listPrice < 0.005 ? null : priced(countedOnly(y), o.handle ?? null, size, command, y.totals.reported > 0);
    case "twist":
      return y.twists.length ? { svg: twist(y, s, size, command, words?.twist), alt: twistAlt(y.twists[0], s), post: twistPost(y, command, words?.twist) } : null;
    case "roast": {
      const r = words?.roast ?? { lines: roastLines(y), by: null };
      return { svg: roast(y, s, size, command, r), alt: roastAlt(r, s), post: roastPost(r, s.period, command) };
    }
    case "city":
      return { svg: cityCard(s, size, command), alt: cityAlt(s), post: cityPost(s, command) };
    case "creature":
      return { svg: creatureCard(s, size, command), alt: creatureAlt(s), post: creaturePost(s, command) };
    case "disc":
      return { svg: discCard(s, size, command), alt: discAlt(s), post: discPost(s, command) };
    case "versus":
      return o.rival ? { svg: versusCard(s, o.rival, size, command), alt: versusAlt(s, o.rival), post: versusPost(s, o.rival, o.link ?? command) } : null;
  }
}

/** Its days, dates and models are those with a price. `partial` when there were more. */
function priced(y: TokenYear, handle: string | null, size: Size, command: string, partial: boolean): Card {
  const s = toShared(y, handle)!;
  return { svg: receipt(y, s, size, command, partial), alt: receiptAlt(y, s, partial), post: receiptPost(y, command, partial) };
}

export { SIZES, SIZE_IDS, type Size } from "./frame";
export { HANDLE, toShared, type SharedYear } from "./shared";
export type { Roast } from "./roast";
