import type { TokenUsage } from "./types";

export function emptyUsage(): TokenUsage {
  return {
    input: 0,
    output: 0,
    cacheCreate5m: 0,
    cacheCreate1h: 0,
    cacheCreate: 0,
    cacheRead: 0,
    reasoning: 0,
    webSearch: 0,
    webFetch: 0,
  };
}

/** Add `src` into `target` in place and return it. */
export function addUsage(target: TokenUsage, src: TokenUsage): TokenUsage {
  target.input += src.input;
  target.output += src.output;
  target.cacheCreate5m += src.cacheCreate5m;
  target.cacheCreate1h += src.cacheCreate1h;
  target.cacheCreate += src.cacheCreate;
  target.cacheRead += src.cacheRead;
  target.reasoning += src.reasoning;
  target.webSearch += src.webSearch;
  target.webFetch += src.webFetch;
  return target;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

type Json = Record<string, unknown>;

/** Token counts from one usage object: a response, or a single step inside it. */
export function extractUsage(raw: unknown): TokenUsage {
  const u = (raw ?? {}) as Json;
  const cc = (u.cache_creation ?? {}) as Json;
  const stu = (u.server_tool_use ?? {}) as Json;
  const details = (u.output_tokens_details ?? {}) as Json;
  const cacheCreate = num(u.cache_creation_input_tokens);
  const cacheCreate1h = Math.min(num(cc.ephemeral_1h_input_tokens), cacheCreate);
  return {
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    // Writes with no stated lifetime are 5-minute ones, the only kind older logs had.
    cacheCreate5m: cacheCreate - cacheCreate1h,
    cacheCreate1h,
    cacheCreate,
    cacheRead: num(u.cache_read_input_tokens),
    reasoning: num(details.thinking_tokens), // already inside output
    webSearch: num(stu.web_search_requests),
    webFetch: num(stu.web_fetch_requests),
  };
}

/** The steps of a response that ran on its own model, as separate usages. */
function ownSteps(raw: unknown): TokenUsage[] {
  const it = (raw as Json | null)?.iterations;
  if (!Array.isArray(it)) return [];
  return it.filter((i): i is Json => !!i && (i as Json).type === "message").map(extractUsage);
}

/**
 * What one response used. The top-level counts are the total of its steps, with
 * two gaps that only the steps can fill:
 *   • a response with several steps states the cache lifetime of the first only;
 *   • history carried into a new transcript has its totals set to zero, but keeps
 *     its steps. If the original transcript is gone they are the only record; if it
 *     is not, merge.ts sees the same message id twice and counts it once.
 */
export function responseUsage(raw: unknown): TokenUsage {
  const total = extractUsage(raw);
  const steps = ownSteps(raw).reduce(addUsage, emptyUsage());
  if (totalTokens(total) === 0) {
    return { ...steps, reasoning: total.reasoning, webSearch: total.webSearch, webFetch: total.webFetch };
  }
  if (steps.cacheCreate === total.cacheCreate) {
    total.cacheCreate5m = steps.cacheCreate5m;
    total.cacheCreate1h = steps.cacheCreate1h;
  }
  return total;
}

export interface AdvisorCall {
  model: string;
  usage: TokenUsage;
}

/**
 * `usage.iterations[]` lists every request behind one response. The top-level
 * counts already include all of them EXCEPT advisor calls, which run on another
 * model and are billed separately. So advisor iterations are added, and nothing
 * else is: summing the rest would count the response twice.
 */
export function advisorCalls(raw: unknown): AdvisorCall[] {
  const it = (raw as Json | null)?.iterations;
  if (!Array.isArray(it)) return [];
  return it
    .filter((i): i is Json => !!i && (i as Json).type === "advisor_message")
    .map((i) => ({ model: typeof i.model === "string" ? i.model : "", usage: extractUsage(i) }));
}

/** Size of the largest single prompt, which decides the price tier of a multi-step response. */
export function largestPrompt(raw: unknown): number | undefined {
  const steps = ownSteps(raw);
  if (steps.length < 2) return undefined;
  return Math.max(...steps.map((u) => u.input + u.cacheCreate + u.cacheRead));
}

/**
 * All token types summed (input + output + cache create + cache read).
 * Deliberately excludes `reasoning` (a sub-count already inside `output` for the
 * providers that report it) so totals stay consistent across sources.
 */
export function totalTokens(u: TokenUsage): number {
  return u.input + u.output + u.cacheCreate + u.cacheRead;
}

/** Tokens that were new to the model: everything except cache reads. */
export function billableExCacheRead(u: TokenUsage): number {
  return u.input + u.output + u.cacheCreate;
}

/**
 * Share of prompt tokens served from cache. Uncached input is in the
 * denominator so tools that do not log cache writes (Codex) are comparable.
 */
export function cacheHitRate(u: TokenUsage): number {
  const prompt = u.input + u.cacheCreate + u.cacheRead;
  return prompt > 0 ? u.cacheRead / prompt : 0;
}
