// Pages over the page: jump to anything, what the numbers cover, and the keys.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { Checkup } from "../lib/doctor";
import { RANGES, SECTIONS, SESSION_SORTS } from "../lib/explore";
import { matching, type Place, type Places } from "../lib/find";
import { allTokens, deletedEarlier, gapsIn, includedIn, NOTHING_MISSED, tokensLine, type Check } from "../lib/gaps";
import { sourceLabel } from "../lib/models";
import { byName, projectNames, sessionName, shortDay } from "../lib/phrases";
import { periodsIn } from "../lib/tokenYear/build";
import { called } from "../lib/tokenYear/period";
import { fmtDate, plural } from "../lib/tokenYear/words";
import type { Snapshot } from "../lib/types";
import { look } from "../lib/view";
import { dateKey } from "../lib/aggregate";
import { codeOf, NO_FILTERS, type Address } from "./address";
import { current, readCheckup } from "./data";
import { go, leave } from "./nav";
import { Dialog, Icon } from "./parts";

type Go = Partial<Address> | (() => void);

function placesIn(snap: Snapshot, readAgain: (() => void) | null): Places<Go> {
  const all = look(snap, {}, null);
  const names = projectNames(all.projects());
  const place = (kind: string, name: string, go: Go, note?: string, day?: string): Place<Go> => ({ kind, name, go, note, day });
  return {
    always: [
      ...SECTIONS.map((s) => place("Section", s.name, { section: s.id }, s.about)),
      place("Page", "What the numbers cover", { over: "coverage" }, "health, prices, the ledger"),
      place("Page", "Keys", { over: "keys" }, "help"),
      place("Page", "A link to your year", { section: "year", over: "link" }, "share"),
      ...(HOSTED ? [] : [place("Page", "Ask past sessions", { over: "ask" }, "search what was said"), place("Page", "What you keep typing", { over: "repeats" }, "repeated instructions")]),
      ...(readAgain ? [place("Action", "Read the logs again", readAgain, "refresh")] : []),
      place("Action", "Clear the filters", { ...NO_FILTERS }),
    ],
    rest: [
      ...periodsIn(snap).map((id) => place("Cards", called(id).heading, { section: "year", year: id })),
      ...RANGES.map((r) => place("Period", r.label, { range: r.id, days: null })),
      ...all.groups("agent").map((g) => place("Agent", g.label, { agent: g.key as Address["agent"] })),
      place("Agent", "All agents", { agent: null }),
      ...all.groupings().map((g) => place("Spend", byName(g.name), { section: "spend", by: g.id })),
      ...all.groups("model").map((g) => place("Model", g.label, { section: "spend", by: "model", open: g.key })),
      ...all.projects().map((r) => place("Project", names.get(r.projectPath)!, { ...NO_FILTERS, section: "projects", open: codeOf(r.projectPath) })),
      ...[...all.sessions()].sort(SESSION_SORTS[0].compare).map((s) => place("Session", sessionName(s), { ...NO_FILTERS, section: "sessions", open: s.sessionId }, names.get(s.projectPath), shortDay(s.lastTs))),
    ],
  };
}

const MOST = 60;

export function Finder({ snap, readAgain, onClose }: { snap: Snapshot; readAgain: (() => void) | null; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const places = useMemo(() => placesIn(snap, readAgain), [snap, readAgain]);
  const found = useMemo(() => matching(places, query), [places, query]);
  const shown = found.slice(0, MOST);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at, query]);
  const pick = (p: Place<Go> | undefined) => {
    if (!p) return;
    onClose();
    if (typeof p.go === "function") p.go();
    else go(p.go);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (step) {
      e.preventDefault();
      setAt(Math.max(0, Math.min(shown.length - 1, at + step)));
    } else if (e.key === "Enter") pick(shown[at]);
  };
  return (
    <Dialog title="Jump to anything" className="finder" onClose={onClose} bare>
      <div className="search">
        <Icon name="find" />
        <input
          role="combobox"
          aria-label="Jump to a section, project, session or model"
          aria-expanded
          aria-controls="found"
          aria-activedescendant={shown.length ? `found-${at}` : undefined}
          placeholder="A section, project, session or model"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={key}
        />
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <ul id="found" role="listbox" aria-label="Places" ref={list}>
        {shown.map((p, i) => (
          <li key={i} id={`found-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(p)}>
            <span className="kind">{p.kind}</span>
            <span className="cut">{p.name}</span>
            <span className="cut quiet">{p.note}</span>
            <span className="quiet">{p.day}</span>
          </li>
        ))}
      </ul>
      <p role="status" className="quiet">
        {found.length ? (found.length > MOST ? `The first ${MOST} of ${plural(found.length, "match", "matches")}. Keep typing to narrow it down.` : "") : `Nothing is called “${query}”.`}
      </p>
    </Dialog>
  );
}

// ── what the numbers cover ───────────────────────────────────────────────────

/** In a browser there is no command to ask, so this is worked out from what it was given. */
function checkupHere(snap: Snapshot): Checkup {
  const days = snap.messages.reduce<[number, number]>(([a, b], m) => (m.ts ? [Math.min(a, m.ts), Math.max(b, m.ts)] : [a, b]), [Infinity, 0]);
  const sources = [...new Set([...snap.messages.map((m) => m.source), ...(snap.reported?.days.length ? (["claude"] as const) : [])])];
  const gaps = gapsIn(snap);
  return {
    tokens: allTokens(snap),
    includes: includedIn(snap),
    replies: snap.messages.length,
    span: days[1] ? `${fmtDate(dateKey(days[0]))} to ${fmtDate(dateKey(days[1]))}` : null,
    groups: [
      { title: "What was read", checks: sources.map((s): Check => ({ state: "ok", label: sourceLabel(s), text: `${plural(snap.messages.filter((m) => m.source === s).length, "reply", "replies")} counted.` })) },
      { title: "What could be missing", checks: [...(gaps.length ? gaps : [NOTHING_MISSED]), deletedEarlier(snap), { state: "note", label: "OpenCode", text: "A browser cannot read its database.", detail: "npx agentmon@latest web counts it too." }] },
    ],
  };
}

const MARKS = { ok: "Fine", note: "Note", problem: "Problem" } as const;

export function Coverage() {
  const [report, setReport] = useState<Checkup | null>(() => (current().from === "computer" ? null : checkupHere(current().snap!)));
  const [failed, setFailed] = useState<string | null>(null);
  const waiting = !report;
  useEffect(() => {
    if (waiting) void readCheckup().then(setReport, (e: Error) => setFailed(e.message));
  }, [waiting]);
  return (
    <Dialog title="What the numbers cover" className="coverage" onClose={() => leave({ over: null })}>
      {report ? (
        <>
          <p>
            <b>{tokensLine(report)}</b>
            {report.span && `, ${report.span}`}. {report.includes}
          </p>
          {report.groups.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <ul className="checks">
                {g.checks.map((c, i) => (
                  <li key={i} data-state={c.state}>
                    <i>{MARKS[c.state]}</i>
                    <b>{c.label}</b>
                    <p>
                      {c.text} {c.detail && <span className="quiet">{c.detail}</span>}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <p role="status">{failed ?? "Checking your logs"}</p>
      )}
    </Dialog>
  );
}

// ── keys ─────────────────────────────────────────────────────────────────────

const LETTERS_KEY = "agentmon-letters";
/** Single letters are a trap for anyone who dictates, so they can be turned off. */
export const lettersOn = () => {
  try {
    return localStorage.getItem(LETTERS_KEY) !== "off";
  } catch {
    return true;
  }
};
const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
export const FIND_KEYS = mac ? "⌘K" : "Ctrl K";

const KEYS: [string, [string, string][]][] = [
  ["Always", [[FIND_KEYS, "jump to anything"], ["Esc", "close what is open"], ["↑ ↓", "walk along a list that has the focus"], ["← →", "walk along a chart that has the focus; Enter shows only those days"]]],
  ["Single keys", [["1 to 5", "go to a section"], ["/", "search this list"], ["m", "switch between list price and tokens"], ["x", "clear the filters"], ["r", "read the logs again"], ["i", "what the numbers cover"], ["?", "this page"]]],
];

export function Keys() {
  const [on, setOn] = useState(lettersOn);
  return (
    <Dialog title="Keys" onClose={() => leave({ over: null })}>
      {KEYS.map(([title, rows]) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl className="facts keys">
            {rows.map(([k, what]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <label className="check">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            try {
              localStorage.setItem(LETTERS_KEY, e.target.checked ? "on" : "off");
            } catch {
              // It stays on for the next visit.
            }
          }}
        />
        Use single keys
      </label>
    </Dialog>
  );
}
