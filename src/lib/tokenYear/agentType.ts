// Eight agent types from three things we can measure. The cut-offs are fixed and
// public; they are ours, not percentiles, since we hold no data about others.

import type { AgentType, AgentTypeId } from "./types";

/** Replies per prompt from which someone is letting the agent run. */
export const LONG_LEASH = 15;
/** Share of tokens on the busiest tenth of active days from which it is sprints. */
export const SPRINTS = 0.35;
/** Share of prompts between 8pm and 5am from which it is a night job. */
export const NIGHTS = 0.35;

// leash (short, long) × rhythm (steady, sprints) × clock (day, night)
const TYPES: AgentTypeId[] = ["editor", "lamplighter", "firefighter", "crammer", "dispatcher", "lighthouse", "launch", "storm"];

export function agentType(m: { repliesPerPrompt: number; peakShare: number; lateShare: number }): AgentType {
  const leash = m.repliesPerPrompt >= LONG_LEASH;
  const rhythm = m.peakShare >= SPRINTS;
  const clock = m.lateShare >= NIGHTS;
  return {
    id: TYPES[Number(leash) * 4 + Number(rhythm) * 2 + Number(clock)],
    axes: [
      { id: "leash", value: m.repliesPerPrompt, high: leash },
      { id: "rhythm", value: m.peakShare, high: rhythm },
      { id: "clock", value: m.lateShare, high: clock },
    ],
  };
}

/** Share held by the largest tenth of `values` (at least one item). `besides` is known to be there, but not on which day. */
export function peakShare(values: number[], besides = 0): number {
  const total = values.reduce((a, b) => a + b, besides);
  if (!total) return 0;
  const top = [...values].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(values.length / 10)));
  return top.reduce((a, b) => a + b, 0) / total;
}
