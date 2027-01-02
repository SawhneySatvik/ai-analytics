// Asking a project's past sessions: a question, and what was really said, word for word,
// with who said it and when. The question is kept nowhere, so it is not in the address
// either, and is gone when the page is closed.

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { projectDisplayName } from "../lib/projectPath";
import { plural } from "../lib/tokenYear/words";
import { look } from "../lib/view";
import { codeOf } from "./address";
import { projectAt } from "./brief";
import { askLocal, takeQuestion, type Refused } from "./local";
import { go, leave, To, useShown } from "./nav";
import { Dialog, Icon, Mascot, Select } from "./parts";
import { agentLabel, Around, clock, day, LOOK_AGAIN, Off, Quote, saidBy, Searched, whyNot, type SearchedIn, type Spot, type Who } from "./said";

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
  searched: SearchedIn;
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
        {open && <Around project={project} at={a.place} />}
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

export default function Ask() {
  const { address, snap, names } = useShown();
  // Whatever is being counted, every project can be asked. The one last used comes first.
  const { folders, sessions } = useMemo(() => {
    const all = look(snap, {}, null);
    const used = [...all.projects()].sort((a, b) => b.lastTs - a.lastTs).filter((p) => p.projectPath);
    return { folders: used.map((p) => [codeOf(p.projectPath), p.projectPath] as const), sessions: new Map(all.sessions().map((s) => [s.sessionId, s.projectPath])) };
  }, [snap]);
  const byCode = new Map(folders);
  const opened = (address.at && projectAt(address.at, sessions)) || (address.section === "sessions" ? sessions.get(address.open ?? "") : byCode.get((address.section === "projects" && address.open) || ""));
  const [project, setProject] = useState(opened ?? byCode.get(address.project ?? "") ?? folders[0]?.[1] ?? "");
  const [text, setText] = useState(takeQuestion);
  /** A new one each time, so that the same question can be asked again. */
  const [asked, setAsked] = useState<{ question: string } | null>(text ? { question: text } : null);
  const [result, setResult] = useState<Answers | Refused | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const name = names.get(project) ?? projectDisplayName(project);

  useEffect(() => {
    if (!address.at) field.current?.focus(); // and not the close button, which is where a dialog starts
  }, [address.at]);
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
  else if (off) body = <Off project={project} name={name} then="the answer appears here" />;
  else if (result && "refused" in result)
    body = <p role="alert">{whyNot(result)}</p>;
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
        <Searched s={result.searched}>Only what was said was searched, not commands, files or reasoning.</Searched>
      </>
    );
  else if (address.at)
    body = (
      <div className="one-place">
        <Around key={address.at} project={project} at={address.at} dated />
        {address.open && (
          <p className="next">
            <To to={{ over: "handoff" }} className="text-button">
              Back to the brief
            </To>
          </p>
        )}
      </div>
    );
  else
    body = (
      <p className="quiet">
        Finds what you typed, your answers to an agent’s questions, plans you agreed to, and what the agents wrote to you. It looks for words, so use ones that would have been said. The question and the answers are not kept.
      </p>
    );

  return (
    <Dialog title={address.at && !asked ? "A place in a session" : "Ask past sessions"} className="asking" onClose={() => leave({ over: null })}>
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
