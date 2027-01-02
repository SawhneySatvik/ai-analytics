// Asking a project's past sessions: a question, and what was really said, word for word,
// with who said it and when. The question is kept nowhere, so it is not in the address
// either, and is gone when the page is closed.

import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import type { Agent } from "../lib/handoff/session";
import { sourceLabel } from "../lib/models";
import { projectDisplayName } from "../lib/projectPath";
import { fmtDate, plural } from "../lib/tokenYear/words";
import type { Source } from "../lib/types";
import { look } from "../lib/view";
import { codeOf } from "./address";
import { inFolder, pieces, reaches } from "./brief";
import { askLocal, takeQuestion, type Refused } from "./local";
import { go, leave, useShown } from "./nav";
import { CopyThis, Dialog, Icon, Mascot, Select } from "./parts";
import { system } from "./places";

const WINDOWS = system === "windows";
const LOOK_AGAIN = 2000;

type Who = "person" | "answer" | "plan" | "agent";
interface Spot {
  agent: Agent;
  session: string;
  at: string | null;
  source: string;
  place: string;
}
interface Answer extends Spot {
  who: Who;
  question: string | null;
  quote: string;
  marks: [number, number][];
  also: Spot[];
}
interface Answers {
  question: string;
  answers: Answer[];
  searched: {
    sessions: number;
    agents: { agent: Agent; sessions: number }[];
    from: string | null;
    to: string | null;
    unreached: { sessions: number; from: string | null; to: string | null } | null;
    unread: { sessions: number; lines: number; agents: Agent[]; lost: number };
  };
}
interface PlaceIn {
  before: number;
  after: number;
  said: (Spot & { who: Who; question: string | null; text: string; here: boolean })[];
}

const agentLabel = (a: Agent) => (a === "grok" ? "Grok Build" : sourceLabel(a as Source));
const day = (at: string | null) => (at ? fmtDate(new Date(at).toLocaleDateString("sv")) : "No date");
const clock = (at: string) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const saidBy = (who: Who, agent: Agent) => ({ person: `You, to ${agentLabel(agent)}`, answer: `You, answering ${agentLabel(agent)}`, plan: `A plan of ${agentLabel(agent)} that you agreed to`, agent: `${agentLabel(agent)}, to you` })[who];

/** What was said. The words that were asked for are marked, and what was taken out is a bar with its name on it. */
function Quote({ text, marks = [] }: { text: string; marks?: [number, number][] }) {
  return (
    <blockquote>
      {pieces(text, marks).map((p, i) => (p.kind === "hit" ? <b key={i}>{p.text}</b> : p.kind === "bar" ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>))}
    </blockquote>
  );
}

/** The same place with what was said before and after it. */
function Around({ project, spot }: { project: string; spot: Spot }) {
  const [place, setPlace] = useState<PlaceIn | Refused | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    void askLocal<PlaceIn>(`/ask/${encodeURIComponent(spot.place)}?${new URLSearchParams({ project })}`, stop.signal).then((p) => p && setPlace(p));
    return () => stop.abort();
  }, [project, spot.place]);
  if (!place) return <p role="status">Opening the session…</p>;
  if ("refused" in place) return <p role="alert">{place.message}</p>;
  return (
    <ol className="around">
      {place.before > 0 && <li className="quiet">{plural(place.before, "message")} before this</li>}
      {place.said.map((s, i) => (
        <li key={i} data-here={s.here || undefined}>
          <p className="by">
            {saidBy(s.who, s.agent)} {s.at && <time dateTime={s.at}>{clock(s.at)}</time>}
          </p>
          {s.question && <Quote text={s.question} />}
          <Quote text={s.text} />
        </li>
      ))}
      {place.after > 0 && <li className="quiet">{plural(place.after, "message")} after it</li>}
    </ol>
  );
}

function Found({ a, project, counted }: { a: Answer; project: string; counted: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="found-words">
      <div className="when">
        <b>{day(a.at)}</b>
        {a.at && <time dateTime={a.at}>{clock(a.at)}</time>}
        <span className="quiet">{agentLabel(a.agent)}</span>
      </div>
      <div className="words">
        <p className="by">{saidBy(a.who, a.agent)}</p>
        {a.question && <Quote text={a.question} />}
        <Quote text={a.quote} marks={a.marks} />
        {a.also.length > 0 && <p className="quiet">Said again: {a.also.map((x) => `${day(x.at)} (${agentLabel(x.agent)})`).join(", ")}</p>}
        {open && <Around project={project} spot={a} />}
        <p className="next">
          <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide what came before and after" : "Show what came before and after"}
          </button>
          {counted && (
            <button type="button" className="text-button" onClick={() => go({ open: a.session, over: "handoff" })}>
              Hand this session over
            </button>
          )}
        </p>
      </div>
    </li>
  );
}

function Searched({ s }: { s: Answers["searched"] }) {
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
      {missing.length > 0 && <b>{missing.join(" ")}</b>} Only what was said was searched, not commands, files or reasoning.
    </p>
  );
}

function Off({ project, name }: { project: string; name: string }) {
  return (
    <div className="before">
      <h3>Searching past sessions is off for {name}</h3>
      <p>It reads everything that was said there and passes on what fits, so only you can turn it on, for each project, by answering a question in your own terminal. Here the answers stay in this page. An agent connected to agentmon’s MCP server can then ask too, and sends what it gets to the company behind its model: text from Claude Code can reach {reaches("claude")}.</p>
      <CopyThis text={inFolder(project, "npx agentmon@latest handoff on", WINDOWS)} />
      <p className="quiet" role="status">
        Once you have done that, the answer appears here.
      </p>
    </div>
  );
}

export default function Ask() {
  const { address, snap, names } = useShown();
  // Whatever is being counted, every project can be asked. The one last used comes first.
  const { folders, sessions } = useMemo(() => {
    const all = look(snap, {}, null);
    const used = [...all.projects()].sort((a, b) => b.lastTs - a.lastTs).filter((p) => p.projectPath);
    return { folders: used.map((p) => [codeOf(p.projectPath), p.projectPath] as const), sessions: new Map(all.sessions().map((s) => [s.sessionId, s.projectPath])) };
  }, [snap]);
  const byCode = new Map(folders);
  const opened = address.section === "sessions" ? sessions.get(address.open ?? "") : byCode.get((address.section === "projects" && address.open) || "");
  const [project, setProject] = useState(opened ?? byCode.get(address.project ?? "") ?? folders[0]?.[1] ?? "");
  const [text, setText] = useState(takeQuestion);
  /** A new one each time, so that the same question can be asked again. */
  const [asked, setAsked] = useState<{ question: string } | null>(text ? { question: text } : null);
  const [result, setResult] = useState<Answers | Refused | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const name = names.get(project) ?? projectDisplayName(project);

  useEffect(() => {
    field.current?.focus(); // and not the close button, which is where a dialog starts
  }, []);
  const off = !!result && "refused" in result && result.refused === "ask_not_allowed";
  useEffect(() => {
    if (!asked) return;
    const stop = new AbortController();
    const look = () => void askLocal<Answers>(`/ask?${new URLSearchParams({ q: asked.question, project })}`, stop.signal).then((r) => r && setResult(r));
    if (!off) look();
    // They are in their terminal now. The answer comes when they have said yes.
    const t = off ? setInterval(() => document.visibilityState === "visible" && look(), LOOK_AGAIN) : undefined;
    return () => {
      stop.abort();
      clearInterval(t);
    };
  }, [asked, project, off]);

  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return field.current?.focus();
    setResult(null);
    setAsked({ question: text.trim() });
  };
  const pick = (code: string) => {
    setProject(byCode.get(code)!);
    setResult(null);
  };

  let body: ReactNode = null;
  if (!project) body = <p>There is no project to ask yet.</p>;
  else if (off) body = <Off project={project} name={name} />;
  else if (result && "refused" in result)
    body = <p role="alert">{result.refused === "unauthorized" ? "This page was opened without its key. Open the whole address that agentmon printed in the terminal, or stop it there with Ctrl-C and start it again." : result.message}</p>;
  else if (asked && !result)
    body = (
      <p className="looking" role="status">
        <Mascot /> Reading the logs of {name}…
      </p>
    );
  else if (result && !("refused" in result))
    body = (
      <>
        <p role="status" className={result.answers.length ? "off" : "none"}>
          {result.answers.length ? `${plural(result.answers.length, "answer")}` : `Nothing said in ${name} fits that question. Try the words that would have been used then, such as the name of a file, a library or a feature.`}
        </p>
        {result.answers.length > 0 && (
          <ol className="answers">
            {result.answers.map((a) => (
              <Found key={`${a.source} ${a.quote}`} a={a} project={project} counted={sessions.has(a.session)} />
            ))}
          </ol>
        )}
        <Searched s={result.searched} />
      </>
    );
  else
    body = (
      <p className="quiet">
        Finds what you typed, your answers to an agent’s questions, plans you agreed to, and what the agents wrote to you. It looks for words, so use ones that would have been said. The question and the answers are not kept.
      </p>
    );

  return (
    <Dialog title="Ask past sessions" className="asking" onClose={() => leave({ over: null })}>
      <form className="question" role="search" onSubmit={ask}>
        <label>
          <span className="off">Your question</span>
          <Icon name="find" />
          <input ref={field} className="field-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Why did we drop Redis?" autoComplete="off" />
        </label>
        <Select name="Project" value={codeOf(project)} options={folders.map(([id, path]) => ({ id, label: names.get(path) ?? projectDisplayName(path) }))} onChange={pick} />
        <button type="submit" className="button main">
          Ask
        </button>
      </form>
      {body}
    </Dialog>
  );
}
