// Three invented people whose years can be played on the front page. Their figures are
// counted by scripts/gen-examples.ts from synthetic logs, by the code that counts real
// ones, and their roasts go through the same check as anyone's.

import { renderCard, TEMPLATES, toShared, type Size, type TemplateId } from "../cards";
import { PALETTES, type Palette } from "../cards/palette";
import { readStory } from "../tokenYear/story";
import type { TokenYear } from "../tokenYear/types";
import years from "./years.json";

export interface Person {
  id: string;
  name: string;
  /** What kind of year it was. */
  about: string;
  /** Who they meet on their Versus card. */
  rival: string;
  /** What their agent wrote. */
  story: unknown;
}

export const PEOPLE: Person[] = [
  {
    id: "ana",
    name: "Ana",
    about: "office hours",
    rival: "leo",
    story: {
      by: "claude",
      type: "I read the diff. Then I read it again.",
      twist: "I like a second opinion on my second opinion.",
      roast: [
        "You check on me every {{repliesPerPrompt}} replies. My longest run alone was {{longestRunReplies}}. I was very brave.",
        "{{streakDays}} days in a row. By the end the deadline had its own chair.",
      ],
    },
  },
  {
    id: "leo",
    name: "Leo",
    about: "a few huge nights",
    rival: "ana",
    story: {
      by: "codex",
      type: "I say one thing and find out in the morning.",
      twist: "Nobody interrupts me at that hour. Nobody stops me, either.",
      roast: [
        "One prompt, {{longestRunReplies}} replies. I assume you went out for milk.",
        "{{busiestTokens}} tokens on {{busiestDay}}. The other agents have asked me not to talk about it.",
      ],
    },
  },
  {
    id: "mia",
    name: "Mia",
    about: "five weeks in",
    rival: "leo",
    story: {
      by: "claude",
      type: "The day job gets the day. This gets the good hours.",
      twist: "My evenings used to be free.",
      roast: [
        "{{nightShare}} of your prompts came after dark. In my notes you are drawn as a bat.",
        "Your busiest day was {{busiestDay}}, the last one I saw. I do not think this is a phase.",
      ],
    },
  },
];

export const yearOf = (id: string) => (years as unknown as Record<string, TokenYear>)[id];
export const handleOf = (id: string) => `example_${id}`;
export const paletteOf = (id: string): Palette => PALETTES[yearOf(id).type!.id];

export function exampleCard(who: Person, id: TemplateId, size: Size) {
  const year = yearOf(who.id);
  const { story, problems } = readStory(who.story, year);
  if (!story) throw new Error(`${who.id}: ${problems.join(" ")}`);
  const card = renderCard(id, year, { size, handle: handleOf(who.id), words: story.words, rival: toShared(yearOf(who.rival), handleOf(who.rival))! })!;
  return { ...card, alt: `An invented example. ${card.alt}` };
}

// ── pictures ─────────────────────────────────────────────────────────────────

/** The page uses the wide card on a desk and the tall one on a phone. */
export const SHOWN = ["wide", "tall"] as const satisfies readonly Size[];

export const pictureName = (who: string, id: TemplateId, size: Size) => `${who}-${id}-${size}.svg`;

/** Every picture the page can ask for, by file name. */
export const PICTURES = new Map(
  PEOPLE.flatMap((p) => TEMPLATES.flatMap((t) => SHOWN.map((size) => [pictureName(p.id, t.id, size), () => exampleCard(p, t.id, size).svg] as const))),
);
