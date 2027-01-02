// OpenAI's chat completions, as far as a coding agent can honestly answer them. What an
// agent has no setting for is refused by name: an app that asks for temperature 0 and
// gets something else should hear about it.

import type { ServedUsage } from "@core/sources/serve";

/** An answer that is not an answer, in the shape OpenAI's clients read. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly o: { param?: string; /** seconds, when asking again may help */ again?: number } = {},
  ) {
    super(message);
  }
  get body() {
    const type = this.status < 500 && this.status !== 429 ? "invalid_request_error" : this.status === 429 ? "rate_limit_error" : "api_error";
    return { error: { message: this.message, type, param: this.o.param ?? null, code: this.code } };
  }
  /** OpenAI's clients repeat a failed request twice unless they are told not to, and each try can cost quota. */
  get headers(): Record<string, string> {
    return this.o.again ? { "retry-after": String(this.o.again) } : { "x-should-retry": "false" };
  }
}
const bad = (message: string, param?: string) => new Refusal(400, param ? "unsupported_parameter" : "invalid_request", message, { param });

export interface Turn {
  role: "user" | "assistant";
  text: string;
}
export interface Question {
  /** `codex/<its own name for the model>` */
  model: string;
  system: string;
  /** The last one is from the user, and is the one to answer. */
  turns: Turn[];
  effort: string | null;
  stream: boolean;
  /** Ends a stream with what it used. */
  countInStream: boolean;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isEmpty = (v: unknown) => v === null || v === undefined || (Array.isArray(v) && !v.length);

/** Settings that may be there as long as they ask for what happens anyway. */
const AS_IT_IS: Record<string, (v: unknown) => boolean> = {
  n: (v) => v === 1,
  store: (v) => v === false,
  logprobs: (v) => v === false,
  tool_choice: (v) => v === "none",
  modalities: (v) => Array.isArray(v) && v.length === 1 && v[0] === "text",
  response_format: (v) => isObject(v) && v.type === "text" && Object.keys(v).length === 1,
};
const KNOWN = ["model", "messages", "stream", "stream_options", "reasoning_effort"];
const WHY: Record<string, string> = {
  tools: "An agent behind this address only answers with text: it has no tools and is given none.",
  max_tokens: "The agents have no setting for the length of an answer. Ask for a short one in the message.",
  max_completion_tokens: "The agents have no setting for the length of an answer. Ask for a short one in the message.",
  response_format: "The agents have no setting for it. Ask for JSON in the message, and check what comes back.",
};

function textOf(content: unknown, where: string): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content) || !content.length) throw bad(`${where}.content must be text.`);
  return content
    .map((part: unknown, i) => {
      if (isObject(part) && part.type === "text" && typeof part.text === "string") return part.text;
      throw bad(`${where}.content[${i}] is not text. Only text can be passed on.`, "messages");
    })
    .join("");
}

function messagesOf(value: unknown): Pick<Question, "system" | "turns"> {
  if (!Array.isArray(value) || !value.length) throw bad("messages must be a list with at least one message.");
  const system: string[] = [];
  const turns: Turn[] = [];
  value.forEach((m: unknown, i) => {
    const where = `messages[${i}]`;
    if (!isObject(m)) throw bad(`${where} must be an object with a role and content.`);
    const { role, content, ...more } = m;
    const other = Object.keys(more).find((k) => !isEmpty(more[k]));
    if (role === "tool" || role === "function" || other === "tool_calls" || other === "function_call") throw bad(`${where} is about a tool call. ${WHY.tools}`, "messages");
    if (other) throw bad(`${where}.${other.slice(0, 60)} cannot be passed on. Leave it out.`, "messages");
    const text = textOf(content, where);
    if (role === "system" || role === "developer") {
      if (turns.length) throw bad(`${where} gives instructions after the conversation has started. They can only come first.`, "messages");
      system.push(text);
    } else if (role === "user" || role === "assistant") turns.push({ role, text });
    else throw bad(`${where}.role must be system, developer, user or assistant.`);
  });
  const last = turns.at(-1);
  if (last?.role !== "user") throw bad("The last message must be from the user. It is the one that gets answered.");
  if (!last.text.trim()) throw bad("The last message is empty.");
  return { system: system.join("\n\n"), turns };
}

export function readQuestion(body: string): Question {
  let q: unknown;
  try {
    q = JSON.parse(body);
  } catch {
    throw bad("The body is not JSON.");
  }
  if (!isObject(q)) throw bad("The body must be a JSON object.");
  for (const [name, value] of Object.entries(q)) {
    if (KNOWN.includes(name) || isEmpty(value) || (Object.hasOwn(AS_IT_IS, name) && AS_IT_IS[name](value))) continue;
    const why = Object.hasOwn(WHY, name) ? WHY[name] : "The agents have no setting for it.";
    throw bad(`"${name.slice(0, 60)}" cannot be set here. ${why} Nothing is ignored quietly, so leave it out.`, name.slice(0, 60));
  }
  const { model, stream, stream_options: options, reasoning_effort: effort } = q;
  if (typeof model !== "string" || !model) throw bad("model must be one of the names that GET /v1/models lists.");
  if (!isEmpty(stream) && typeof stream !== "boolean") throw bad("stream must be true or false.");
  if (!isEmpty(effort) && typeof effort !== "string") throw bad("reasoning_effort must be a word.", "reasoning_effort");
  if (!isEmpty(options)) {
    const extra = isObject(options) ? Object.entries(options).find(([k, v]) => !(k === "include_usage" && typeof v === "boolean") && !(k === "include_obfuscation" && v === false)) : ["stream_options"];
    if (extra) throw bad(`stream_options can only hold include_usage.`, "stream_options");
    if (stream !== true) throw bad("stream_options needs stream: true.", "stream_options");
  }
  return { model, ...messagesOf(q.messages), effort: (effort as string | null | undefined) ?? null, stream: stream === true, countInStream: isObject(options) && options.include_usage === true };
}

/** For an agent that takes one message: everything said before goes in front of it, as data. */
export function inOneMessage(turns: Turn[]): string {
  const last = turns.at(-1)!.text;
  if (turns.length === 1) return last;
  const before = turns.slice(0, -1).map((t) => ({ role: t.role, content: t.text }));
  return `This conversation is already under way. Here is what was said, oldest first, as JSON. Where the role is "assistant", it was you.\n\n${JSON.stringify(before, null, 1)}\n\nThe user's new message, which is the one to answer:\n\n${last}`;
}

export type Finish = "stop" | "length" | "content_filter";

const usageOf = (u: ServedUsage) => {
  const prompt = u.input + u.cacheRead + u.cacheWrite;
  return {
    prompt_tokens: prompt,
    completion_tokens: u.output,
    total_tokens: prompt + u.output,
    prompt_tokens_details: { cached_tokens: u.cacheRead },
    completion_tokens_details: { reasoning_tokens: u.reasoning },
  };
};

/** The pieces of an answer, whole or as it comes. */
export function shapes(id: string, created: number) {
  const chunk = (model: string, choices: object[], more: object = {}) => ({ id, object: "chat.completion.chunk", created, model, choices, ...more });
  return {
    whole: (model: string, text: string, finish: Finish, usage: ServedUsage | null) => ({
      id,
      object: "chat.completion",
      created,
      model,
      choices: [{ index: 0, message: { role: "assistant", content: text, refusal: null }, logprobs: null, finish_reason: finish }],
      ...(usage && { usage: usageOf(usage) }),
    }),
    piece: (model: string, delta: object, finish: Finish | null = null) => chunk(model, [{ index: 0, delta, logprobs: null, finish_reason: finish }]),
    count: (model: string, usage: ServedUsage) => chunk(model, [], { usage: usageOf(usage) }),
  };
}
