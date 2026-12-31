import { GROUP_SORTS, GROUPINGS, PROJECT_SORTS, type Group } from "@core/explore";
import { fmtCompact, fmtNum, fmtUSD } from "@core/format";
import { KIND_WORDS, NOUNS, price, spendWords } from "@core/phrases";
import { pct, plural } from "@core/tokenYear/words";
import { chartSpan } from "@core/view";
import type { Cut } from "../../data.js";
import { tok } from "../../data.js";
import { bar, dayBars, ranking } from "../charts.js";
import { BLANK, clean, line, span, wrap, type Line } from "../line.js";
import type { Message } from "../state.js";
import type { Column } from "../table.js";
import { capped, facts, figureHeads, heading, listScreen, nameWidth, pair, priceLine, stack, unpricedNote, type Props, type Screen } from "./common.js";

/** What a set of replies was made of: shown for a model, a project and a session alike. */
export function madeOf(p: Props, cut: Cut, width: number, by: "model" | "kind", most = 6): Line[] {
  const rows = [...cut.groups(by)].sort(GROUP_SORTS.find((s) => s.id === p.state.measure)!.compare);
  return ranking(p.theme, by === "kind" ? "Kinds of token" : "Models", figureHeads(p), capped(p, rows.map((g) => ({ name: g.label, ...g })), most), width);
}

function inProjects(p: Props, cut: Cut, width: number): Line[] {
  const rows = [...cut.projects()].sort(PROJECT_SORTS.find((s) => s.id === p.state.measure)!.compare);
  return ranking(p.theme, "Projects", figureHeads(p), capped(p, rows.map((x) => ({ name: clean(x.projectName), cost: x.cost, unpriced: x.unpriced, tokens: tok(x.usage) })), 5), width);
}

function detail(p: Props, g: Group, width: number): Line[] {
  const { theme, view, state } = p;
  const by = state.grouping;
  const lead = [heading(theme, g.label), ...wrap(priceLine(theme, g, g.tokens, view.summary().cost), width)];
  if (g.key !== "search" && g.key !== "whole") lead.push(...wrap(line(`${fmtCompact(g.tokens)} tokens in ${plural(g.replies, "reply", "replies")} and ${plural(g.sessions, "session")}`), width));
  if (g.unpriced && g.unpriced < g.tokens) lead.push(...wrap(unpricedNote(theme, g.unpriced), width, 2));
  if (by === "kind") return stack(lead, wrap(line(span(KIND_WORDS[g.key] ?? "", theme.muted)), width));
  const cut = view.group(by, g.key);
  const kinds = (w: number) => madeOf(p, cut, w, "kind");
  const inside = (w: number) => inProjects(p, cut, w);
  if (by === "model") return stack(lead, ...pair(width, kinds, inside));
  return stack(lead, ...pair(width, (w) => madeOf(p, cut, w, "model", 5), kinds), inside(width));
}

export function spend(p: Props): Screen {
  const { theme, view, width, height, state } = p;
  const s = view.summary();
  const dates = chartSpan(p.view);
  if (!dates) return { lines: nothing(p), stage: {} };
  const groups = view.groups(state.grouping);
  const said = spendWords(view, p.period);

  const head: Line[] = facts(
    theme,
    [span(`${said.cost} ${said.note}`, theme.strong), ...said.facts, said.uncached && span(said.uncached, theme.muted)],
    width,
  );
  if (said.unpriced) head.push(...wrap(unpricedNote(theme, said.unpriced), width, 2));

  // The list keeps at least five rows; the chart takes a share of what is left.
  const rowsLeft = height - head.length - 3 - 6;
  const tall = Math.min(10, Math.floor(Math.min(rowsLeft - 3, height * 0.32)));
  const list = state.lists.spend;
  const sorted = [...groups].sort(GROUP_SORTS.find((x) => x.id === list.sort)!.compare);
  const chosen = sorted.find((g) => g.key === list.row) ?? sorted[0];
  if (tall >= 2 && !list.open) {
    if (height >= 18) head.push(BLANK);
    head.push(...dayBars(theme, { days: view.days(), pick: groups.length > 1 ? { days: chosen.days, name: chosen.label } : undefined, first: dates[0], last: dates[1], width, height: tall, measure: state.measure }));
  }
  if (height >= 18) head.push(BLANK);
  head.push(line(span("By  ", theme.muted), ...GROUPINGS.flatMap((g) => [span(` ${g.name} `, g.id === state.grouping ? theme.chosen : theme.muted, { do: "grouping", id: g.id }), " "])));

  const total = state.measure === "cost" ? s.cost : s.totalTokens;
  const most = Math.max(...groups.map((g) => g[state.measure]), 0);
  const columns: Column<Group>[] = [
    { head: NOUNS[state.grouping][0].replace(/^./, (c) => c.toUpperCase()).replace("Row", "Who"), width: nameWidth(groups.map((g) => g.label), 24), cell: (g) => g.label, sorts: ["name"] },
    { head: "", width: 8, grow: true, drop: 1, cell: () => "", draw: (g, w) => bar(theme, most ? g[state.measure] / most : 0, Math.min(w, 40), false) },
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
