// What the two pages that read past sessions have in common: where something was said, what
// was looked through, and what to do while that is not allowed.

import { Fragment, useEffect, useState, type ReactNode } from "react";

import type { Agent } from "../lib/handoff/session";
import { sourceLabel } from "../lib/models";
import { fmtDate, plural } from "../lib/tokenYear/words";
import type { Source } from "../lib/types";
import { inFolder, pieces, reaches } from "./brief";
import { askLocal, type Refused } from "./local";
import { CopyThis } from "./parts";
import { system } from "./places";

const WINDOWS = system === "windows";
/** How often to look whether the person has allowed it by now. */
export const LOOK_AGAIN = 2000;

export type Who = "person" | "answer" | "plan" | "agent";
/** What a brief quotes besides, which is never searched. */
type Did = "command" | "summary" | "error";
export interface Spot {
  agent: Agent;
  session: string;
  at: string | null;
  source: string;
  place: string;
}
export interface SearchedIn {
  sessions: number;
  agents: { agent: Agent; sessions: number }[];
  from: string | null;
  to: string | null;
  unreached: { sessions: number; from: string | null; to: string | null } | null;
  unread: { sessions: number; lines: number; agents: Agent[]; lost: number };
}

interface PlaceIn {
  before: number;
  after: number;
  left: number;
  cut: number;
  agent: Agent;
  session: string;
  said: (Spot & { who: Who | Did; question: string | null; text: string; exit: number | null; here: boolean })[];
}

export const agentLabel = (a: Agent) => (a === "grok" ? "Grok Build" : sourceLabel(a as Source));
export const day = (at: string | null) => (at ? fmtDate(new Date(at).toLocaleDateString("sv")) : "No date");

export const whyNot = (r: Refused) => (r.refused === "unauthorized" ? "This page was opened without its key. Open the whole address that agentmon printed in the terminal, or stop it there with Ctrl-C and start it again." : r.message);

export const clock = (at: string) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
export const saidBy = (who: Who | Did, agent: Agent, exit: number | null = null) =>
  ({
    person: `You, to ${agentLabel(agent)}`,
    answer: `You, answering ${agentLabel(agent)}`,
    plan: `A plan of ${agentLabel(agent)} that you agreed to`,
    agent: `${agentLabel(agent)}, to you`,
    command: `${agentLabel(agent)} ran this, ${exit == null ? "no exit code in the log" : `exit ${exit}`}`,
    summary: `${agentLabel(agent)}’s own summary, when it ran out of room`,
    error: `The error that stopped ${agentLabel(agent)}`,
  })[who];

/** What was said. The words that were asked for are marked, and what was taken out is a bar with its name on it. */
export function Quote({ text, marks = [] }: { text: string; marks?: [number, number][] }) {
  return (
    <blockquote>
      {pieces(text, marks).map((p, i) => (p.kind === "hit" ? <b key={i}>{p.text}</b> : p.kind === "bar" ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>))}
    </blockquote>
  );
}

/** A place with what was said before and after it. */
export function Around({ project, at, dated }: { project: string; at: string; dated?: boolean }) {
  const [place, setPlace] = useState<PlaceIn | Refused | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    void askLocal<PlaceIn>(`/ask/${encodeURIComponent(at)}?${new URLSearchParams({ project })}`, stop.signal).then((p) => p && setPlace(p));
    return () => stop.abort();
  }, [project, at]);
  if (!place) return <p role="status">Opening the session…</p>;
  if ("refused" in place) return <p role="alert">{place.message}</p>;
  return (
    <>
      <ol className="around">
        {place.before > 0 && <li className="quiet">{plural(place.before, "message")} before this</li>}
        {place.said.map((s, i) => (
          <li key={i} data-here={s.here || undefined} data-who={s.who}>
            <p className="by">
              {s.at && <time dateTime={s.at}>{dated && i === 0 ? `${day(s.at)}, ${clock(s.at)}` : clock(s.at)}</time>} {saidBy(s.who, s.agent, s.exit)}
            </p>
            {s.question && <Quote text={s.question} />}
            <Quote text={s.text} />
          </li>
        ))}
        {place.after > 0 && <li className="quiet">{plural(place.after, "message")} after it</li>}
      </ol>
      {place.left > 0 && (
        <p className="quiet">
          {plural(place.left, "other answer")} of {agentLabel(place.agent)} {place.left === 1 ? "is" : "are"} left out, because searching past sessions is off for this project.
        </p>
      )}
      {place.cut > 0 && (
        <p className="quiet">
          {plural(place.cut, "more command")} of that minute {place.cut === 1 ? "is" : "are"} left out.
        </p>
      )}
    </>
  );
}

/** What was looked through, and what could not be. Never left out, so that an empty list can be judged. */
export function Searched({ s, children }: { s: SearchedIn; children: ReactNode }) {
  const { unread, unreached } = s;
  const missing = [
    unreached && `There was no time for ${plural(unreached.sessions, s.sessions ? "older session" : "session")}, last used ${day(unreached.from)} to ${day(unreached.to)}.`,
    unread.sessions > 0 && `${plural(unread.sessions, "session")} could not be read.`,
    unread.agents.length > 0 && `The logs of ${unread.agents.map(agentLabel).join(" and ")} could not be read.`,
    unread.lost > 0 && `${plural(unread.lost, "log")} could not be searched, because ${unread.lost === 1 ? "it does" : "they do"} not say which project ${unread.lost === 1 ? "it is" : "they are"} from.`,
    unread.lines > 0 && `${plural(unread.lines, "line")} could not be read.`,
  ].filter(Boolean);
  return (
    <p className="quiet searched">
      {s.sessions ? `Searched ${plural(s.sessions, "session")}${s.from ? ` from ${day(s.from)} to ${day(s.to)}` : ""}: ${s.agents.map((a) => `${a.sessions} of ${agentLabel(a.agent)}`).join(", ")}.` : unreached ? "No session was searched." : "There was no session to search."}{" "}
      {missing.length > 0 && <b>{missing.join(" ")}</b>} {children}
    </p>
  );
}

/** Nobody can turn it on from here, and that is the point. `then` says what the page does once they have. */
export function Off({ project, name, then }: { project: string; name: string; then: string }) {
  return (
    <div className="before">
      <h3>Searching past sessions is off for {name}</h3>
      <p>It reads everything that was said there and passes on what fits, so only you can turn it on, for each project, by answering a question in your own terminal. Here the answers stay in this page. An agent connected to agentmon’s MCP server can then ask too, and sends what it gets to the company behind its model: text from Claude Code can reach {reaches("claude")}.</p>
      <CopyThis text={inFolder(project, "npx agentmon@latest handoff on", WINDOWS)} />
      <p className="quiet" role="status">
        Once you have done that, {then}.
      </p>
    </div>
  );
}
