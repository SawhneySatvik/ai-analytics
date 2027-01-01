// What to do about an instruction that keeps coming back. The page and the terminal both
// say it with these words, so nothing here needs Node.

import { AGENT_NAMES, type Agent } from "../handoff/session";

/** Said in fewer sessions than this, it is not a habit. */
export const SESSIONS = 3;

export const HOW = "Two are the same when they have the same words in the same order. Capitals, punctuation, a plural s and words such as please, always and the are put aside, and don't, do not and never count as one. Commands, pasted text, questions, short replies and what scripts or agents sent are left out.";

/** The file each agent reads by default. */
const FILE: Record<Agent, string> = { claude: "CLAUDE.md", codex: "AGENTS.md", opencode: "AGENTS.md", grok: "AGENTS.md" };
const filesFor = (agents: Agent[]): string => [...new Set(agents.map((a) => FILE[a]))].sort().reverse().join(" and ");
const names = (all: Agent[]) => all.map((a) => AGENT_NAMES[a]).join(" and ").replace(/ and (?=.* and )/g, ", ");

/**
 * Save it, save it for another agent too, or find out why it is not followed.
 * `agents` are the ones it was typed to, and `files` those that seem to have it already.
 */
export function adviceOn(agents: Agent[], files: { path: string; agents: Agent[] }[]): { says: string; copy: boolean } {
  const missing = agents.filter((a) => !files.some((f) => f.agents.includes(a)));
  const where = [...new Set(files.map((f) => f.path))].join(" and ");
  if (!files.length) return { copy: true, says: `A line to copy into ${filesFor(agents)}:` };
  if (!missing.length) return { copy: false, says: `It seems to be in ${where} already, and you still repeat it. So another line will not help. The file may be long, or say something else too.` };
  return { copy: true, says: `It seems to be in ${where} already, which ${names(missing)} ${missing.length === 1 ? "does" : "do"} not read here. A line to copy into ${filesFor(missing)}:` };
}
