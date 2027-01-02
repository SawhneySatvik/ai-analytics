// What to say when posting a card. First person, one thought, and the command, in
// under 280 characters. The figures are the ones on the card.

import { fmtCompact } from "../format";
import { called } from "../tokenYear/period";
import type { TokenYear } from "../tokenYear/types";
import { fmtDay, pct, plural, TYPE_WORDS, twistWords } from "../tokenYear/words";
import { dollars, totalLine, withTools } from "./parts";
import type { Roast } from "./roast";
import { busiestIndex, dayAt, type SharedYear } from "./shared";
import { versus } from "./versus";

export const POST_LIMIT = 280;

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthOf = (day: string) => MONTH[Number(day.slice(5, 7)) - 1];

/** Shorten the quoted part, never the rest. */
function fit(quote: string, around: (q: string) => string): string {
  const spare = POST_LIMIT - 1 - around("").length;
  return around(quote.length <= spare ? quote : `${quote.slice(0, spare - 3).replace(/\s+\S*$/, "")}...`);
}

export function posterPost(s: SharedYear, command: string): string {
  const own = s.reported ? `, ${fmtCompact(s.reported)} of it by Claude Code's own count` : "";
  if (s.activeDays === 1) return `${totalLine(s)} ${withTools(s.tools)}, all of it on one day${own}. Everyone starts somewhere.\n\n${command}`;
  const busiest = dayAt(s, busiestIndex(s));
  return `${totalLine(s)} ${withTools(s.tools)}${own}. Every bar is a day. ${s.days.length > 62 ? monthOf(busiest) : fmtDay(busiest)} has some explaining to do.\n\nMake yours: ${command}`;
}

export function typePost(y: TokenYear, s: SharedYear, command: string): string {
  const w = TYPE_WORDS[s.type!];
  const leash = Math.max(1, Math.round(y.type!.axes[0].value));
  return `Apparently I'm ${w.name}: ${plural(leash, "reply", "replies")} for every prompt, ${pct(s.lateShare)} of prompts after 8pm. I'd argue, but it counted.\n\nWhich one are you? ${command}`;
}

export function receiptPost(y: TokenYear, command: string, partial = false): string {
  return `My coding agents ran up ${partial || y.models.some((m) => m.listPrice == null) ? "at least " : ""}${dollars(y.totals.listPrice)} at API list prices. That's the sticker price, not my bill, and I'd like to keep it that way.\n\n${command}`;
}

/** `own` is the line the person's agent wrote for the card. */
export function twistPost(y: TokenYear, command: string, own?: string): string {
  return fit(twistWords(y.twists[0]).headline, (q) => `I had my ${called(y.period.id).span} with coding agents counted. It opened with: "${q}"\n\n${own ?? "Rude. Accurate."} ${command}`);
}

export function roastPost(r: Roast, period: string, command: string): string {
  const { span } = called(period);
  return fit(r.lines[0], (q) => `${r.by ? `I let ${r.by} describe our ${span} together.` : `I asked for a summary of my ${span} with coding agents.`} "${q}"\n\n${r.by ? "We are still speaking." : "That was the summary."} ${command}`);
}

const own = (s: SharedYear) => (s.reported ? `, ${fmtCompact(s.reported)} of it by Claude Code's own count` : "");

export function cityPost(s: SharedYear, command: string): string {
  return `I built a city out of ${totalLine(s)} ${withTools(s.tools)}${own(s)}. Every building is a day. The monster lives on ${fmtDay(dayAt(s, busiestIndex(s)))}.\n\nBuild yours: ${command}`;
}

export function creaturePost(s: SharedYear, command: string): string {
  return `This hatched from my ${called(s.period).span} with coding agents. It has ${s.models === 1 ? "a tooth" : "one tooth"} for each of ${plural(s.models, "model")} and weighs ${fmtCompact(s.tokens)} tokens${own(s)}. I am told it is mine.\n\nHatch yours: ${command}`;
}

export function discPost(s: SharedYear, command: string): string {
  return `My ${called(s.period).span} with coding agents, pressed on one record: ${totalLine(s)}${own(s)}, a groove for every day. Side B is the bug reports.\n\nPress yours: ${command}`;
}

/** `next` is the link to the match, or the command. X counts any link as 23 characters. */
export function versusPost(a: SharedYear, b: SharedYear, next: string): string {
  const v = versus(a, b);
  const [x, y] = [a.handle ? `@${a.handle}` : "Me", b.handle ? `@${b.handle}` : "my friend"];
  return `${x} ${v.a}, ${y} ${v.b}. Seven rounds of whose ${called(a.period).span} with coding agents went better, and only one of them is about volume.\n\nWho's next? ${next}`;
}

