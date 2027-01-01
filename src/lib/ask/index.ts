// Asks the past sessions of one project: which words were said about something, by whom
// and when. The logs are read when a question comes, newest first, and nothing of them
// or of the question is kept. Needs a permission of its own; see handoff/consent.ts.

import { HandoffError, mustBeAllowed } from "../handoff";
import { allowedSince } from "../handoff/consent";
import { allLogs, type SessionFile } from "../handoff/find";
import { projectOf } from "../handoff/project";
import type { Agent } from "../handoff/session";
import { dayOf, hourOf, placeOf, readReference, shortId, sourceOf } from "../handoff/source";
import { gistOf, Ranking, type Who } from "./rank";
import { cleaned, cleanerFor, sessionsIn, type Reading, type Searched } from "./read";
import { deedsOf, talkOf, type Deed, type Did, type Utterance } from "./talk";
import { readQuestion } from "./words";

export type { Searched };

export const MOST = 8;
/** One person never needs the same session eight times. */
const PER_SESSION = 3;
/** Letters of a quote, with a little around what was found. */
const QUOTE = 560;
/** Letters of a question. Nobody types more, and each of its words takes time. */
const LONGEST = 1000;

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
  /** the same words, elsewhere */
  also: Source[];
}

export interface Answers {
  question: string;
  project: string;
  answers: Answer[];
  searched: Searched;
}

export type Asked = Reading;

interface At {
  log: SessionFile;
  utterance: Utterance;
  /** minutes at which the session spoke, to tell two days apart */
  times: number[];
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
  if (question.length > LONGEST) throw new HandoffError("unknown", `That question is ${question.length.toLocaleString("en-US")} characters long. Ask with ${LONGEST.toLocaleString("en-US")} at most: a few words that would have been said at the time.`);
  const terms = readQuestion(question);
  if (!terms.length) throw new HandoffError("unknown", "That question only has words that are in every session. Add one that would have been said at the time, such as the name of a file, a library or a feature.");
  const now = w.now ?? Date.now();
  const { ids, each } = await sessionsIn(dir, w);
  const ranking = new Ranking<At>(terms);
  const searched = await each(({ log, talk }) => {
    const times = talk.map((u) => u.at);
    for (const utterance of talk) ranking.add(utterance.who, utterance.at, utterance.question == null ? utterance.text : `${utterance.question}\n${utterance.text}`, { log, utterance, times });
    return true;
  });

  const whereabouts = ({ log, utterance: u, times }: At): Source => {
    const short = shortId(log.id, ids);
    return { agent: log.agent, session: log.id, at: u.at, source: sourceOf(log.agent, short, u.at, now), open: placeOf(short, u.at, times) };
  };
  const shown: { a: Answer; gist: string; of: Utterance }[] = [];
  const per = new Map<string, number>();
  for (const c of ranking.best()) {
    const { log, utterance: u } = c.of;
    const gist = gistOf(c.text);
    const twin = shown.find((s) => s.gist === gist);
    const place = whereabouts(c.of);
    if (twin) {
      // A resumed session repeats the lines of the one before, times and all.
      const known = [twin.a, ...twin.a.also];
      if (!known.some((k) => (k.at === place.at && k.agent === place.agent) || k.source === place.source)) twin.a.also.push(place);
      continue;
    }
    if (shown.length >= MOST || (per.get(log.id) ?? 0) >= PER_SESSION || shown.some((s) => s.of === u)) continue;
    per.set(log.id, (per.get(log.id) ?? 0) + 1);
    // The question and the answer were looked through as one text, and are shown as two.
    const begins = u.question == null ? 0 : u.question.length + 1;
    const room = u.question == null ? QUOTE : QUOTE / 2;
    const quote = around(u.text, Math.max(0, c.from - begins), Math.max(0, c.to - begins), room);
    shown.push({ gist, of: u, a: { ...place, who: c.who, quote, question: u.question && around(u.question, Math.min(c.from, begins - 1), Math.min(c.to, begins - 1), room), marks: ranking.marks(quote), also: [] } });
  }
  return { question, project: projectOf(dir), answers: shown.map((s) => s.a), searched };
}

// ── one place in a session ───────────────────────────────────────────────────

/** Said before and after the place, to understand it. */
const AROUND = 2;

export interface Said extends Source {
  who: Who | Did;
  text: string;
  question: string | null;
  /** for a command: its exit code, if the log has one */
  exit: number | null;
  /** this is the place that was asked for */
  here: boolean;
}

export interface Place {
  agent: Agent;
  session: string;
  project: string;
  said: Said[];
  /** how much more was said in the session before and after */
  before: number;
  after: number;
  /** answers of the agent that are not shown, because only handoffs are allowed here */
  left: number;
}

/** The end of what a command printed: that is where it says how it went. */
const lastLines = (text: string, room: number) => (text.length <= room ? text : `[…] ${text.slice(-room).replace(/^[\udc00-\udfff]/, "").replace(/^[^\n]*\n(?=[\s\S])/, "")}`);

/**
 * What was said around one place, and what was done in that very minute. With the
 * permission for handoffs alone that is what a brief of the session can hold, however long
 * it is: everything but what the agent wrote along the way. For that, searching has to be
 * allowed.
 */
export async function openPlace(dir: string, reference: string, w: { now?: number } = {}): Promise<Place> {
  mustBeAllowed(dir, "handoff");
  const ref = readReference(reference);
  if (!ref) throw new HandoffError("unknown", "A place looks like 7f3a21@16:20: the start of a session's id, and the time. Both are in front of every quote.");
  const { logs } = await allLogs(dir);
  const named = logs.filter((l) => l.id.startsWith(ref.id) || l.id.startsWith(`ses_${ref.id}`));
  if (!named.length) throw new HandoffError("unknown", `No session of this project starts with ${ref.id.slice(0, 60)}. Its log may have been deleted.`);
  const isThen = (at: number) => at > 0 && hourOf(at) === ref.hour && (!ref.day || dayOf(at).endsWith(ref.day));
  const isHere = (u: Utterance | Deed) => isThen(u.at);
  const fits: { log: SessionFile; said: Utterance[]; done: Deed[] }[] = [];
  // One after the other: a session can be large, and the id nearly always says which one it is.
  for (const log of named.slice(0, 12)) {
    if (fits.some((f) => f.log.agent === log.agent && f.log.id === log.id)) continue; // of two logs with one id, the newer
    const s = await log.read("all").catch(() => null);
    if (!s) continue;
    const said = talkOf(s);
    const done = ref.hour ? deedsOf(s).filter(isHere) : [];
    if (ref.hour ? done.length || said.some(isHere) : said.length) fits.push({ log, said, done });
  }
  if (!fits.length) throw new HandoffError("unknown", ref.hour ? `Nothing was said or run at ${ref.day ? `${ref.day} ` : ""}${ref.hour} in that session.` : "Nobody said anything in that session, or its log cannot be read.");
  if (fits.length > 1) throw new HandoffError("unknown", `${fits.length} sessions fit that. Give more of the id: ${fits.map((f) => f.log.id).join(", ")}.`);
  const [{ log, said, done }] = fits;
  const lastReply = said.findLast((u) => u.who === "agent");
  const shown = allowedSince(dir, "ask") ? said : said.filter((u) => u.who !== "agent" || u === lastReply);
  const all = [...shown, ...done].sort((a, b) => a.at - b.at);
  if (ref.hour && !all.some(isHere)) mustBeAllowed(dir, "ask");
  const now = w.now ?? Date.now();
  const clean = cleanerFor(dir, logs);
  const short = shortId(log.id, logs.map((l) => l.id));
  const first = Math.max(0, all.findIndex(isHere));
  const last = ref.hour ? all.findLastIndex((u) => isHere(u) && dayOf(u.at) === dayOf(all[first].at)) : first;
  const from = Math.max(0, first - AROUND);
  const to = Math.min(all.length, last + 1 + AROUND);
  const times = [...said, ...done].map((u) => u.at);
  return {
    agent: log.agent,
    session: log.id,
    project: projectOf(dir),
    before: from,
    after: all.length - to,
    left: said.length - shown.length,
    said: all.slice(from, to).map((u, i) => {
      const here = ref.hour !== null && from + i >= first && from + i <= last;
      const room = here ? 4000 : 600;
      const where = { agent: log.agent, session: log.id, at: u.at, source: sourceOf(log.agent, short, u.at, now), open: placeOf(short, u.at, times), who: u.who, here };
      if ("output" in u) {
        const printed = clean(u.output).trim();
        return { ...where, question: null, exit: u.exit, text: `${around(clean(u.text), 0, 0, u.who === "command" ? 600 : room)}${printed ? `\n${lastLines(printed, 1200)}` : ""}` };
      }
      const { question, text } = cleaned(u, clean);
      return { ...where, exit: null, question: question && around(question, 0, 0, room), text: around(text, 0, 0, room) };
    }),
  };
}
