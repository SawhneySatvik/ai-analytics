import { dateKey } from "@core/aggregate";
import { TEMPLATES, toShared, type Card } from "@core/cards";
import { countedLine } from "@core/cards/parts";
import type { Days } from "@core/explore";
import { caveats, highlights } from "@core/tokenYear/report";
import type { TokenYear } from "@core/tokenYear/types";
import { pictureRows, type Picture } from "../../terminalCard.js";
import { dayBars } from "../charts.js";
import { beside as sideBySide, BLANK, line, span, wrap, type Line } from "../line.js";
import { scrolled } from "../table.js";
import type { Theme } from "../theme.js";
import type { Screen } from "./common.js";

// Versus needs somebody else's link, so it is only made by the command.
export const ALONE = TEMPLATES.filter((t) => t.id !== "versus");

export interface YearProps {
  theme: Theme;
  width: number;
  height: number;
  scroll: number;
  year: TokenYear;
  /** The chosen card: what it is called and shows, and the card itself. */
  card: { name: string; about: string } | undefined;
  drawn: Card | null;
  /** How many there are to choose from. */
  cards: number;
  recaps: readonly string[];
  picture: Picture | null;
  /** Said when there is no picture. */
  whyNot: string;
  /** Columns of the picture on show, while it arrives. */
  shown?: number;
  remembers: boolean;
}

/** "30 Dec" never ends up on two rows. */
const unbroken = (s: string) => s.replace(/(\d) ([A-Z][a-z]{2})\b/g, "$1\u00a0$2");

/** Wide enough for the picture and the words next to it. */
const SIDE_AT = 130;
const WORDS = 50;

/** The picture's columns and rows: big enough to read, and never so big that the words are out of sight. */
export function pictureSize(width: number, height: number): { columns: number; rows: number } {
  // Two columns go to the scrollbar, whether or not there is one, so it is never drawn twice.
  const columns = width >= SIDE_AT ? Math.min(width - WORDS - 4, 120) : width - 2;
  // Next to the words it may be as tall as it likes, up to a card's own shape.
  const rows = width >= SIDE_AT ? Math.min(Math.round(columns * 0.36), height - 1) : Math.min(Math.round(columns * 0.27), height - (height >= 25 ? 8 : 9));
  return { columns, rows: rows >= 10 ? rows : 0 };
}

export function year(p: YearProps): Screen {
  const { theme, width, height, picture } = p;
  const y = p.year;
  const choices = { cards: p.cards, recaps: p.recaps, recap: y.period.id };
  const h = highlights(y);
  if (!h) return { lines: [line(`No activity in ${y.period.label}.`), ...wrap(line(span("Press i to see where agentmon looked and what it found.", theme.muted)), width)], stage: { recaps: p.recaps, recap: y.period.id } };

  const beside = width >= SIDE_AT && !!picture;
  const inner = beside ? WORDS : width - 2;
  const art: Line[] = picture ? pictureRows(picture, p.shown).map((r): Line => [{ text: r, width: picture.width }]) : [];
  const chart: Line[] = [];
  if (picture) art.push(line(...picture.keys.flatMap(({ color, name }) => [span("■ ", { color }), span(`${name}   `, theme.muted)]), span(picture.note, theme.muted)));
  else {
    const days: Days = new Map(y.days.filter((d) => d.tokens).map((d) => [d.date, { cost: 0, tokens: d.tokens, reported: d.reported }]));
    const { first, last } = y.coverage;
    const today = dateKey(Date.now());
    if (first && last) chart.push(...dayBars(theme, { days, first, last: today > last && today.slice(0, 4) === last.slice(0, 4) ? today : last, width: inner, height: Math.max(2, Math.min(8, height - 14)), measure: "tokens" }));
  }

  // Neither can be told without logs.
  const [type, twist] = ["Agent type", "Plot twist"].map((label) => h.rows.find((r) => r.label === label));
  const [name, ...saying] = type?.text.split(/(?<=^[^.]+\.)/) ?? [];
  // A short window gives up its blank rows first.
  const gap = height < 18 && !beside ? [] : [BLANK];
  const about: Line[] = [];
  if (p.card && p.drawn) {
    const why = picture ? [] : [span(` ${p.whyNot}; `, theme.muted), span("e", theme.key), span(" saves it as an image.", theme.muted)];
    about.push(...wrap(line(span(p.card.name, theme.strong), span(`: ${p.card.about.charAt(0).toLowerCase()}${p.card.about.slice(1)}.`, theme.muted), ...why), inner));
  }
  const text: Line[] = [
    // The card on show comes first; without one, the total does.
    ...(chart.length || !about.length ? [] : [...about, BLANK]),
    ...wrap(line(span(h.title, theme.strong), span(`, ${unbroken(countedLine(toShared(y)!))}`, theme.muted)), inner),
    ...(h.includes ? wrap(line(span(h.includes, theme.muted)), inner) : []),
    ...(chart.length ? [...gap, ...chart, ...gap] : [BLANK]),
    ...(type ? wrap(line(span(name, theme.strong), saying.join("")), inner) : []),
    ...(twist ? wrap(line(twist.text, " ", span(twist.detail ?? "", theme.muted)), inner) : []),
  ];
  if (chart.length && about.length) text.push(...gap, ...about);

  const rest = h.rows.filter((r) => r !== type && r !== twist);
  const label = Math.max(...rest.map((r) => r.label.length)) + 2;
  text.push(BLANK, ...rest.flatMap((r) => wrap(line(span(r.label.replace(/ /g, "\u00a0").padEnd(label - 1, "\u00a0"), theme.muted), " ", r.text, r.detail && span(` (${r.detail.replace(/\.$/, "")})`, theme.muted)), inner, label)));

  const notes = caveats(y, p.remembers);
  if (notes.length) text.push(BLANK, line(span("Before you trust the total", theme.strong)), ...notes.flatMap((n) => wrap(line(span(`- ${n}`, theme.muted)), inner, 2)));
  if (p.drawn) text.push(BLANK, line(span("Words to post with the saved image", theme.strong)), ...wrap(line(span(p.drawn.post.replace(/\s+/g, " "), theme.muted)), inner));

  if (beside) {
    const wide = pictureSize(width, height).columns;
    const page = scrolled(theme, text, p.scroll, width - wide - 2, height);
    return { lines: sideBySide(art, page.lines, wide, 2, width - wide - 2), stage: { page: height - 1, maxScroll: page.maxScroll, ...choices } };
  }
  const page = scrolled(theme, art.length ? [...art, ...gap, ...text] : text, p.scroll, width, height);
  return { lines: page.lines, stage: { page: height - 1, maxScroll: page.maxScroll, ...choices } };
}
