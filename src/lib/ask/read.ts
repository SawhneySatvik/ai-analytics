// Reads what was said in the sessions of a project, newest first, for as long as there is
// time. Whoever asks for it has made sure that the person allows it.

import { existsSync } from "node:fs";

import { knownSecrets } from "../handoff";
import { plain } from "../handoff/brief";
import { allLogs, askedBy, type Caller, type SessionFile } from "../handoff/find";
import { projectOf } from "../handoff/project";
import { cleanAnswer, removeSecrets } from "../handoff/secrets";
import type { Agent, SessionLog } from "../handoff/session";
import { talkOf, type Utterance } from "./talk";

const STOP_AFTER = 10_000;
/** Read at the same time. Reading is fast and looking is not, so more would only make the newest wait. */
const AT_ONCE = 1 << 27;
/** One very large log must not keep the others waiting. */
const AT_MOST = AT_ONCE / 2;

export interface Searched {
  /** sessions that a person typed in */
  sessions: number;
  byAgent: Partial<Record<Agent, number>>;
  /** first and last thing that was said in them; 0 when the logs give no time */
  from: number;
  to: number;
  /** sessions that there was no time for, and when they were last used */
  unreached: { sessions: number; from: number; to: number } | null;
  /** sessions left out because they are the one that asks, or could be */
  asking: number;
  /** logs that could not be read, lines in the others that could not, agents whose logs could not be listed, and logs that do not say which project they are from */
  unread: { sessions: number; lines: number; agents: Agent[]; lost: number };
}

export interface Reading {
  /** only sessions of this agent */
  from?: Agent;
  /** only what was said since */
  since?: number;
  caller?: Caller | null;
  /** for the tests */
  stopAfter?: number;
  now?: number;
}

export interface Read {
  log: SessionFile;
  session: SessionLog;
  /** without secrets */
  talk: Utterance[];
}

/**
 * Takes out secrets, and whatever could draw outside its line. A secret counts wherever
 * it was typed, so the .env files of every folder that a session ran in are asked.
 */
export function cleanerFor(dir: string, logs: SessionFile[]): (text: string) => string {
  const secrets = knownSecrets([projectOf(dir), dir, ...new Set(logs.map((l) => l.cwd))].filter((d) => d && existsSync(d)).slice(0, 200));
  return (text) => removeSecrets(plain(text), secrets).text;
}

export function cleaned(u: Utterance, clean: (text: string) => string): Utterance {
  if (u.question == null) return { ...u, text: clean(u.text) };
  const { question, answer } = cleanAnswer(u.question, u.text, clean);
  return { ...u, question, text: answer };
}

export interface Sessions {
  /** ids of all of them, to tell them apart in a source */
  ids: string[];
  /** Hands over each session once it is read, in no certain order. `look` says whether it counts as searched. */
  each: (look: (r: Read) => boolean) => Promise<Searched>;
}

/** The time there is starts here. */
export async function sessionsIn(dir: string, w: Reading): Promise<Sessions> {
  const ends = Date.now() + (w.stopAfter ?? STOP_AFTER);
  // Every agent's, also when one is asked for: an id is short for all of them, and so is the list of secrets.
  const [{ logs, unread, lost }, isAsking] = await Promise.all([allLogs(dir), askedBy(dir, w.caller)]);
  const isWanted = (agent: Agent) => !w.from || agent === w.from;
  const inTime = logs.filter((l) => isWanted(l.agent) && l.active >= (w.since ?? 0));
  const todo = inTime.filter((l) => !isAsking(l));
  const clean = cleanerFor(dir, logs);

  const each = async (look: (r: Read) => boolean) => {
    const left = ends - Date.now();
    const stop = left > 0 ? AbortSignal.timeout(left) : AbortSignal.abort();
    const searched: Searched = { sessions: 0, byAgent: {}, from: Infinity, to: 0, unreached: null, asking: inTime.length - todo.length, unread: { sessions: 0, lines: 0, agents: unread.filter(isWanted), lost: lost.filter(isWanted).length } };
    const missed: SessionFile[] = [];
    const read = async (log: SessionFile) => {
      const session = await log.read("talk", stop);
      const said = talkOf(session).filter((u) => u.at >= (w.since ?? 0));
      searched.unread.lines += session.unread;
      if (session.helper || !session.asks.length || !said.length) return;
      // All of it, before anybody knows what is looked for: if only what fits were cleaned,
      // the time a search takes would tell that a secret is there.
      const talk = said.map((u) => cleaned(u, clean));
      if (!look({ log, session, talk })) return;
      searched.sessions++;
      searched.byAgent[log.agent] = (searched.byAgent[log.agent] ?? 0) + 1;
      for (const { at } of talk) if (at) [searched.from, searched.to] = [Math.min(searched.from, at), Math.max(searched.to, at)];
    };
    // Newest first, a few at a time and never much at once, so that what is left out is the oldest.
    const open = new Set<Promise<void>>();
    let bytes = 0;
    for (const log of todo) {
      while (open.size && (open.size >= 8 || bytes + Math.min(log.bytes, AT_MOST) > AT_ONCE)) await Promise.race(open);
      if (stop.aborted) {
        missed.push(log);
        continue;
      }
      bytes += Math.min(log.bytes, AT_MOST);
      const job: Promise<void> = read(log)
        .catch(() => void (stop.aborted ? missed.push(log) : searched.unread.sessions++))
        .finally(() => {
          open.delete(job);
          bytes -= Math.min(log.bytes, AT_MOST);
        });
      open.add(job);
    }
    await Promise.all(open);
    if (missed.length) {
      const used = missed.map((l) => l.active);
      searched.unreached = { sessions: missed.length, from: Math.min(...used), to: Math.max(...used) };
    }
    if (!Number.isFinite(searched.from)) searched.from = 0;
    // In one order, whichever log was done first.
    searched.byAgent = Object.fromEntries(Object.entries(searched.byAgent).sort(([a, n], [b, m]) => m - n || a.localeCompare(b)));
    return searched;
  };
  return { ids: logs.map((l) => l.id), each };
}
