// Pages that open over the current screen and leave it as it was.

import type { Checkup } from "@core/doctor";
import { RANGES, SECTIONS, SESSION_SORTS } from "@core/explore";
import type { Place, Places } from "@core/find";
import { tokensLine } from "@core/gaps";
import { SOURCE_ORDER, sourceLabel } from "@core/models";
import { byName, projectNames, sessionName, shortDay } from "@core/phrases";
import { periodsIn } from "@core/tokenYear/build";
import { called } from "@core/tokenYear/period";
import { plural } from "@core/tokenYear/words";
import { LINK_PRIVACY, linkContents, NOT_IN_LINK } from "@core/share/contents";
import type { Snapshot } from "@core/types";
import type { View } from "../../data.js";
import { CREDIT_LINE, STAR_LINE } from "../../meta.js";
import { BLANK, clean, ends, fit, line, pad, span, widthOf, wrap, type Line } from "../line.js";
import type { Message, Stage } from "../state.js";
import { scrolled, windowStart } from "../table.js";
import type { Theme } from "../theme.js";
import type { Screen } from "./common.js";

interface Page {
  theme: Theme;
  width: number;
  height: number;
  scroll: number;
}

const titled = (p: Page, title: string, body: Line[], foot?: Line): Screen => {
  const page = scrolled(p.theme, body, p.scroll, p.width, p.height - 2 - (foot ? 2 : 0));
  return {
    lines: [line(span(title, p.theme.strong)), BLANK, ...page.lines, ...(foot ? [BLANK, foot] : [])],
    stage: { page: Math.max(1, p.height - 3), maxScroll: page.maxScroll },
  };
};

const KEYS: [string, [string, string][]][] = [
  ["Anywhere", [["1 to 5, Tab", "go to a section"], ["Ctrl-K or :", "jump to any screen, project, session or model"], ["up, down, j, k", "move; Space and PgUp by a page, g and G to the ends"], ["Enter, Esc", "open, and go back"], ["r", "read the logs again"], ["i or !", "what the numbers cover and what they leave out"], ["q", "quit"]]],
  ["Lists", [["/", "search this list"], ["left, right", "change the sort, or on Spend what the rows are"], ["o", "sort by the next column"], ["f", "count only what is chosen, on every screen"], ["x", "clear the filters"]]],
  ["What is counted", [["d", "the period"], ["s", "which agent"], ["c", "main agent, subagents or both"], ["m", "dollars or tokens"]]],
  ["Year", [["left, right", "choose a card"], ["d", "the year or one of its months"], ["e, then o", "save it as images, then open them"], ["p", "copy the words to post with it"], ["l", "see what a link would hold, and copy one"]]],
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
    ...wrap(line(span(tokensLine(checkup), p.theme.strong), checkup.span && span(`, ${checkup.span}`, p.theme.muted)), p.width - 2),
    ...(checkup.includes ? wrap(line(span(checkup.includes, p.theme.muted)), p.width - 2) : []),
    ...checkup.groups.flatMap((g): Line[] => [
      BLANK,
      line(span(g.title, p.theme.muted)),
      ...g.checks.flatMap((c) => wrap(line({ ...mark[c.state], text: `${mark[c.state].text.trim()}\u00a0` }, `${c.label.replace(/ /g, "\u00a0").padEnd(label - 1, "\u00a0")} ${c.text}`, c.detail && span(` ${c.detail}`, p.theme.muted)), p.width - 2, label + 2)),
    ]),
  ];
  return titled(p, "What the numbers cover", body);
}

export function link(p: Page, url: string | null): Screen {
  if (!url) return titled(p, "Your link", [line("There is nothing here to put in a link yet.")]);
  const rows = linkContents(url);
  const label = Math.max(...rows.map((r) => r.label.length)) + 2;
  const body = [
    line(span("This is everything the link would hold:", p.theme.muted)),
    ...rows.flatMap((r) => wrap(line(span(r.label.replace(/ /g, "\u00a0").padEnd(label - 1, "\u00a0"), p.theme.muted), " ", r.text), p.width - 2, label)),
    BLANK,
    ...wrap(line(`${NOT_IN_LINK} ${LINK_PRIVACY}`), p.width - 2),
  ];
  return titled(p, "Your link", body, line(span("Enter ", p.theme.key, { do: "copyLink" }), span("copies it. Whoever opens it can put theirs next to yours.", undefined, { do: "copyLink" })));
}

// ── jump to anything ─────────────────────────────────────────────────────────

/** Every place and setting there is. Before anything is typed only the first ones show. */
export function places(all: View, snap: Snapshot): Places<Message> {
  const always: Place<Message>[] = [
    ...SECTIONS.map((s): Place<Message> => ({ kind: "Section", name: s.name, note: s.about, go: { do: "section", id: s.id } })),
    { kind: "Page", name: "What the numbers cover", note: "health, prices, the ledger", go: { do: "overlay", id: "health" } },
    { kind: "Page", name: "Keys", note: "help", go: { do: "overlay", id: "help" } },
    { kind: "Action", name: "Copy a link to your year", note: "share", go: { do: "overlay", id: "link" } },
    { kind: "Action", name: "Read the logs again", note: "refresh", go: { do: "refresh" } },
    { kind: "Action", name: "Clear the filters", go: { do: "clear" } },
    { kind: "Action", name: "Quit", go: { do: "quit" } },
  ];
  const names = projectNames(all.projects());
  const rest: Place<Message>[] = [
    ...periodsIn(snap).map((id): Place<Message> => ({ kind: "Cards", name: called(id).heading, go: { do: "recap", id } })),
    ...RANGES.map((r): Place<Message> => ({ kind: "Period", name: r.label, go: { do: "range", id: r.id } })),
    ...SOURCE_ORDER.map((s): Place<Message> => ({ kind: "Agent", name: sourceLabel(s), go: { do: "source", id: s } })),
    { kind: "Agent", name: "All agents", go: { do: "source", id: null } },
    ...all.groupings().map((g): Place<Message> => ({ kind: "Spend", name: byName(g.name), go: { do: "grouping", id: g.id } })),
    ...all.groups("model").map((g): Place<Message> => ({ kind: "Model", name: g.label, go: { do: "only", what: "model", key: g.key, label: g.label } })),
    ...all.projects().map((r): Place<Message> => ({ kind: "Project", name: names.get(r.projectPath)!, go: { do: "open", list: "projects", key: r.projectPath } })),
    ...[...all.sessions()].sort(SESSION_SORTS[0].compare).map((s): Place<Message> => ({ kind: "Session", name: sessionName(s), note: s.projectName, day: shortDay(s.lastTs), go: { do: "open", list: "sessions", key: s.sessionId } })),
  ];
  return { always, rest };
}

export function find(p: Page, query: string, row: number, found: Place<Message>[]): Screen {
  const { theme, width, height } = p;
  const page = Math.max(1, height - 2);
  const at = Math.min(row, Math.max(0, found.length - 1));
  const start = windowStart(found.length, at, page);
  const typed = line(span("› ", theme.key), clean(query), span("▏", theme.accent), !query && span("Type a screen, project, session or model", theme.muted));
  const lines: Line[] = [query && found.length ? ends(typed, line(span(plural(found.length, "match", "matches"), theme.muted)), width) : fit(typed, width), BLANK];
  if (!found.length) lines.push(line(`Nothing is called “${clean(query)}”.`));
  const shown = found.slice(start, start + page);
  const most = (of: (x: Place<Message>) => string | undefined) => Math.max(0, ...shown.map((x) => widthOf(clean(of(x) ?? ""))));
  // What tells two sessions with one title apart keeps its place.
  const kind = 9;
  const day = most((x) => x.day);
  const room = width - 2 - kind - (day ? day + 2 : 0);
  const note = Math.min(most((x) => x.note), Math.floor(room * 0.4));
  const name = room - (note ? note + 2 : 0);
  shown.forEach((x, i) => {
    const on = start + i === at;
    const cells = line(on ? "› " : "  ", span(pad(x.kind, kind), theme.muted), pad(clean(x.name), name), note ? span(`  ${pad(clean(x.note ?? ""), note)}`, theme.muted) : null, day ? span(`  ${pad(x.day ?? "", day, true)}`, theme.muted) : null);
    lines.push(fit(cells, width, on ? { ...theme.chosen, bold: true } : undefined).map((s) => ({ ...s, click: { do: "pick" as const, go: x.go } })));
  });
  const stage: Partial<Stage> = { page, found: found.map((x) => x.go) };
  return { lines, stage };
}
