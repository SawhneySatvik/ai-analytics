// What a person and an agent said to each other in one session, in order.

import { quotable, summaryOf } from "../handoff/brief";
import type { SessionLog } from "../handoff/session";
import type { Who } from "./rank";

/** What a brief quotes besides: a command, the agent's own summary, and what stopped it. It is never searched. */
export type Did = "command" | "summary" | "error";

export interface Utterance {
  who: Who;
  at: number;
  text: string;
  /** what the agent had asked, for an answer */
  question: string | null;
  /** sent by a script or another agent, as the log says */
  scripted?: boolean;
}

/** Only what was typed, answered, agreed to or written to the person. Commands, files and reasoning are not in it. */
export function talkOf(log: SessionLog): Utterance[] {
  const at = (t: number) => (Number.isFinite(t) && t > 0 ? t : 0);
  const all: Utterance[] = [
    ...log.asks.map((a) => ({ who: "person" as const, at: at(a.at), text: a.text, question: null, ...(a.scripted ? { scripted: true } : {}) })),
    ...log.answers.map((a) => ({ who: "answer" as const, at: at(a.at), text: a.answer, question: a.question })),
    ...log.plans.map((p) => ({ who: "plan" as const, at: at(p.at), text: p.text, question: null })),
    ...log.replies.map((r) => ({ who: "agent" as const, at: at(r.at), text: r.text, question: null })),
  ];
  return all.sort((a, b) => a.at - b.at);
}

export interface Deed {
  who: Did;
  at: number;
  /** the command, or the text of the summary or the error */
  text: string;
  /** null for a command whose exit code is not in the log */
  exit: number | null;
  /** What it printed, as far as it may be shown, once secrets are out of all of it. */
  printed: (clean: (text: string) => string) => string;
}

/**
 * What the agent did, as far as a brief can quote it: checks, what failed, its summary and
 * what stopped it. What else ran is never passed on. It can have printed anything.
 */
export function deedsOf(log: SessionLog): Deed[] {
  const summary = summaryOf(log);
  const none = () => "";
  return [
    ...quotable(log).map((r) => ({ who: "command" as const, at: r.at, text: r.command, exit: r.exit, printed: (clean: (text: string) => string) => r.shown(clean(r.output)) })),
    ...(summary ? [{ who: "summary" as const, at: summary.at, text: summary.text, exit: null, printed: none }] : []),
    ...(log.error ? [{ who: "error" as const, at: log.error.at, text: log.error.text, exit: null, printed: none }] : []),
  ];
}
