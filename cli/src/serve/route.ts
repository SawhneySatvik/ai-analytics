// What the server needs to know of an agent, whichever it is.

import type { ServedUsage } from "@core/sources/serve";
import type { Finish, Question } from "./chat.js";
import { Refusal } from "./chat.js";

export interface Model {
  /** the program's own name for it */
  id: string;
  /** what reasoning_effort may be, as far as the program says */
  efforts: string[];
}
export type Found =
  | { state: "ready"; models: Model[]; /** whose bill or limits an answer counts against */ paid: string }
  | { state: "missing" | "signed-out" | "left-out"; why: string };

/** Where an answer goes as it comes. */
export interface Out {
  text: (piece: string) => void;
  /** What it has used so far. Kept even when the request ends early. */
  used: (usage: ServedUsage, usd?: number) => void;
  /** The model that answers, by the program's own account. */
  by: (model: string) => void;
}

export interface Route {
  id: "codex" | "claude" | "opencode";
  name: string;
  /** Is it here, signed in, and which models has it? Asks the program, and spends nothing. */
  look: (signal: AbortSignal) => Promise<Found>;
  /** Models it takes besides those it lists. */
  alsoTakes?: (model: string) => boolean;
  /** `q.model` is the program's own name here. */
  answer: (q: Question, out: Out, signal: AbortSignal) => Promise<Finish>;
}

/** What replaces the agent's own instructions when the app gives none. Empty would bring those back. */
export const PLAIN = "You are a helpful assistant.";

// The same few failures, whichever agent has them.
const again = (name: string, said: string) => (said ? ` ${name} says: ${said.trim().slice(0, 500)}` : "");
export const failures = (name: string, signIn: string) => ({
  signedOut: (said = "") => new Refusal(403, "agent_signed_out", `${name} is not signed in, or its sign-in has run out. Run ${signIn} in a terminal.${again(name, said)}`),
  limit: (said = "") => new Refusal(429, "limit_reached", `${name} has reached a limit of your plan or account.${again(name, said)}`),
  noModel: (model: string) => new Refusal(404, "model_not_found", `${name} has no model called ${model}, or not for your account.`, { param: "model" }),
  tooLong: () => new Refusal(400, "context_length_exceeded", "The conversation is too long for this model.", { param: "messages" }),
  failed: (said = "") => new Refusal(502, "agent_failed", `${name} could not get an answer.${again(name, said)}`),
  broke: () => new Refusal(502, "agent_failed", `The connection of ${name} to its model broke off in the middle of the answer.`),
  /** Should never be seen: the program did more than answer, so it was stopped. */
  loose: (what: string) => new Refusal(502, "not_locked_down", `${name} ${what}, so agentmon stopped it. Update agentmon, or leave this agent out.`),
});
