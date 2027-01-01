// What `agentmon serve` passed on to the agents. They are told to keep no log of it, so
// agentmon writes down what each answer used: one file per run, one line per request.
// There is no prompt and no answer in it.

import fsp from "node:fs/promises";
import path from "node:path";

import { identifyModel } from "../models";
import { SERVE_DIR } from "../paths";
import { statAll, walk } from "./fsutil";
import { mergeFiles } from "./merge";
import { isFree } from "./opencode";
import { newParsedFile, type DiscoverResult, type LoaderResult, type LogFile, type ParsedFile, type SourceLoader, type UnreadFile } from "./types";

export interface ServedUsage {
  /** not counting what was read from or written to a cache */
  input: number;
  cacheRead: number;
  cacheWrite: number;
  /** the part of `cacheWrite` that is kept for an hour, which costs more */
  cacheWrite1h: number;
  output: number;
  /** the part of `output` that was reasoning */
  reasoning: number;
}

/** One line of a run's file. */
export interface Served {
  id: string;
  at: number;
  /** the program that answered, and its own name for the model */
  agent: "claude" | "codex" | "opencode";
  model: string;
  /** null when the request ended before the program said */
  usage: ServedUsage | null;
  /** what the program itself says it cost; only OpenCode's is used */
  usd?: number;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** A stand-in for a folder: apps do not say which one they work in. */
const PLACE = "agentmon serve";

export function parseServed(name: string, text: string): ParsedFile {
  const f = newParsedFile("serve", name, `serve-${name}`);
  Object.assign(f, { root: PLACE, title: "Requests from your apps", titleRank: 2 });
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    f.lines++;
    let r: Served;
    try {
      r = JSON.parse(line) as Served;
      if (typeof r.id !== "string" || typeof r.model !== "string" || !num(r.at)) throw new Error();
    } catch {
      f.malformedLines++;
      continue;
    }
    f.firstTs = Math.min(f.firstTs, r.at);
    f.lastTs = Math.max(f.lastTs, r.at);
    if (!r.usage) continue;
    f.assistantLines++;
    const u = r.usage;
    const model = identifyModel(r.model);
    const provider = r.agent === "opencode" ? r.model.split("/")[0] : "";
    const write = num(u.cacheWrite);
    const hour = Math.min(write, num(u.cacheWrite1h));
    f.messages.push({
      messageId: r.id,
      sessionId: f.sessionId,
      projectPath: "",
      ts: r.at,
      source: "serve",
      vendor: model.vendor,
      model: model.key,
      rawModel: `${r.agent}/${r.model}`,
      modelLabel: model.label,
      usage: { input: num(u.input), output: num(u.output), cacheCreate: write, cacheCreate1h: hour, cacheCreate5m: write - hour, cacheRead: num(u.cacheRead), reasoning: num(u.reasoning), webSearch: 0, webFetch: 0 },
      // As in OpenCode's own log: a 0 is a price only where the tokens really were free.
      recordedCost: r.agent === "opencode" && (num(r.usd) > 0 || isFree(provider, r.model)) ? num(r.usd) : undefined,
      isSidechain: false,
      agentType: null,
      toolCalls: [],
      toolIds: [],
      serviceTier: null,
      speed: null,
      version: null,
      gitBranch: null,
    });
  }
  return f;
}

/** Requests that were stopped before the program said what they had used. */
export async function servedUncounted(): Promise<number> {
  const texts = await Promise.all((await list()).map((l) => fsp.readFile(l.path, "utf8").catch(() => "")));
  return texts.join("\n").split('"usage":null').length - 1;
}

const list = async (): Promise<LogFile[]> => statAll((await walk(SERVE_DIR)).filter((p) => p.endsWith(".jsonl")).sort());

async function load(discovered?: DiscoverResult): Promise<LoaderResult> {
  const files: ParsedFile[] = [];
  const unread: UnreadFile[] = [];
  for (const log of discovered?.logs ?? (await list())) {
    try {
      files.push(parseServed(path.basename(log.path, ".jsonl"), await fsp.readFile(log.path, "utf8")));
    } catch (e) {
      unread.push({ source: "serve", file: log.path, bytes: log.size, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return mergeFiles(files, { unread });
}

export const serveLoader: SourceLoader = {
  source: "serve",
  async discover() {
    return { source: "serve", logs: await list(), extra: [] };
  },
  load,
};
