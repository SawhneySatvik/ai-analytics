// One agent's work on its way to another: the brief, exactly as the other one will read
// it, and two ways to pass it on. The mascot carries it across when it is copied.

import { useEffect, useMemo, useRef, useState } from "react";

import { fmtNum } from "../lib/format";
import { sourceLabel } from "../lib/models";
import { sessionName, shortDay } from "../lib/phrases";
import { projectDisplayName } from "../lib/projectPath";
import { plural } from "../lib/tokenYear/words";
import type { SessionRecord } from "../lib/types";
import { briefLines, inFolder, quoted, reaches, TAKERS, type Taker } from "./brief";
import { pageKey } from "./key";
import { leave, useShown } from "./nav";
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
  const res = await fetch(`/api/v1/handoff/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${await pageKey()}` }, cache: "no-store" }).catch(() => null);
  if (!res) return { state: "failed", message: "agentmon is no longer running. Start it again with npx agentmon@latest web." };
  const body = (await res.json().catch(() => null)) as (Brief & { error?: { code: string; message: string; project?: string } }) | null;
  if (res.ok && body) return { state: "ready", brief: body };
  const e = body?.error;
  if (e?.code === "handoff_not_allowed") return { state: "off", project: e.project ?? "" };
  if (e?.code === "unauthorized") return { state: "no-key" };
  if (e?.code === "no_log" || e?.code === "not_found") return { state: "gone" };
  return { state: "failed", message: e?.message ?? `agentmon answered with error ${res.status}.` };
}

/** Everything in it is text. What was taken out is a black bar with its name on it. */
function Slip({ text, at }: { text: string; at: number }) {
  const lines = useMemo(() => briefLines(text), [text]);
  const slip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (at < 0) return;
    const bars = slip.current!.querySelectorAll("mark");
    bars[at % bars.length]?.scrollIntoView({ block: "center" });
    bars.forEach((b, i) => b.toggleAttribute("data-at", i === at % bars.length));
  }, [at]);
  return (
    <div className="slip" ref={slip} tabIndex={0} role="region" aria-label="The brief">
      {lines.map((l, i) => (
        // Not <p>: selected by hand, those would come with empty lines between them.
        <div key={i} data-kind={l.kind}>
          {l.parts.map((part, n) => (n % 2 ? <mark key={n}>{part}</mark> : part))}
          {"\n"}
        </div>
      ))}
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
        <div className="by-hand">
          <button type="button" className="button main large" onClick={copy}>
            <Icon name={copied === "yes" ? "tick" : "copy"} /> {copied === "yes" ? "Copied" : "Copy the brief"}
          </button>
          <p role="status">{copied === "yes" ? `Now paste it into ${name} as your first message.` : copied === "refused" ? "Your browser would not copy it. Select the text and copy it yourself." : `Then paste it into ${name} as your first message.`}</p>
        </div>
        <div className="by-command">
          <h3>Or start {name} with it</h3>
          <p>In a terminal. It shows the brief again and asks before it starts.</p>
          <CopyThis text={inFolder(s.projectPath, `npx agentmon@latest handoff --session ${quoted(s.sessionId, WINDOWS)} --to ${to}`, WINDOWS)} />
        </div>
      </div>
      <div className="paper">
        <div className="paper-top">
          <p>This is all {name} will get, about {fmtNum(brief.tokens)} tokens.</p>
          {brief.secretsRemoved > 0 ? (
            <p>
              <button type="button" className="text-button" onClick={() => setSecret(secret + 1)}>
                {plural(brief.secretsRemoved, "secret")} taken out
              </button>
              . There may be others, so read it first.
            </p>
          ) : (
            <p>No secret was recognized. There may still be one, so read it first.</p>
          )}
        </div>
        <Slip text={brief.text} at={secret} />
      </div>
    </>
  );
}

function Off({ s, project }: { s: SessionRecord; project: string }) {
  const name = projectDisplayName(project);
  return (
    <div className="before">
      <h3>Handoffs are off for {name}</h3>
      <p>A brief holds your messages, commands and the agent’s answers. Whichever agent gets it sends it to the company behind its model, so text from {sourceLabel(s.source)} can reach {reaches(s.source)}. That is for you to decide, once for each project.</p>
      <p>Run this in a terminal. It asks you to type the project’s name.</p>
      <CopyThis text={inFolder(project, "npx agentmon@latest handoff on", WINDOWS)} />
      <p className="quiet" role="status">
        The brief appears here as soon as you have.
      </p>
    </div>
  );
}

const OTHERWISE: Record<"no-key" | "gone", { said: string; next: string }> = {
  "no-key": { said: "This page was opened without its key", next: "What was said in a session takes a key that only you were given. Open the whole address that agentmon printed in the terminal, or stop it there with Ctrl-C and start it again:" },
  gone: { said: "There is nothing left to hand over", next: "The agent has deleted this session’s log, or nobody typed in it. agentmon only kept what it added up to." },
};

export default function Handoff() {
  const { address, view, names } = useShown();
  const s = view.sessions().find((x) => x.sessionId === address.open);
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
