// Pure project-path helpers — no Node APIs, so they are safe in the browser too.

/**
 * Decode an encoded Claude project folder back to a path. The encoding is lossy
 * (every "/" and "." became "-"), so this is only for display when no log line
 * proves the real folder.
 */
export function decodeProjectDir(dir: string): string {
  return dir.replace(/-/g, "/");
}

/** The folder name Claude Code gives a project path. */
export function encodeProjectDir(projectPath: string): string {
  return projectPath.replace(/[^a-zA-Z0-9]/g, "-");
}

/** Work done in an agent's worktree belongs to the repository it came from. */
export function projectRoot(projectPath: string): string {
  return projectPath
    .replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, "")
    .replace(/([\\/]\.codex[\\/]worktrees)[\\/][^\\/]+([\\/][^\\/]+).*$/, "$1$2");
}

/** Codex worktrees hide the original folder; only the repository name survives. */
export function isDetachedWorktree(projectPath: string): boolean {
  return /[\\/]\.codex[\\/]worktrees[\\/]/.test(projectPath);
}

/** A name as part of a line. A folder's name can hold a line break, and start a line that is not ours. */
export const oneLine = (name: string): string => name.replace(/[\p{Cc}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu, " ").trim();

/** Short, human-friendly project name (last path segment). */
export function projectDisplayName(projectPath: string): string {
  const parts = projectPath.split(/[\\/]/).filter(Boolean);
  return oneLine(parts[parts.length - 1] || projectPath) || "Unknown project";
}
