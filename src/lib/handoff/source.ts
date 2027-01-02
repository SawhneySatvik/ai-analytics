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
  const lately = now - at < 300 * 86_400_000; // "14 Oct" can only be the last one
  return `${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(lately ? {} : { year: "numeric" }) })} ${hourOf(at)}`;
}

/** The day alone: 14 Oct. */
export const dateOf = (at: number, now: number) => timeOf(at, now).replace(/ \d\d:\d\d$/, "");

/** What stands in front of a quote. Without a time it is the whole session, for what has none, such as a to-do list. */
export const sourceOf = (agent: Agent, short: string, at: number | null, now: number) => `[${agent} ${short}${at == null ? "" : `, ${timeOf(at, now)}`}]`;

/** What to give to `--open`. The day is only there when the session spoke at that minute on more than one. */
export const placeOf = (short: string, at: number, others: Iterable<number> = []): string =>
  !isTime(at) ? short : `${short}@${[...others].some((t) => hourOf(t) === hourOf(at) && dayOf(t) !== dayOf(at)) ? `${dayOf(at)}T` : ""}${hourOf(at)}`;

export interface Reference {
  /** the agent it names, as a printed source does */
  agent: Agent | null;
  id: string;
  /** 2026-10-14, or 10-14 when it does not say the year */
  day: string | null;
  hour: string | null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads `7f3a21@16:20`, `7f3a21@2026-10-14T16:20`, or a source as it is printed, brackets and all. */
export function readReference(text: string): Reference | null {
  const t = text.trim();
  const printed = /^\[?(?:(claude|codex|opencode|grok) )?([\w-]{6,})(?:, (?:(\d{1,2}) ([a-z]{3})[a-z]? (?:(\d{4}) )?(\d{1,2}:\d{2})|no time in the log))?\]?$/i.exec(t);
  if (printed) {
    const [, agent, id, date, name, year, hour] = printed;
    const month = MONTHS.indexOf((name ?? "").toLowerCase()) + 1;
    return hour && !month ? null : { agent: (agent?.toLowerCase() as Agent) ?? null, id, day: hour ? `${year ? `${year}-` : ""}${two(month)}-${two(Number(date))}` : null, hour: hour?.padStart(5, "0") ?? null };
  }
  const m = /^([\w-]{6,})(?:@(?:(\d{4}-\d{2}-\d{2})[T ])?(\d{1,2}:\d{2}))?$/.exec(t);
  return m ? { agent: null, id: m[1], day: m[2] ?? null, hour: m[3]?.padStart(5, "0") ?? null } : null;
}
