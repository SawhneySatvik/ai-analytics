// Codex rollout parser. Pure: it sees lines, never files.
//
// Two generations of usage log exist, and one rollout can hold both:
//   • token_usage_record — one per API response, with its response id. Exact.
//   • token_count        — a running total for the thread. Older rollouts only
//                          have these, so usage is the change between totals.
//
// A forked or resumed thread starts its running total at the PARENT's total.
// Reading that as usage repeats everything the parent did. So the first total only sets a baseline,
// using the size of the last call to know what was new.

import { identifyModel } from "../models";
import { emptyUsage } from "../usage";
import type { HistoryEntry, TokenUsage } from "../types";
import { newParsedFile, type FileParser, type Line, type ParsedFile } from "./types";

type Json = Record<string, unknown>;

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

interface Counts {
  input: number;
  cached: number;
  written: number;
  output: number;
  reasoning: number;
}

function counts(v: unknown): Counts {
  const t = (v ?? {}) as Json;
  return {
    input: num(t.input_tokens),
    cached: num(t.cached_input_tokens),
    written: num(t.cache_write_input_tokens),
    output: num(t.output_tokens),
    reasoning: num(t.reasoning_output_tokens),
  };
}

const minus = (a: Counts, b: Counts): Counts => ({
  input: Math.max(0, a.input - b.input),
  cached: Math.max(0, a.cached - b.cached),
  written: Math.max(0, a.written - b.written),
  output: Math.max(0, a.output - b.output),
  reasoning: Math.max(0, a.reasoning - b.reasoning),
});

/** Codex includes cached and written tokens in `input`; split them out. */
function toUsage(c: Counts): TokenUsage {
  const u = emptyUsage();
  u.cacheRead = c.cached;
  u.cacheCreate = c.written;
  u.input = Math.max(0, c.input - c.cached - c.written);
  u.output = c.output;
  u.reasoning = c.reasoning;
  return u;
}

/** How a person's answer to a question opens, in versions that log it as a message. */
const REPLY = "<send_user_message_question_reply";

// Messages, reasoning and tool output are most of a rollout and are never decoded.
const WANTED = [
  '"type":"session_meta"',
  '"type":"turn_context"',
  '"type":"thread_settings_applied"',
  '"type":"token_usage_record"',
  '"type":"token_count"',
  '"type":"raw_response_completed"',
  '"type":"user_message"',
  '"type":"UserMessage"',
  `"text":"${REPLY}`,
];
/** The tool that stops until the person answers, in versions that log the answer as its output. */
const ASKS = "request_user_input";
const CALLS = ['"type":"function_call"', '"type":"custom_tool_call"', '"type":"web_search_call"', '"type":"local_shell_call"'];

function isRelevant(l: Line): boolean {
  if (WANTED.some((w) => l.has(w)) || CALLS.some((c) => l.has(c))) return true;
  return !l.has('"type":"');
}

function firstText(content: unknown): string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  for (const b of content as (Json | null)[]) {
    const t = str(b?.text);
    if (t) return t;
  }
  return null;
}

export function threadIdFromName(baseName: string): string {
  const stem = baseName.replace(/\.jsonl(\.zst)?$/, "");
  return stem.match(/([0-9a-f]{8}-[0-9a-f-]{27})$/i)?.[1] ?? stem;
}

export class CodexParser implements FileParser {
  private out: ParsedFile;
  private threadId: string;
  private agentType: string | null = null;
  private branch: string | null = null;
  private version: string | null = null;
  private sawMeta = false;
  private model = "";
  private effort: string | null = null;
  private previous: Counts | null = null;
  private covered = false; // the next running total already has its own record
  private pending: { names: string[]; ids: string[] } = { names: [], ids: [] };
  private recorded = new Set<string>();
  private reviews = new Map<string, { usage: Counts; ts: number; model: string }>();
  private items = new Set<string>();
  private asked = new Set<string>(); // questions still open, by call id

  constructor(baseName: string) {
    this.threadId = threadIdFromName(baseName);
    this.out = newParsedFile("codex", baseName, this.threadId);
  }

  line(l: Line): void {
    const { out } = this;
    out.lines++;
    if (!isRelevant(l) && ![...this.asked].some((id) => l.has(`"call_id":"${id}"`))) return;
    let o: { timestamp?: string; type?: string; payload?: Json };
    try {
      o = JSON.parse(l.text());
    } catch {
      out.malformedLines++;
      return;
    }
    const p = o.payload ?? {};
    const ts = Date.parse(str(o.timestamp) ?? "");
    if (Number.isFinite(ts)) {
      if (ts < out.firstTs) out.firstTs = ts;
      if (ts > out.lastTs) out.lastTs = ts;
    }

    switch (o.type) {
      case "session_meta":
        return this.meta(p);
      case "turn_context":
        this.settings(p.model, p.effort);
        out.cwd ||= str(p.cwd) ?? "";
        return;
      case "response_item":
        if (p.type === "message") return p.role === "user" && firstText(p.content)?.startsWith(REPLY) ? this.answer(str(p.id), ts) : undefined;
        if (p.type === "function_call_output") return this.asked.delete(str(p.call_id) ?? "") ? this.answer(str(p.call_id), ts) : undefined;
        return this.toolCall(p);
      case "token_usage_record": {
        const id = str(p.response_id) ?? `${this.threadId}:r${this.recorded.size}`;
        if (this.recorded.has(id)) return;
        this.recorded.add(id);
        this.covered = true;
        return this.emit(id, counts(p.usage), ts);
      }
      case "event_msg":
        return this.event(p, ts);
    }
  }

  private event(p: Json, ts: number): void {
    switch (p.type) {
      case "thread_settings_applied": {
        const s = (p.thread_settings ?? {}) as Json;
        return this.settings(s.model, s.reasoning_effort);
      }
      case "raw_response_completed": {
        const id = str(p.response_id);
        if (!id || !p.token_usage) return;
        this.covered = true;
        const model = str((p.guardian as Json | undefined)?.model) ?? "";
        this.reviews.set(id, { usage: counts(p.token_usage), ts, model });
        return;
      }
      case "user_message":
        return this.prompt(str(p.message), `${this.threadId}:p${this.out.prompts.length}`, ts);
      case "item_completed": {
        const item = (p.item ?? {}) as Json;
        if (item.type !== "UserMessage") return;
        const id = str(item.id) ?? `${this.threadId}:p${this.out.prompts.length}`;
        return this.prompt(firstText(item.content), id, ts);
      }
      case "token_count":
        return this.runningTotal((p.info ?? null) as Json | null, ts);
    }
  }

  private meta(p: Json): void {
    // A forked rollout repeats its parent's session_meta after its own.
    if (this.sawMeta) return;
    this.sawMeta = true;
    const { out } = this;
    this.threadId = str(p.id) ?? this.threadId;
    const source = p.source as Json | string | undefined;
    const sub = typeof source === "object" ? ((source?.subagent ?? null) as Json | string | null) : null;
    const spawn = typeof sub === "object" ? ((sub?.thread_spawn ?? null) as Json | null) : null;
    const parent = str(p.parent_thread_id) ?? str(spawn?.parent_thread_id);
    out.isSidechain = sub != null || p.thread_source === "subagent" || p.thread_source === "guardian_review";
    // session_id names the thread the person started, whatever the nesting depth.
    out.sessionId = str(p.session_id) ?? (out.isSidechain ? parent : null) ?? this.threadId;
    if (out.isSidechain) {
      const other = typeof sub === "string" ? sub : str(sub?.other);
      this.agentType = str(p.agent_role) ?? str(spawn?.agent_role) ?? other ?? "subagent";
    }
    out.cwd = str(p.cwd) ?? "";
    out.root = out.cwd || null;
    this.branch = str((p.git as Json | undefined)?.branch);
    this.version = str(p.cli_version);
  }

  private settings(model: unknown, effort: unknown): void {
    this.model = str(model) ?? this.model;
    this.effort = str(effort) ?? this.effort;
  }

  private prompt(text: string | null, id: string, ts: number): void {
    const { out } = this;
    const t = text?.replace(/\s+/g, " ").trim();
    // Older versions log injected context (<environment_context>…) as a user turn.
    if (out.isSidechain || !t || /^<[a-z_]+>/.test(t) || this.items.has(id)) return;
    this.items.add(id);
    out.prompts.push({ id, ts });
  }

  private answer(id: string | null, ts: number): void {
    const { out } = this;
    if (!out.isSidechain) out.prompts.push({ id: id ?? `${this.threadId}:p${out.prompts.length}`, ts, answer: true });
  }

  private toolCall(p: Json): void {
    const type = str(p.type) ?? "";
    if (!type.endsWith("_call")) return;
    const name = str(p.name) ?? type.replace(/_call$/, "");
    if (name === ASKS && str(p.call_id)) this.asked.add(str(p.call_id)!);
    this.pending.names.push(str(p.namespace) ? `${p.namespace}.${name}` : name);
    this.pending.ids.push(str(p.call_id) ?? str(p.id) ?? `${this.threadId}:t${this.out.lines}`);
  }

  private runningTotal(info: Json | null, ts: number): void {
    if (!info?.total_token_usage) return;
    const total = counts(info.total_token_usage);
    const before = this.previous ?? (info.last_token_usage ? minus(total, counts(info.last_token_usage)) : counts(null));
    this.previous = total;
    const isCovered = this.covered;
    this.covered = false;
    const delta = minus(total, before);
    if (isCovered || delta.input + delta.output === 0) return;
    this.emit(`${this.threadId}:c${this.out.messages.length}`, delta, ts);
  }

  private emit(id: string, c: Counts, ts: number, rawModel = this.model): void {
    const { out, pending } = this;
    const model = identifyModel(rawModel);
    this.pending = { names: [], ids: [] };
    out.assistantLines++;
    out.messages.push({
      messageId: id,
      sessionId: "",
      projectPath: "",
      ts: Number.isFinite(ts) ? ts : 0,
      source: "codex",
      vendor: model.vendor,
      model: model.key,
      rawModel: rawModel || "unknown",
      modelLabel: model.label,
      usage: toUsage(c),
      isSidechain: false,
      agentType: null,
      toolCalls: pending.names,
      toolIds: pending.ids,
      serviceTier: null,
      speed: null,
      effort: this.effort,
      version: this.version,
      gitBranch: this.branch,
    });
  }

  finish(): ParsedFile {
    const { out } = this;
    for (const [id, r] of this.reviews) {
      if (!this.recorded.has(id)) this.emit(id, r.usage, r.ts, r.model || this.model);
    }
    // Usage logged before the first turn_context belongs to the model named next.
    const named = out.messages.find((m) => m.model !== "unknown");
    for (const m of out.messages) {
      m.sessionId = out.sessionId;
      m.isSidechain = out.isSidechain;
      m.agentType = this.agentType;
      if (m.model === "unknown" && named) {
        m.model = named.model;
        m.rawModel = named.rawModel;
        m.modelLabel = named.modelLabel;
        m.vendor = named.vendor;
      }
    }
    return out;
  }
}

/** Thread names by thread id. The last one written holds. */
export function parseCodexNames(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line) as { id?: unknown; thread_name?: unknown };
      if (str(o.id) && str(o.thread_name)) out.set(o.id as string, o.thread_name as string);
    } catch {
      /* one bad line only loses a name */
    }
  }
  return out;
}

export function parseCodexHistory(text: string): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line) as { session_id?: string; ts?: number; text?: string };
      if (typeof o.text === "string" && typeof o.ts === "number") {
        out.push({ source: "codex", display: o.text, timestamp: o.ts * 1000, project: "", sessionId: o.session_id ?? "" });
      }
    } catch {
      /* one bad history line only affects command counts */
    }
  }
  return out;
}
