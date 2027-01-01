// What scripts/gen-said.ts writes: lines out of agentmon's own answers, briefs and lists,
// for a project that is invented.

import type { Agent } from "../handoff/session";
import file from "./said.json";

export interface SaidAnswer {
  agent: Agent;
  source: string;
  /** 2026-10-14 */
  date: string;
  who: string;
  question: string | null;
  quote: string;
}
/** Lines of a brief, word for word, and where each is from. */
export interface SaidBrief {
  asked: string;
  from: string;
  then: string;
  decided: [question: string, answer: string];
  changed: string[];
  ran: string[];
  left: string;
}
export interface Said {
  asked: { question: string; answers: SaidAnswer[]; searched: string }[];
  /** By the agent that stopped. */
  briefs: Record<"claude" | "codex" | "opencode", SaidBrief>;
  repeat: { typed: { text: string; source: string }[]; line: string; says: string };
}

export const said = file as unknown as Said;
