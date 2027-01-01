// Asks the past sessions of one project: which words were said about something, by whom
// and when. The logs are read when a question comes, newest first, and nothing of them
// or of the question is kept. Needs a permission of its own; see handoff/consent.ts.

import { existsSync } from "node:fs";

import { HandoffError, knownSecrets, mustBeAllowed } from "../handoff";
import { plain } from "../handoff/brief";
import { allLogs, findSessions, withoutCaller, type Caller, type SessionFile } from "../handoff/find";
import { projectOf } from "../handoff/project";
import { removeSecrets } from "../handoff/secrets";
import type { Agent } from "../handoff/session";
import { dayOf, hourOf, placeOf, readReference, shortId, sourceOf } from "../handoff/source";
import { alike, gistOf, Ranking, type Gist, type Who } from "./rank";
import { talkOf, type Utterance } from "./talk";
import { readQuestion } from "./words";

export const MOST = 8;
/** One person never needs the same session eight times. */
const PER_SESSION = 3;
/** Letters of a quote, with a little around what was found. */
const QUOTE = 560;
const STOP_AFTER = 10_000;
/** Read at the same time. Reading is fast and looking is not, so more would only make the newest wait. */
const AT_ONCE = 1 << 27;

export interface Source {
  agent: Agent;
  session: string;
  at: number;
  /** [codex 7f3a21, 14 Oct 16:20] */
  source: string;
  /** what `agentmon ask --open` takes */
  open: string;
}

export interface Answer extends Source {
  who: Who;
  /** word for word, except that secrets are taken out and […] stands where it goes on */
  quote: string;
  /** what the agent had asked, when this is the person's answer to it */
  question: string | null;
  /** where in the quote the words of the question are */
  marks: [number, number][];
  /** the same in nearly the same words, elsewhere */
  also: Source[];
}

export interface Searched {
  /** sessions that a person typed in */
  sessions: number;
  byAgent: Partial<Record<Agent, number>>;
  /** first and last thing that was said in them; 0 when the logs give no time */
  from: number;
  to: number;
  /** sessions that there was no time for, and when they were last used */
  unreached: { sessions: number; from: number; to: number } | null;
  /** logs that could not be read, lines in the others that could not, agents whose logs could not be listed, and logs that do not say which project they are from */
  unread: { sessions: number; lines: number; agents: Agent[]; lost: number };
}

export interface Answers {
  question: string;
  project: string;
  answers: Answer[];
  searched: Searched;
}

export interface Asked {
  /** only sessions of this agent */
  from?: Agent;
  /** only what was said since */
  since?: number;
  caller?: Caller | null;
  /** for the tests */
  stopAfter?: number;
  now?: number;
}

interface At {
  log: SessionFile;
  utterance: Utterance;
  /** minutes at which the session spoke, to tell two days apart */
  times: number[];
}

/** Tells whether a session could be the one asking. */
async function asksNow(dir: string, caller?: Caller | null): Promise<(l: SessionFile) => boolean> {
  if (!caller) return () => false;
  if (caller.id) return (l) => l.agent === caller.agent && l.id === caller.id;
  const own = await findSessions(dir, caller.agent);
  const others = withoutCaller(own, caller);
  const mine = new Set(own.filter((f) => !others.includes(f)).map((f) => f.id));
  return (l) => l.agent === caller.agent && mine.has(l.id);
}

/** The best of a text with a little around it, cut where a line, a sentence or a word ends. */
export function around(text: string, from: number, to: number, room = QUOTE): string {
  const whole = text.trim();
  if (whole.length <= room) return whole;
  const spare = Math.max(0, room - (to - from));
  let a = Math.max(0, from - Math.floor(spare * 0.4));
  let b = Math.min(text.length, Math.max(to, a + room));
  a = Math.max(0, Math.min(a, b - room));
  if (a > 0) {
    const before = text.slice(a, from);
    const cut = [/\n+/, /[.!?]\s+/, /\s+/].map((r) => r.exec(before)).find(Boolean);
    if (cut) a += cut.index + cut[0].length;
  }
  if (b < text.length) {
    const after = text.slice(to, b);
    const cut = [after.lastIndexOf("\n"), after.search(/[.!?](?=\s[^.!?]*$)/) + 1, after.lastIndexOf(" ")].find((i) => i > after.length * 0.5) ?? after.length;
    b = to + cut;
  }
  const head = text.slice(0, a).trim();
  const tail = text.slice(b).trim();
  return `${head ? "[…] " : ""}${text.slice(a, b).replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, "").trim()}${tail ? " […]" : ""}`;
}

export async function ask(dir: string, question: string, w: Asked = {}): Promise<Answers> {
  mustBeAllowed(dir, "ask");
  const terms = readQuestion(question);
  if (!terms.length) throw new HandoffError("unknown", "That question only has words that are in every session. Add one that would have been said at the time, such as the name of a file, a library or a feature.");
  const now = w.now ?? Date.now();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), w.stopAfter ?? STOP_AFTER);
  const project = projectOf(dir);
  try {
    const [{ logs, unread, lost }, isAsking] = await Promise.all([allLogs(dir, w.from), asksNow(dir, w.caller)]);
    const ids = logs.map((l) => l.id);
    const todo = logs.filter((l) => !isAsking(l) && l.active >= (w.since ?? 0));
    const secrets = knownSecrets([project, dir, ...new Set(todo.map((l) => l.cwd))].filter((d) => d && existsSync(d)).slice(0, 40));
    const clean = (s: string) => removeSecrets(plain(s), secrets).text;
    const ranking = new Ranking<At>(terms, clean);
    const searched: Searched = { sessions: 0, byAgent: {}, from: Infinity, to: 0, unreached: null, unread: { sessions: 0, lines: 0, agents: unread, lost } };
    const missed: SessionFile[] = [];

    const look = async (log: SessionFile) => {
      const s = await log.read("talk", stop.signal);
      const talk = talkOf(s).filter((u) => u.at >= (w.since ?? 0));
      searched.unread.lines += s.unread;
      if (s.helper || !s.asks.length || !talk.length) return;
      searched.sessions++;
      searched.byAgent[log.agent] = (searched.byAgent[log.agent] ?? 0) + 1;
      const times = talk.map((u) => u.at);
      for (const t of times) if (t) [searched.from, searched.to] = [Math.min(searched.from, t), Math.max(searched.to, t)];
      for (const utterance of talk) ranking.add(utterance.who, utterance.at, utterance.question ? `${utterance.question}\n${utterance.text}` : utterance.text, { log, utterance, times });
    };
    // Newest first, a few at a time and never much at once, so that what is left out is the oldest.
    const open = new Set<Promise<void>>();
    let bytes = 0;
    for (const log of todo) {
      while (open.size && (open.size >= 8 || bytes + log.bytes > AT_ONCE)) await Promise.race(open);
      if (stop.signal.aborted) {
        missed.push(log);
        continue;
      }
      bytes += log.bytes;
      const job: Promise<void> = look(log)
        .catch(() => void (stop.signal.aborted ? missed.push(log) : searched.unread.sessions++))
        .finally(() => {
          open.delete(job);
          bytes -= log.bytes;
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

    const whereabouts = ({ log, utterance: u, times }: At): Source => {
      const short = shortId(log.id, ids);
      return { agent: log.agent, session: log.id, at: u.at, source: sourceOf(log.agent, short, u.at, now), open: placeOf(short, u.at, times) };
    };
    const shown: { a: Answer; gist: Gist; of: Utterance }[] = [];
    const per = new Map<string, number>();
    for (const c of ranking.best()) {
      const { log, utterance: u } = c.of;
      const gist = gistOf(u.question ? clean(`${u.question}\n${u.text}`) : c.text);
      const twin = shown.find((s) => alike(s.gist, gist));
      const place = whereabouts(c.of);
      if (twin) {
        // A resumed session repeats the lines of the one before, times and all.
        const known = [twin.a, ...twin.a.also];
        if (!known.some((k) => (k.at === place.at && k.agent === place.agent) || k.source === place.source)) twin.a.also.push(place);
        continue;
      }
      if (shown.length >= MOST || (per.get(log.id) ?? 0) >= PER_SESSION || shown.some((s) => s.of === u)) continue;
      per.set(log.id, (per.get(log.id) ?? 0) + 1);
      const asked = u.question ? clean(u.question) : null;
      const quote = asked == null ? around(clean(u.text), c.from, c.to) : around(clean(u.text), 0, 0, QUOTE / 2);
      shown.push({ gist, of: u, a: { ...place, who: c.who, quote, question: asked && around(asked, 0, 0, QUOTE / 2), marks: ranking.marks(quote), also: [] } });
    }
    return { question, project, answers: shown.map((s) => s.a), searched };
  } finally {
    clearTimeout(timer);
  }
}

// ── one place in a session ───────────────────────────────────────────────────

/** Said before and after the place, to understand it. */
const AROUND = 2;

export interface Said extends Source {
  who: Who;
  text: string;
  question: string | null;
  /** this is the place that was asked for */
  here: boolean;
}

export interface Place {
  agent: Agent;
  session: string;
  project: string;
  said: Said[];
  /** how much more the session holds before and after */
  before: number;
  after: number;
}

/**
 * What was said around one place. It reaches no further than a brief of that session
 * does, so the permission for handoffs is enough.
 */
export async function openPlace(dir: string, reference: string, w: { now?: number } = {}): Promise<Place> {
  mustBeAllowed(dir, "handoff");
  const ref = readReference(reference);
  if (!ref) throw new HandoffError("unknown", "A place looks like 7f3a21@16:20: the start of a session's id, and the time. Both are in front of every quote.");
  const { logs } = await allLogs(dir);
  const named = logs.filter((l) => l.id.startsWith(ref.id) || l.id.startsWith(`ses_${ref.id}`));
  const isHere = (u: Utterance) => !ref.hour || (u.at > 0 && hourOf(u.at) === ref.hour && (!ref.day || dayOf(u.at) === ref.day));
  const read = await Promise.all(named.slice(0, 12).map(async (log) => ({ log, talk: await log.read("talk").then(talkOf, () => []) })));
  const fits = read.filter((r) => r.talk.some(isHere));
  if (!named.length) throw new HandoffError("unknown", `No session of this project starts with ${ref.id.slice(0, 60)}. Its log may have been deleted.`);
  if (!fits.length) throw new HandoffError("unknown", `Nothing was said at ${ref.day ? `${ref.day} ` : ""}${ref.hour} in that session.`);
  if (fits.length > 1) throw new HandoffError("unknown", `${fits.length} sessions fit that. Give more of the id: ${fits.map((f) => f.log.id).join(", ")}.`);
  const [{ log, talk }] = fits;
  const now = w.now ?? Date.now();
  const secrets = knownSecrets([projectOf(dir), dir, log.cwd].filter((d) => d && existsSync(d)));
  const clean = (s: string) => removeSecrets(plain(s), secrets).text;
  const short = shortId(log.id, logs.map((l) => l.id));
  const first = talk.findIndex(isHere);
  const last = ref.hour ? talk.findLastIndex((u) => isHere(u) && dayOf(u.at) === dayOf(talk[first].at)) : first;
  const from = Math.max(0, first - AROUND);
  const to = Math.min(talk.length, last + 1 + AROUND);
  return {
    agent: log.agent,
    session: log.id,
    project: projectOf(dir),
    before: from,
    after: talk.length - to,
    said: talk.slice(from, to).map((u, i) => {
      const here = from + i >= first && from + i <= last;
      const room = here ? 4000 : 600;
      return { agent: log.agent, session: log.id, at: u.at, source: sourceOf(log.agent, short, u.at, now), open: placeOf(short, u.at, talk.map((t) => t.at)), who: u.who, here, question: u.question && around(clean(u.question), 0, 0, room), text: around(clean(u.text), 0, 0, room) };
    }),
  };
}
