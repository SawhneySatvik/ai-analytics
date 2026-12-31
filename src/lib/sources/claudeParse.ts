// Claude Code transcript parser. Pure: it sees lines, never files, so the Node
// loader, its workers and the browser all use the same code.
//
// One response is written as several lines (one per content block) that repeat
// the same message id and carry a running usage total. Counting lines instead of
// ids is the classic way to over-report Claude Code usage, so: the last line of
// an id wins, and merge.ts removes copies that resumed sessions leave behind.

import { identifyModel } from "../models";
import { encodeProjectDir } from "../projectPath";
import { advisorCalls, emptyUsage, largestPrompt, responseUsage } from "../usage";
import type { HistoryEntry } from "../types";
import { newParsedFile, type FileParser, type Line, type ParsedFile, type ParsedMessage, type TitleRank } from "./types";

type Json = Record<string, unknown>;

export interface ClaudeFileCtx {
  file: string;
  sessionId: string;
  isSidechain: boolean;
  agentType: string | null;
  /** encoded project folder the transcript sits in */
  projectKey: string;
}

// Only these line types carry anything we use. Tool results are about three
// quarters of a transcript's bytes, and are never decoded.
const WANTED = ['"type":"user"', '"type":"summary"', '"type":"ai-title"', '"type":"custom-title"'];

function isRelevant(l: Line): boolean {
  if (l.has('"type":"assistant"')) return true;
  if (l.has('"type":"queued_command"')) return l.has('"kind":"human"');
  if (l.has('"type":"tool_result"')) return false;
  if (WANTED.some((w) => l.has(w))) return true;
  return !l.has('"type":"'); // odd spacing or not an entry at all: look closer
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

// Text Claude Code writes into the user's turn on their behalf.
const NOT_TYPED = /^(<(local-command-|bash-std|task-notification)|\[Request interrupted)/;

/** True for something a person typed, not a tool result, reminder or summary. */
function isHumanPrompt(o: Json): boolean {
  if (o.isMeta || o.isCompactSummary || o.promptSource === "system") return false;
  const origin = (o.origin as Json | undefined)?.kind;
  if (origin != null && origin !== "human") return false;
  const c = (o.message as { content?: unknown } | undefined)?.content;
  let text = typeof c === "string" ? c : "";
  if (Array.isArray(c)) {
    const blocks = c as (Json | null)[];
    if (blocks.some((b) => b?.type === "tool_result")) return false;
    text = str(blocks.find((b) => b?.type === "text")?.text) ?? "";
  }
  text = text.trim();
  return text.length > 0 && !NOT_TYPED.test(text);
}

/** A prompt typed while the agent was busy is logged as an attachment instead. */
function isQueuedHumanPrompt(o: Json): boolean {
  const a = o.attachment as Json | undefined;
  return a?.type === "queued_command" && !a.isMeta && (a.origin as Json | undefined)?.kind === "human";
}

/** Tools that stop until the person answers. */
const ASKS = new Set(["AskUserQuestion", "ExitPlanMode"]);

export class ClaudeParser implements FileParser {
  private asked = new Set<string>(); // questions still open, by tool call id
  private out: ParsedFile;
  private seen = new Set<string>();
  private byId = new Map<string, { msg: ParsedMessage; usage: unknown }>();

  constructor(private ctx: ClaudeFileCtx) {
    this.out = newParsedFile("claude", ctx.file, ctx.sessionId);
    this.out.isSidechain = ctx.isSidechain;
    this.out.projectKey = ctx.projectKey;
  }

  line(l: Line): void {
    const { out } = this;
    out.lines++;
    if (!isRelevant(l) && ![...this.asked].some((id) => l.has(`"tool_use_id":"${id}"`))) return;
    let o: Json;
    try {
      o = JSON.parse(l.text()) as Json;
    } catch {
      out.malformedLines++;
      return;
    }

    const uuid = str(o.uuid);
    if (uuid) {
      if (this.seen.has(uuid)) {
        out.duplicateLines++;
        return;
      }
      this.seen.add(uuid);
    }

    const cwd = str(o.cwd);
    if (cwd) {
      out.cwd ||= cwd;
      if (!out.root && encodeProjectDir(cwd) === this.ctx.projectKey) out.root = cwd;
    }
    const ts = typeof o.timestamp === "string" ? Date.parse(o.timestamp) : NaN;

    switch (o.type) {
      case "summary":
        return this.title(o.summary, 1);
      case "ai-title":
        return this.title(o.aiTitle ?? o.title ?? o.name, 2);
      case "custom-title":
        return this.title(o.customTitle ?? o.title, 3);
      case "user":
        this.time(ts);
        this.answer(o, ts);
        if (!out.isSidechain && isHumanPrompt(o)) out.prompts.push({ id: uuid ?? `${out.file}:${out.lines}`, ts });
        return;
      case "attachment":
        if (!out.isSidechain && isQueuedHumanPrompt(o)) out.prompts.push({ id: uuid ?? `${out.file}:${out.lines}`, ts });
        return;
      case "assistant":
        this.time(ts);
        out.assistantLines++;
        return this.assistant(o, uuid, ts);
    }
  }

  private answer(o: Json, ts: number): void {
    const content = (o.message as { content?: unknown } | undefined)?.content;
    if (!this.asked.size || !Array.isArray(content)) return;
    for (const b of content as (Json | null)[]) {
      const id = b?.type === "tool_result" ? str(b.tool_use_id) : null;
      if (id && this.asked.delete(id)) this.out.prompts.push({ id, ts, answer: true });
    }
  }

  private title(v: unknown, rank: TitleRank): void {
    const t = str(v)?.trim();
    if (!t || this.out.isSidechain || rank < this.out.titleRank) return;
    this.out.title = t;
    this.out.titleRank = rank;
  }

  private time(ts: number): void {
    if (!Number.isFinite(ts)) return;
    if (ts < this.out.firstTs) this.out.firstTs = ts;
    if (ts > this.out.lastTs) this.out.lastTs = ts;
  }

  private assistant(o: Json, uuid: string | null, ts: number): void {
    const { out } = this;
    const message = (o.message ?? {}) as Json;
    const id = str(message.id) ?? `uuid:${uuid ?? `${out.file}:${out.lines}`}`;
    const names: string[] = [];
    const ids: string[] = [];
    if (Array.isArray(message.content)) {
      for (const b of message.content as (Json | null)[]) {
        const name = b?.type === "tool_use" ? str(b.name) : null;
        if (!name) continue;
        if (ASKS.has(name) && !out.isSidechain && str(b!.id)) this.asked.add(str(b!.id)!);
        names.push(name);
        ids.push(str(b!.id) ?? `${id}:${out.lines}:${ids.length}`);
      }
    }

    const known = this.byId.get(id);
    if (known) {
      known.usage = message.usage;
      if (Number.isFinite(ts) && ts >= known.msg.ts) {
        known.msg.ts = ts;
        known.msg.timestamp = o.timestamp as string;
      }
      known.msg.toolCalls.push(...names);
      known.msg.toolIds.push(...ids);
      return;
    }

    const usage = (message.usage ?? {}) as Json;
    const model = identifyModel(message.model as string | undefined);
    this.byId.set(id, {
      usage: message.usage,
      msg: {
        messageId: id,
        uuid: uuid ?? id,
        requestId: str(o.requestId),
        sessionId: out.sessionId,
        projectPath: "",
        ts: Number.isFinite(ts) ? ts : 0,
        timestamp: str(o.timestamp) ?? "",
        source: "claude",
        vendor: model.vendor,
        model: model.key,
        rawModel: str(message.model) ?? "unknown",
        modelLabel: model.label,
        usage: emptyUsage(),
        isSidechain: out.isSidechain,
        agentType: out.isSidechain ? (str(o.attributionAgent) ?? this.ctx.agentType) : null,
        toolCalls: names,
        toolIds: ids,
        serviceTier: str(usage.service_tier),
        speed: str(usage.speed),
        geo: str(usage.inference_geo),
        effort: str(o.effort),
        skill: str(o.attributionSkill),
        mcpServer: str(o.attributionMcpServer),
        plugin: str(o.attributionPlugin),
        version: str(o.version),
        gitBranch: str(o.gitBranch),
      },
    });
  }

  finish(): ParsedFile {
    for (const { msg, usage } of this.byId.values()) {
      msg.usage = responseUsage(usage);
      const prompt = largestPrompt(usage);
      if (prompt != null) msg.promptTokens = prompt;
      this.out.messages.push(msg);
      advisorCalls(usage).forEach((a, i) => {
        const model = identifyModel(a.model);
        this.out.messages.push({
          ...msg,
          messageId: `${msg.messageId}#advisor${i}`,
          uuid: `${msg.uuid}#advisor${i}`,
          vendor: model.vendor,
          model: model.key,
          rawModel: a.model || "unknown",
          modelLabel: model.label,
          usage: a.usage,
          promptTokens: undefined,
          toolCalls: [],
          toolIds: [],
          speed: null,
          isAdvisor: true,
        });
      });
    }
    return this.out;
  }
}

export function parseClaudeHistory(text: string): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line) as Partial<HistoryEntry>;
      if (typeof o.display === "string" && typeof o.timestamp === "number") {
        out.push({
          source: "claude",
          display: o.display,
          timestamp: o.timestamp,
          project: o.project ?? "",
          sessionId: o.sessionId ?? "",
        });
      }
    } catch {
      /* one bad history line only affects command counts */
    }
  }
  return out;
}

/** Subagent type from the `.meta.json` file that sits beside a sidechain transcript. */
export function parseAgentMeta(text: string): string | null {
  try {
    return str((JSON.parse(text) as { agentType?: unknown }).agentType);
  } catch {
    return null;
  }
}

/** Session, project folder and sidechain flag from a path relative to `projects/`. */
export function classifyClaudePath(rel: string): Pick<ClaudeFileCtx, "sessionId" | "isSidechain" | "projectKey"> {
  const segs = rel.split(/[\\/]/);
  if (segs.length === 2) return { sessionId: segs[1].replace(/\.jsonl$/, ""), isSidechain: false, projectKey: segs[0] };
  return { sessionId: segs[1] ?? "", isSidechain: true, projectKey: segs[0] ?? "" };
}
