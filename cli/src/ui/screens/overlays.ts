// Pages that open over the current screen and leave it as it was.

import type { Checkup } from "@core/doctor";
import { GROUPINGS, RANGES, SECTIONS } from "@core/explore";
import { fmtCompact, fmtNum } from "@core/format";
import { SOURCE_ORDER, sourceLabel } from "@core/models";
import { LINK_PRIVACY, linkContents, NOT_IN_LINK } from "@core/share/contents";
import type { View } from "../../data.js";
import { CREDIT_LINE, STAR_LINE } from "../../meta.js";
import { BLANK, clean, clip, ends, fit, line, pad, span, widthOf, wrap, type Line } from "../line.js";
import type { Message, Stage } from "../state.js";
import { scrolled, windowStart } from "../table.js";
import type { Theme } from "../theme.js";
import { shortDay, type Screen } from "./common.js";
import { projectNames } from "./projects.js";
import { sessionName } from "./sessions.js";

interface Page {
  theme: Theme;
  width: number;
  height: number;
  scroll: number;
}

const titled = (p: Page, title: string, body: Line[], foot?: Line): Screen => {
  const page = scrolled(p.theme, body, p.scroll, p.width, p.height - 2 - (foot ? 2 : 0));
  return {
    lines: [ends(line(span(title, p.theme.strong)), line(span("Esc ", p.theme.key, { do: "back" }), span("close", p.theme.muted, { do: "back" })), p.width), BLANK, ...page.lines, ...(foot ? [BLANK, foot] : [])],
    stage: { page: Math.max(1, p.height - 3), maxScroll: page.maxScroll },
  };
};

const KEYS: [string, [string, string][]][] = [
  ["Anywhere", [["1 to 5, Tab", "go to a section"], ["Ctrl-K or :", "jump to any screen, project, session or model"], ["up, down, j, k", "move; Space and PgUp by a page, g and G to the ends"], ["Enter, Esc", "open, and go back"], ["r", "read the logs again"], ["!", "what the numbers cover and what they leave out"], ["q", "quit"]]],
  ["Lists", [["/", "search this list"], ["left, right", "change the sort, or on Spend what the rows are"], ["o", "sort by the next column"], ["f", "count only what is chosen, on every screen"], ["x", "clear the filters"]]],
  ["What is counted", [["d", "the period"], ["s", "which agent"], ["c", "main agent, subagents or both"], ["m", "dollars or tokens"]]],
  ["Year", [["left, right", "choose a card"], ["e, then o", "save it as images, then open them"], ["p", "copy the words to post with it"], ["l", "see what a link would hold, and copy one"]]],
];

export function help(p: Page): Screen {
  const width = 17;
  const body = KEYS.flatMap(([title, rows], i): Line[] => [
    ...(i ? [BLANK] : []),
    line(span(title, p.theme.muted)),
    ...rows.flatMap(([keys, what]) => wrap(line(span(keys.replace(/ /g, "\u00a0").padEnd(width - 1, "\u00a0"), p.theme.key), " ", what), p.width - 2, width)),
  ]);
  body.push(BLANK, ...wrap(line(span("The mouse works too: click a tab, a filter, a heading or a row. Hold Option or Shift to select text.", p.theme.muted)), p.width - 2), BLANK, ...wrap(line(span(STAR_LINE, p.theme.muted)), p.width - 2), ...wrap(line(span(CREDIT_LINE, p.theme.muted)), p.width - 2));
  return titled(p, "Keys", body);
}

export function health(p: Page, checkup: Checkup | null): Screen {
  if (!checkup) return titled(p, "What the numbers cover", [line(span("Checking your logs...", p.theme.muted))]);
  const mark = { ok: span("✓ ", p.theme.good), note: span("i ", p.theme.accent), problem: span("! ", p.theme.warn) };
  const label = Math.max(...checkup.groups.flatMap((g) => g.checks.map((c) => c.label.length))) + 2;
  const body = [
    ...wrap(line(span(`${fmtCompact(checkup.tokens)} tokens in ${fmtNum(checkup.replies)} replies`, p.theme.strong), checkup.span && span(`, ${checkup.span}`, p.theme.muted)), p.width - 2),
    ...checkup.groups.flatMap((g): Line[] => [
      BLANK,
      line(span(g.title, p.theme.muted)),
      ...g.checks.flatMap((c) => wrap(line({ ...mark[c.state], text: `${mark[c.state].text.trim()}\u00a0` }, `${c.label.replace(/ /g, "\u00a0").padEnd(label - 1, "\u00a0")} ${c.text}`, c.detail && span(` ${c.detail}`, p.theme.muted)), p.width - 2, label + 2)),
    ]),
  ];
  return titled(p, "What the numbers cover", body);
}

export function link(p: Page, url: string | null): Screen {
  if (!url) return titled(p, "Your link", [line("This year has nothing to put in a link yet.")]);
  const rows = linkContents(url);
  const label = Math.max(...rows.map((r) => r.label.length)) + 2;
  const body = [
    line(span("This is everything the link would hold:", p.theme.muted)),
    ...rows.flatMap((r) => wrap(line(span(r.label.replace(/ /g, "\u00a0").padEnd(label - 1, "\u00a0"), p.theme.muted), " ", r.text), p.width - 2, label)),
    BLANK,
    ...wrap(line(`${NOT_IN_LINK} ${LINK_PRIVACY}`), p.width - 2),
  ];
  return titled(p, "Your link", body, line(span("Enter ", p.theme.key, { do: "copyLink" }), span("copies it. Whoever opens it can put their year next to yours.", undefined, { do: "copyLink" })));
}

// ── jump to anything ─────────────────────────────────────────────────────────

export interface Place {
  kind: string;
  name: string;
  /** More to find it by, shown when there is room. */
  note?: string;
  go: Message;
}

/** Every place and setting there is. Before anything is typed only the first ones show. */
export function places(all: View): { always: Place[]; rest: Place[] } {
  const always: Place[] = [
    ...SECTIONS.map((s): Place => ({ kind: "Section", name: s.name, note: s.about, go: { do: "section", id: s.id } })),
    { kind: "Page", name: "What the numbers cover", note: "health, prices, the ledger", go: { do: "overlay", id: "health" } },
    { kind: "Page", name: "Keys", note: "help", go: { do: "overlay", id: "help" } },
    { kind: "Action", name: "Copy a link to your year", note: "share", go: { do: "overlay", id: "link" } },
    { kind: "Action", name: "Read the logs again", note: "refresh", go: { do: "refresh" } },
    { kind: "Action", name: "Clear the filters", go: { do: "clear" } },
    { kind: "Action", name: "Quit", go: { do: "quit" } },
  ];
  const names = projectNames(all.projects());
  const rest: Place[] = [
    ...RANGES.map((r): Place => ({ kind: "Period", name: r.label, go: { do: "range", id: r.id } })),
    ...SOURCE_ORDER.map((s): Place => ({ kind: "Agent", name: sourceLabel(s), go: { do: "source", id: s } })),
    { kind: "Agent", name: "All agents", go: { do: "source", id: null } },
    ...GROUPINGS.map((g): Place => ({ kind: "Spend", name: `By ${g.name.toLowerCase()}`, go: { do: "grouping", id: g.id } })),
    ...all.groups("model").map((g): Place => ({ kind: "Model", name: g.label, go: { do: "only", what: "model", key: g.key, label: g.label } })),
    ...all.projects().map((r): Place => ({ kind: "Project", name: names.get(r.projectPath)!, go: { do: "open", list: "projects", key: r.projectPath } })),
    ...all.sessions().map((s): Place => ({ kind: "Session", name: sessionName(s), note: `${s.projectName}, ${shortDay(s.lastTs)}`, go: { do: "open", list: "sessions", key: s.sessionId } })),
  ];
  return { always, rest };
}

/** How well `query` fits: together beats scattered, and early beats late. Minus infinity when it does not. */
export function score(query: string, text: string): number {
  const t = text.toLowerCase();
  const at = t.indexOf(query);
  if (at >= 0) return 1000 - at * 3 - (t.length - query.length) + (at === 0 || t[at - 1] === " " ? 50 : 0);
  let [from, run, sum] = [0, 0, 0];
  for (const ch of query) {
    const i = t.indexOf(ch, from);
    if (i < 0) return -Infinity;
    run = i === from ? run + 1 : 0;
    sum += 1 + run;
    from = i + 1;
  }
  return sum - from * 0.1;
}

const MOST = 200;
export function matching(p: { always: Place[]; rest: Place[] }, query: string): Place[] {
  const q = query.trim().toLowerCase();
  if (!q) return p.always;
  return [...p.always, ...p.rest]
    .map((place, i) => ({ place, i, score: Math.max(score(q, place.name), place.note ? score(q, place.note) - 200 : -Infinity) }))
    .filter((x) => x.score > -Infinity)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MOST)
    .map((x) => x.place);
}

export function find(p: Page, query: string, row: number, found: Place[]): Screen {
  const { theme, width, height } = p;
  const page = Math.max(1, height - 2);
  const at = Math.min(row, Math.max(0, found.length - 1));
  const start = windowStart(found.length, at, page);
  const lines: Line[] = [ends(line(span("› ", theme.key), clean(query), span("▏", theme.accent), !query && span("Type a screen, project, session or model", theme.muted)), line(span("Esc ", theme.key, { do: "back" }), span("close", theme.muted, { do: "back" })), width), BLANK];
  if (!found.length) lines.push(line(`Nothing is called “${clean(query)}”.`));
  const kind = 9;
  found.slice(start, start + page).forEach((x, i) => {
    const on = start + i === at;
    const name = clean(x.name);
    // What tells two sessions with one title apart keeps its place.
    const room = width - kind - 2;
    const note = x.note ? clip(clean(x.note), Math.max(Math.floor(room * 0.4), room - widthOf(name) - 2)) : "";
    lines.push(fit([{ text: on ? "› " : "  " }, { text: pad(x.kind, kind), style: theme.muted }, { text: clip(name, room - (note ? widthOf(note) + 2 : 0)) }, { text: note && `  ${note}`, style: theme.muted }], width, on ? { ...theme.chosen, bold: true } : undefined).map((s) => ({ ...s, click: { do: "pick" as const, go: x.go } })));
  });
  const stage: Partial<Stage> = { page, found: found.map((x) => x.go) };
  return { lines, stage };
}
