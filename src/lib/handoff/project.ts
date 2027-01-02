// Which project a folder belongs to. A permission and a list of sessions both hang on
// this, so it asks git and the file system, and never compares names.

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** The real path of a folder, or of the part of it that still exists. */
export function real(dir: string): string {
  const full = path.resolve(dir);
  try {
    return realpathSync(full);
  } catch {
    const up = path.dirname(full);
    return up === full ? full : path.join(real(up), path.basename(full));
  }
}

/** The repository a folder is in, with its worktrees counted as one; without git, the folder itself. */
export function projectOf(dir: string): string {
  const start = real(dir);
  const home = real(homedir());
  for (let at = start; ; at = path.dirname(at)) {
    // Some keep their whole home folder in git. That does not make it one project.
    if (at === home && at !== start) return start;
    const git = path.join(at, ".git");
    if (existsSync(git)) return mainFolder(git) ?? at;
    if (path.dirname(at) === at) return start;
  }
}

/** For the `.git` file of a worktree, the folder of the repository it belongs to. */
function mainFolder(git: string): string | null {
  try {
    if (statSync(git).isDirectory()) return null;
    const dir = /^gitdir: (.+)$/m.exec(readFileSync(git, "utf8"))?.[1].trim();
    if (!dir) return null;
    const own = path.resolve(path.dirname(git), dir);
    const shared = real(path.resolve(own, readFileSync(path.join(own, "commondir"), "utf8").trim())); // a submodule has none
    return path.basename(shared) === ".git" ? path.dirname(shared) : shared;
  } catch {
    return null;
  }
}
