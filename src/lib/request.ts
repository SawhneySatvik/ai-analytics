import { SOURCE_ORDER } from "./models";
import type { Filters, Source } from "./types";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Epoch ms, a local calendar date, or any date the platform can parse. */
export function parseBoundary(value: string | null, isEnd: boolean): number | undefined {
  if (!value) return undefined;
  if (/^\d{5,}$/.test(value)) return Number(value);
  const d = value.match(DATE_ONLY);
  if (d) {
    const [y, m, day] = d.slice(1).map(Number);
    const real = new Date(y, m - 1, day);
    if (real.getMonth() !== m - 1 || real.getDate() !== day) return undefined; // 2026-02-30
    // Local midnight. `new Date("2026-12-01")` would be midnight UTC, which is
    // still 30 November west of Greenwich.
    return isEnd ? new Date(y, m - 1, day + 1).getTime() - 1 : real.getTime();
  }
  const t = Date.parse(value);
  return Number.isNaN(t) ? undefined : t;
}

/**
 * Build filters from a query string. Any model key is accepted: an unfamiliar
 * one filters to nothing, rather than being dropped and showing everything.
 */
export function parseFilters(params: URLSearchParams): Filters {
  const f: Filters = {};
  const from = parseBoundary(params.get("from"), false);
  const to = parseBoundary(params.get("to"), true);
  if (from != null) f.from = from;
  if (to != null) f.to = to;

  const text = (name: string) => params.get(name) || undefined;
  if (text("project")) f.project = text("project");
  if (text("model")) f.model = text("model");
  if (text("branch")) f.branch = text("branch");

  const source = text("source");
  if (source && SOURCE_ORDER.includes(source as Source)) f.source = source as Source;
  const scope = text("scope");
  if (scope === "main" || scope === "subagent" || scope === "all") f.scope = scope;
  return f;
}
