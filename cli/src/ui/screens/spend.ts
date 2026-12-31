import { GROUP_SORTS, GROUPINGS, PROJECT_SORTS, type Group } from "@core/explore";
import { fmtCompact, fmtNum, fmtPct, fmtUSD } from "@core/format";
import { dateKey } from "@core/aggregate";
import { pct, plural } from "@core/tokenYear/words";
import type { Cut } from "../../data.js";
import { tok } from "../../data.js";
import { bar, dayBars, ranking } from "../charts.js";
import { BLANK, clean, line, span, wrap, type Line } from "../line.js";
import type { Message } from "../state.js";
import type { Column } from "../table.js";
import { facts, heading, listScreen, nameWidth, price, priceLine, stack, unpricedNote, type Props, type Screen } from "./common.js";

const NOUNS: Record<string, [string, string]> = { model: ["model", "models"], agent: ["agent", "agents"], kind: ["kind of token", "kinds of token"], who: ["row", "rows"] };

const KIND_WORDS: Record<string, string> = {
  output: "What the models wrote, thinking included. The dearest kind.",
  cacheRead: "Text a model had already been sent, read again for about a tenth of the price of fresh input.",
  cacheWrite: "Text kept so that it can be read again cheaply. Codex does not record these.",
  input: "Text sent for the first time and not kept.",
  search: "Searches are billed one by one, not by token.",
  whole: "OpenCode recorded these costs itself, for models with no public price to split them by.",
};

/** First and last day of the chart: the period asked for, or the days there are. */
export function chartSpan(p: Props): [string, string] | null {
  const dates = [...p.view.days().keys()].sort();
  if (!dates.length) return null;
  const today = dateKey(Date.now());
  return [p.view.from ? dateKey(p.view.from) : dates[0], today > dates.at(-1)! ? today : dates.at(-1)!];
}

/** What a set of replies was made of: shown for a model, a project and a session alike. */
export function madeOf(p: Props, cut: Cut, width: number, by: "model" | "kind" = "kind", most = 6): Line[] {
  const rows = [...cut.groups(by)].sort(GROUP_SORTS.find((s) => s.id === p.state.measure)!.compare);
  const shown = rows.slice(0, most);
  return ranking(
    p.theme,
    shown.map((g) => ({ name: g.label, value: g[p.state.measure], text: `${fmtCompact(g.tokens).padStart(6)} ${price(g, g.tokens).padStart(9)}` })),
    width,
  );
}

function inProjects(p: Props, cut: Cut, width: number): Line[] {
  const rows = [...cut.projects()].sort(PROJECT_SORTS.find((s) => s.id === p.state.measure)!.compare).slice(0, 5);
  return ranking(p.theme, rows.map((x) => ({ name: clean(x.projectName), value: p.state.measure === "cost" ? x.cost : tok(x.usage), text: `${fmtCompact(tok(x.usage)).padStart(6)} ${price(x, tok(x.usage)).padStart(9)}` })), width);
}

function detail(p: Props, g: Group, width: number): Line[] {
  const { theme, view, state } = p;
  const by = state.grouping;
  const lead = [heading(theme, g.label), ...wrap(priceLine(theme, g, g.tokens, view.summary().cost), width)];
  if (g.key !== "search" && g.key !== "whole") lead.push(...wrap(line(`${fmtCompact(g.tokens)} tokens in ${plural(g.replies, "reply", "replies")} and ${plural(g.sessions, "session")}`), width));
  if (g.unpriced && g.unpriced < g.tokens) lead.push(...wrap(unpricedNote(theme, g.unpriced), width, 2));
  if (by === "kind") return stack(lead, wrap(line(span(KIND_WORDS[g.key] ?? "", theme.muted)), width));
  const cut = view.group(by, g.key);
  return stack(
    lead,
    [heading(theme, "By kind of token"), ...madeOf(p, cut, width)],
    by === "model" ? [] : [heading(theme, "Models"), ...madeOf(p, cut, width, "model", 5)],
    [heading(theme, "Projects"), ...inProjects(p, cut, width)],
  );
}

export function spend(p: Props): Screen {
  const { theme, view, width, height, state } = p;
  const s = view.summary();
  const dates = chartSpan(p);
  if (!dates) return { lines: nothing(p), stage: {} };
  const groups = view.groups(state.grouping);
  const before = view.before();
  const change = before && before.cost > 0 ? s.cost / before.cost - 1 : null;
  const unpriced = view.groups("agent").reduce((n, g) => n + g.unpriced, 0);

  const head: Line[] = facts(
    theme,
    [
      span(`${unpriced ? "At least " : ""}${fmtUSD(s.cost)} at API list prices`, theme.strong),
      `${fmtCompact(s.totalTokens)} tokens`,
      plural(s.activeDays, "active day"),
      change !== null && Math.abs(change) >= 0.005 ? `${change > 0 ? "up" : "down"} ${fmtPct(Math.abs(change))} on the ${p.period === "Today" ? "same time yesterday" : `${p.period.replace("Last ", "")} before`}` : null,
      s.cacheSavings >= 1 && span(`${fmtUSD(s.uncachedCost)} without prompt caching`, theme.muted),
    ],
    width,
  );
  if (unpriced) head.push(...wrap(unpricedNote(theme, unpriced), width, 2));

  // The list keeps at least five rows; the chart takes a share of what is left.
  const rowsLeft = height - head.length - 3 - 6;
  const tall = Math.min(10, Math.floor(Math.min(rowsLeft - 2, height * 0.34)));
  const list = state.lists.spend;
  const sorted = [...groups].sort(GROUP_SORTS.find((x) => x.id === list.sort)!.compare);
  const chosen = sorted.find((g) => g.key === list.row) ?? sorted[0];
  if (tall >= 2 && !list.open) {
    if (height >= 18) head.push(BLANK);
    head.push(...dayBars(theme, { days: view.days(), pick: chosen.days, first: dates[0], last: dates[1], width, height: tall, measure: state.measure }));
  }
  if (height >= 18) head.push(BLANK);
  head.push(line(span("By  ", theme.muted), ...GROUPINGS.flatMap((g) => [span(` ${g.name} `, g.id === state.grouping ? theme.chosen : theme.muted, { do: "grouping", id: g.id }), " "])));

  const total = state.measure === "cost" ? s.cost : s.totalTokens;
  const most = Math.max(...groups.map((g) => g[state.measure]), 0);
  const columns: Column<Group>[] = [
    { head: NOUNS[state.grouping][0].replace(/^./, (c) => c.toUpperCase()).replace("Row", "Who"), width: nameWidth(groups.map((g) => g.label), 24), cell: (g) => g.label, sorts: ["name"] },
    { head: "", width: 8, grow: true, drop: 1, cell: () => "", draw: (g, w) => bar(theme, most ? g[state.measure] / most : 0, Math.min(w, 40)) },
    { head: "Share", width: 5, right: true, drop: 3, cell: (g) => (total ? pct(g[state.measure] / total).replace("under ", "<") : ""), style: () => theme.muted },
    { head: "Replies", width: 8, right: true, drop: 2, cell: (g) => fmtNum(g.replies), style: () => theme.muted },
    { head: "Tokens", width: 8, right: true, cell: (g) => fmtCompact(g.tokens), sorts: ["tokens"] },
    { head: "List price", width: 12, right: true, cell: (g) => (g.key === "search" ? fmtUSD(g.cost) : price(g, g.tokens)), sorts: ["cost"] },
  ];
  return listScreen(p, {
    id: "spend",
    head,
    rows: groups,
    sorts: GROUP_SORTS,
    columns,
    keyOf: (g) => g.key,
    fields: (g) => [g.label],
    detail: (g, w) => detail(p, g, w),
    only: (g) => onlyGroup(p, g),
    noun: NOUNS[state.grouping],
  });
}

function onlyGroup(p: Props, g: Group): Message | null {
  if (p.state.grouping === "model") return { do: "only", what: "model", key: g.key, label: g.label };
  if (p.state.grouping === "agent") return { do: "source", id: g.key as never };
  if (p.state.grouping === "who") return { do: "scope", id: g.key as never };
  return null;
}

export function nothing(p: Props): Line[] {
  const any = p.snap.messages.length > 0;
  if (!any) return [line("No Claude Code, Codex or OpenCode history was found on this computer."), ...wrap(line(span("Use one of them and come back, or press ! to see where agentmon looked.", p.theme.muted)), p.width)];
  return [line("Nothing was used in this view."), ...wrap(line(span("Press d for a longer period, or x to clear the other filters.", p.theme.muted)), p.width)];
}
