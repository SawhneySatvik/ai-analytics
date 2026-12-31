// The part of a Token Year that a card needs and a link can hold: numbers, dates
// and names from fixed lists. Cards are drawn from this even when nobody shares
// anything, so the picture on your disk and the one a friend sees are the same.

import { dateKey } from "../aggregate";
import type { AgentTypeId, TokenYear } from "../tokenYear/types";
import type { Source } from "../types";
import { TOP_LEVEL, type Mark } from "./lettering";

export interface SharedYear {
  handle: string | null;
  period: string;
  /** The day `days` starts on. */
  start: string;
  days: Mark[];
  /** First and last day with any activity. */
  first: string;
  last: string;
  /** False when the logs start well after the period does. */
  complete: boolean;
  /** True when so many logs are missing that an empty day may not have been a day off. */
  gaps: boolean;
  tokens: number;
  busiestTokens: number;
  activeDays: number;
  type: AgentTypeId;
  peakShare: number;
  lateShare: number;
  streak: number;
  cacheHitRate: number;
  models: number;
  /** Most replies to a single prompt. */
  longestRun: number;
  tools: Source[];
}

/**
 * A day's height on the card. Square-rootish, so ordinary days still show beside a
 * huge one. Only the busiest day reaches the top.
 */
export function dayLevel(tokens: number, most: number): number {
  if (!(tokens > 0) || !(most > 0)) return 0;
  if (tokens >= most) return TOP_LEVEL;
  return Math.min(TOP_LEVEL - 1, Math.max(1, Math.round(TOP_LEVEL * (tokens / most) ** 0.6)));
}

export const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

/** Null when the period has no activity: there is nothing to draw. */
export function toShared(y: TokenYear, handle: string | null = null): SharedYear | null {
  const { first, last, complete } = y.coverage;
  if (!first || !last || !y.type || !y.busiest) return null;
  const start = complete ? y.period.from : first;
  const most = y.busiest.tokens;
  const axis = (id: string) => y.type!.axes.find((a) => a.id === id)!.value;
  return {
    handle,
    period: y.period.id,
    start,
    days: y.days.filter((d) => d.date >= start).map((d) => ({ level: dayLevel(d.tokens, most), late: d.late * 2 > d.tokens })),
    first,
    last,
    complete,
    gaps: y.coverage.gaps,
    tokens: y.totals.tokens,
    busiestTokens: most,
    activeDays: y.totals.activeDays,
    type: y.type.id,
    peakShare: axis("rhythm"),
    lateShare: axis("clock"),
    streak: y.streak.days,
    cacheHitRate: y.totals.cacheHitRate,
    models: y.models.length,
    longestRun: y.longestRun?.replies ?? 0,
    tools: y.tools.map((x) => x.source),
  };
}

/** The date of the i-th day on the card. */
export function dayAt(s: Pick<SharedYear, "start">, i: number): string {
  const [y, m, d] = s.start.split("-").map(Number);
  return dateKey(new Date(y, m - 1, d + i, 12).getTime());
}

/** The first day that reached the top. */
export const busiestIndex = (s: Pick<SharedYear, "days">) => s.days.findIndex((d) => d.level === TOP_LEVEL);
