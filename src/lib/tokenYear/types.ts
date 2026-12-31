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
export const TOKEN_YEAR_VERSION = 2;

export interface YearDay {
  date: string;
  tokens: number;
  /** The part of `tokens` that only Claude Code reports, because the logs are gone. */
  reported: number;
  /** The part of the other tokens that was used between 8pm and 5am, local time. */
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
  reported: number;
  replies: number;
  /** USD at API list prices, for the tokens in logs; null when the model has no public price. */
  listPrice: number | null;
  /** Share of all tokens, 0 to 1. */
  share: number;
}

export interface YearTool {
  source: Source;
  label: string;
  tokens: number;
  reported: number;
  replies: number;
  listPrice: number;
  share: number;
  /** First and last day this tool is known to have been used, inside the period. */
  first: string;
  last: string;
}

export interface Coverage {
  /** First and last day with any activity, inside the period. */
  first: string | null;
  last: string | null;
  /** False when what is known starts well after the period does. */
  complete: boolean;
  /** Prompts from inside the period whose session logs no longer exist, and whose tokens nobody reports. */
  lostPrompts: number;
  /** So much is missing after `first` that shares of the whole mean little. */
  gaps: boolean;
  /** Days that were active, but nobody knows how much was used on them. */
  blankDays: number;
  /** Where the reported tokens come from: the day Claude Code's figures were read, and why its file is not used now. */
  reported: { asOf: string; problem: string | null } | null;
  /** Reported tokens without a date that are not proven to be from this period, and so are not in it. */
  undatedElsewhere: number;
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
    /** Counted and reported together: `counted` + `reported`. */
    tokens: number;
    /** In logs that agentmon has read. */
    counted: number;
    /** What Claude Code reports beyond that. No price, project, session or hour is known for it. */
    reported: number;
    /** The part of `reported` that has no date, and so is in none of `days`. */
    undated: number;
    /** From here on, everything comes from the logs alone, but for `activeDays`. */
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
