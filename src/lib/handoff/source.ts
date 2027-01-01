// Where a quote is from, in a form short enough to stand next to it: [codex 7f3a21, 14 Oct 16:20].
// `agentmon ask --open 7f3a21@16:20` shows that place. Times are this computer's.

import type { Agent } from "./session";

const LEAST = 6;
const two = (n: number) => String(n).padStart(2, "0");
const isTime = (at: number) => Number.isFinite(at) && at > 0;

const bare = (id: string) => id.replace(/^ses_/, "");

/** The start of a session's id that no other one of the project shares. Ids made within hours of each other can begin alike. */
export function shortId(id: string, all: Iterable<string>): string {
  const own = bare(id);
  if (!/^[\w-]+$/.test(own)) return "(no id)"; // it is from a log, and has to fit a command
  let n = LEAST;
  for (const other of all) {
    if (other === id) continue;
    let same = 0;
    while (same < own.length && own[same] === bare(other)[same]) same++;
    n = Math.max(n, same + 1);
  }
  return own.slice(0, n).replace(/-$/, "") || own;
}

export const hourOf = (at: number) => `${two(new Date(at).getHours())}:${two(new Date(at).getMinutes())}`;
export const dayOf = (at: number) => `${new Date(at).getFullYear()}-${two(new Date(at).getMonth() + 1)}-${two(new Date(at).getDate())}`;

export function timeOf(at: number, now: number): string {
  if (!isTime(at)) return "no time in the log";
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return `${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })} ${hourOf(at)}`;
}

/** What stands in front of a quote. */
export const sourceOf = (agent: Agent, short: string, at: number, now: number) => `[${agent} ${short}, ${timeOf(at, now)}]`;

/** What to give to `--open`. The day is only there when the session spoke at that minute on more than one. */
export const placeOf = (short: string, at: number, others: Iterable<number> = []): string =>
  !isTime(at) ? short : `${short}@${[...others].some((t) => hourOf(t) === hourOf(at) && dayOf(t) !== dayOf(at)) ? `${dayOf(at)}T` : ""}${hourOf(at)}`;

export interface Reference {
  id: string;
  day: string | null;
  hour: string | null;
}

/** Reads `7f3a21@16:20`, `7f3a21@2026-10-14T16:20`, or a source as it is printed, brackets and all. */
export function readReference(text: string): Reference | null {
  const t = text.trim();
  const printed = /^\[?(?:[a-z]+ )?([\w-]{6,}), (\d{1,2}) ([A-Z][a-z]{2,3})(?: (\d{4}))? (\d{1,2}:\d{2})\]?$/.exec(t);
  if (printed) return { id: printed[1], day: null, hour: printed[5].padStart(5, "0") };
  const m = /^([\w-]{6,})(?:@(?:(\d{4}-\d{2}-\d{2})[T ])?(\d{1,2}:\d{2}))?$/.exec(t);
  return m ? { id: m[1], day: m[2] ?? null, hour: m[3]?.padStart(5, "0") ?? null } : null;
}
