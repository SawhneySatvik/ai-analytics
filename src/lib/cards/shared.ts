// The part of a Token Year that a card needs and a link can hold: numbers, dates
// and names from fixed lists. Cards are drawn from this even when nobody shares
// anything, so the picture on your disk and the one a friend sees are the same.

import { dateKey } from "../aggregate";
import { decodeYear, encodeYear } from "./code";
import { isAgent } from "../models";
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
  /** True when so much is missing that an empty day may not have been a day off. */
  gaps: boolean;
  /** Counted and reported together. */
  tokens: number;
  /** The part that only Claude Code reports, and the part of that which has no date and no bar. */
  reported: number;
  undated: number;
  busiestTokens: number;
  activeDays: number;
  /** Null when no log is left to tell it from. */
  type: AgentTypeId | null;
  lateShare: number;
  streak: number;
  cacheHitRate: number;
  models: number;
  /** Most replies to a single prompt. */
  longestRun: number;
  tools: Source[];
}

/**
 * A day's height on the card, in proportion to its tokens, so that the bars add up to
 * the total printed next to them. Only the busiest day reaches the top, and no active
 * day is less than one step.
 */
export function dayLevel(tokens: number, most: number): number {
  if (!(tokens > 0) || !(most > 0)) return 0;
  if (tokens >= most) return TOP_LEVEL;
  return Math.min(TOP_LEVEL - 1, Math.max(1, Math.round(TOP_LEVEL * (tokens / most))));
}

/** The coding agents among them. agentmon serve is only named when there is nothing else. */
const agentsOf = (all: Source[]): Source[] => (all.some(isAgent) ? all.filter(isAgent) : all);

export const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

/** Null when the period has no activity: there is nothing to draw. */
export function toShared(y: TokenYear, handle: string | null = null): SharedYear | null {
  const { first, last, complete } = y.coverage;
  if (!first || !last || !y.busiest) return null;
  const start = complete ? y.period.from : first;
  const most = y.busiest.tokens;
  const s: SharedYear = {
    handle,
    period: y.period.id,
    start,
    days: y.days.filter((d) => d.date >= start).map((d) => {
      const gone = d.reported * 2 > d.tokens;
      return { level: dayLevel(d.tokens, most), late: !gone && d.late * 2 > d.tokens - d.reported, ...(gone ? { gone } : {}) };
    }),
    first,
    last,
    complete,
    gaps: y.coverage.gaps || y.coverage.blankDays > 0,
    tokens: y.totals.tokens,
    reported: y.totals.reported,
    undated: y.totals.undated,
    busiestTokens: most,
    activeDays: y.totals.activeDays,
    type: y.type?.id ?? null,
    lateShare: y.type?.axes.find((a) => a.id === "clock")!.value ?? 0,
    streak: y.streak.days,
    cacheHitRate: y.totals.cacheHitRate,
    models: y.models.length,
    longestRun: y.longestRun?.replies ?? 0,
    tools: agentsOf(y.tools.map((x) => x.source)),
  };
  // Drawn from what a link would hold, so your picture and a friend's are one. Only
  // periods too long for a link are drawn from the full figures.
  const code = encodeYear(s);
  return (code && decodeYear(code)) || s;
}

/** The date of the i-th day on the card. */
export function dayAt(s: Pick<SharedYear, "start">, i: number): string {
  const [y, m, d] = s.start.split("-").map(Number);
  return dateKey(new Date(y, m - 1, d + i, 12).getTime());
}

/** The first day that reached the top. */
export const busiestIndex = (s: Pick<SharedYear, "days">) => s.days.findIndex((d) => d.level === TOP_LEVEL);
