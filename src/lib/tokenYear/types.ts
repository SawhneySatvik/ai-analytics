// The Token Year: everything any surface may show about someone's year with
// coding agents. The terminal, cards, links, skill and MCP server all read this
// object and nothing else.
//
// It holds counts, dates and names from fixed lists. Project names, session
// titles, paths, prompts, branches, and the names of custom tools, agents or
// models never enter it. build.ts fills it field by field, so nothing gets in by
// being forgotten, and test/privacy.test.ts tries to smuggle names through.

import type { Source } from "../types";
import type { Period } from "./period";

/** Raised when a field is removed or changes meaning. */
export const TOKEN_YEAR_VERSION = 1;

export interface YearDay {
  date: string;
  tokens: number;
  /** The part of `tokens` used between 8pm and 5am, local time. */
  late: number;
  replies: number;
  prompts: number;
  /** How many different tools were used. */
  tools: number;
}

export interface YearModel {
  key: string;
  label: string;
  tokens: number;
  replies: number;
  /** USD at API list prices; null when the model has no public price. */
  listPrice: number | null;
  /** Share of all tokens, 0 to 1. */
  share: number;
}

export interface YearTool {
  source: Source;
  label: string;
  tokens: number;
  replies: number;
  listPrice: number;
  share: number;
  /** First and last day this tool's logs show, inside the period. */
  first: string;
  last: string;
}

export interface Coverage {
  /** First and last day with any activity, inside the period. */
  first: string | null;
  last: string | null;
  /** False when the logs start well after the period does. */
  complete: boolean;
  /** Prompts from inside the period whose session logs no longer exist. */
  lostPrompts: number;
  /** So many logs are missing after `first` that shares of the whole mean little. */
  gaps: boolean;
  unreadFiles: number;
  unpriced: { label: string; tokens: number }[];
}

/** What each axis measures; 0 is the first word, 1 the second. */
export interface Axis {
  id: "leash" | "rhythm" | "clock";
  /** The measured figure behind the verdict. */
  value: number;
  high: boolean;
}

export type AgentTypeId =
  | "editor"
  | "lamplighter"
  | "firefighter"
  | "crammer"
  | "dispatcher"
  | "lighthouse"
  | "launch"
  | "storm";

export interface AgentType {
  id: AgentTypeId;
  axes: [Axis, Axis, Axis];
}

export interface Twist {
  id: TwistId;
  /** How far from ordinary, 0 to 1. Only used to rank one person's facts. */
  score: number;
  /** Numbers, dates (YYYY-MM-DD) and hours. The wording lives in words.ts. */
  values: Record<string, number | string>;
}

export type TwistId =
  | "singleDay"
  | "oneDay"
  | "halfInDays"
  | "lateBloom"
  | "vanished"
  | "afterMidnight"
  | "weekends"
  | "window"
  | "oneHour"
  | "longestRun"
  | "helpers"
  | "bothSides"
  | "loyal"
  | "switches"
  | "unbroken"
  | "roundTheClock"
  | "rereading";

export interface TokenYear {
  version: typeof TOKEN_YEAR_VERSION;
  period: Period;
  coverage: Coverage;
  totals: {
    tokens: number;
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    /** USD at API list prices. Not what anyone on a plan paid. */
    listPrice: number;
    /** The same tokens with no caching, at the same prices. */
    listPriceUncached: number;
    /** Share of prompt tokens read from cache, 0 to 1. */
    cacheHitRate: number;
    replies: number;
    prompts: number;
    sessions: number;
    projects: number;
    toolCalls: number;
    activeDays: number;
    /** Tokens used by subagents. */
    helperTokens: number;
  };
  /** Every day of the period, quiet ones included. */
  days: YearDay[];
  /** Prompts by local hour, 0 to 23 (replies, for logs that hold no prompts). */
  hours: number[];
  /** The same by weekday, Sunday first. */
  weekdays: number[];
  models: YearModel[];
  tools: YearTool[];
  streak: { days: number; from: string | null; to: string | null };
  busiest: YearDay | null;
  /** The longest stretch the agent worked after a single prompt. */
  longestRun: { replies: number; minutes: number; date: string } | null;
  type: AgentType | null;
  /** The most unusual facts, best first. The first is the plot twist. */
  twists: Twist[];
}
