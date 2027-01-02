// The Receipt: the year at API list prices, and plainly not what anyone paid.
// Its figures are monospaced because a receipt is a column of sums to check.

import { fmtNum } from "../format";
import { called } from "../tokenYear/period";
import type { TokenYear } from "../tokenYear/types";
import { card, mascot, MASCOT_H, MASCOT_W, SIZES, type Size } from "./frame";
import { drawSwell } from "./lettering";
import { paletteOf } from "./palette";
import { block, datesLine, dollars, factsLine, GRID, spanLine, strip } from "./parts";
import { busiestIndex, type SharedYear } from "./shared";
import { drawText, fitSize, measure } from "./type";

export const SLIP = "#FFFDF4";
export const TONER = "#1C1B22";

export interface Item {
  label: string;
  /** Null when there is no public price. */
  cents: number | null;
}

/** Models as lines that add up, to the cent, to the total printed under them. */
export function itemise(y: TokenYear, rows: number): { items: Item[]; total: number } {
  const total = Math.round(y.totals.listPrice * 100);
  const priced = y.models.filter((m) => m.listPrice != null).sort((a, b) => b.listPrice! - a.listPrice!);
  const unpriced = y.models.length - priced.length;
  const room = rows - (unpriced ? 1 : 0);
  const shown = priced.length > room ? priced.slice(0, room - 1) : priced;
  const rest = priced.slice(shown.length);
  const lines = shown.map((m) => ({ label: m.label, exact: m.listPrice! * 100 }));
  if (rest.length) lines.push({ label: `${rest.length} more models`, exact: rest.reduce((n, m) => n + m.listPrice! * 100, 0) });
  // Rounding each line can miss the total by a cent or two; the largest remainders make it up.
  const cents = lines.map((l) => Math.floor(l.exact));
  let missing = total - cents.reduce((a, b) => a + b, 0);
  const order = lines.map((l, i) => ({ i, left: l.exact - Math.floor(l.exact) })).sort((a, b) => b.left - a.left);
  for (const { i } of order) if (missing > 0) { cents[i]++; missing--; }
  const items: Item[] = lines.map((l, i) => ({ label: l.label, cents: cents[i] }));
  if (unpriced) items.push({ label: unpriced === 1 ? "1 other model" : `${unpriced} other models`, cents: null });
  return { items, total };
}

export const fmtCents = (cents: number) => `$${fmtNum(Math.floor(cents / 100))}.${String(cents % 100).padStart(2, "0")}`;

const LAYOUT: Record<Size, { base: number; top: number; left: number; slip: number; cut: number; rows: number; mono: number }> = {
  wide: { base: 440, top: 84, left: 560, slip: 500, cut: 560, rows: 6, mono: 24 },
  tall: { base: 390, top: 104, left: 960, slip: 760, cut: 1096, rows: 6, mono: 29 },
  story: { base: 610, top: 310, left: 952, slip: 820, cut: 1430, rows: 7, mono: 33 },
};

export function receiptAlt(y: TokenYear, s: SharedYear, partial = false): string {
  const { items, total } = itemise(y, 6);
  return `Receipt${s.handle ? ` for @${s.handle}` : ""}, ${datesLine(s)}: ${items.map((i) => `${i.label} ${i.cents == null ? "no public price" : fmtCents(i.cents)}`).join(", ")}. Total at API list prices ${fmtCents(total)}. This is not a bill.${partial ? ` ${LEFT}` : ""}`;
}

/** Said when other tokens are only reported by Claude Code, and so have no price. */
const LEFT = "It covers only logs that are left.";

/** `partial` when there was more than these figures, which are of counted tokens alone. */
export function receipt(y: TokenYear, s: SharedYear, size: Size, command: string, partial = false): string {
  const { w } = SIZES[size];
  const G = GRID[size];
  const L = LAYOUT[size];
  const p = paletteOf(s.type);
  const wide = size === "wide";
  const { items, total } = itemise(y, L.rows);

  // The total, bent by the days that ran it up.
  const room = L.base - L.top;
  const year = drawSwell(dollars(y.totals.listPrice), s.days, { x: G.m, width: L.left, base: L.base, low: room * 0.5, rise: room * 0.5 });
  let out = `<path d="${year.days}" fill="${p.day}"/><path d="${year.nights}" fill="${p.night}"/><path d="${year.letters}" fill="${p.ink}"/>`;

  const peak = busiestIndex(s);
  const mw = MASCOT_W * G.pixel;
  out += mascot(Math.max(G.m, Math.min(G.m + L.left - mw, year.tips[peak].x - mw / 2)), year.tips[peak].y - MASCOT_H * G.pixel, G.pixel, p.ink);

  const x = wide ? w - G.m - L.slip : (w - L.slip) / 2;
  const topY = wide ? -20 : L.base + 44;
  const pad = L.slip * 0.075;
  const inner = L.slip - pad * 2;
  const tooth = L.slip / 28;
  const uncached = Math.round(y.totals.listPriceUncached * 100);
  const mono = fitSize("0".repeat(30), "mono", inner, L.mono);
  const lines: ([string, string?] | "rule" | "bars")[] = [
    [called(s.period).heading.toUpperCase()],
    [datesLine(s)],
    "rule",
    ...items.map((i): [string, string] => [i.label, i.cents == null ? "no price" : fmtCents(i.cents)]),
    "rule",
    ["API LIST PRICE", fmtCents(total)],
    ...(uncached > total ? ([["Without caching", fmtCents(uncached)]] as [string, string][]) : []),
    ["NOT A BILL"],
    ...(partial ? ([["Only logs that are left"]] as [string][]) : []),
  ];
  // Rows share the height that the barcode leaves.
  const code = wide ? 62 : 84;
  const from = Math.max(topY, 0) + pad * (wide ? 0.55 : 0.8);
  const foot = tooth * 0.7 + pad * 0.55 + code + mono * 1.5;
  const count = lines.reduce((n, l) => n + (l === "rule" ? 0.6 : 1), 0);
  const step = Math.min(mono * 1.8, (L.cut - foot - from) / count);
  // A short year gets a short receipt.
  const cut = Math.min(L.cut, from + step * count + foot + mono * 0.6);
  let edge = `M${x} ${topY}H${x + L.slip}V${cut.toFixed(1)}`;
  for (let i = 27; i >= 0; i--) edge += `L${(x + (i + 0.5) * tooth).toFixed(1)} ${(cut - tooth * 0.7).toFixed(1)}L${(x + i * tooth).toFixed(1)} ${cut.toFixed(1)}`;
  // The slot it comes out of.
  if (!wide) out += `<rect x="${x - 28}" y="${topY - 10}" width="${L.slip + 56}" height="16" fill="${p.ink}"/>`;
  out += `<path d="${edge}z" fill="${SLIP}"/>`;
  let at = from;
  for (const l of lines) {
    if (l === "rule") {
      out += `<path d="M${x + pad} ${(at + step * 0.32).toFixed(1)}h${inner}" stroke="${TONER}" stroke-width="2" stroke-dasharray="${mono * 0.5} ${mono * 0.32}"/>`;
      at += step * 0.6;
      continue;
    }
    at += step;
    const [left, right] = l as [string, string?];
    const strong = left.startsWith("API") || left.startsWith("NOT") || l === lines[0];
    const base = at - step * 0.24;
    const style = { face: strong ? ("bold" as const) : ("mono" as const), size: strong ? mono * 1.12 : mono, fill: TONER };
    if (right) {
      out += drawText(right, x + L.slip - pad, base, { ...style, face: "mono", size: mono, anchor: "end" });
      out += drawText(left, x + pad, base, { ...style, size: fitSize(left, style.face, inner - measure(right, "mono", mono) - mono, style.size) });
    } else out += drawText(left, x + L.slip / 2, base, { ...style, size: fitSize(left, style.face, inner, style.size), anchor: "middle" });
  }
  // A barcode with one stripe for every active day, or week when days would blur
  // together. Busier ones are wider.
  const each = s.days.length > 100 ? 7 : 1;
  const stripes = Array.from({ length: Math.ceil(s.days.length / each) }, (_, i) => s.days.slice(i * each, (i + 1) * each).reduce((n, d) => n + d.level, 0));
  const widest = Math.max(...stripes);
  const cell = inner / stripes.length;
  const codeY = cut - tooth * 0.7 - pad * 0.45 - code - mono * 1.35;
  let bars = "";
  stripes.forEach((n, i) => {
    const wide = (cell * (0.2 + (0.65 * n) / widest)).toFixed(2);
    if (n) bars += `M${(x + pad + i * cell).toFixed(2)} ${codeY.toFixed(1)}h${wide}v${code}h-${wide}z`;
  });
  out += `<path d="${bars}" fill="${TONER}"/>`;
  const exact = `${fmtNum(y.totals.tokens)} tokens`;
  out += drawText(exact, x + L.slip / 2, codeY + code + mono * 1.2, { face: "mono", size: mono * 0.86, fill: TONER, anchor: "middle" });

  if (wide) out += block("at API list prices, not my bill", G.m, L.base + 40, L.left, 40, { max: 36, fill: p.ink }).svg;
  out += strip(size, p, { line: wide ? `What ${s.handle ? `@${s.handle}'s` : "my"} agents used ${partial ? "in the logs that are left" : spanLine(s)}` : `${s.handle ? `@${s.handle}: at` : "At"} API list prices, not my bill`, facts: factsLine(s), command });
  return card(size, p, receiptAlt(y, s), out);
}
