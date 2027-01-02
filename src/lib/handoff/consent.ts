// A person's permission to pass text from one agent's sessions to another, project by
// project. Off until they give it.
//
// Nothing here can be reached by an option or a tool call: `allow` is only called by
// the command that asks a person in their own terminal. It is a promise about what
// agentmon does, not a wall: an agent that may run any command could read the logs, or
// write this file, without agentmon.

import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { AGENTMON_HOME } from "../paths";
import { projectOf } from "./project";

export const CONSENT_FILE = path.join(AGENTMON_HOME, "handoff.json");

interface Consents {
  version: 1;
  /** project folder → when the person said yes */
  projects: Record<string, { since: string }>;
}

function read(): Consents {
  try {
    const v = JSON.parse(readFileSync(CONSENT_FILE, "utf8")) as Partial<Consents>;
    if (v.version === 1 && v.projects && typeof v.projects === "object" && !Array.isArray(v.projects)) return { version: 1, projects: v.projects };
  } catch {
    /* no file, or one that cannot be read: nobody has said yes */
  }
  return { version: 1, projects: {} };
}

function write(c: Consents): void {
  mkdirSync(AGENTMON_HOME, { recursive: true, mode: 0o700 });
  const next = `${CONSENT_FILE}.${process.pid}`;
  writeFileSync(next, `${JSON.stringify(c, null, 2)}\n`, { mode: 0o600 });
  chmodSync(next, 0o600);
  renameSync(next, CONSENT_FILE);
}

/** When the person allowed it for the project this folder is in, or null. */
export function allowedSince(dir: string): string | null {
  const { projects } = read();
  const project = projectOf(dir);
  return Object.hasOwn(projects, project) && typeof projects[project]?.since === "string" ? projects[project].since : null;
}

export function allow(dir: string, now = new Date()): string {
  const c = read();
  const project = projectOf(dir);
  c.projects[project] = { since: now.toISOString() };
  write(c);
  return project;
}

/** True if there was a permission to take back. */
export function withdraw(dir: string): boolean {
  const c = read();
  const project = projectOf(dir);
  if (!Object.hasOwn(c.projects, project)) return false;
  delete c.projects[project];
  write(c);
  return true;
}

export const allowedProjects = (): string[] => Object.keys(read().projects).sort();
