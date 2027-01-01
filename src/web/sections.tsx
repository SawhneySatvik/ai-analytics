// Spend, Sessions, Projects and Habits. The words and the numbers are the ones the
// terminal shows; only the drawing is different.

import { useMemo, useState, type ReactNode } from "react";

import { GROUP_SORTS, GROUPINGS, PRIVATE_NAMES, PROJECT_SORTS, SESSION_SORTS, type Group } from "../lib/explore";
import { fmtCompact, fmtNum, fmtUSD } from "../lib/format";
import { isAgent, sourceLabel } from "../lib/models";
import { byName, capped, chartNote, clock, goneWords, groupNote, groupSize, habitWords, holdsReported, LOGS_GONE, logsOnly, NOUNS, price, priceWords, rowsNote, sessionLength, sessionName, sessionTimes, shortDay, spendWords, unpricedWords } from "../lib/phrases";
import { fmtDay, pct, plural } from "../lib/tokenYear/words";
import type { ProjectRecord, SessionRecord, Source } from "../lib/types";
import { totalTokens } from "../lib/usage";
import { chartSpan, hasUse, type Cut } from "../lib/view";
import { codeOf, isFiltered, NO_FILTERS, type Address } from "./address";
import { Bars, Calendar, HeatKey, Hours, Ranking, Replies, type RankRow } from "./charts";
import { List, useRows } from "./List";
import { go, To, useShown } from "./nav";
import { Choice, Mascot } from "./parts";

const pickDays = (from: string, to: string) => go({ days: [from, to] });

/** A fact with the amount it is about picked out. */
function stressed(fact: string): ReactNode {
  const [amount] = fact.match(/(At least )?\$?\d[\d,.]*[KMBT%]?/) ?? [];
  if (!amount) return fact;
  const at = fact.indexOf(amount);
  return (
    <>
      {fact.slice(0, at)}
      <em>{amount}</em>
      {fact.slice(at + amount.length)}
    </>
  );
}

/** The figure the page is about, what it is made of, and the facts beside it. */
export function Headline({ lead, note, madeOf, facts }: { lead: string; note?: ReactNode; madeOf?: string | null; facts?: ReactNode[] }) {
  return (
    <div className="headline">
      <h1>
        <b>{lead}</b> {note}
      </h1>
      {madeOf && <p className="includes">{madeOf}</p>}
      {!!facts?.length && (
        <ul>
          {facts.filter(Boolean).map((f, i) => (
            <li key={i}>{typeof f === "string" ? stressed(f) : f}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const Warning = ({ children }: { children: ReactNode }) => <p className="warning">{children}</p>;
const Unpriced = ({ tokens }: { tokens: number }) => (
  <Warning>
    {unpricedWords(tokens)} <To to={{ over: "coverage" }}>What the numbers cover</To>
  </Warning>
);

/** Nothing to show, and the way out. */
export function Nothing() {
  const { snap, address, view } = useShown();
  return (
    <div className="empty tall">
      <Mascot />
      {view.reported().days.length > 0 && address.section !== "year" ? (
        <>
          <h1>{LOGS_GONE}</h1>
          <p>{goneWords(view)}</p>
          <To className="button main" to={{ section: "spend", by: "model" }}>
            See them in Spend
          </To>
        </>
      ) : hasUse(snap) ? (
        <>
          <h1>Nothing was used in this view</h1>
          <p>Look at a longer period, or count everything again.</p>
          <button type="button" className="button main" onClick={() => go({ ...NO_FILTERS })} disabled={!isFiltered(address)}>
            Clear the filters
          </button>
        </>
      ) : (
        <>
          <h1>No history was found on this computer</h1>
          <p>agentmon counts the logs that Claude Code, Codex and OpenCode keep. Use one of them and come back.</p>
          <To className="button" to={{ over: "coverage" }}>
            See where agentmon looked
          </To>
        </>
      )}
    </div>
  );
}

// ── what a set of replies was made of ────────────────────────────────────────


function Parts({ title, rows, most }: { title: string; rows: { name: string; cost: number; tokens: number; unpriced: number; reported?: number }[]; most: number }) {
  const { address } = useShown();
  const list = capped(rows, most).map((r, i): RankRow => ({ id: `${i} ${r.name}`, name: r.name, value: r[address.measure], figures: [fmtCompact(r.tokens), price(r, r.tokens)], rest: r.rest }));
  return <Ranking title={title} heads={["Tokens", "List price"]} by={address.measure === "cost" ? 1 : 0} rows={list} />;
}
function MadeOf({ cut, by, most = 6 }: { cut: Cut; by: "model" | "kind"; most?: number }) {
  const { address } = useShown();
  const rows = [...cut.groups(by)].sort(GROUP_SORTS.find((s) => s.id === address.measure)!.compare);
  return <Parts title={by === "kind" ? "Kinds of token" : "Models"} rows={rows.map((g) => ({ ...g, name: g.label }))} most={most} />;
}
function InProjects({ cut }: { cut: Cut }) {
  const { address, names } = useShown();
  const rows = [...cut.projects()].sort(PROJECT_SORTS.find((s) => s.id === address.measure)!.compare);
  return <Parts title="Projects" rows={rows.map((x) => ({ name: names.get(x.projectPath) ?? x.projectName, cost: x.cost, unpriced: x.unpriced, tokens: totalTokens(x.usage) }))} most={6} />;
}
const Calls = ({ title, cut, most }: { title: string; cut: Cut; most: number }) => {
  const tools = cut.tools();
  return <Ranking title={title} heads={["Calls"]} rows={tools.slice(0, most).map((t) => ({ id: t.name, name: t.name, value: t.count, figures: [fmtNum(t.count)] }))} />;
};
const Helpers = ({ cut, most }: { cut: Cut; most: number }) => (
  <Ranking title="Subagents" heads={["Tokens"]} rows={cut.subagents().slice(0, most).map((h) => ({ id: h.agentType, name: h.agentType, value: h.tokens, figures: [fmtCompact(h.tokens)] }))} />
);

function Priced({ of, tokens, whole }: { of: { cost: number; unpriced: number; reported?: number }; tokens: number; whole?: number }) {
  const [strong, rest, share] = priceWords(of, tokens, whole);
  return (
    <p>
      <b>{strong}</b>
      {rest}
      <span className="quiet">{share}</span>
    </p>
  );
}
const Only = ({ to, children }: { to: Partial<Address>; children: ReactNode }) => (
  <button type="button" className="button" onClick={() => go({ ...to, open: null })}>
    {children}
  </button>
);

// ── Spend ────────────────────────────────────────────────────────────────────

/** Narrow everything to one row. Kinds of token split a reply, so they cannot be told apart that way. */
function onlyGroup(by: Address["by"], g: Group): Partial<Address> | null {
  if (by === "model") return { model: g.key };
  if (by === "agent") return { agent: g.key as Source };
  if (by === "who" && g.rest) return { who: "main" };
  return null;
}

function GroupPage({ g }: { g: Group }) {
  const { address, view } = useShown();
  const { by } = address;
  const only = view.groups(by).length > 1 ? onlyGroup(by, g) : null;
  const cut = by === "kind" ? null : view.group(by, g.key);
  const note = groupNote(by, g);
  return (
    <>
      <header>
        <h2>{g.label}</h2>
        <Priced of={g} tokens={g.tokens} whole={view.summary().cost} />
        {g.key !== "search" && g.key !== "whole" && <p>{groupSize(g)}</p>}
        {g.unpriced > 0 && g.unpriced < g.tokens && <Unpriced tokens={g.unpriced} />}
      </header>
      {note && <p className="quiet">{note}</p>}
      {cut && (
        <>
          {by !== "model" && <MadeOf cut={cut} by="model" />}
          <MadeOf cut={cut} by="kind" />
          <InProjects cut={cut} />
          {only && <Only to={only}>Count only {g.label}</Only>}
        </>
      )}
    </>
  );
}

export function Spend() {
  const { address, view, period, span } = useShown();
  const groups = view.groups(address.by);
  const s = view.summary();
  const said = useMemo(() => spendWords(view, period, address.measure), [view, period, address.measure]);
  // An address is for pasting, so a name that is somebody's own goes into it as a code.
  const list = { rows: groups, sorts: GROUP_SORTS, keyOf: (g: Group) => (g.rest || PRIVATE_NAMES.has(address.by) ? codeOf(g.key) : g.key), fields: (g: Group) => [g.label], rest: (g: Group) => g.rest };
  const { chosen } = useRows(address, list);
  if (!span) return <Nothing />;
  const total = address.measure === "cost" ? s.cost : holdsReported(address.by) ? view.tokens() : s.totalTokens;
  const note = rowsNote(view, address.by);
  const most = Math.max(...groups.map((g) => (g.rest ? 0 : g[address.measure])), 0);
  return (
    <>
      <Headline lead={said.lead} note={said.note} madeOf={address.measure === "tokens" ? said.includes : null} facts={[...said.facts, said.uncached, <To key="covers" to={{ over: "coverage" }}>What this covers</To>]} />
      {address.measure === "cost" && said.includes && <p className="includes">{said.includes}</p>}
      {said.unpriced > 0 && <Unpriced tokens={said.unpriced} />}
      <Bars note={chartNote(view, address.measure)} name={address.measure === "cost" ? "List price" : "Tokens"} days={view.days()} pick={chosen && groups.length > 1 ? { days: chosen.days, name: chosen.label, others: groups.length === 2 ? groups.find((g) => g !== chosen)!.label : "the rest" } : undefined} first={span[0]} last={span[1]} measure={address.measure} onPick={pickDays} />
      {note && <p className="includes">{note}</p>}
      <List
        {...list}
        noun={NOUNS[address.by]}
        nameOf={(g) => g.label}
        tools={<Choice name="Rows" value={address.by} options={GROUPINGS.filter((g) => g.id === address.by || view.groupings().includes(g)).map((g) => ({ id: g.id, label: byName(g.name), short: g.name }))} onChange={(by) => go({ by, open: null, find: "" })} />}
        columns={[
          { head: address.by === "who" ? "Agent" : NOUNS[address.by][0].replace(/^./, (c) => c.toUpperCase()), cell: (g) => g.label, sort: "name" },
          { head: "", from: "mid", grow: true, cell: (g) => !g.rest && <i className="bar" style={{ width: `${most ? (g[address.measure] / most) * 100 : 0}%` }} /> },
          { head: address.measure === "cost" ? "Price share" : "Token share", right: true, from: "mid", quiet: true, cell: (g) => (total ? pct(g[address.measure] / total).replace("under ", "<") : "") },
          { head: "Replies", right: true, from: "wide", quiet: true, cell: (g) => (g.replies || !g.reported ? fmtNum(g.replies) : "") },
          { head: "Tokens", right: true, cell: (g) => fmtCompact(g.tokens), sort: "tokens" },
          { head: "List price", right: true, cell: (g) => (g.key === "search" ? fmtUSD(g.cost) : price(g, g.tokens)), sort: "cost" },
        ]}
        detail={(g) => <GroupPage g={g} />}
      />
    </>
  );
}

/** What the rows that a search found come to. */
function sum(rows: (SessionRecord | ProjectRecord)[]): string {
  const total = rows.reduce((n, r) => ({ cost: n.cost + r.cost, unpriced: n.unpriced + r.unpriced, tokens: n.tokens + totalTokens(r.usage) }), { cost: 0, unpriced: 0, tokens: 0 });
  return `${fmtCompact(total.tokens)} tokens, ${price(total, total.tokens)}`;
}

// ── Sessions ─────────────────────────────────────────────────────────────────

const REPLIES = 100;

/** Every reply of a session, for looking up what a jump was. */
function EveryReply({ cut }: { cut: Cut }) {
  const [more, setMore] = useState(REPLIES);
  const rows = cut.messages;
  return (
    <details className="every">
      <summary>Every reply</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Model and tools</th>
            <th scope="col">Tokens</th>
            <th scope="col">List price</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, more).map((m, i) => (
            <tr key={i}>
              <td>{clock(m.ts)}</td>
              <td>
                {m.modelLabel}
                {m.isSidechain && <span className="quiet"> in {m.agentType ?? "a subagent"}</span>}
                {m.toolCalls.length > 0 && <span className="quiet">, {[...Map.groupBy(m.toolCalls, (t) => t)].map(([t, all]) => (all.length > 1 ? `${t} ×${all.length}` : t)).join(", ")}</span>}
              </td>
              <td>{fmtCompact(totalTokens(m.usage))}</td>
              <td>{m.priced ? fmtUSD(m.cost) : "no price"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > more && (
        <button type="button" className="button show-more" onClick={() => setMore(more + REPLIES * 5)}>
          Show {fmtNum(Math.min(REPLIES * 5, rows.length - more))} more of {fmtNum(rows.length - more)}
        </button>
      )}
    </details>
  );
}

function SessionPage({ s }: { s: SessionRecord }) {
  const { address, view, names } = useShown();
  const cut = view.session(s.sessionId);
  const tokens = totalTokens(s.usage);
  const replies = cut.replies();
  return (
    <>
      <header>
        <h2>{sessionName(s)}</h2>
        <p className="quiet">
          {names.get(s.projectPath) ?? s.projectName}, {sourceLabel(s.source)}. {sessionTimes(s)}
          {s.durationMs >= 60_000 && ` (${sessionLength(s)})`}
        </p>
        <Priced of={s} tokens={tokens} />
        <p>
          {fmtCompact(tokens)} tokens in {plural(s.messageCount, "reply", "replies")}
          {s.userPromptCount > 0 && ` to ${plural(s.userPromptCount, "prompt")}`}
        </p>
        {s.unpriced > 0 && s.unpriced < tokens && <Unpriced tokens={s.unpriced} />}
        {!HOSTED && isAgent(s.source) && (
          <p className="doors">
            <To className="button" to={{ open: s.sessionId, over: "handoff" }}>
              Hand this to another agent
            </To>
            <To className="button" to={{ open: s.sessionId, over: "ask" }}>
              Ask past sessions
            </To>
          </p>
        )}
      </header>
      {replies.length > 2 && (
        <section>
          <h3>Tokens, reply by reply</h3>
          <Replies values={replies} />
          <p className="quiet">Each reply reads the conversation so far, so they grow. A sharp drop is usually where it was shortened. The largest is {fmtCompact(Math.max(...replies))}.</p>
        </section>
      )}
      <MadeOf cut={cut} by="model" />
      <MadeOf cut={cut} by="kind" />
      <Calls title={`${fmtNum(s.toolCallCount)} tool calls`} cut={cut} most={8} />
      <Helpers cut={cut} most={8} />
      <EveryReply key={s.sessionId} cut={cut} />
      {!address.project && <Only to={{ project: codeOf(s.projectPath) }}>Count only {names.get(s.projectPath) ?? s.projectName}</Only>}
    </>
  );
}

export function Sessions() {
  const { view, names } = useShown();
  const rows = view.sessions();
  const s = view.summary();
  const said = spendWords(view, "");
  if (!rows.length) return <Nothing />;
  return (
    <>
      <Headline lead={plural(rows.length, "session")} note={`in ${plural(view.projects().length, "project")}`} facts={[plural(s.messageCount, "reply", "replies"), logsOnly(view) ?? `${fmtCompact(s.totalTokens)} tokens`, `${said.cost} at API list prices`]} />
      <List
        rows={rows}
        sorts={SESSION_SORTS}
        noun={["session", "sessions"]}
        keyOf={(x) => x.sessionId}
        nameOf={sessionName}
        sum={sum}
        fields={(x) => [x.title, x.projectPath, sourceLabel(x.source), ...x.models.map((m) => m.label)]}
        columns={[
          { head: "Session", cell: (x) => (x.title ? <span className="cut">{x.title}</span> : <span className="cut quiet">{sessionName(x)}</span>), grow: true },
          { head: "Project", cell: (x) => <span className="cut short">{names.get(x.projectPath) ?? x.projectName}</span>, from: "mid", quiet: true },
          { head: "Agent", cell: (x) => sourceLabel(x.source), from: "wide", quiet: true },
          { head: "Last used", cell: (x) => shortDay(x.lastTs), sort: "recent", quiet: true, right: true },
          { head: "Length", cell: sessionLength, sort: "length", right: true, from: "mid", quiet: true },
          { head: "Tokens", cell: (x) => fmtCompact(totalTokens(x.usage)), sort: "tokens", right: true, from: "mid" },
          { head: "List price", cell: (x) => price(x, totalTokens(x.usage)), sort: "cost", right: true },
        ]}
        detail={(x) => <SessionPage s={x} />}
      />
    </>
  );
}

// ── Projects ─────────────────────────────────────────────────────────────────

function ProjectPage({ r }: { r: ProjectRecord }) {
  const { address, view, names, span } = useShown();
  const cut = view.project(r.projectPath);
  const tokens = totalTokens(r.usage);
  const recent = [...cut.sessions()].sort(SESSION_SORTS[0].compare).slice(0, 5);
  const name = names.get(r.projectPath) ?? r.projectName;
  return (
    <>
      <header>
        <h2>{name}</h2>
        <p className="quiet path">{r.projectPath}</p>
        <Priced of={r} tokens={tokens} whole={view.summary().cost} />
        <p>
          {fmtCompact(tokens)} tokens in {plural(r.sessionCount, "session")}, {shortDay(r.firstTs)} to {shortDay(r.lastTs)}
        </p>
        {r.unpriced > 0 && r.unpriced < tokens && <Unpriced tokens={r.unpriced} />}
        {!HOSTED && (
          <p className="doors">
            <To className="button" to={{ over: "ask" }}>
              Ask past sessions
            </To>
            <To className="button" to={{ over: "repeats" }}>
              What you keep typing
            </To>
          </p>
        )}
      </header>
      {span && <Bars name={`${name}, ${address.measure === "cost" ? "list price" : "tokens"}`} days={cut.days()} first={span[0]} last={span[1]} measure={address.measure} height={96} onPick={pickDays} />}
      <MadeOf cut={cut} by="model" />
      <MadeOf cut={cut} by="kind" />
      <section>
        <h3>Latest sessions</h3>
        <ul className="recent">
          {recent.map((s) => (
            <li key={s.sessionId}>
              <To to={{ section: "sessions", open: s.sessionId }}>
                <span className="cut">{sessionName(s)}</span>
                <span className="quiet">{shortDay(s.lastTs)}</span>
                <span>{price(s, totalTokens(s.usage))}</span>
              </To>
            </li>
          ))}
        </ul>
      </section>
      {!address.project && <Only to={{ project: codeOf(r.projectPath) }}>Count only {name}</Only>}
    </>
  );
}

export function Projects() {
  const { address, view, names } = useShown();
  const rows = view.projects();
  if (!rows.length) return <Nothing />;
  const s = view.summary();
  const said = spendWords(view, "");
  const size = (r: ProjectRecord) => (address.measure === "cost" ? r.cost : totalTokens(r.usage));
  const most = Math.max(...rows.map(size));
  return (
    <>
      <Headline lead={plural(rows.length, "project")} facts={[plural(s.sessionCount, "session"), logsOnly(view) ?? `${fmtCompact(s.totalTokens)} tokens`, `${said.cost} at API list prices`]} />
      <List
        rows={rows}
        sorts={PROJECT_SORTS}
        noun={["project", "projects"]}
        keyOf={(r) => codeOf(r.projectPath)}
        nameOf={(r) => names.get(r.projectPath) ?? r.projectName}
        sum={sum}
        fields={(r) => [r.projectPath]}
        columns={[
          { head: "Project", cell: (r) => <span className="cut name">{names.get(r.projectPath) ?? r.projectName}</span>, sort: "name" },
          { head: "", from: "mid", grow: true, cell: (r) => <i className="bar" style={{ width: `${most ? (size(r) / most) * 100 : 0}%` }} /> },
          { head: "Sessions", right: true, from: "wide", quiet: true, cell: (r) => fmtNum(r.sessionCount) },
          { head: "Last used", right: true, from: "mid", quiet: true, cell: (r) => shortDay(r.lastTs), sort: "recent" },
          { head: "Tokens", right: true, cell: (r) => fmtCompact(totalTokens(r.usage)), sort: "tokens" },
          { head: "List price", right: true, cell: (r) => price(r, totalTokens(r.usage)), sort: "cost" },
        ]}
        detail={(r) => <ProjectPage r={r} />}
      />
    </>
  );
}

// ── Habits ───────────────────────────────────────────────────────────────────

export function Habits() {
  const { address, view } = useShown();
  const h = view.habits();
  // Days that are only reported have no hours or price, so they are marked and not measured.
  const gone = new Map(view.reported().days.length ? [...view.days()].filter(([date, d]) => d.reported && !h.days.has(date)) : []);
  const span = chartSpan(view, undefined, new Map([...h.days, ...gone]));
  const left = logsOnly(view);
  if (!span || !h.busiest) return <Nothing />;
  const by = address.measure === "cost" ? "list price" : "tokens";
  const [first, ...rest] = habitWords(h, address.measure);
  const bold = (parts: string[]) => parts.map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t));
  return (
    <>
      <div className="headline">
        <h1>{bold(first)}</h1>
        <ul>
          {rest.map((parts, i) => (
            <li key={i}>{bold(parts)}</li>
          ))}
          {left && <li>{left}.</li>}
        </ul>
      </div>
      <section className="block">
        <header className="block-top">
          <h2>Every day, by {by}</h2>
          <HeatKey gone={gone.size > 0} />
        </header>
        <Calendar days={h.days} gone={gone} first={span[0]} last={span[1]} measure={address.measure} onPick={(day) => go({ section: "sessions", days: [day, day] })} open={(day) => <To to={{ section: "sessions", days: [day, day], open: null }}>See the sessions of {fmtDay(day)}</To>} />
      </section>
      <div className="pair">
        <section className="block">
          <h2>Hours of the week, by {by}</h2>
          <Hours grid={h.grid[address.measure]} measure={address.measure} />
        </section>
        <section className="block">
          <Calls title={`${fmtNum(view.summary().toolCallCount)} tool calls`} cut={view} most={10} />
          <Helpers cut={view} most={6} />
        </section>
      </div>
    </>
  );
}

