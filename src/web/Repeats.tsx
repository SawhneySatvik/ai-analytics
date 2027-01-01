// Instructions that were typed in session after session, with the words as they were typed
// and a line to save them for good. Nothing here writes to a file.

import { useEffect, useMemo, useState, type ReactNode } from "react";

import type { Agent } from "../lib/handoff/session";
import { projectDisplayName } from "../lib/projectPath";
import { adviceOn, HOW, SESSIONS, type Known } from "../lib/repeats/advice";
import { plural } from "../lib/tokenYear/words";
import { look } from "../lib/view";
import { codeOf } from "./address";
import { askLocal, type Refused } from "./local";
import { leave, useShown } from "./nav";
import { CopyThis, Dialog, Mascot, Select } from "./parts";
import { agentLabel, Around, day, LOOK_AGAIN, Off, Searched, whyNot, type SearchedIn, type Spot } from "./said";

interface Repeat {
  line: string;
  sessions: number;
  times: number;
  agents: { agent: Agent; sessions: number }[];
  first: string | null;
  last: string | null;
  projects: { project: string; agents: Agent[] }[];
  wordings: { text: string; times: number; last: Spot }[];
  moreWordings: number;
  alreadyIn: (Omit<Known, "changed"> & { changed: string })[];
}
interface Repeats {
  projects: string[];
  repeats: Repeat[];
  pasted: number;
  scripted: number;
  searched: SearchedIn;
}

const ALL = "all";
const ROW = 5;
const MOST = 50;

/** One stroke for each session, five to a bundle, as one counts by hand. */
function Tally({ n }: { n: number }) {
  const shown = Math.min(n, MOST);
  const bundles = Array.from({ length: Math.ceil(shown / 5) }, (_, i) => Math.min(5, shown - i * 5));
  return (
    <svg className="tally" viewBox={`0 0 ${Math.min(ROW, bundles.length) * 26 - 4} ${Math.ceil(bundles.length / ROW) * 24 - 4}`} style={{ width: Math.min(ROW, bundles.length) * 26 - 4 }} aria-hidden="true">
      {bundles.map((strokes, i) => (
        <g key={i} transform={`translate(${(i % ROW) * 26} ${Math.floor(i / ROW) * 24})`}>
          {Array.from({ length: Math.min(4, strokes) }, (_, k) => (
            <path key={k} d={`M${3 + k * 5} 1v18`} />
          ))}
          {strokes === 5 && <path d="M0 16 21 4" />}
        </g>
      ))}
    </svg>
  );
}

function Worded({ w, project }: { w: Repeat["wordings"][number]; project: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <blockquote>{w.text}</blockquote>
      <p className="next quiet">
        {plural(w.times, "time")}, last {w.last.at ? `on ${day(w.last.at)}` : "on a day the log does not give"} to {agentLabel(w.last.agent)}
        {project && (
          <button type="button" className="text-button" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} that place: ${w.text}`} onClick={() => setOpen(!open)}>
            {open ? "Hide that place" : "Show that place"}
          </button>
        )}
      </p>
      {open && project && <Around project={project} at={w.last.place} />}
    </li>
  );
}

function Repeated({ r, projectOf }: { r: Repeat; projectOf: (session: string) => string | undefined }) {
  const advice = adviceOn({ projects: r.projects, files: r.alreadyIn.map((f) => ({ ...f, changed: Date.parse(f.changed) })), last: r.last ? Date.parse(r.last) : 0 });
  const days = !r.first ? "" : day(r.first) === day(r.last) ? day(r.last) : `${day(r.first)} to ${day(r.last)}`;
  return (
    <li className="found-words">
      <div className="when">
        <Tally n={r.sessions} />
        <b>{plural(r.sessions, "session")}</b>
        {r.agents.map((a) => (
          <span key={a.agent} className="quiet">
            {a.sessions} of {agentLabel(a.agent)}
          </span>
        ))}
      </div>
      <div className="words">
        <ul className="wordings">
          {r.wordings.map((w) => (
            <Worded key={w.text} w={w} project={r.projects.length === 1 ? r.projects[0].project : (projectOf(w.last.session) ?? null)} />
          ))}
          {r.moreWordings > 0 && <li className="quiet">and {plural(r.moreWordings, "other wording")}</li>}
        </ul>
        {days && (
          <p className="quiet">
            Typed {plural(r.times, "time")}, {days}
            {r.projects.length > 1 && `, in ${r.projects.map((p) => projectDisplayName(p.project)).join(", ")}`}
          </p>
        )}
        <div className="advice" data-known={advice.says !== null || undefined}>
          {advice.says && <p>{advice.says}</p>}
          {advice.quotes.map((q, i) => (
            <blockquote key={i}>{q}</blockquote>
          ))}
          <p>{advice.then}</p>
          {advice.copy && <CopyThis text={`- ${r.line}`} />}
        </div>
      </div>
    </li>
  );
}

export default function Repeats() {
  const { address, snap, names } = useShown();
  const { folders, sessions } = useMemo(() => {
    const all = look(snap, {}, null);
    const used = [...all.projects()].sort((a, b) => b.lastTs - a.lastTs).filter((p) => p.projectPath);
    return { folders: used.map((p) => [codeOf(p.projectPath), p.projectPath] as const), sessions: new Map(all.sessions().map((s) => [s.sessionId, s.projectPath])) };
  }, [snap]);
  const byCode = new Map(folders);
  const opened = address.section === "sessions" ? sessions.get(address.open ?? "") : byCode.get((address.section === "projects" && address.open) || "");
  const [project, setProject] = useState<string>(opened ?? byCode.get(address.project ?? "") ?? folders[0]?.[1] ?? ALL);
  const [result, setResult] = useState<Repeats | Refused | null>(null);
  const one = project === ALL ? null : project;
  const name = one ? (names.get(one) ?? projectDisplayName(one)) : "every project that allows it";

  const off = !!result && "refused" in result && result.refused === "ask_not_allowed";
  useEffect(() => {
    const stop = new AbortController();
    const read = () => void askLocal<Repeats>(`/repeats${one ? `?${new URLSearchParams({ project: one })}` : ""}`, stop.signal).then((r) => r && setResult(r));
    if (!off) read();
    const t = off ? setInterval(() => document.visibilityState === "visible" && read(), LOOK_AGAIN) : undefined;
    return () => {
      stop.abort();
      clearInterval(t);
    };
  }, [one, off]);

  let body: ReactNode;
  if (off) body = one ? <Off project={one} name={name} then="the list appears here" /> : <p role="status">No project allows searching its past sessions yet. Choose one above to see how to turn it on.</p>;
  else if (result && "refused" in result) body = <p role="alert">{whyNot(result)}</p>;
  else if (!result)
    body = (
      <p className="looking" role="status">
        <Mascot /> Reading the logs of {name}…
      </p>
    );
  else
    body = (
      <>
        <p role="status" className={result.repeats.length ? "off" : "none"}>
          {result.repeats.length ? plural(result.repeats.length, "instruction") : `You typed no instruction in ${SESSIONS} or more sessions of ${name}.`}
        </p>
        {result.repeats.length > 0 && (
          <ol className="answers">
            {result.repeats.map((r) => (
              <Repeated key={r.wordings[0].text} r={r} projectOf={(id) => sessions.get(id)} />
            ))}
          </ol>
        )}
        <Searched s={result.searched}>
          {result.pasted > 0 && `${plural(result.pasted, "message")} left out as pasted. `}
          {result.scripted > 0 && `${plural(result.scripted, "message")} left out as sent by a script. `}
          {HOW}
        </Searched>
      </>
    );

  return (
    <Dialog title="What you keep typing" className="asking repeating" onClose={() => leave({ over: null })}>
      <div className="intro">
        <p>Instructions that you typed in at least {SESSIONS} sessions. Saved in a file that the agent reads, each would be said once. agentmon never writes to those files.</p>
        <Select
          name="Project"
          value={one ? codeOf(one) : ALL}
          options={[...folders.map(([id, path]) => ({ id: id as string, label: names.get(path) ?? projectDisplayName(path) })), { id: ALL, label: "All that allow it" }]}
          onChange={(id) => {
            setResult(null);
            setProject(byCode.get(id) ?? ALL);
          }}
        />
      </div>
      {body}
    </Dialog>
  );
}
