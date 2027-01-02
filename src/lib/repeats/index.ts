// The instructions a person types again and again, counted from what they typed
// themselves. Nothing is stored and no file is written. Reads what a search reads, so it
// has the same permission.

import { mustBeAllowed } from "../handoff";
import { projectOf } from "../handoff/project";
import type { Agent } from "../handoff/session";
import { placeOf, shortId, sourceOf } from "../handoff/source";
import type { Source } from "../ask";
import { sessionsIn, type Reading, type Searched } from "../ask/read";
import type { Utterance } from "../ask/talk";
import { SESSIONS, type Known } from "./advice";
import { rulesOf } from "./files";
import { asLine, holds, instructionsIn, PASTED, pastedAmong, says, typedPart } from "./phrases";

const WORDINGS = 5;

export interface Wording {
  text: string;
  times: number;
  /** where it was last typed */
  last: Source;
}

export interface Repeat {
  /** a line to copy: the words used most, without "please" */
  line: string;
  sessions: number;
  times: number;
  /** sessions by agent, the most first */
  byAgent: Partial<Record<Agent, number>>;
  first: number;
  last: number;
  /** where it was typed, and to which agents there */
  projects: { project: string; agents: Agent[] }[];
  /** the words behind it, the most used first */
  wordings: Wording[];
  /** other wordings that there is no room for */
  more: number;
  /** files that have these words, with the sentence they are in and the agents that read the file */
  files: Known[];
}

export interface Repeats {
  projects: string[];
  repeats: Repeat[];
  /** messages left out because they look pasted */
  pasted: number;
  /** and because a script or another agent sent them */
  scripted: number;
  searched: Searched;
}

interface Typed {
  agent: Agent;
  session: string;
  project: string;
  /** begins with a copy of another one */
  fork: boolean;
  /** everything said in it, for telling a copy by how it begins */
  talk: Utterance[];
  ids: string[];
}

const together = (all: Searched[]): Searched => {
  const byAgent: Searched["byAgent"] = {};
  for (const s of all) for (const [a, n] of Object.entries(s.byAgent) as [Agent, number][]) byAgent[a] = (byAgent[a] ?? 0) + n;
  const late = all.flatMap((s) => s.unreached ?? []);
  const begun = all.map((s) => s.from).filter((t) => t > 0);
  return {
    sessions: all.reduce((n, s) => n + s.sessions, 0),
    byAgent: Object.fromEntries(Object.entries(byAgent).sort(([a, n], [b, m]) => m - n || a.localeCompare(b))),
    from: begun.length ? Math.min(...begun) : 0,
    to: Math.max(0, ...all.map((s) => s.to)),
    unreached: late.length ? { sessions: late.reduce((n, l) => n + l.sessions, 0), from: Math.min(...late.map((l) => l.from)), to: Math.max(...late.map((l) => l.to)) } : null,
    asking: all.reduce((n, s) => n + s.asking, 0),
    unread: {
      sessions: all.reduce((n, s) => n + s.unread.sessions, 0),
      lines: all.reduce((n, s) => n + s.unread.lines, 0),
      agents: [...new Set(all.flatMap((s) => s.unread.agents))],
      lost: Math.max(0, ...all.map((s) => s.unread.lost)), // the same logs, whichever project is looked for
    },
  };
};

/**
 * What was typed in a session and not only copied into it. A resumed or forked session
 * begins with the lines of the one before. Most agents keep the times, and then the same
 * words at the same time are one message. Codex gives a fork new times, and says that it
 * is one. Two sessions that only begin alike are two: people do start the same way.
 */
function withoutCopies(all: Typed[]): { from: Typed; asks: Utterance[] }[] {
  const line = (u: Utterance) => `${u.who}\n${u.text}`;
  const startOf = (t: Typed) => t.talk.find((u) => u.at)?.at ?? 0;
  const begun = new Map<string, Typed[]>();
  const seen = new Set<string>();
  return [...all]
    .sort((a, b) => startOf(a) - startOf(b) || a.talk.length - b.talk.length)
    .map((t) => {
      const begins = `${t.agent}\n${t.talk.length ? line(t.talk[0]) : ""}`;
      const before = begun.get(begins) ?? [];
      let copied = 0;
      for (const b of t.fork ? before : []) {
        let n = 0;
        while (n < t.talk.length && n < b.talk.length && line(t.talk[n]) === line(b.talk[n])) n++;
        copied = Math.max(copied, n);
      }
      begun.set(begins, before);
      before.push(t);
      const asks = t.talk.slice(copied).filter((u) => {
        if (u.who !== "person") return false;
        const at = `${t.agent} ${u.at} ${u.text}`;
        if (u.at && seen.has(at)) return false;
        seen.add(at);
        return true;
      });
      return { from: t, asks };
    });
}

/** Repeats in these projects taken together. Each has to be allowed. */
export async function repeats(dirs: string[], w: Reading = {}): Promise<Repeats> {
  for (const d of dirs) mustBeAllowed(d, "ask");
  const now = w.now ?? Date.now();
  const projects = [...new Set(dirs.map(projectOf))].sort();
  const all: Typed[] = [];
  const searched: Searched[] = [];
  const cleaners = new Map<string, (text: string) => string>();
  const ends = Date.now() + (w.stopAfter ?? 10_000);
  const found = [];
  for (const project of projects) found.push({ project, ...(await sessionsIn(project, { ...w, stopAfter: Math.max(0, ends - Date.now()) })) });
  // The project that was used last comes first, so that what there is no time for is old.
  for (const { project, ids, clean, each } of found.sort((a, b) => b.active - a.active)) {
    cleaners.set(project, clean);
    searched.push(await each(({ log, session, talk }) => void all.push({ agent: log.agent, session: log.id, project, ids, fork: session.fork, talk: talk.map((u) => ({ ...u, question: null, text: typedPart(u.text).slice(0, PASTED + 1) })) })));
  }

  const asked = withoutCopies(all).flatMap(({ from, asks }) => asks.map((u) => ({ typed: from, at: u.at, text: u.text, scripted: u.scripted })));
  const typed = asked.filter((u) => !u.scripted);
  const pasted = pastedAmong(typed.map((u) => u.text));
  const groups = new Map<string, { typed: Typed; at: number; text: string }[]>();
  for (const [n, u] of typed.entries()) {
    if (pasted.has(n)) continue;
    for (const { key, text } of instructionsIn(u.text)) {
      const g = groups.get(key) ?? [];
      if (!g.length) groups.set(key, g);
      g.push({ typed: u.typed, at: u.at, text });
    }
  }

  const rules = projects.map((project) => ({ project, files: rulesOf(project) }));
  const sessionsOf = (g: { typed: Typed }[]) => new Set(g.map((x) => x.typed));
  const out: Repeat[] = [];
  for (const [key, g] of groups) {
    const sessions = sessionsOf(g);
    if (sessions.size < SESSIONS) continue;
    const byText = new Map<string, typeof g>();
    for (const x of g) {
      const same = byText.get(x.text) ?? [];
      if (!same.length) byText.set(x.text, same);
      same.push(x);
    }
    const wordings = [...byText]
      .map(([text, xs]): Wording => {
        const { typed: t, at } = xs.reduce((a, b) => (b.at >= a.at ? b : a));
        const short = shortId(t.session, t.ids);
        return { text, times: xs.length, last: { agent: t.agent, session: t.session, at, source: sourceOf(t.agent, short, at, now), open: placeOf(short, at, t.talk.map((u) => u.at)) } };
      })
      .sort((a, b) => b.times - a.times || asLine(a.text).length - asLine(b.text).length || b.last.at - a.last.at);
    const byAgent: Partial<Record<Agent, number>> = {};
    for (const t of sessions) byAgent[t.agent] = (byAgent[t.agent] ?? 0) + 1;
    const times = g.map((x) => x.at).filter((t) => t > 0).sort((a, b) => a - b);
    const inProjects = [...new Set([...sessions].map((t) => t.project))].sort().map((project) => ({ project, agents: [...new Set([...sessions].filter((t) => t.project === project).map((t) => t.agent))].sort() }));
    out.push({
      line: asLine(wordings[0].text),
      sessions: sessions.size,
      times: g.length,
      byAgent: Object.fromEntries(Object.entries(byAgent).sort(([a, n], [b, m]) => m - n || a.localeCompare(b))),
      first: times[0] ?? 0,
      last: times.at(-1) ?? 0,
      projects: inProjects,
      wordings: wordings.slice(0, WORDINGS),
      more: Math.max(0, wordings.length - WORDINGS),
      files: rules.filter((r) => inProjects.some((p) => p.project === r.project)).flatMap((r) => {
        const clean = (text: string) => cleaners.get(r.project)!(text).replace(/\s+/g, " ").slice(0, 300);
        return r.files.flatMap((f) => {
          const is = f.some ? undefined : f.sentences.find((s) => says(s, key));
          const s = is ?? f.sentences.find((x) => holds(x, key));
          return s ? [{ project: r.project, path: f.path, agents: f.agents, sentence: clean(s.text), under: s.under && clean(s.under), same: !!is, changed: f.changed }] : [];
        });
      }),
    });
  }
  out.sort((a, b) => b.sessions - a.sessions || b.times - a.times || b.last - a.last || a.line.localeCompare(b.line));
  return { projects, repeats: out, pasted: pasted.size, scripted: asked.length - typed.length, searched: together(searched) };
}
