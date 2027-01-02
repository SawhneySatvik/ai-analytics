// The files of instructions that already apply to a project, and which agents read them.
// From each agent's own documentation, as of January 2027. They are only ever read.

import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { real } from "../handoff/project";
import type { Agent } from "../handoff/session";
import { CLAUDE_HOME, CODEX_HOME } from "../paths";
import { oneLine } from "../projectPath";
import { sentencesOf, type Sentence } from "./phrases";

export interface Rules {
  /** from the project's folder, or from ~ */
  path: string;
  /** the agents that read it when they start here */
  agents: Agent[];
  sentences: Sentence[];
  /** only for work on some files */
  some: boolean;
  /** when it was last changed */
  changed: number;
}

const MOST = 1 << 20;
/** The start of a file. What is brought in with @path can be anything, and of any size. */
const text = (file: string): string => {
  try {
    const { size } = statSync(file);
    if (!statSync(file).isFile()) return "";
    const into = Buffer.alloc(Math.min(size, MOST));
    const from = openSync(file, "r");
    try {
      return into.toString("utf8", 0, readSync(from, into, 0, into.length, 0));
    } finally {
      closeSync(from);
    }
  } catch {
    return "";
  }
};
const has = (file: string) => text(file).trim() !== "";

/** Every .md below a folder, a few levels deep. */
function notes(dir: string, depth = 4): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (depth > 0 ? notes(path.join(dir, e.name), depth - 1) : []) : e.name.endsWith(".md") ? [path.join(dir, e.name)] : [])).sort();
  } catch {
    return [];
  }
}

/** What a CLAUDE.md brings in with @path, four files deep at most. */
function broughtIn(file: string, home: string, depth = 4, seen = new Set<string>()): string[] {
  if (depth === 0 || seen.has(file)) return [];
  seen.add(file);
  const names = [...text(file).replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, "").matchAll(/(?:^|\s)@((?:~\/|\.{0,2}\/)?[\w./-]+\.\w+)/gm)].map((m) => m[1]);
  const found = names.map((n) => (n.startsWith("~/") ? path.join(home, n.slice(2)) : path.resolve(path.dirname(file), n))).filter((f) => existsSync(f));
  return found.flatMap((f) => [f, ...broughtIn(f, home, depth - 1, seen)]);
}

export function rulesOf(project: string): Rules[] {
  const home = real(homedir());
  const readBy = new Map<string, Set<Agent>>();
  const give = (agent: Agent, files: string[]) => {
    for (const f of files.filter(has).map(real)) readBy.set(f, (readBy.get(f) ?? new Set()).add(agent));
  };
  // The project's folder and the ones above it. Agents stop at the home folder or at the top.
  const above = [project];
  while (path.dirname(above[0]) !== above[0] && above[0] !== home) above.unshift(path.dirname(above[0]));
  const inEach = (...names: string[]) => above.flatMap((d) => names.map((n) => path.join(d, n)));

  // Claude Code: every CLAUDE.md on the way, and AGENTS.md only where there is none of these at all.
  const claude = [path.join(CLAUDE_HOME, "CLAUDE.md"), ...notes(path.join(CLAUDE_HOME, "rules")), ...inEach("CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"), ...notes(path.join(project, ".claude/rules"))];
  give("claude", [...claude, ...claude.flatMap((f) => broughtIn(f, home))]);
  if (!inEach("CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md").some((f) => has(f) && real(f) !== real(path.join(CLAUDE_HOME, "CLAUDE.md")))) give("claude", inEach("AGENTS.md"));

  // Codex: one file for the person and one for the project's folder.
  const first = (...files: string[]) => files.filter(has).slice(0, 1);
  give("codex", [...first(path.join(CODEX_HOME, "AGENTS.override.md"), path.join(CODEX_HOME, "AGENTS.md")), ...first(path.join(project, "AGENTS.override.md"), path.join(project, "AGENTS.md"))]);

  // OpenCode: AGENTS.md, and CLAUDE.md in a folder that has none.
  give("opencode", [...first(path.join(process.env.XDG_CONFIG_HOME?.trim() || path.join(home, ".config"), "opencode/AGENTS.md"), path.join(CLAUDE_HOME, "CLAUDE.md")), ...above.flatMap((d) => first(path.join(d, "AGENTS.md"), path.join(d, "CLAUDE.md")))]);

  // Grok Build: all of them.
  give("grok", ["CLAUDE.md", "CLAUDE.local.md", "AGENT.md", "AGENTS.md", ".claude/CLAUDE.md"].map((n) => path.join(project, n)).concat(notes(path.join(project, ".claude/rules")), notes(path.join(project, ".grok/rules"))));

  const shown = (f: string) => (f.startsWith(`${project}${path.sep}`) ? path.relative(project, f) : f.startsWith(`${home}${path.sep}`) ? `~${f.slice(home.length)}` : f);
  const order: Agent[] = ["claude", "codex", "opencode", "grok"];
  return [...readBy].map(([file, agents]) => {
    const all = text(file);
    return { path: oneLine(shown(file)), agents: order.filter((a) => agents.has(a)), sentences: sentencesOf(all), some: /^---\n(?:.*\n)*?paths:/.test(all), changed: statSync(file).mtimeMs };
  });
}
