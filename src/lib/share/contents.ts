// What a link holds, in words, read back from the link itself, so what someone
// agrees to is what they send.

import { dayAt, type SharedYear, busiestIndex } from "../cards/shared";
import { datesLine } from "../cards/parts";
import { ranked, starNote, UNKNOWN } from "../cards/versus";
import { fmtCompact } from "../format";
import { sourceLabel } from "../models";
import { parsePeriod } from "../tokenYear/period";
import { fmtDay, pct, plural, TYPE_WORDS } from "../tokenYear/words";
import { lookOf } from "../themes";
import { linkLook, readLink } from "./link";

export const NOT_IN_LINK = "Not in it: prompts, code, project names, the names of the models, or what it cost.";
export const LINK_PRIVACY = "Making a link sends nothing. Anyone you send it to can read all of this, and opening it passes it through our host, Vercel. We keep no copy.";

export function linkContents(link: string): { label: string; text: string }[] {
  const s = readLink(link)!.mine;
  const look = linkLook(link);
  return [
    { label: "Name", text: s.handle ? `@${s.handle}` : "none" },
    { label: "Period", text: `${parsePeriod(s.period)?.label ?? s.period}, with activity ${datesLine(s)}${s.gaps ? ", some logs missing" : ""}` },
    { label: "Every day", text: `how busy it was, in 31 steps, and whether most of it was after 8pm${s.reported ? " or only reported by Claude Code" : ""}` },
    { label: "Tokens", text: `${fmtCompact(s.tokens)}, and ${fmtCompact(s.busiestTokens)} on the busiest day, ${fmtDay(dayAt(s, busiestIndex(s)))}` },
    ...(s.reported ? [{ label: "Reported", text: `${fmtCompact(s.reported)} of the tokens, by Claude Code for days whose logs are gone${s.undated ? `, ${fmtCompact(s.undated)} of them without a date` : ""}` }] : []),
    { label: "Agent type", text: s.type ? TYPE_WORDS[s.type].name : "not known" },
    { label: "Tools", text: s.tools.map(sourceLabel).join(", ") },
    { label: "And", text: `${pct(s.lateShare)} after 8pm, ${pct(s.cacheHitRate)} read from cache, ${plural(s.models, "model")} tried, ${plural(s.longestRun, "reply", "replies")} to one prompt at most` },
    ...(look ? [{ label: "Look", text: `it opens in ${lookOf(look).name}` }] : []),
  ];
}

/** A label and its text on each line. */
export function columns(rows: { label: string; text: string }[]): string[] {
  const width = Math.max(...rows.map((r) => r.label.length)) + 2;
  return rows.map((r) => `${r.label.padEnd(width)}${r.text}`);
}

/** The result of a match, for a terminal or an agent. */
export function matchText(mine: SharedYear, theirs: SharedYear): { line: string; dates: string; rows: { label: string; text: string }[]; note: string | null } {
  const [first, second, v] = ranked(mine, theirs);
  const width = Math.max(...v.rounds.map((r) => r.a.length));
  return {
    line: v.line,
    dates: `Counted: ${v.names[0]} ${datesLine(first)}, ${v.names[1]} ${datesLine(second)}`,
    rows: v.rounds.map((r) => ({ label: r.label, text: `${r.a.padStart(width)} to ${r.b}${r.winner ? `, ${v.names[r.winner === "a" ? 0 : 1]}` : [r.a, r.b].includes(UNKNOWN) ? ", not played" : ", tied"}` })),
    note: starNote(mine, theirs) || null,
  };
}

/** The link that answers a friend's, and what it says about the person sending it. */
export function linkBack(link: string, toName: string): string[] {
  return [
    "The link to send back, which opens to the match:",
    link,
    "",
    "It holds both years. This is everything in yours:",
    ...columns(linkContents(link)).map((l) => `  ${l}`),
    NOT_IN_LINK,
    LINK_PRIVACY,
    ...(readLink(link)!.mine.handle ? [] : [`There is no name on it, or on the card. ${toName}`]),
  ];
}
