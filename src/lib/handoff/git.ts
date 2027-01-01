// What git says about a folder now. Only reads: no lock, no fetch, no hook.

import { execFile } from "node:child_process";

export interface GitState {
  /** null when no branch is checked out */
  branch: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  changes: { code: string; file: string }[];
  /** commits on this branch since the session began, newest first */
  commits: { hash: string; subject: string }[];
}

const git = (dir: string, args: string[]) =>
  new Promise<string | null>((done) => {
    execFile("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-C", dir, ...args], { timeout: 10_000, maxBuffer: 1 << 24, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" } }, (e, out) => done(e ? null : out));
  });

export async function gitState(dir: string, since: number): Promise<GitState | null> {
  const status = await git(dir, ["status", "--porcelain=v2", "--branch", "-z"]);
  if (status == null) return null;
  const state: GitState = { branch: null, upstream: null, ahead: 0, behind: 0, changes: [], commits: [] };
  const fields = status.split("\0");
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (f.startsWith("# branch.head ")) state.branch = f.slice(14) === "(detached)" ? null : f.slice(14);
    else if (f.startsWith("# branch.upstream ")) state.upstream = f.slice(18);
    else if (f.startsWith("# branch.ab ")) [state.ahead, state.behind] = (f.match(/\d+/g) ?? [0, 0]).map(Number);
    else if (f.startsWith("? ")) state.changes.push({ code: "new", file: f.slice(2) });
    else if (/^[12u] /.test(f)) {
      const [kind, xy] = f.split(" ");
      state.changes.push({ code: kind === "u" ? "conflict" : /D/.test(xy) ? "deleted" : /A/.test(xy) ? "added" : kind === "2" ? "renamed" : "changed", file: f.split(" ").slice(kind === "1" ? 8 : kind === "2" ? 9 : 10).join(" ") });
      if (kind === "2") i++; // the old name follows
    }
  }
  const log = Number.isFinite(since) ? await git(dir, ["log", "-z", "--no-show-signature", "--format=%h %s", "-n", "30", `--since=${new Date(since).toISOString()}`]) : null;
  state.commits = (log ?? "").split("\0").filter(Boolean).map((l) => ({ hash: l.slice(0, l.indexOf(" ")), subject: l.slice(l.indexOf(" ") + 1).trim() }));
  return state;
}
