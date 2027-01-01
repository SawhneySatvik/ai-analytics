// A brief as the page shows it: every character as it is, with what each line is.

import type { Agent } from "../lib/handoff/session";
import { dayOf, readReference } from "../lib/handoff/source";
import type { Source } from "../lib/types";

export interface BriefLine {
  /** quote: from the log or from git. head: a heading. gap: something left out. own: worked out. */
  kind: "quote" | "head" | "gap" | "own";
  /** Text. At every second place stands a secret that was taken out of a quote, or a source in a line of ours. */
  parts: string[];
}

const MARK = /(\[removed: [^\]\n]{1,40}\])/;
const SOURCE = /(\[(?:claude|codex|opencode|grok) [\w-]{6,80}(?:, [^\]\n]{5,24})?\])/;

export const briefLines = (text: string): BriefLine[] =>
  text.replace(/\n$/, "").split("\n").map((line) => ({
    kind: line.startsWith(">") ? "quote" : line.startsWith("## ") || line.startsWith("Handoff from ") ? "head" : /^\(.*\)$/.test(line) ? "gap" : "own",
    parts: line.split(line.startsWith(">") ? MARK : SOURCE),
  }));

/** A source as an address can hold it. The page and the brief are of the same computer, and so of the same clock. */
export function placeIn(source: string, now = Date.now()): string | null {
  const r = readReference(source);
  if (!r) return null;
  if (!r.hour || !r.day) return r.id;
  if (r.day.length > 5) return `${r.id}@${r.day}T${r.hour}`;
  // Without a year it is the last day of that name.
  const [today, year] = [dayOf(now), Number(dayOf(now).slice(0, 4))];
  return `${r.id}@${`${year}-${r.day}` <= today ? year : year - 1}-${r.day}T${r.hour}`;
}

/** The project of the session that a place is in, whatever page it was opened on. Undefined when the session is not counted or two begin alike in different projects. */
export function projectAt(place: string, projects: ReadonlyMap<string, string>): string | undefined {
  const short = place.split("@")[0];
  const all = new Set([...projects].filter(([id]) => id.startsWith(short) || id.startsWith(`ses_${short}`)).map(([, project]) => project));
  return all.size === 1 ? [...all][0] : undefined;
}

export interface Piece {
  /** hit: a word that was asked for. bar: a secret that was taken out. */
  kind: "plain" | "hit" | "bar";
  text: string;
}

/** A quote in pieces that add up to it, by where the words of the question are. */
export function pieces(text: string, marks: [number, number][] = []): Piece[] {
  const out: Piece[] = [];
  const plain = (s: string) => s.split(MARK).forEach((t, i) => t && out.push({ kind: i % 2 ? "bar" : "plain", text: t }));
  let at = 0;
  for (const [from, to] of marks) {
    if (from < at || to <= from || to > text.length) continue;
    plain(text.slice(at, from));
    out.push({ kind: "hit", text: text.slice(from, to) });
    at = to;
  }
  plain(text.slice(at));
  return out;
}

/** Agents that can be started with a message. The same as `agentmon handoff --to`. */
export const TAKERS = [
  { id: "codex", label: "Codex" },
  { id: "claude", label: "Claude Code" },
  { id: "opencode", label: "OpenCode" },
  { id: "antigravity", label: "Antigravity" },
] as const satisfies readonly { id: Agent | "antigravity"; label: string }[];
export type Taker = (typeof TAKERS)[number]["id"];

/** The companies that a session's text can reach, besides the one that has it. */
export const reaches = (from: Agent | Source) => (from === "claude" ? "OpenAI or Google" : from === "codex" ? "Anthropic or Google" : "Anthropic, OpenAI or Google");

/** A word of a command, as the shell takes it: PowerShell on Windows. */
export const quoted = (word: string, windows: boolean) => (/^[\w./~:\\-]+$/.test(word) && (windows || !word.includes("\\")) ? word : `'${word.replaceAll("'", windows ? "''" : "'\\''")}'`);
export const inFolder = (folder: string, command: string, windows: boolean) => `cd ${quoted(folder, windows)}${windows ? "; " : " && "}${command}`;
