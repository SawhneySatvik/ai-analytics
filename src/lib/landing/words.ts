// Small pieces of the front page that the server writes once and the script writes again
// when the year on the page becomes somebody else's.

import { escapeXml as esc } from "../cards/frame";
import { fmtCompact, fmtNum, fmtUSD } from "../format";
import { dateAt, type PictureYear } from "../picture/year";

export const AGENTS = [
  { id: "claude", name: "Claude Code" },
  { id: "codex", name: "Codex" },
  { id: "opencode", name: "OpenCode" },
] as const;
export type AgentId = (typeof AGENTS)[number]["id"];
export const nameOf = (id: string) => AGENTS.find((a) => a.id === id)!.name;

/** The invented people. Their years are in pictures.json. */
export const INVENTED = [
  { id: "ana", name: "Ana", about: "a working year" },
  { id: "mia", name: "Mia", about: "six weeks" },
  { id: "kai", name: "Kai", about: "a very large year" },
] as const;

const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
export const dayName = (y: PictureYear, i: number) => SHORT.format(dateAt(y, i));
/** Which day of the year a date is. */
export const dayIndex = (y: PictureYear, date: string) => Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${y.start}T12:00:00Z`)) / 864e5);

const s = (n: number, one: string) => `${fmtNum(n)} ${one}${n === 1 ? "" : "s"}`;

/** "1.97B tokens over 207 days" */
export const sumOf = (y: PictureYear) => `${fmtCompact(y.tokens)} tokens over ${s(y.active, "day")}`;

/** What one day came to, for who walks over it. */
export function dayText(y: PictureYear, i: number): string {
  const d = y.days[i];
  const name = DAY.format(dateAt(y, i));
  if (!d) return `${name}: nothing`;
  const most = d.by?.reduce((best, t, m) => (t > d.by![best] ? m : best), 0);
  const hours = d.hours ? [...d.hours.toString(2)].filter((b) => b === "1").length : 0;
  return `${name}: ${fmtCompact(d.t)} tokens${hours ? ` in ${s(hours, "hour")}` : ""}${most === undefined ? "" : `, mostly ${y.models[most].name}`}`;
}

/** At list prices. A model without one says so, and is never counted as free. */
const price = (p: number | null) => (p === null ? "no price" : fmtUSD(p));

/** The rows that are in sight before "Show all". */
export const ROWS = 6;
/** Where the tokens went: a real table, with a button in each row. */
export function modelRows(y: PictureYear): string {
  const known = y.models.filter((m) => m.price !== null);
  const all = known.length ? known.reduce((n, m) => n + m.price!, 0) : null;
  const row = (i: number, name: string, tokens: number, cost: number | null, extra = "") =>
    `<tr${extra}><th scope="row"><button type="button" class="js-only" data-model="${i}" aria-pressed="${i < 0}">${esc(name)}</button><span class="no-js">${esc(name)}</span></th><td>${fmtCompact(tokens)}</td><td>${price(cost)}</td></tr>`;
  return row(-1, "All models", y.tokens, all) + y.models.map((m, i) => row(i, m.name, m.tokens, m.price, i >= ROWS ? " data-rest" : "")).join("");
}
