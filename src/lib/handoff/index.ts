// The one way to another session's text. The permission is checked here, so that the
// command, the MCP tools and the local API cannot differ about it.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { makeBrief, plain, resumeCommand, type Brief } from "./brief";
import { allowedSince, type Permission } from "./consent";
import { allLogs, findSessions, withoutCaller, type Caller, type Found } from "./find";
import { laterDecisions } from "./later";
import { gitState } from "./git";
import { projectOf } from "./project";
import { envValues, removeSecrets, secretEnv } from "./secrets";
import { AGENT_NAMES, type Agent } from "./session";

export { AGENT_NAMES, type Agent, type Brief, type Caller, type Found };

/** Something the person or the agent can put right. */
export class HandoffError extends Error {
  constructor(
    readonly why: "not-allowed" | "none" | "unknown" | "itself",
    message: string,
  ) {
    super(message);
  }
}

export const HOW_TO_ALLOW = "npx agentmon handoff on";

/** The same words wherever it is asked for: what is off, why, and the one way to turn it on. */
function whyOff(dir: string, what: Permission): string {
  const project = projectOf(dir);
  const off = {
    handoff: `Handoffs are off for ${project}. They pass text from one coding agent's sessions to another, so only the person can turn them on`,
    ask: `Searching past sessions is off for ${project}. It reads everything that was said there and passes on what fits, so only the person can turn it on`,
  }[what];
  return `${off}, for each project, by answering a question in their own terminal:\n\n  cd ${JSON.stringify(project)}\n  ${HOW_TO_ALLOW}\n\nAn agent must leave this to them.`;
}

export function mustBeAllowed(dir: string, what: Permission = "handoff"): void {
  if (!allowedSince(dir, what)) throw new HandoffError("not-allowed", whyOff(dir, what));
}

export interface Wanted {
  /** only sessions of this agent */
  from?: Agent;
  /** this session, by its id or how that starts */
  id?: string;
  /** the agent that gets the brief: it is not offered its own sessions */
  to?: Agent;
  caller?: Caller | null;
  tokens?: number;
}

/** The project's sessions, the one last typed in first, without the one that asks. */
export async function sessionsOf(dir: string, w: Wanted = {}): Promise<Found[]> {
  mustBeAllowed(dir);
  return withoutCaller(await findSessions(dir, w.from), w.caller);
}

async function choose(dir: string, w: Wanted): Promise<{ one: Found; all: Found[] }> {
  const name = path.basename(projectOf(dir));
  if (w.id) {
    if (w.id.length < 6) throw new HandoffError("unknown", "Give at least the first six characters of the session's id.");
    const hits = await findSessions(dir, w.from, w.id);
    const one = hits.find((f) => f.id === w.id) ?? (hits.length === 1 ? hits[0] : null);
    if (!one) throw new HandoffError("unknown", hits.length ? `${hits.length} sessions of ${name} start with ${w.id}. Give more of the id.` : `No session of ${name} that somebody typed in starts with ${w.id.slice(0, 60)}.`);
    const own = w.caller?.agent === one.agent ? await findSessions(dir, one.agent) : [];
    if (own.some((f) => f.id === one.id) && !withoutCaller(own, w.caller).some((f) => f.id === one.id)) throw new HandoffError("itself", "That is the session that is asking. It already knows what it holds.");
    return { one, all: hits };
  }
  const all = withoutCaller(await findSessions(dir, w.from), w.caller);
  const one = all.find((f) => f.agent !== w.to);
  if (one) return { one, all };
  const own = all[0];
  if (own) {
    const resume = resumeCommand(own.agent, own.id);
    throw new HandoffError("itself", `The only sessions here are ${AGENT_NAMES[own.agent]}'s own. To go on with the last one: ${resume ?? AGENT_NAMES[own.agent]}`);
  }
  throw new HandoffError("none", `There is no ${w.from ? `${AGENT_NAMES[w.from]} ` : ""}session to hand over in ${name}.`);
}

const SKIP = new Set(["node_modules", "vendor", "dist", "build", "target"]);

/** What the project's own .env files hold. They are read so that it can be taken out. */
export function knownSecrets(dirs: string[]): string[] {
  const out = new Set(secretEnv(process.env));
  const look = (dir: string, depth: number) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.slice(0, 500)) {
      if (e.isFile() && /^\.(?:env|dev\.vars)(?:\.|$)/.test(e.name) && !/\.(?:example|sample|template|dist)$/.test(e.name)) {
        try {
          for (const v of envValues(readFileSync(path.join(dir, e.name), "utf8").slice(0, 1 << 18))) out.add(v);
        } catch {
          /* cannot be read, so the agent could not read it either */
        }
      } else if (depth > 0 && e.isDirectory() && !e.name.startsWith(".") && !SKIP.has(e.name)) look(path.join(dir, e.name), depth - 1);
    }
  };
  for (const d of new Set(dirs)) look(d, 2);
  return [...out].sort((a, b) => b.length - a.length);
}

/** A secret counts wherever it was typed, so the .env files of every folder that a session of the project ran in are asked. */
export const secretsOf = (dir: string, logs: { cwd: string }[]): string[] => knownSecrets([...new Set([projectOf(dir), dir, ...logs.map((l) => l.cwd)])].filter((d) => d && existsSync(d)).slice(0, 200));

export interface Handoff {
  brief: Brief;
  from: Found;
  /** the project's other sessions, for the person to choose from */
  others: Found[];
}

export async function handoff(dir: string, w: Wanted = {}): Promise<Handoff> {
  mustBeAllowed(dir);
  const [{ one, all }, { logs, unread: agents }] = await Promise.all([choose(dir, w), allLogs(dir)]);
  const log = await one.read();
  log.cwd ||= one.cwd;
  const root = projectOf(dir);
  // The session's own folder, if it is still there: a worktree has a branch of its own.
  const git = (await gitState(log.cwd, log.start)) ?? (await gitState(dir, log.start));
  const others = all.filter((f) => f !== one);
  const { later, unreached, broken } = await laterDecisions(dir, log, logs, w.caller);
  const brief = makeBrief({ log, git, root, home: homedir(), now: Date.now(), active: one.active, tokens: w.tokens, secrets: secretsOf(dir, [log, ...logs]), others, ids: logs.map((l) => l.id), later, unreached, unread: { sessions: broken, agents } });
  return { brief, from: one, others };
}

/** One line about a session, safe to show: its title, or else the last thing asked in it. */
export function labelOf(f: Found, most = 100): string {
  const line = removeSecrets(plain(f.title ?? f.asked), secretEnv(process.env)).text.replace(/\s+/g, " ").trim();
  return line.length > most ? `${line.slice(0, most).trimEnd()}…` : line;
}
