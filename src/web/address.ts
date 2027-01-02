// Where you are in the dashboard, as an address. The section is the path; what is
// being counted and what is open go after the #, which a browser never sends, so
// not even the hosted site learns what someone looks at. Every change is a step in
// the browser's history: Back, reload and bookmarks all work.
//
// A project goes in as a short code made from its folder, never as the folder: an
// address gets pasted into chats.

import { GROUPINGS, isRange, rangeBefore, rangeFrom, SECTIONS, type Grouping, type RangeId, type SectionId } from "../lib/explore";
import { SOURCE_ORDER } from "../lib/models";
import type { Measure } from "../lib/phrases";
import { parseBoundary } from "../lib/request";
import type { Filters, Source } from "../lib/types";

export type Days = [from: string, to: string];

export interface Address {
  section: SectionId;
  /** What is counted. These stay when the section changes. */
  range: RangeId;
  /** Days picked in a chart. They win over the range. */
  days: Days | null;
  agent: Source | null;
  who: "all" | "main" | "subagent";
  model: string | null;
  project: string | null;
  measure: Measure;
  /** Set by the demo button, so that a link to the demo opens it. */
  demo: boolean;
  /** What is on show. These belong to one section. */
  by: Grouping;
  sort: string | null;
  find: string;
  open: string | null;
  year: string | null;
  card: string | null;
  size: string | null;
  /** A friend's year, as it is in their link. */
  vs: string | null;
  /** A page over the page. */
  over: Over | null;
  /** A place in a session, for `ask`: the start of its id and a time. */
  at: string | null;
}
export const OVERS = ["coverage", "link", "keys", "add", "handoff", "ask", "repeats"] as const;
export type Over = (typeof OVERS)[number];

export const HOME: Address = {
  section: "year",
  range: "all", days: null, agent: null, who: "all", model: null, project: null, measure: "cost", demo: false,
  by: "model", sort: null, find: "", open: null, year: null, card: null, size: null, vs: null, over: null, at: null,
};
const SHOWN = ["by", "sort", "find", "open", "year", "card", "size", "vs", "over", "at"] as const;

/** What the old dashboard's pages became. Also used by the hosted site's redirects. */
export const MOVED: Record<string, SectionId> = {
  overview: "spend", sources: "spend", models: "spend", tools: "habits", cache: "spend", activity: "habits", share: "year",
};

const isSection = (s: string): s is SectionId => SECTIONS.some((x) => x.id === s);
const oneOf = <T extends string>(v: string | null, all: readonly T[], or: T): T => (all.includes(v as T) ? (v as T) : or);
const DAYS = /^(\d{4}-\d\d-\d\d)(?:\.\.(\d{4}-\d\d-\d\d))?$/;
/** A day there is, which 30 February is not. */
const isDay = (day: string) => parseBoundary(day, false) !== undefined;

/** Anything unknown in an address is ignored, so an old bookmark still opens. */
export function parseAddress(path: string, hash: string): Address {
  const first = path.split("/").filter(Boolean)[0] ?? "";
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const text = (k: string) => q.get(k)?.slice(0, 200) || null;
  const range = q.get("range");
  const days = q.get("days")?.match(DAYS);
  return {
    section: isSection(first) ? first : (MOVED[first] ?? HOME.section),
    range: isRange(range) ? range : HOME.range,
    days: days && isDay(days[1]) && isDay(days[2] ?? days[1]) && days[1] <= (days[2] ?? days[1]) ? [days[1], days[2] ?? days[1]] : null,
    agent: oneOf<Source | "">(q.get("agent"), SOURCE_ORDER, "") || null,
    who: oneOf(q.get("who"), ["all", "main", "subagent"], "all"),
    model: text("model"),
    project: text("project"),
    measure: oneOf(q.get("in"), ["cost", "tokens"], "cost"),
    demo: q.has("demo"),
    by: oneOf(q.get("by"), GROUPINGS.map((g) => g.id), HOME.by),
    sort: text("sort"),
    find: text("find") ?? "",
    open: text("open"),
    year: text("year"),
    card: text("card"),
    size: text("size"),
    vs: q.get("vs")?.slice(0, 4000) || null,
    over: oneOf<Over | "">(q.get("over"), OVERS, "") || null,
    at: q.get("at")?.match(/^[\w-]{6,80}(?:@(?:\d{4}-\d\d-\d\dT)?\d\d:\d\d)?$/)?.[0] ?? null,
  };
}

export function formatAddress(a: Address): string {
  const q = new URLSearchParams();
  const put = (k: string, v: string | null, or: string | null = null) => v && v !== or && q.set(k, v);
  if (a.demo) q.set("demo", "1");
  put("range", a.range, HOME.range);
  if (a.days) put("days", a.days[0] === a.days[1] ? a.days[0] : a.days.join(".."));
  put("agent", a.agent);
  put("who", a.who, HOME.who);
  put("model", a.model);
  put("project", a.project);
  put("in", a.measure, HOME.measure);
  put("by", a.by, HOME.by);
  for (const k of SHOWN) if (k !== "by") put(k, a[k]);
  const hash = q.toString();
  return `/${a.section}${hash ? `#${hash}` : ""}`;
}

/** The address after a change. Another section starts afresh, but counts the same things. */
export function moved(a: Address, change: Partial<Address>): Address {
  const other = change.section !== undefined && change.section !== a.section;
  const shown = other ? Object.fromEntries(SHOWN.map((k) => [k, HOME[k]])) : {};
  return { ...a, ...shown, ...("over" in change ? { at: null } : {}), ...change };
}

export const NO_FILTERS = { range: "all", days: null, agent: null, who: "all", model: null, project: null } as const satisfies Partial<Address>;
export const isFiltered = (a: Address) => (Object.keys(NO_FILTERS) as (keyof typeof NO_FILTERS)[]).some((k) => a[k] !== NO_FILTERS[k]);

/** A short code for a folder: the same for the same folder, and no way back to its name. */
export function codeOf(path: string): string {
  let [a, b] = [0x811c9dc5, 0x1b873593];
  for (let i = 0; i < path.length; i++) {
    a = Math.imul(a ^ path.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ path.charCodeAt(i), 0x85ebca6b);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** What to count, and the period to compare it with. `folder` finds a project by its code. */
export function filtersOf(a: Address, folder: (code: string) => string | undefined, now: number): { filters: Filters; before: { from: number; to: number } | null } {
  return {
    filters: {
      from: a.days ? parseBoundary(a.days[0], false) : rangeFrom(a.range, now),
      to: a.days ? parseBoundary(a.days[1], true) : undefined,
      source: a.agent ?? undefined,
      scope: a.who,
      model: a.model ?? undefined,
      // A code that belongs to nothing here must not quietly count everything.
      project: a.project ? (folder(a.project) ?? "\0") : undefined,
    },
    before: a.days ? null : rangeBefore(a.range, now),
  };
}
