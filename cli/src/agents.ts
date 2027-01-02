// The coding agents on this computer, and the command each one documents for starting
// it with a first message. Nothing here reads how they are signed in.

import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export type Target = "claude" | "codex" | "opencode" | "antigravity";

interface Spec {
  name: string;
  program: string;
  /** who the text goes to */
  company: string;
  /** opens it with a message, as its own --help says */
  start: (message: string) => string[];
  /** places outside PATH where its own installer puts it */
  also?: string[];
}

export const TARGETS: Record<Target, Spec> = {
  claude: { name: "Claude Code", program: "claude", company: "Anthropic", start: (m) => [m], also: [path.join(homedir(), ".claude/local/claude"), path.join(homedir(), ".local/bin/claude")] },
  codex: { name: "Codex", program: "codex", company: "OpenAI", start: (m) => [m], also: ["/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex", "/Applications/Codex.app/Contents/Resources/codex"] },
  opencode: { name: "OpenCode", program: "opencode", company: "the model provider it is set to", start: (m) => ["--prompt", m], also: [path.join(homedir(), ".opencode/bin/opencode")] },
  antigravity: { name: "Antigravity", program: "agy", company: "Google", start: (m) => ["--prompt-interactive", m], also: [path.join(homedir(), ".local/bin/agy")] },
};

const isProgram = (file: string): boolean => {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

/** The program's full path, or null when it is not installed. */
export function findProgram(t: Target, env: NodeJS.ProcessEnv = process.env): string | null {
  const { program, also = [] } = TARGETS[t];
  const names = process.platform === "win32" ? [`${program}.exe`, `${program}.cmd`] : [program];
  const dirs = (env.PATH ?? "").split(path.delimiter).filter((d) => path.isAbsolute(d)); // never one from the project itself
  for (const d of dirs) for (const n of names) if (isProgram(path.join(d, n))) return path.join(d, n);
  return also.find(isProgram) ?? null;
}

// Agents mark the commands they run. A command so marked is not a person typing.
const MARKS: [RegExp, string][] = [
  [/^CLAUDECODE$|^CLAUDE_CODE_SESSION_ID$/, "Claude Code"],
  [/^CODEX_THREAD_ID$|^CODEX_SANDBOX/, "Codex"],
  [/^OPENCODE$|^OPENCODE_(?:PID|SESSION_ID)$/, "OpenCode"],
  [/^GEMINI_CLI$/, "Gemini"],
  [/^ANTIGRAVITY_AGENT$/, "Antigravity"],
  [/^GROK_(?:AGENT|SESSION_ID)$/, "Grok Build"],
  [/^CURSOR_AGENT$/, "Cursor"],
  [/^AI_AGENT$/, "a coding agent"],
];

/** The agent that is running this command, if one is. */
export function insideAgent(env: NodeJS.ProcessEnv = process.env): string | null {
  for (const [mark, name] of MARKS) if (Object.keys(env).some((k) => mark.test(k) && env[k])) return name;
  return null;
}

/** The same settings without those marks, for an agent that is started to answer on its own. */
export const withoutMarks = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([k]) => !MARKS.some(([mark]) => mark.test(k)))) as NodeJS.ProcessEnv;
