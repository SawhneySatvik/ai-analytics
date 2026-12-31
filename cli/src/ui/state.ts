// Everything the dashboard remembers, and what each key and click does to it.
// Pure, so every path through it can be tested without a terminal.

import type { Key } from "ink";

import { GROUPINGS, RANGES, rangeFrom, SECTIONS, type Grouping, type RangeId, type SectionId } from "@core/explore";
import { SOURCE_ORDER } from "@core/models";
import type { Filters, Source } from "@core/types";
import { SCOPES } from "../args.js";
import type { Measure } from "@core/phrases";

export type ListId = "spend" | "sessions" | "projects";
export type Overlay = "help" | "health" | "find" | "link";

export interface ListState {
  /** Key of the chosen row. The first row when it is not in the list. */
  row: string | null;
  sort: string;
  query: string;
  /** The chosen row's own page, on windows too narrow for both. */
  open: boolean;
}

export interface State {
  section: SectionId;
  /** Null when `--from` gave a start of its own. */
  range: RangeId | null;
  source: Source | null;
  scope: (typeof SCOPES)[number];
  model: { key: string; label: string } | null;
  project: { key: string; label: string } | null;
  measure: Measure;
  grouping: Grouping;
  lists: Record<ListId, ListState>;
  card: number;
  /** The year or month on the cards, by its id. Null for the year that is due. */
  recap: string | null;
  /** First row shown, for pages longer than the window. */
  scroll: number;
  overlay: Overlay | null;
  /** Typing goes into the search of the current list. */
  typing: boolean;
  find: { query: string; row: number };
}

export type Message =
  | { do: "section"; id: SectionId }
  | { do: "sectionBy"; by: number }
  | { do: "range"; id: RangeId }
  | { do: "nextRange" }
  | { do: "recap"; id: string }
  | { do: "nextRecap" }
  | { do: "source"; id: Source | null }
  | { do: "nextSource" }
  | { do: "scope"; id: State["scope"] }
  | { do: "nextScope" }
  | { do: "measure" }
  | { do: "grouping"; id: Grouping }
  | { do: "sort"; id: string }
  | { do: "nextSort" }
  | { do: "across"; by: number }
  | { do: "move"; by: number }
  | { do: "row"; key: string }
  | { do: "open"; list: ListId; key: string }
  | { do: "enter" }
  | { do: "back" }
  | { do: "only"; what: "model" | "project"; key: string; label: string }
  | { do: "onlyThis" }
  | { do: "clear"; what?: "model" | "project" | "query" }
  | { do: "type"; text: string }
  | { do: "erase"; all?: boolean }
  | { do: "search" }
  | { do: "overlay"; id: Overlay }
  | { do: "card"; index: number }
  /** Something chosen in "find": go there, wherever we were. */
  | { do: "pick"; go: Message }
  // Things only the app around it can do.
  | { do: "refresh" }
  | { do: "quit" }
  | { do: "save" }
  | { do: "show" }
  | { do: "copyPost" }
  | { do: "copyLink" };

/** What the last drawn screen offers, which decides where a move can go. */
export interface Stage {
  /** Keys of the rows in order, when the screen has a list. */
  rows: string[];
  page: number;
  /** The last row the page can start on. */
  maxScroll: number;
  cards: number;
  /** The years and months there are cards for, and the one on show. */
  recaps: readonly string[];
  recap: string;
  /** What choosing the current row in "find" does. */
  found: Message[];
  sorts: string[];
  /** The filter that would show only the chosen row. */
  only: Message | null;
  /** The detail is on screen next to the list. */
  split: boolean;
  /** An open page about something whose sessions can be listed. */
  within: boolean;
  /** The ways to cut the spending that this history has something for. */
  groupings: readonly Grouping[];
}
export const EMPTY_STAGE: Stage = { rows: [], page: 1, maxScroll: 0, cards: 0, recaps: [], recap: "", found: [], sorts: [], only: null, split: false, within: false, groupings: GROUPINGS.map((g) => g.id) };

export function startState(filters: Filters, from: string): State {
  const typed = from.toLowerCase();
  const list = (sort: string): ListState => ({ row: null, sort, query: "", open: false });
  return {
    section: "year",
    range: typed === "all" ? "all" : null,
    source: filters.source ?? null,
    scope: filters.scope ?? "all",
    model: null,
    project: null,
    measure: "cost",
    grouping: "model",
    lists: { spend: list("cost"), sessions: list("recent"), projects: list("cost") },
    card: 0,
    recap: null,
    scroll: 0,
    overlay: null,
    typing: false,
    find: { query: "", row: 0 },
  };
}

/** `custom` is where a period given on the command line starts. */
export const filtersOf = (s: State, custom: number | undefined): Filters => ({
  from: s.range ? rangeFrom(s.range) : custom,
  source: s.source ?? undefined,
  scope: s.scope,
  model: s.model?.key,
  project: s.project?.key,
});

export const listOf = (s: State): ListId | null => (s.section === "spend" || s.section === "sessions" || s.section === "projects" ? s.section : null);
const isFiltered = (s: State) => !!(s.model || s.project || s.source || s.scope !== "all");
const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));
const after = <T>(all: readonly T[], now: T, by = 1): T => all[(all.indexOf(now) + by + all.length) % all.length];

/** The amount on show and the order of the lists go together: dollars or tokens, never one of each. */
function measured(s: State, measure: Measure): State {
  const lists = { ...s.lists };
  for (const id of Object.keys(lists) as ListId[]) if (isMeasure(lists[id].sort)) lists[id] = { ...lists[id], sort: measure };
  return { ...s, measure, lists };
}
const isMeasure = (sort: string): sort is Measure => sort === "cost" || sort === "tokens";

export function update(s: State, m: Message, stage: Stage): State {
  const id = listOf(s);
  const list = id && s.lists[id];
  const setList = (change: Partial<ListState>, more: Partial<State> = {}): State => (id && list ? { ...s, ...more, lists: { ...s.lists, [id]: { ...list, ...change } } } : s);
  const go = (section: SectionId): State => ({ ...s, section, scroll: 0, overlay: null, typing: false });
  /** A change of what is counted starts the page from the top but keeps the chosen row. */
  const count = (change: Partial<State>): State => ({ ...s, scroll: 0, ...change });
  switch (m.do) {
    case "section":
      return go(m.id);
    case "sectionBy":
      return go(after(SECTIONS.map((x) => x.id), s.section, m.by));
    case "range":
      return count({ range: m.id });
    case "nextRange":
      return count({ range: s.range ? after(RANGES.map((r) => r.id), s.range) : "1d" });
    case "recap":
      return { ...go("year"), recap: m.id };
    case "nextRecap":
      return stage.recaps.length ? { ...s, recap: after(stage.recaps, stage.recap), scroll: 0 } : s;
    case "source":
      return count({ source: m.id });
    case "nextSource":
      return count({ source: after([null, ...SOURCE_ORDER], s.source) });
    case "scope":
      return count({ scope: m.id });
    case "nextScope":
      return count({ scope: after(SCOPES, s.scope) });
    case "measure":
      return measured(s, s.measure === "cost" ? "tokens" : "cost");
    case "grouping":
      return { ...s, grouping: m.id, lists: { ...s.lists, spend: { ...s.lists.spend, row: null, query: "", open: false } } };
    case "sort": {
      const next = setList({ sort: m.id });
      return isMeasure(m.id) ? measured(next, m.id) : next;
    }
    case "nextSort":
      return list && stage.sorts.length ? update(s, { do: "sort", id: after(stage.sorts, list.sort) }, stage) : s;
    case "across":
      if (s.section === "year") return stage.cards ? { ...s, card: (s.card + m.by + stage.cards) % stage.cards } : s;
      if (s.section === "spend" && !list?.open) return update(s, { do: "grouping", id: after(stage.groupings, s.grouping, m.by) }, stage);
      return list && !list.open && stage.sorts.length ? update(s, { do: "sort", id: after(stage.sorts, list.sort, m.by) }, stage) : s;
    case "move": {
      if (s.overlay === "find") return { ...s, find: { ...s.find, row: clamp(s.find.row + m.by, stage.found.length - 1) } };
      if (!list || s.overlay || (list.open && !stage.split)) return { ...s, scroll: clamp(s.scroll + m.by, stage.maxScroll) };
      if (!stage.rows.length) return s;
      const at = Math.max(0, stage.rows.indexOf(list.row ?? ""));
      return setList({ row: stage.rows[clamp(at + m.by, stage.rows.length - 1)] });
    }
    case "row":
      // A click on the row that is already chosen opens it.
      return m.key === (stage.rows.includes(list?.row ?? "") ? list!.row : stage.rows[0]) && !stage.split ? setList({ open: true }, { scroll: 0 }) : setList({ row: m.key }, { typing: false });
    case "open":
      return { ...go(m.list), lists: { ...s.lists, [m.list]: { ...s.lists[m.list], row: m.key, open: true, query: "" } } };
    case "enter":
      if (s.typing) return { ...s, typing: false };
      if (list?.open && stage.within && stage.only) return { ...update({ ...s, lists: { ...s.lists, sessions: { ...s.lists.sessions, row: null, query: "", open: false } } }, stage.only, stage), section: "sessions" };
      return list && stage.rows.length ? setList({ row: stage.rows.includes(list.row ?? "") ? list.row : stage.rows[0], open: true }, { scroll: 0 }) : s;
    case "back":
      if (s.overlay) return { ...s, overlay: null, scroll: 0 };
      if (list?.open) return setList({ open: false }, { scroll: 0 });
      if (s.typing || list?.query) return setList({ query: "" }, { typing: false });
      return s;
    case "only":
      return count({ [m.what]: { key: m.key, label: m.label } });
    case "onlyThis":
      return stage.only ? update(s, stage.only, stage) : s;
    case "clear":
      if (m.what === "query") return setList({ query: "" }, { typing: false });
      if (m.what) return count({ [m.what]: null });
      if (list?.query) return setList({ query: "" });
      return isFiltered(s) ? count({ model: null, project: null, source: null, scope: "all" }) : s;
    case "type":
      if (s.overlay === "find") return { ...s, find: { query: s.find.query + m.text, row: 0 } };
      return s.typing && list ? setList({ query: list.query + m.text }) : s;
    case "erase": {
      const cut = (q: string) => (m.all ? "" : [...q].slice(0, -1).join(""));
      if (s.overlay === "find") return { ...s, find: { query: cut(s.find.query), row: 0 } };
      return s.typing && list ? setList({ query: cut(list.query) }) : s;
    }
    case "search":
      return list ? setList({ open: false }, { typing: true }) : { ...s, overlay: "find", find: { query: "", row: 0 } };
    case "overlay":
      return { ...s, overlay: s.overlay === m.id ? null : m.id, typing: false, scroll: 0, find: { query: "", row: 0 } };
    case "card":
      return { ...s, card: m.index };
    case "pick": {
      const { go: to } = m;
      // A session or project may be outside the filters, and Year follows none of them.
      const from: State = { ...s, overlay: null, scroll: 0, ...(to.do === "open" ? { range: "all", source: null, scope: "all", model: null, project: null } : {}) };
      const counts = ["range", "source", "scope", "only"].includes(to.do) && s.section === "year";
      return update(to.do === "grouping" || counts ? { ...from, section: "spend" } : from, to, stage);
    }
    default:
      return s;
  }
}

/** True while letters are text and not commands. */
export const isTyping = (s: State) => s.typing || s.overlay === "find";

/** What a key means right now. */
export function keyMessage(s: State, input: string, key: Partial<Key>, stage: Stage): Message | null {
  if (key.eventType === "release") return null;
  if (key.ctrl) {
    if (input === "k" || input === "p") return { do: "overlay", id: "find" };
    if (input === "n") return { do: "move", by: 1 };
    if (input === "u" && isTyping(s)) return { do: "erase", all: true };
    if (input === "d" || input === "u") return { do: "move", by: (input === "d" ? 1 : -1) * Math.max(1, stage.page >> 1) };
    return null;
  }
  if (key.escape) return { do: "back" };
  if (key.downArrow) return { do: "move", by: 1 };
  if (key.upArrow) return { do: "move", by: -1 };
  if (key.pageDown) return { do: "move", by: stage.page };
  if (key.pageUp) return { do: "move", by: -stage.page };
  if (key.home) return { do: "move", by: -Infinity };
  if (key.end) return { do: "move", by: Infinity };
  if (s.overlay === "find") {
    if (key.return) {
      const go = stage.found[s.find.row];
      return go ? { do: "pick", go } : null;
    }
    if (key.backspace || key.delete) return { do: "erase" };
    return input && !key.tab && !key.meta ? { do: "type", text: input } : null;
  }
  if (s.typing) {
    if (key.return || key.tab) return { do: "enter" };
    if (key.backspace || key.delete) return { do: "erase" };
    return input && !key.meta ? { do: "type", text: input } : null;
  }
  if (s.overlay === "link" && key.return) return { do: "copyLink" };
  if (key.return) return s.overlay ? { do: "back" } : { do: "enter" };
  if (key.backspace || key.delete) return { do: "back" };
  if (key.meta) return null;
  if (key.tab) return { do: "sectionBy", by: key.shift ? -1 : 1 };
  if (key.rightArrow) return { do: "across", by: 1 };
  if (key.leftArrow) return { do: "across", by: -1 };
  const section = SECTIONS[Number(input) - 1];
  if (section) return { do: "section", id: section.id };
  const year = s.section === "year" && !s.overlay;
  switch (input) {
    case "q": return { do: "quit" };
    case "?": return { do: "overlay", id: "help" };
    case "i":
    case "!": return { do: "overlay", id: "health" };
    case ":": return { do: "overlay", id: "find" };
    case "/": return { do: "search" };
    case "j": return { do: "move", by: 1 };
    case "k": return { do: "move", by: -1 };
    case " ": return { do: "move", by: stage.page };
    case "g": return { do: "move", by: -Infinity };
    case "G": return { do: "move", by: Infinity };
    case "r": return { do: "refresh" };
    case "e": return year ? { do: "save" } : null;
    case "p": return year ? { do: "copyPost" } : null;
    case "l": return year ? { do: "overlay", id: "link" } : null;
    case "o": return year ? { do: "show" } : { do: "nextSort" };
  }
  if (year && !s.overlay && input === "d") return { do: "nextRecap" };
  // The rest change what is counted, which Year and the overlays do not follow.
  if (s.section === "year" || s.overlay) return null;
  switch (input) {
    case "d": return { do: "nextRange" };
    case "s": return { do: "nextSource" };
    case "c": return { do: "nextScope" };
    case "m": return { do: "measure" };
    case "f": return { do: "onlyThis" };
    case "x": return { do: "clear" };
  }
  return null;
}
