// Which folders a browser may open when it is handed one. The same rule for the picker, a
// drop and an upload: only where Claude Code and Codex keep their logs, even if what was
// handed over is a whole home folder. Paths are names from that folder down, itself first.

import { STATS_NAME } from "../reported";

/** The two data folders, and where the logs are inside each. */
const LOGS_IN: Record<string, readonly string[]> = { ".claude": ["projects"], ".codex": ["sessions", "archived_sessions"] };
const LOG_FOLDERS = new Set(Object.values(LOGS_IN).flat());
export const isDataFolder = (name: string) => Object.hasOwn(LOGS_IN, name);

/** Claude Code names a project's folder after its path, which no folder in someone's own ~/projects looks like. */
const PROJECT = /^(-|[A-Za-z]--)[A-Za-z0-9-]*$/;
const YEAR = /^\d{4}$/;

/** `holds`: the folder handed over has a data folder in it, so nothing else there is ours to look at. */
export function mayOpen(path: readonly string[], holds: boolean): boolean {
  const inside = path.slice(0, 2).findIndex(isDataFolder);
  if (inside >= 0) {
    const next = path[inside + 1];
    return next === undefined || LOGS_IN[path[inside]].includes(next);
  }
  if (path.length === 1) return true;
  if (holds) return false;
  // A data folder under another name, or `projects` or `sessions` on its own.
  const at = path.slice(0, 2).findIndex((name) => LOG_FOLDERS.has(name));
  const next = path[at + 1];
  if (at < 0) return false;
  return next === undefined || (path[at] === "projects" ? PROJECT.test(next) : path[at] === "sessions" ? YEAR.test(next) : true);
}

const LOG = /\.(jsonl|jsonl\.zst|meta\.json)$/;
export const isLog = (name: string) => LOG.test(name);
/** Claude Code's own count of tokens, straight inside its folder. Its settings and its login are never opened. */
export const isStats = (name: string) => name === STATS_NAME;

/** A file worth opening, by its whole path. Files handed over on their own have no folder. */
export function mayTake(path: readonly string[], holds: boolean): boolean {
  const folders = path.slice(0, -1);
  if (isStats(path.at(-1)!)) {
    const from = folders.at(-1);
    if (from !== ".claude" && (folders.length > 1 || (from && isDataFolder(from)))) return false;
  } else if (!isLog(path.at(-1)!)) return false;
  if (holds && folders.length === 1 && !isDataFolder(folders[0])) return false;
  return folders.every((_, i) => mayOpen(folders.slice(0, i + 1), holds));
}
