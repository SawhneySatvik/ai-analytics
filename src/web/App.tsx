// The dashboard: five sections, one row that says what is being counted, and the
// pages that open over them.

import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { RANGES, SECTIONS, type SectionId } from "../lib/explore";
import { relativeTime } from "../lib/format";
import { AUTHOR, GITHUB_REPO, PORTFOLIO } from "../lib/links";
import { SOURCE_ORDER, sourceLabel } from "../lib/models";
import { projectNames } from "../lib/phrases";
import { projectDisplayName } from "../lib/projectPath";
import { AUTO, LOOKS, THEME_KEY } from "../lib/themes";
import { fmtDay } from "../lib/tokenYear/words";
import { chartSpan, hasUse, look } from "../lib/view";
import { codeOf, filtersOf, isFiltered, NO_FILTERS, type Address } from "./address";
import { readComputer, useData } from "./data";
import { go, ShownContext, To, useAddress, type Shown } from "./nav";
import { Coverage, Finder, FIND_KEYS, Keys, lettersOn } from "./overlays";
import { Choice, Icon, Mascot, Segmented, Select } from "./parts";
import { Habits, Projects, Sessions, Spend } from "./sections";

const Year = lazy(() => import("./Year"));
const Connect = HOSTED ? lazy(() => import("./Connect")) : () => null;
// It asks the command for the text of a session, which the site has no way to.
const Ask = HOSTED ? () => null : lazy(() => import("./Ask"));
const Repeats = HOSTED ? () => null : lazy(() => import("./Repeats"));
const Handoff = HOSTED ? () => null : lazy(() => import("./Handoff"));
const More = HOSTED ? lazy(() => import("./More")) : () => null;
const hosted = HOSTED ? () => import("./hosted") : null;

const TAB_ICONS: Record<SectionId, string> = {
  year: "M3 14V8M6.5 14V3M10 14V6M13.5 14v-4",
  spend: "M8 1.5v13M11.5 4.5C11 3.3 9.800 2.800 8 2.800c-2 0-3.400.9-3.400 2.500 0 3.600 7 1.600 7 5.300 0 1.700-1.500 2.600-3.600 2.600-2 0-3.300-.7-3.800-2",
  sessions: "M2.500 3.500h11v7.500h-6L4.500 13.500V11h-2z",
  projects: "M1.500 13V3h4.800l1.600 2h6.600v8z",
  habits: "M2.500 3.500h11v10h-11zM2.500 7h11M5.500 1.500v3M10.500 1.500v3",
};

function Tabs({ className, icons = false }: { className: string; icons?: boolean }) {
  const { section } = useAddress();
  return (
    <nav className={className} aria-label="Sections">
      {SECTIONS.map((s) => (
        <To key={s.id} to={{ section: s.id }} title={s.about} aria-current={s.id === section ? "page" : undefined}>
          {icons && (
            <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
              <path d={TAB_ICONS[s.id]} />
            </svg>
          )}
          {s.name}
        </To>
      ))}
    </nav>
  );
}

function useTheme(): [string, (id: string) => void] {
  const [id, setId] = useState(() => document.documentElement.dataset.theme ?? AUTO);
  return [
    id,
    (next) => {
      if (next === AUTO) delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // It lasts until the page is closed, then.
      }
      setId(next);
    },
  ];
}

/** Files are handed over once, and only a folder can be read again. */
function useAgain(): boolean {
  const { from, readAt } = useData();
  const [can, setCan] = useState(!HOSTED);
  useEffect(() => void hosted?.().then((h) => setCan(h.canReadAgain())), [from, readAt]);
  return can;
}

/** Everything that is not needed all the time. */
function Menu() {
  const [theme, setTheme] = useTheme();
  const { from } = useData();
  const hide = () => document.getElementById("menu")?.hidePopover();
  return (
    <>
      <button type="button" className="icon-button" popoverTarget="menu" aria-label="More">
        <Icon name="more" />
      </button>
      <div id="menu" popover="auto" className="menu" onClick={(e) => (e.target as Element).closest("a, button") && hide()}>
        <To to={{ over: "coverage" }}>What the numbers cover</To>
        <To to={{ section: "year", over: "link" }}>A link to your year</To>
        <To to={{ over: "keys" }}>Keys</To>
        <a href={GITHUB_REPO} target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
        {HOSTED && from !== "demo" && (
          <>
            <hr />
            <To to={{ over: "add" }}>Add another folder</To>
            <button type="button" onClick={() => void hosted!().then((h) => h.forget())}>
              Forget what was read here
            </button>
          </>
        )}
        <hr />
        <fieldset className="looks">
          <legend>Look</legend>
          {[{ id: AUTO, name: "Same as this computer", colors: null }, ...LOOKS].map((l) => (
            <label key={l.id}>
              <input type="radio" name="look" checked={theme === l.id} onChange={() => setTheme(l.id)} />
              <i data-look={l.id} aria-hidden="true" />
              {l.name}
            </label>
          ))}
        </fieldset>
      </div>
    </>
  );
}

/** What is counted. Every section but Year answers to it. */
function Filters({ agents, helpers, labels }: { agents: string[]; helpers: boolean; labels: { model?: string; project?: string } }) {
  const a = useAddress();
  const chips: [keyof Address, string][] = [];
  if (a.days) chips.push(["days", a.days[0] === a.days[1] ? fmtDay(a.days[0]) : `${fmtDay(a.days[0])} to ${fmtDay(a.days[1])}`]);
  if (a.model) chips.push(["model", labels.model ?? a.model]);
  if (a.project) chips.push(["project", labels.project ?? "A project that is not here"]);
  return (
    <div className="filters" role="group" aria-label="What is counted">
      <Choice name="Period" none="Picked days" value={a.days ? null : a.range} options={RANGES.map((r) => ({ id: r.id, label: r.label, short: r.id === "1d" ? "Today" : r.id === "all" ? "All" : r.id }))} onChange={(range) => go({ range, days: null })} />
      {(agents.length > 1 || a.agent) && <Select name="Agent" value={a.agent ?? "all"} options={[{ id: "all", label: "All agents" }, ...agents.map((id) => ({ id, label: sourceLabel(id as never) }))]} onChange={(id) => go({ agent: id === "all" ? null : (id as Address["agent"]) })} />}
      {(helpers || a.who !== "all") && <Select name="Main agent or subagents" value={a.who} options={[{ id: "all", label: "With subagents" }, { id: "main", label: "Main agent only" }, { id: "subagent", label: "Subagents only" }]} onChange={(who) => go({ who })} />}
      {chips.map(([key, text]) => (
        <button key={key} type="button" className="chip" onClick={() => go({ [key]: null })}>
          <span className="off">Stop counting only </span>
          {text}
          <Icon name="close" />
        </button>
      ))}
      {isFiltered(a) && (
        <button type="button" className="text-button" onClick={() => go({ ...NO_FILTERS })}>
          Clear
        </button>
      )}
      <Segmented name="Show" className="measure" value={a.measure} options={[{ id: "cost", label: "List price" }, { id: "tokens", label: "Tokens" }]} onChange={(measure) => go({ measure })} />
    </div>
  );
}

/** Says what went wrong in place of what could not be drawn, and leaves everything around it alone. */
export class Guard extends Component<{ children: ReactNode; at: string }, { failed: string | null; at: string }> {
  state = { failed: null as string | null, at: this.props.at };
  static getDerivedStateFromError = (e: unknown) => ({ failed: e instanceof Error ? e.message : String(e) });
  static getDerivedStateFromProps = (p: { at: string }, s: { at: string }) => (p.at === s.at ? null : { failed: null, at: p.at });
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="empty tall">
        <Mascot />
        <h1>This page could not be drawn</h1>
        <p>{this.state.failed}</p>
        <button type="button" className="button" onClick={() => location.reload()}>
          Load it again
        </button>
      </div>
    );
  }
}

function Opening() {
  const { progress, error } = useData();
  const share = progress?.total ? progress.done / progress.total : null;
  return (
    <main className="opening">
      <Mascot />
      <h1>{error ? "Your logs could not be read" : "Reading your logs"}</h1>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" className="button main" onClick={() => void readComputer()}>
            Try again
          </button>
        </>
      ) : (
        <>
          <progress value={share ?? undefined} max={1} aria-label="Reading your logs" />
          <p className="quiet">The first time can take a minute. After that only new logs are read.</p>
        </>
      )}
    </main>
  );
}

const useNow = (every: number): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
};
function ReadAt() {
  const { readAt, from } = useData();
  const now = useNow(20_000);
  if (from === "demo") return <>Invented data.</>;
  const minutes = Math.round((now - readAt) / 60_000);
  return <>Logs read {minutes < 1 ? "just now" : relativeTime(readAt)}.</>;
}

export function App() {
  const data = useData();
  const address = useAddress();
  const { snap } = data;
  const [finding, setFinding] = useState(false);
  const again = useAgain();
  const readAgain = useCallback(() => void (hosted ? hosted().then((h) => h.readAgain()) : readComputer()), []);

  const { range, days, agent, who, model, project } = address;
  const folders = useMemo(() => {
    const paths = [...new Set(snap?.messages.map((m) => m.projectPath))];
    return { byCode: new Map(paths.map((p) => [codeOf(p), p])), names: projectNames(paths.map((p) => ({ projectPath: p, projectName: projectDisplayName(p) }))) };
  }, [snap]);
  const agents = useMemo(() => SOURCE_ORDER.filter((s) => snap?.messages.some((m) => m.source === s) || (s === "claude" && snap?.reported?.days.length)), [snap]);
  const helpers = useMemo(() => !!snap?.messages.some((m) => m.isSidechain), [snap]);
  const view = useMemo(() => {
    if (!snap) return null;
    const { filters, before } = filtersOf({ range, days, agent, who, model, project } as Address, (code) => folders.byCode.get(code), data.readAt);
    return look(snap, filters, before);
  }, [snap, folders, range, days, agent, who, model, project, data.readAt]);
  const shown = useMemo((): Shown | null => {
    if (!snap || !view) return null;
    const period = days ? "These days" : RANGES.find((r) => r.id === range)!.label;
    return { address, view, snap, period, span: chartSpan(view), names: folders.names };
  }, [address, view, snap, days, range, folders]);

  const { section, over } = address;
  const name = SECTIONS.find((s) => s.id === section)!.name;
  useEffect(() => {
    document.title = `${name} · agentmon`;
  }, [name]);

  // Coming back to the page after a while brings the numbers up to date.
  useEffect(() => {
    if (HOSTED) return;
    const back = () => document.visibilityState === "visible" && Date.now() - data.readAt > 60_000 && data.state === "ready" && readAgain();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [data.readAt, data.state, readAgain]);

  useEffect(() => {
    if (!snap) return;
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        return setFinding((f) => !f);
      }
      const typing = (e.target as Element).closest?.("input:not([type=radio],[type=checkbox],[type=range]), select, textarea, dialog");
      if (typing || e.metaKey || e.ctrlKey || e.altKey || !lettersOn()) return;
      const act: Record<string, () => void> = {
        "/": () => document.getElementById("search")?.focus(),
        m: () => section !== "year" && go({ measure: address.measure === "cost" ? "tokens" : "cost" }),
        x: () => go({ ...NO_FILTERS }),
        r: () => again && readAgain(),
        i: () => go({ over: "coverage" }),
        "?": () => go({ over: "keys" }),
      };
      SECTIONS.forEach((s, i) => (act[i + 1] = () => go({ section: s.id })));
      if (!Object.hasOwn(act, e.key)) return;
      e.preventDefault();
      act[e.key]();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [snap, section, address.measure, again, readAgain]);

  if (data.state === "connect") return <Suspense><Connect /></Suspense>;
  if (!shown || !snap) return <Opening />;

  const pages: Record<SectionId, ReactNode> = { year: <Year />, spend: <Spend />, sessions: <Sessions />, projects: <Projects />, habits: <Habits /> };
  const mark = (
    <>
      <Mascot /> agentmon
    </>
  );
  return (
    <ShownContext value={shown}>
      <a className="skip" href="#main" onClick={(e) => (e.preventDefault(), document.getElementById("main")?.focus())}>
        Skip to the numbers
      </a>
      <header className="top">
        <div>
          {HOSTED ? (
            <a className="mark" href="/">
              {mark}
            </a>
          ) : (
            <To className="mark" to={{ section: "year" }}>
              {mark}
            </To>
          )}
          <Tabs className="tabs" />
          <button type="button" className="find-button" onClick={() => setFinding(true)} aria-label={`Find ${FIND_KEYS}`}>
            <Icon name="find" />
            <span>Find</span> <kbd>{FIND_KEYS}</kbd>
          </button>
          {again && (
            <button type="button" className="icon-button" onClick={readAgain} disabled={data.busy} data-busy={data.busy || undefined} aria-label="Read the logs again" title="Read the logs again">
              <Icon name="again" />
            </button>
          )}
          <Menu />
        </div>
      </header>
      <main id="main" tabIndex={-1} data-section={section}>
        {data.error && (
          <p className="warning" role="alert">
            {data.error}
          </p>
        )}
        {HOSTED && data.from !== "demo" && (
          <Suspense>
            <More />
          </Suspense>
        )}
        {data.from === "demo" && (
          <p className="demo">
            These people and projects are invented.{" "}
            {HOSTED && (
              <button type="button" className="text-button" onClick={() => (go({ demo: false }, true), void hosted!().then((h) => h.start(false)))}>
                Count your own
              </button>
            )}
          </p>
        )}
        {section !== "year" && hasUse(snap) && <Filters agents={agents} helpers={helpers} labels={{ model: model ? (view!.messages.find((m) => m.model === model) ?? snap.messages.find((m) => m.model === model))?.modelLabel ?? view!.reported().models.find((m) => m.model === model)?.label : undefined, project: project ? folders.names.get(folders.byCode.get(project) ?? "") : undefined }} />}
        <Guard at={section}>
          <Suspense fallback={<div className="drawing" role="status" aria-label="Drawing your cards" />}>{pages[section]}</Suspense>
        </Guard>
      </main>
      <footer className="foot">
        <p>
          <ReadAt /> {HOSTED ? "Counted in this browser, and never uploaded." : "Counted on this computer, and never uploaded."}{" "}
          <To to={{ over: "coverage" }}>What the numbers cover</To>
        </p>
        <p>
          Made by{" "}
          <a href={PORTFOLIO} target="_blank" rel="noreferrer">
            {AUTHOR}
          </a>
          . If it is useful,{" "}
          <a href={GITHUB_REPO} target="_blank" rel="noreferrer">
            a star helps others find it
          </a>
          .
        </p>
      </footer>
      <Tabs className="tab-bar" icons />
      {finding && <Finder snap={snap} readAgain={again ? readAgain : null} onClose={() => setFinding(false)} />}
      {over === "coverage" && <Coverage />}
      {over === "keys" && <Keys />}
      {over === "handoff" && (
        <Suspense>
          <Handoff />
        </Suspense>
      )}
      {over === "ask" && (
        <Suspense>
          <Ask />
        </Suspense>
      )}
      {over === "repeats" && (
        <Suspense>
          <Repeats />
        </Suspense>
      )}
    </ShownContext>
  );
}
