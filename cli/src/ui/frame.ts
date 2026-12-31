// The parts around every screen: the sections, what is being counted, and which
// keys do something here.

import { MASCOT } from "@core/cards/frame";
import { RANGES, SECTIONS } from "@core/explore";
import { fmtBytes } from "@core/format";
import { sourceLabel } from "@core/models";
import { plural } from "@core/tokenYear/words";
import { BLANK, clean, clip, ends, fit, line, lineWidth, span, type Line } from "./line.js";
import { listOf, type Message, type Stage, type State } from "./state.js";
import type { Theme } from "./theme.js";

export const LEAST = { width: 60, height: 16 };
/** Shorter windows give up the blank row under the filters, and before that the one above the keys. */
const roomy = (height: number) => height >= 20;
const airy = (height: number) => height >= 28;
export const contentHeight = (height: number) => height - 3 - Number(roomy(height)) - Number(airy(height));
export const contentWidth = (width: number) => width - 2;

export const periodName = (s: State, from: string) => RANGES.find((r) => r.id === s.range)?.label ?? (/^\d{4}-/.test(from) ? `Since ${from}` : `The last ${from}`);

function header(theme: Theme, s: State, warnings: number, width: number): Line {
  const tabs = (digits: boolean): Line =>
    SECTIONS.flatMap((x, i) => {
      const on = x.id === s.section;
      const click: Message = { do: "section", id: x.id };
      return digits
        ? [span(` ${i + 1} `, on ? theme.chosen : theme.key, click), span(`${x.name} `, on ? { ...theme.chosen, bold: true } : undefined, click)]
        : [span(` ${x.name} `, on ? { ...theme.chosen, bold: true } : undefined, click)];
    });
  const click: Message = { do: "overlay", id: "health" };
  // It says where to look, not that all is well: deleted logs leave no warning.
  const mark = warnings ? span(`! ${warnings}`, theme.warn, click) : span("i", theme.key, click);
  const status = [mark, span(warnings ? ` ${plural(warnings, "note").replace(/^\d+ /, "")} ` : " coverage ", warnings ? theme.warn : theme.muted, click)];
  const brand = line(span(" agentmon  ", theme.strong));
  for (const [left, right] of [[[...brand, ...tabs(true)], status], [tabs(true), status], [tabs(true), [mark, { text: " " }]]]) if (lineWidth(left) + lineWidth(right) + 2 <= width) return ends(left, right, width);
  return fit(tabs(false), width);
}

/** On Year this row says which year, and holds the cards like tabs. */
function yearRow(theme: Theme, s: State, label: string, cards: string[], width: number): Line {
  const next: Message = { do: "nextRecap" };
  const tabs = cards.map((name, i) => span(` ${name} `, i === Math.min(s.card, cards.length - 1) ? theme.chosen : theme.muted, { do: "card", index: i }));
  const full = (name: string) => [{ text: " " }, span("d ", theme.key, next), span(name, theme.muted, next), { text: "  " }, ...tabs];
  // "Token Year 2026", or "2026" where that is all there is room for.
  return fit([full(label), full(label.replace("Token Year ", ""))].find((l) => lineWidth(l) <= width) ?? tabs, width);
}

function counted(theme: Theme, s: State, period: string, width: number): Line {
  interface Item { spans: Line; set: boolean }
  const item = (key: string, value: string, set: boolean, click: Message): Item => ({ spans: [span(`${key} `, theme.key, click), span(value, set ? theme.strong : theme.muted, click)], set });
  const chip = (kind: string, value: string, click: Message): Item => ({ spans: [span(`${kind} `, theme.muted, click), span(`${clip(clean(value), 28)} ×`, theme.strong, click)], set: true });
  let items = [
    ...(s.model ? [chip("only", s.model.label, { do: "clear", what: "model" })] : []),
    ...(s.project ? [chip(s.model ? "in" : "only", s.project.label, { do: "clear", what: "project" })] : []),
    item("d", period, s.range !== "all", { do: "nextRange" }),
    item("s", s.source ? sourceLabel(s.source) : "All agents", !!s.source, { do: "nextSource" }),
    item("c", { all: "Main and subagents", main: "Main agent", subagent: "Subagents" }[s.scope], s.scope !== "all", { do: "nextScope" }),
    item("m", s.measure === "cost" ? "Dollars" : "Tokens", false, { do: "measure" }),
  ];
  const draw = (gap: number): Line => [{ text: " " }, ...items.flatMap((x, i) => [...(i ? [{ text: " ".repeat(gap) }] : []), ...x.spans])];
  // What changes the numbers always shows. What is left as it was goes first, from the end.
  while (lineWidth(draw(2)) > width && items.some((x) => !x.set)) items = items.filter((_, i) => i !== items.findLastIndex((x) => !x.set));
  return fit(draw(lineWidth(draw(3)) <= width ? 3 : 2), width);
}

/** The keys worth knowing here, most useful first. */
function hints(s: State, stage: Stage): [string, string, Message][] {
  if (s.overlay === "find") return [["↑↓", "choose", { do: "move", by: 1 }], ["enter", "go", { do: "enter" }], ["esc", "close", { do: "back" }]];
  if (s.overlay) return [...(stage.maxScroll ? [["↑↓", "scroll", { do: "move", by: 1 }] as [string, string, Message]] : []), ["esc", "close", { do: "back" }]];
  if (s.typing) return [["enter", "keep", { do: "enter" }], ["esc", "clear", { do: "back" }]];
  const more: [string, string, Message][] = [["^K", "find", { do: "overlay", id: "find" }], ["?", "keys", { do: "overlay", id: "help" }], ["q", "quit", { do: "quit" }]];
  if (s.section === "year") return [["←→", "card", { do: "across", by: 1 }], ["e", "save image", { do: "save" }], ["l", "link", { do: "overlay", id: "link" }], ["p", "copy post", { do: "copyPost" }], ...(stage.recaps.length > 1 ? [["d", "month", { do: "nextRecap" }] as [string, string, Message]] : []), ...(stage.maxScroll ? [["↑↓", "more", { do: "move", by: 1 }] as [string, string, Message]] : []), ...more];
  const id = listOf(s);
  if (!id) return [...(stage.maxScroll ? [["↑↓", "scroll", { do: "move", by: 1 }] as [string, string, Message]] : []), ["d", "period", { do: "nextRange" }], ["m", "dollars or tokens", { do: "measure" }], ...more];
  if (s.lists[id].open) return [["esc", "back", { do: "back" }], ...(stage.within ? [["enter", "its sessions", { do: "enter" }] as [string, string, Message]] : []), ...(stage.maxScroll ? [["↑↓", "scroll", { do: "move", by: 1 }] as [string, string, Message]] : []), ...more];
  const filtered = s.model || s.project || s.source || s.scope !== "all";
  return [
    ["enter", "open", { do: "enter" }],
    ...(id === "spend" ? [["←→", "rows by", { do: "across", by: 1 }] as [string, string, Message]] : []),
    ["o", "sort", { do: "nextSort" }],
    ...(stage.only ? [["f", id === "sessions" ? "only its project" : "only this", { do: "onlyThis" }] as [string, string, Message]] : []),
    ...(filtered ? [["x", "clear", { do: "clear" }] as [string, string, Message]] : []),
    ...more,
  ];
}

export interface Toast {
  text: string;
  tone: "good" | "bad";
}

function footer(theme: Theme, s: State, stage: Stage, toast: Toast | null, status: string, width: number): Line {
  if (toast) return fit(line(" ", span(toast.text, theme[toast.tone])), width);
  const all = hints(s, stage);
  const right = line(span(`${status} `, theme.muted));
  const draw = (items: typeof all): Line => [{ text: " " }, ...items.flatMap(([key, what, click], i) => [span(`${i ? "   " : ""}${key}`, theme.key, click), span(` ${what}`, theme.muted, click)])];
  // Drop the status first, then hints from the middle; how to get help and out always stay.
  if (lineWidth(draw(all)) + lineWidth(right) + 2 <= width) return ends(draw(all), right, width);
  let shown = all;
  while (shown.length > 3 && lineWidth(draw(shown)) > width) shown = shown.filter((_, i) => i !== shown.length - 3);
  return fit(draw(shown), width);
}

export interface FrameProps {
  theme: Theme;
  state: State;
  stage: Stage;
  width: number;
  height: number;
  period: string;
  yearLabel: string;
  /** Names of the cards this year has something for. */
  cards: string[];
  warnings: number;
  toast: Toast | null;
  status: string;
}

/** Exactly `height` rows of exactly `width` columns, whatever the screen gave. */
export function frame(p: FrameProps, content: Line[]): Line[] {
  const { theme, state, width, height } = p;
  const room = contentHeight(height);
  return [
    header(theme, state, p.warnings, width),
    // A page that is open over a screen follows none of its filters.
    state.overlay ? fit(BLANK, width) : state.section === "year" ? yearRow(theme, state, p.yearLabel, p.cards, width) : counted(theme, state, p.period, width),
    ...(roomy(height) ? [fit(BLANK, width)] : []),
    ...Array.from({ length: room }, (_, i) => fit([{ text: " " }, ...fit(content[i] ?? BLANK, contentWidth(width))], width)),
    ...(airy(height) ? [fit(BLANK, width)] : []),
    footer(theme, state, p.stage, p.toast, p.status, width),
  ];
}

/** The mascot at two pixels to a character. */
export function mascotRows(theme: Theme): Line[] {
  const on = (x: number, y: number) => MASCOT[y]?.[x] === "#";
  return Array.from({ length: Math.ceil(MASCOT.length / 2) }, (_, r) => {
    const text = Array.from({ length: MASCOT[0].length }, (_, x) => (on(x, r * 2) ? (on(x, r * 2 + 1) ? "█" : "▀") : on(x, r * 2 + 1) ? "▄" : " ")).join("");
    return line(span(text, theme.accent));
  });
}

export interface Progress {
  bytes: number;
  total: number;
}

export function loading(theme: Theme, p: Progress | null, width: number, height: number): Line[] {
  const wide = 24;
  const done = p?.total ? Math.round((p.bytes / p.total) * wide) : 0;
  const body: Line[] = [
    ...mascotRows(theme),
    BLANK,
    line("Reading your logs"),
    p?.total ? line(span("━".repeat(done), theme.accent), span("━".repeat(wide - done), theme.faint), span(`  ${fmtBytes(p.bytes)} of ${fmtBytes(p.total)}`, theme.muted)) : BLANK,
  ];
  const above = Math.max(0, Math.floor((height - body.length) / 2));
  const left = Math.max(1, Math.floor((width - wide) / 2));
  return Array.from({ length: height }, (_, i) => fit([{ text: " ".repeat(left) }, ...(body[i - above] ?? BLANK)], width));
}

export function message(theme: Theme, lines: Line[], width: number, height: number): Line[] {
  return Array.from({ length: height }, (_, i) => fit(i ? [{ text: " " }, ...(lines[i - 1] ?? BLANK)] : BLANK, width));
}
