// A person's permission to read out text from a project's sessions, project by project.
// Off until they give it. There are two of them: to hand a session over, and to search
// all of them, which reaches much further back and is never implied by the first.
//
// Nothing here can be reached by an option or a tool call: `allow` is only called by
// the command that asks a person in their own terminal. It is a promise about what
// agentmon does, not a wall: an agent that may run any command could read the logs, or
// write this file, without agentmon.

import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { AGENTMON_HOME } from "../paths";
import { projectOf, real } from "./project";

export const CONSENT_FILE = path.join(AGENTMON_HOME, "handoff.json");

/** handoff: a brief of one session. ask: looking through all of them. */
export type Permission = "handoff" | "ask";

/** When the person said yes to each. */
type Given = Partial<Record<Permission, string>>;

interface Consents {
  version: 2;
  /** by project folder */
  projects: Record<string, Given>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function read(): Consents {
  const out: Consents = { version: 2, projects: {} };
  try {
    const v = JSON.parse(readFileSync(CONSENT_FILE, "utf8")) as unknown;
    if (!isObject(v) || !isObject(v.projects)) return out;
    for (const [project, said] of Object.entries(v.projects)) {
      if (!isObject(said)) continue;
      // The first version only knew handoffs, so that is all its yes can mean.
      const { handoff, ask } = v.version === 1 ? { handoff: said.since, ask: undefined } : v.version === 2 ? said : {};
      if (typeof handoff === "string") out.projects[project] = { handoff, ...(typeof ask === "string" ? { ask } : {}) };
    }
  } catch {
    /* no file, or one that cannot be read: nobody has said yes */
  }
  return out;
}

function write(c: Consents): void {
  mkdirSync(AGENTMON_HOME, { recursive: true, mode: 0o700 });
  const next = `${CONSENT_FILE}.${process.pid}`;
  writeFileSync(next, `${JSON.stringify(c, null, 2)}\n`, { mode: 0o600 });
  chmodSync(next, 0o600);
  renameSync(next, CONSENT_FILE);
}

/** When the person allowed it for the project this folder is in, or null. */
export function allowedSince(dir: string, what: Permission = "handoff"): string | null {
  const { projects } = read();
  const project = projectOf(dir);
  return Object.hasOwn(projects, project) ? (projects[project][what] ?? null) : null;
}

/** Searching comes with handoffs, and handoffs can be allowed alone. A yes from before keeps its date. */
export function allow(dir: string, what: Permission = "handoff", now = new Date()): string {
  const c = read();
  const project = projectOf(dir);
  const before = Object.hasOwn(c.projects, project) ? c.projects[project] : {};
  const at = now.toISOString();
  const ask = before.ask ?? (what === "ask" ? at : undefined);
  c.projects[project] = { handoff: before.handoff ?? at, ...(ask ? { ask } : {}) };
  write(c);
  return project;
}

/** Takes back both. True if there was a permission to take back. */
export function withdraw(dir: string): boolean {
  const c = read();
  // The folder itself too: it may have been a project of its own when it was allowed.
  const [project, own] = [projectOf(dir), real(dir)];
  const was = Object.hasOwn(c.projects, project);
  if (!was && !Object.hasOwn(c.projects, own)) return false;
  delete c.projects[project];
  delete c.projects[own];
  write(c);
  return was;
}

/** A folder that has since become a part of another project has no permission of its own. */
export const allowedProjects = (what: Permission = "handoff"): string[] => {
  const { projects } = read();
  return Object.keys(projects).filter((p) => projects[p][what] && projectOf(p) === p).sort();
};
