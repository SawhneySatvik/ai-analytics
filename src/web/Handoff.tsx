// One agent's work on its way to another: the brief, exactly as the other one will read
// it, and two ways to pass it on. The mascot sets off with it when it is copied, and waits
// halfway: it is in the person's hands then, and nobody has been sent anything.

import { useEffect, useMemo, useRef, useState } from "react";

import { fmtNum } from "../lib/format";
import { sourceLabel } from "../lib/models";
import { sessionName, shortDay } from "../lib/phrases";
import { projectDisplayName } from "../lib/projectPath";
import { plural } from "../lib/tokenYear/words";
import type { SessionRecord } from "../lib/types";
import { look as lookAt } from "../lib/view";
import { briefLines, inFolder, placeIn, quoted, reaches, TAKERS, type Taker } from "./brief";
import { askLocal, passQuestion } from "./local";
import { go, leave, To, useShown } from "./nav";
import { CopyThis, Dialog, Icon, Mascot, Segmented } from "./parts";
import { system } from "./places";

const LOOK_AGAIN = 2000;
const WINDOWS = system === "windows";

interface Brief {
  text: string;
  tokens: number;
  secretsRemoved: number;
}
type Asked =
  | { state: "ready"; brief: Brief }
  /** The person has not allowed it for this project. */
  | { state: "off"; project: string }
  /** The page was opened without its key, or agentmon has started again since. */
  | { state: "no-key" }
  | { state: "gone" }
  | { state: "failed"; message: string };

async function askForBrief(id: string): Promise<Asked> {
  const r = await askLocal<Brief>(`/handoff/${encodeURIComponent(id)}`);
  if (!r) return { state: "gone" };
  if (!("refused" in r)) return { state: "ready", brief: r };
  if (r.refused === "handoff_not_allowed") return { state: "off", project: r.project ?? "" };
  if (r.refused === "unauthorized") return { state: "no-key" };
  if (r.refused === "no_log" || r.refused === "not_found") return { state: "gone" };
  return { state: "failed", message: r.message };
}

/** Everything in it is text. What was taken out is a black bar with its name on it, and a source opens its place. Under it, how much of it is out of sight. */
function Slip({ text, at }: { text: string; at: number }) {
  const lines = useMemo(() => briefLines(text), [text]);
  const slip = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(0);
  const look = () => {
    const { scrollTop, clientHeight, children } = slip.current!;
    setBelow([...children].filter((c) => (c as HTMLElement).offsetTop + c.clientHeight / 2 > scrollTop + clientHeight).length);
  };
  useEffect(() => {
    const watch = new ResizeObserver(look);
    watch.observe(slip.current!);
    return () => watch.disconnect();
  }, [lines]);
  useEffect(() => {
    if (at < 0) return;
    const bars = slip.current!.querySelectorAll("mark");
    bars[at % bars.length]?.scrollIntoView({ block: "center" });
    bars.forEach((b, i) => b.toggleAttribute("data-at", i === at % bars.length));
  }, [at]);
  return (
    <div className="paper">
      <div className="slip" ref={slip} tabIndex={0} role="region" aria-label="The brief" onScroll={look}>
        {lines.map((l, i) => (
          // Not <p>: selected by hand, those would come with empty lines between them.
          <div key={i} data-kind={l.kind}>
            {l.parts.map((part, n) =>
              n % 2 === 0 ? (
                part
              ) : l.kind === "quote" ? (
                <mark key={n}>{part}</mark>
              ) : (
                <To key={n} to={{ over: "ask", at: placeIn(part) }} title="Show this place in its session">
                  {part}
                </To>
              ),
            )}
            {"\n"}
          </div>
        ))}
      </div>
      <p className="quiet below" aria-hidden="true">
        {below > 0 ? `${plural(below, "more line")} below` : "That is all of it."}
      </p>
    </div>
  );
}

function Passing({ from, to, done }: { from: string; to: string; done: boolean }) {
  return (
    <div className="passing" data-done={done || undefined} aria-hidden="true">
      <span className="carrier">
        <Mascot />
        <i />
      </span>
      <b>{from}</b>
      <b>{to}</b>
    </div>
  );
}

function Ready({ s, brief }: { s: SessionRecord; brief: Brief }) {
  const takers = TAKERS.filter((t) => t.id !== s.source);
  const [to, setTo] = useState<Taker>(takers[0].id);
  const [copied, setCopied] = useState<"no" | "yes" | "refused">("no");
  const [secret, setSecret] = useState(-1);
  const name = TAKERS.find((t) => t.id === to)!.label;
  const copy = () => void navigator.clipboard.writeText(brief.text).then(() => setCopied("yes"), () => setCopied("refused"));
  return (
    <>
      <div className="pass">
        <Passing from={sourceLabel(s.source)} to={name} done={copied === "yes"} />
        <Segmented name="Hand it to" value={to} options={takers} onChange={(id) => (setTo(id), setCopied("no"))} />
        <p>
          The brief is the whole message {name} will get, about {fmtNum(brief.tokens)} tokens.{" "}
          {brief.secretsRemoved > 0 ? (
            <>
              <button type="button" className="text-button" onClick={() => setSecret(secret + 1)}>
                {plural(brief.secretsRemoved, "secret")} taken out
              </button>
              . There may be others, so read it first.
            </>
          ) : (
            "No secret was recognized. There may still be one, so read it first."
          )}
        </p>
      </div>
      {/* Before the button, for eyes, keys and screen readers alike: it is there to be read first. */}
      <Slip text={brief.text} at={secret} />
      <div className="pass pass-on">
        <div className="by-hand">
          <button type="button" className="button main large" onClick={copy}>
            <Icon name={copied === "yes" ? "tick" : "copy"} /> {copied === "yes" ? "Copied" : "Copy the brief"}
          </button>
          <p role="status">{copied === "yes" ? `Nothing has been sent yet. Paste it into ${name} as your first message.` : copied === "refused" ? "Your browser would not copy it. Select the text and copy it yourself." : `Then paste it into ${name} as your first message. Nothing is sent until you do.`}</p>
        </div>
        <div className="by-command">
          <h3>Or start {name} with it</h3>
          <p>In a terminal. It shows the brief again and asks before it starts.</p>
          <CopyThis text={inFolder(s.projectPath, `npx agentmon@latest handoff --session ${quoted(s.sessionId, WINDOWS)} --to ${to}`, WINDOWS)} />
        </div>
      </div>
    </>
  );
}

function Off({ s, project }: { s: SessionRecord; project: string }) {
  const name = projectDisplayName(project);
  return (
    <div className="before">
      <h3>Handoffs are off for {name}</h3>
      <p>A brief is a short account of one session, made on this computer for another agent to read. It holds your messages, commands and the agent’s answers. Whichever agent gets it sends it to the company behind its model, so text from {sourceLabel(s.source)} can reach {reaches(s.source)}.</p>
      <p>
        Turning handoffs on sends nothing by itself. It covers every session in {name}. An agent connected to agentmon’s MCP server can then take a brief without asking you again, until you run <code>npx agentmon handoff off</code> in its folder.
      </p>
      <p>To turn them on, run this in a terminal. It asks you to type the project’s name, and whether agentmon may search all past sessions there too.</p>
      <CopyThis text={inFolder(project, "npx agentmon@latest handoff on", WINDOWS)} />
      <p className="quiet" role="status">
        Once you have done that, the brief appears here.
      </p>
    </div>
  );
}

const OTHERWISE: Record<"no-key" | "gone", { said: string; next: string }> = {
  "no-key": { said: "This page was opened without its key", next: "What was said in a session takes a key that only you were given. Open the whole address that agentmon printed in the terminal, or stop it there with Ctrl-C and start it again:" },
  gone: { said: "There is nothing left to hand over", next: "The agent has deleted this session’s log, or nobody typed in it. agentmon only kept what it added up to." },
};

export default function Handoff() {
  const { address, snap, view, names } = useShown();
  // A filter may hide the session that an answer was opened from. It can be handed over all the same.
  const s = useMemo(() => [view, lookAt(snap, {}, null)].map((v) => v.sessions().find((x) => x.sessionId === address.open)).find(Boolean), [view, snap, address.open]);
  const [asked, setAsked] = useState<Asked | null>(null);
  const id = s?.sessionId;
  const waiting = asked?.state === "off";
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!id) return;
    let on = true;
    const ask = () => void askForBrief(id).then((a) => on && setAsked(a));
    if (!waiting) ask();
    // They are in their terminal now. The page follows when they have said yes.
    const t = waiting ? setInterval(() => document.visibilityState === "visible" && ask(), LOOK_AGAIN) : undefined;
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [id, waiting, tries]);
  if (!s) return null;
  return (
    <Dialog title="Hand this session over" className={asked?.state === "ready" ? "handoff" : "handoff small"} onClose={() => leave({ over: null })}>
      <p className="quiet about">
        {sessionName(s)}. {sourceLabel(s.source)}, {names.get(s.projectPath) ?? s.projectName}, {shortDay(s.lastTs)}
      </p>
      <form
        className="earlier"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          passQuestion(String(new FormData(e.currentTarget).get("question") ?? "").trim());
          go({ over: "ask" });
        }}
      >
        <label>
          <span className="off">Ask this project’s past sessions</span>
          <Icon name="find" />
          <input className="field-input" name="question" placeholder="Ask past sessions" autoComplete="off" />
        </label>
      </form>
      {!asked && <p role="status">Reading its log…</p>}
      {asked?.state === "ready" && <Ready s={s} brief={asked.brief} />}
      {asked?.state === "off" && <Off s={s} project={asked.project} />}
      {(asked?.state === "no-key" || asked?.state === "gone") && (
        <div className="before">
          <h3>{OTHERWISE[asked.state].said}</h3>
          <p>{OTHERWISE[asked.state].next}</p>
          {asked.state === "no-key" && <CopyThis text="npx agentmon@latest web" />}
        </div>
      )}
      {asked?.state === "failed" && (
        <div className="before">
          <h3>The brief could not be made</h3>
          <p role="alert">{asked.message}</p>
          <button type="button" className="button" onClick={() => (setAsked(null), setTries(tries + 1))}>
            Try again
          </button>
        </div>
      )}
    </Dialog>
  );
}
