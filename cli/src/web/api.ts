// /api/v1: the same sessions and totals for other programs on this computer, read only.
// Described in docs/openapi.json, which is served next to it and checked by the tests.

import type { ServerResponse } from "node:http";
import { isAbsolute } from "node:path";

import { ask, openPlace, type Answers, type Place, type Searched, type Source as Spot } from "@core/ask";
import { AGENT_NAMES, HandoffError, handoff, HOW_TO_ALLOW, type Agent } from "@core/handoff";
import { plain, TOKENS } from "@core/handoff/brief";
import { allowedProjects, allowedSince } from "@core/handoff/consent";
import { removeSecrets } from "@core/handoff/secrets";
import { repeats, type Repeats } from "@core/repeats";
import { parseBoundary } from "@core/request";
import { totalTokens } from "@core/usage";
import type { Filters, SessionRecord, Snapshot, Source, TokenUsage } from "@core/types";
import { look, type Cut } from "@core/view";
import openapi from "../../../docs/openapi.json";
import { VERSION } from "../meta.js";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly more: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
const bad = (message: string) => new ApiError(400, "bad_request", message);

const AGENTS: Source[] = ["claude", "codex", "opencode", "serve"];
const GROUPS = ["day", "month", "model", "agent", "project"] as const;

/** The options an address may have. One we do not know is refused, or a typo would quietly give other numbers. */
function options(query: URLSearchParams, known: readonly string[]): (name: string) => string | null {
  for (const name of query.keys()) if (!known.includes(name)) throw bad(`There is no "${name.slice(0, 60)}" here. ${known.length ? `It takes ${known.join(", ")}.` : "It takes none."}`);
  return (name) => query.get(name);
}
function oneOf<T extends string>(name: string, value: string | null, all: readonly T[]): T | undefined {
  if (value === null) return undefined;
  if (all.includes(value as T)) return value as T;
  throw bad(`${name} must be one of ${all.join(", ")}.`);
}
function number(name: string, value: string | null, or: number, least: number, most: number): number {
  if (value === null) return or;
  const n = Number(value);
  if (/^\d+$/.test(value) && n >= least && n <= most) return n;
  throw bad(`${name} must be a whole number from ${least} to ${most}.`);
}
function moment(name: string, value: string | null, isEnd: boolean): number | undefined {
  const at = parseBoundary(value, isEnd);
  if (value !== null && at === undefined) throw bad(`${name} must be a date such as 2026-11-18, or a time such as 2026-11-18T09:00:00Z.`);
  return at;
}
const PERIOD = ["from", "to", "agent", "project"] as const;
const filtersOf = (get: (name: string) => string | null): Filters => ({
  from: moment("from", get("from"), false),
  to: moment("to", get("to"), true),
  source: oneOf("agent", get("agent"), AGENTS),
  project: get("project") ?? undefined,
});

const iso = (ms: number) => (ms > 0 ? new Date(ms).toISOString() : null);
const tokensOf = (u: TokenUsage) => ({ total: totalTokens(u), input: u.input, output: u.output, cacheWrite: u.cacheCreate, cacheRead: u.cacheRead });
const money = (r: { cost: number; unpriced: number }) => ({ usd: r.cost, unpricedTokens: r.unpriced });

const sessionOf = (s: SessionRecord) => ({
  id: s.sessionId,
  agent: s.source,
  title: s.title ? removeSecrets(plain(s.title)).text.replace(/\s+/g, " ").trim() : null,
  project: s.projectPath,
  startedAt: iso(s.firstTs),
  lastUsedAt: iso(s.lastTs),
  models: s.models.map((m) => ({ id: m.key, label: m.label })),
  prompts: s.userPromptCount,
  replies: s.messageCount,
  toolCalls: s.toolCallCount,
  tokens: tokensOf(s.usage),
  listPrice: money(s),
  handoffAllowed: !!allowedSince(s.projectPath),
});

const rowsBy = (cut: Cut, by: "model" | "agent") => [...cut.groups(by)].sort((a, b) => b.tokens - a.tokens);

function sessions(snap: Snapshot, query: URLSearchParams) {
  const get = options(query, [...PERIOD, "limit", "offset"]);
  const all = look(snap, filtersOf(get), null).sessions();
  const limit = number("limit", get("limit"), 50, 1, 200);
  const offset = number("offset", get("offset"), 0, 0, 1e9);
  return { sessions: all.slice(offset, offset + limit).map(sessionOf), total: all.length, limit, offset };
}

function find(snap: Snapshot, id: string): { s: SessionRecord; cut: Cut } {
  const cut = look(snap, {}, null).session(id);
  const s = cut.sessions().find((x) => x.sessionId === id);
  if (!s) throw new ApiError(404, "not_found", "There is no session with this id.");
  return { s, cut };
}

function session(snap: Snapshot, id: string, query: URLSearchParams) {
  options(query, []);
  const { s, cut } = find(snap, id);
  return {
    ...sessionOf(s),
    subagentReplies: s.subagentMessageCount,
    byModel: rowsBy(cut, "model").map((g) => ({ id: g.key, label: g.label, replies: g.replies, tokens: tokensOf(g.usage), listPrice: money(g) })),
    tools: cut.tools().map((t) => ({ name: t.name, calls: t.count })),
  };
}

function usage(snap: Snapshot, query: URLSearchParams) {
  const get = options(query, [...PERIOD, "by"]);
  const filters = filtersOf(get);
  const by = oneOf("by", get("by"), GROUPS);
  const view = look(snap, filters, null);
  const sum = view.summary();
  const reported = view.reported();
  const row = (key: string, label: string, tokens: number, beyond: number, usd: number) => ({ key, label, tokens, reported: beyond, usd });
  const rows = () => {
    if (by === "model" || by === "agent") return rowsBy(view, by).map((g) => row(g.key, g.label, g.tokens, g.reported, g.cost));
    if (by === "project") return view.projects().map((p) => row(p.projectPath, p.projectName, totalTokens(p.usage), 0, p.cost));
    const out = new Map<string, { tokens: number; reported: number; cost: number }>();
    for (const [date, d] of [...view.days()].sort(([a], [b]) => a.localeCompare(b))) {
      const key = by === "month" ? date.slice(0, 7) : date;
      const r = out.get(key) ?? out.set(key, { tokens: 0, reported: 0, cost: 0 }).get(key)!;
      r.tokens += d.tokens;
      r.reported += d.reported ?? 0;
      r.cost += d.cost;
    }
    return [...out].map(([key, r]) => row(key, key, r.tokens, r.reported, r.cost));
  };
  return {
    from: filters.from === undefined ? null : iso(filters.from),
    to: filters.to === undefined ? null : iso(filters.to),
    timezone: snap.timezone,
    tokens: { counted: sum.totalTokens, reported: reported.tokens, undated: reported.undated, total: view.tokens() },
    listPrice: { usd: sum.cost, unpricedTokens: view.messages.reduce((n, m) => n + (m.priced ? 0 : totalTokens(m.usage)), 0) },
    sessions: sum.sessionCount,
    replies: sum.messageCount,
    by: by ?? null,
    rows: by ? rows() : [],
  };
}

const STATUS = { "not-allowed": [403, "handoff_not_allowed"], none: [404, "no_log"], unknown: [404, "no_log"], itself: [409, "conflict"] } as const;

async function brief(snap: Snapshot, id: string, query: URLSearchParams) {
  const get = options(query, ["tokens"]);
  const tokens = number("tokens", get("tokens"), TOKENS.usual, TOKENS.least, TOKENS.most);
  const { s } = find(snap, id);
  if (s.source === "serve") throw new ApiError(404, "no_log", "agentmon serve keeps no text, so there is nothing to make a brief of.");
  try {
    const { brief: b } = await handoff(s.projectPath, { id, from: s.source, tokens });
    return { session: id, agent: s.source, text: b.text, tokens: b.tokens, secretsRemoved: b.removed };
  } catch (e) {
    if (!(e instanceof HandoffError)) throw e;
    const [status, code] = STATUS[e.why];
    if (code === "no_log") throw new ApiError(status, code, "The log of this session is gone, or nobody typed in it, so there is nothing to make a brief of.");
    throw new ApiError(status, code, e.message, code === "handoff_not_allowed" ? { project: s.projectPath, howToAllow: [`cd ${JSON.stringify(s.projectPath)}`, HOW_TO_ALLOW] } : {});
  }
}

// ── what was said ────────────────────────────────────────────────────────────

const TALKERS = Object.keys(AGENT_NAMES) as Agent[];
const agentsIn = (by: Searched["byAgent"]) => Object.entries(by).map(([agent, sessions]) => ({ agent, sessions }));
const spot = (s: Spot) => ({ agent: s.agent, session: s.session, at: iso(s.at), source: s.source, place: s.open });

const searchedIn = (s: Searched) => ({
  sessions: s.sessions,
  agents: agentsIn(s.byAgent),
  from: iso(s.from),
  to: iso(s.to),
  unreached: s.unreached && { sessions: s.unreached.sessions, from: iso(s.unreached.from), to: iso(s.unreached.to) },
  unread: s.unread,
});
const answersOf = (r: Answers) => ({
  question: r.question,
  project: r.project,
  answers: r.answers.map((a) => ({ ...spot(a), who: a.who, question: a.question, quote: a.quote, marks: a.marks, also: a.also.map(spot) })),
  searched: searchedIn(r.searched),
});
const repeatsOf = (r: Repeats) => ({
  projects: r.projects,
  repeats: r.repeats.map((x) => ({
    line: x.line,
    sessions: x.sessions,
    times: x.times,
    agents: agentsIn(x.byAgent),
    first: iso(x.first),
    last: iso(x.last),
    projects: x.projects,
    wordings: x.wordings.map((w) => ({ text: w.text, times: w.times, last: spot(w.last) })),
    moreWordings: x.more,
    alreadyIn: x.files.map((f) => ({ ...f, changed: iso(f.changed) })),
  })),
  pasted: r.pasted,
  scripted: r.scripted,
  searched: searchedIn(r.searched),
});
const placeIn = (p: Place) => ({ agent: p.agent, session: p.session, project: p.project, before: p.before, after: p.after, left: p.left, cut: p.cut, said: p.said.map((s) => ({ ...spot(s), who: s.who, question: s.question, text: s.text, exit: s.exit, here: s.here })) });

/** Questions are not written down anywhere, and neither are the answers. */
async function said(place: string, query: URLSearchParams) {
  const get = options(query, place ? ["project"] : ["project", "q", "agent", "from"]);
  const project = get("project");
  if (!project || !isAbsolute(project)) throw bad("project must be the full path of a project's folder, as /sessions gives it.");
  const q = get("q")?.trim();
  if (!place && !q) throw bad("q is missing: what to look for.");
  try {
    if (place) return placeIn(await openPlace(project, place));
    return answersOf(await ask(project, q!, { from: oneOf("agent", get("agent"), TALKERS), since: moment("from", get("from"), false) }));
  } catch (e) {
    if (!(e instanceof HandoffError)) throw e;
    if (e.why === "not-allowed") throw new ApiError(403, place ? "handoff_not_allowed" : "ask_not_allowed", e.message, { project, howToAllow: [`cd ${JSON.stringify(project)}`, HOW_TO_ALLOW] });
    throw place ? new ApiError(404, "not_found", e.message) : bad(e.message);
  }
}

/** Without a project it is every one that the person allows searching in. */
async function repeated(query: URLSearchParams) {
  const get = options(query, ["project", "from"]);
  const project = get("project");
  if (project !== null && !isAbsolute(project)) throw bad("project must be the full path of a project's folder, as /sessions gives it. Leave it out for all that allow searching.");
  const since = moment("from", get("from"), false);
  const dirs = project === null ? allowedProjects("ask") : [project];
  if (!dirs.length) throw new ApiError(403, "ask_not_allowed", "No project allows searching its past sessions. Only the person can allow it, in their own terminal, in the project's folder.", { howToAllow: [HOW_TO_ALLOW] });
  try {
    return repeatsOf(await repeats(dirs, { since }));
  } catch (e) {
    if (!(e instanceof HandoffError) || e.why !== "not-allowed") throw e;
    throw new ApiError(403, "ask_not_allowed", e.message, { project: project!, howToAllow: [`cd ${JSON.stringify(project)}`, HOW_TO_ALLOW] });
  }
}

// ── changes ──────────────────────────────────────────────────────────────────

const LOOK_EVERY = 2000;
const STILL_HERE = 15_000;
const MOST = 8;

/** What a session came to, so that one that changed can be told. */
const marks = (snap: Snapshot) => {
  const out = new Map<string, string>();
  for (const m of snap.messages) out.set(m.sessionId, `${(Number(out.get(m.sessionId)?.split(" ")[0]) || 0) + 1}`);
  for (const [id, s] of Object.entries(snap.sessionMeta)) out.set(id, `${out.get(id) ?? 0} ${s.lastTs} ${s.userPromptCount} ${s.title ?? ""}`);
  return out;
};

/** Tells whoever listens that sessions changed. Looks at the logs only while somebody does. */
function changes(load: () => Promise<Snapshot>) {
  const open = new Set<ServerResponse>();
  let was: { snap: Snapshot; marks: Map<string, string> } | null = null;
  let timer: NodeJS.Timeout | undefined;
  const send = (res: ServerResponse, event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const look = async () => {
    try {
      const snap = await load();
      if (was && was.snap !== snap) {
        const now = marks(snap);
        const changed = [...now].filter(([id, mark]) => was!.marks.get(id) !== mark).map(([id]) => id);
        was = { snap, marks: now };
        if (changed.length) for (const res of open) send(res, "change", { at: new Date().toISOString(), sessions: changed.slice(0, 200), more: Math.max(0, changed.length - 200) });
      } else was ??= { snap, marks: marks(snap) };
    } catch {
      /* a log that is being written; the next look will do */
    }
    if (open.size) timer = setTimeout(() => void look(), LOOK_EVERY);
    else was = null;
  };

  const mustHaveRoom = () => {
    if (open.size >= MOST) throw new ApiError(429, "too_many_streams", `${MOST} programs are listening already.`);
  };
  const listen = (res: ServerResponse): void => {
    open.add(res);
    const beat = setInterval(() => res.write(": still here\n\n"), STILL_HERE);
    res.once("close", () => {
      clearInterval(beat);
      open.delete(res);
      if (!open.size) clearTimeout(timer);
      if (!open.size) was = null;
    });
    send(res, "ready", { at: new Date().toISOString(), agentmon: VERSION });
    if (open.size === 1) void look();
  };
  return { mustHaveRoom, listen };
}

export interface Api {
  /** What the address answers, or `listen` for the one that stays open. Null when there is no such address. */
  answer: (path: string, query: URLSearchParams) => Promise<unknown> | "listen" | null;
  listen: (res: ServerResponse) => void;
  /** Described without a key, since it says nothing about anybody. */
  openapi: string;
}

export const ROOT = "/api/v1";

export function localApi(load: () => Promise<Snapshot>): Api {
  const { mustHaveRoom, listen } = changes(load);
  return {
    openapi: JSON.stringify(openapi),
    listen,
    answer(path, query) {
      const [what, id, extra] = path.slice(ROOT.length + 1).split("/");
      const name = id ? decodeURIComponent(id) : "";
      if (extra !== undefined) return null;
      if (what === "events" && !id) {
        options(query, []);
        mustHaveRoom();
        return "listen";
      }
      if (what === "sessions") return load().then((snap) => (name ? session(snap, name, query) : sessions(snap, query)));
      if (what === "usage" && !id) return load().then((snap) => usage(snap, query));
      if (what === "ask") return said(name, query);
      if (what === "repeats" && !id) return repeated(query);
      if (what === "handoff" && name) return load().then((snap) => brief(snap, name, query));
      return null;
    },
  };
}
