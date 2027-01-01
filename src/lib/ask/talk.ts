// What a person and an agent said to each other in one session, in order.

import type { SessionLog } from "../handoff/session";
import type { Who } from "./rank";

export interface Utterance {
  who: Who;
  at: number;
  text: string;
  /** what the agent had asked, for an answer */
  question: string | null;
}

/** Only what was typed, answered, agreed to or written to the person. Commands, files and reasoning are not in it. */
export function talkOf(log: SessionLog): Utterance[] {
  const at = (t: number) => (Number.isFinite(t) && t > 0 ? t : 0);
  const all: Utterance[] = [
    ...log.asks.map((a) => ({ who: "person" as const, at: at(a.at), text: a.text, question: null })),
    ...log.answers.map((a) => ({ who: "answer" as const, at: at(a.at), text: a.answer, question: a.question })),
    ...log.plans.map((p) => ({ who: "plan" as const, at: at(p.at), text: p.text, question: null })),
    ...log.replies.map((r) => ({ who: "agent" as const, at: at(r.at), text: r.text, question: null })),
  ];
  return all.sort((a, b) => a.at - b.at);
}
