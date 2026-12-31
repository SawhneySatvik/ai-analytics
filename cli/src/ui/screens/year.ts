import { TEMPLATES, type Card, type TemplateId } from "@core/cards";
import type { Days } from "@core/explore";
import { caveats, highlights } from "@core/tokenYear/report";
import type { TokenYear } from "@core/tokenYear/types";
import { pictureRows, type Picture } from "../../terminalCard.js";
import { dayBars } from "../charts.js";
import { beside as sideBySide, BLANK, line, lineWidth, span, wrap, type Line } from "../line.js";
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
  card: number;
  year: TokenYear;
  /** The cards this year has something for. */
  cards: { id: TemplateId; name: string; about: string }[];
  /** The chosen one, drawn. */
  drawn: Card | null;
  picture: Picture | null;
  /** Rows to keep free for a picture that is still being drawn. */
  coming: number;
  /** Columns of the picture on show, while it arrives. */
  shown?: number;
  remembers: boolean;
}

/** Wide enough for the picture and the words next to it. */
const SIDE_AT = 130;
const WORDS = 50;

/** The picture's columns and rows: big enough to read, and never so big that the words are out of sight. */
export function pictureSize(width: number, height: number): { columns: number; rows: number } {
  // Two columns go to the scrollbar, whether or not there is one, so it is never drawn twice.
  const columns = width >= SIDE_AT ? Math.min(width - WORDS - 4, 120) : width - 2;
  const rows = Math.min(Math.round(columns * 0.27), height - (width >= SIDE_AT ? 1 : 9));
  return { columns, rows: rows >= 10 ? rows : 0 };
}

export function year(p: YearProps): Screen {
  const { theme, width, height, picture } = p;
  const y = p.year;
  const h = highlights(y);
  if (!h) return { lines: [line(`No activity in ${y.period.label}.`), ...wrap(line(span("Press ! to see where agentmon looked and what it found.", theme.muted)), width)], stage: {} };

  const beside = width >= SIDE_AT && (picture || p.coming > 0);
  const inner = beside ? WORDS : width - 2;
  const art: Line[] = picture ? pictureRows(picture, p.shown).map((r): Line => [{ text: r, width: picture.width }]) : Array.from({ length: p.coming }, () => BLANK);

  const text: Line[] = [...wrap(line(span(h.title, theme.strong), " ", span(h.facts, theme.muted)), inner)];
  if (!art.length) {
    const days: Days = new Map(y.days.filter((d) => d.tokens).map((d) => [d.date, { cost: 0, tokens: d.tokens }]));
    // Not at the cost of the cards, which are what this screen is for.
    const tall = Math.min(8, height - 15);
    if (tall >= 3 && y.coverage.first && y.coverage.last) text.push(BLANK, ...dayBars(theme, { days, first: y.coverage.first, last: y.coverage.last, width: inner, height: tall, measure: "tokens" }));
  }
  const [type, twist] = h.rows;
  const [name, ...saying] = type.text.split(/(?<=^[^.]+\.)/);
  // A short window gives up its blank rows before it hides what the cards are for.
  const gap = height < 22 && !beside ? [] : [BLANK];
  text.push(BLANK, ...wrap(line(span(name, theme.strong), saying.join("")), inner), ...wrap(line(twist.text, " ", span(twist.detail ?? "", theme.muted)), inner));

  const names = p.cards.map((c, i) => span(` ${c.name} `, i === p.card ? theme.chosen : theme.muted, { do: "card", index: i }));
  text.push(...gap, ...chips(line(span("Cards ", theme.muted), ...names), inner));
  const card = p.cards[p.card];
  if (card && p.drawn) text.push(...wrap(line(`${card.about}. `, span(`To post with it: ${p.drawn.post.replace(/\s+/g, " ")}`, theme.muted)), inner));

  const rest = h.rows.slice(2);
  const label = Math.max(...rest.map((r) => r.label.length)) + 2;
  text.push(BLANK, ...rest.flatMap((r) => wrap(line(span(r.label.replace(/ /g, "\u00a0").padEnd(label - 1, "\u00a0"), theme.muted), " ", r.text, r.detail && span(` (${r.detail.replace(/\.$/, "")})`, theme.muted)), inner, label)));

  const notes = caveats(y, p.remembers);
  if (notes.length) text.push(BLANK, line(span("Before you trust the total", theme.strong)), ...notes.flatMap((n) => wrap(line(span(`- ${n}`, theme.muted)), inner, 2)));

  const cards = p.cards.length;
  if (beside) {
    const wide = pictureSize(width, height).columns;
    const page = scrolled(theme, text, p.scroll, width - wide - 2, height);
    return { lines: sideBySide(art, page.lines, wide, 2, width - wide - 2), stage: { page: height - 1, maxScroll: page.maxScroll, cards } };
  }
  const page = scrolled(theme, art.length ? [...art, ...gap, ...text] : text, p.scroll, width, height);
  return { lines: page.lines, stage: { page: height - 1, maxScroll: page.maxScroll, cards } };
}

/** Buttons on as many rows as they need, each in one piece. */
function chips(items: Line, width: number): Line[] {
  const rows: Line[] = [[]];
  for (const s of items) {
    if (lineWidth(rows.at(-1)!) + lineWidth([s]) > width) rows.push([]);
    rows.at(-1)!.push(s);
  }
  return rows;
}
