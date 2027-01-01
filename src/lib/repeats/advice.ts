// What to do about an instruction that keeps coming back. The page and the terminal both
// say it with these words, so nothing here needs Node.

import { AGENT_NAMES, type Agent } from "../handoff/session";
import { projectDisplayName } from "../projectPath";

/** Said in fewer sessions than this, it is not a habit. */
export const SESSIONS = 3;

export const HOW = "Two are the same when they have the same words in the same order. Capitals, punctuation and words such as please, always and the are put aside, and don't, do not and never count as one. Left out are commands, pasted text, questions, short replies, sentences of more than 200 letters, and what a script or another agent sent, as far as the log tells. It is made for English. In other languages more is counted that is only a reply.";

/** A file that has the words, and how. */
export interface Known {
  project: string;
  path: string;
  agents: Agent[];
  sentence: string;
  /** the heading or line that it stands under */
  under: string | null;
  /** it says this and nothing else, for all files */
  same: boolean;
  /** when the file was last changed */
  changed: number;
}

export interface Advice {
  /** what the files say, before the quotes */
  says: string | null;
  quotes: string[];
  then: string;
  /** whether a line to copy comes after it */
  copy: boolean;
}

/** The file each agent reads by default. */
const FILE: Record<Agent, string> = { claude: "CLAUDE.md", codex: "AGENTS.md", opencode: "AGENTS.md", grok: "AGENTS.md" };
const and = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : (all[0] ?? ""));
const once = <T>(all: T[]) => [...new Set(all)];
/** Files to show. Two are enough to see what is going on. */
const SHOWN = 2;

/**
 * Save it, save it for another agent or project too, or find out why it is not followed.
 * `projects` are those it was typed in, each with the agents it was typed to there.
 */
export function adviceOn(r: { projects: { project: string; agents: Agent[] }[]; files: Known[]; last: number }): Advice {
  const many = r.projects.length > 1;
  const same = r.files.filter((f) => f.same);
  const lacking = r.projects.flatMap(({ project, agents }) => {
    const without = agents.filter((a) => !same.some((f) => f.project === project && f.agents.includes(a)));
    return without.length ? [{ project, agents: without }] : [];
  });
  const into = new Map<string, string[]>();
  for (const l of lacking) {
    const files = and(once(l.agents.map((a) => FILE[a])).sort().reverse());
    into.set(files, [...(into.get(files) ?? []), projectDisplayName(l.project)]);
  }
  const line = `line to copy into ${[...into].map(([files, names]) => (many ? `${files} of ${and(names)}` : files)).join(", and ")}:`;

  const found = same.length ? same : r.files;
  if (!found.length) return { says: null, quotes: [], then: `A ${line}`, copy: true };
  const shown = found.filter((f, i) => found.findIndex((g) => g.path === f.path && g.sentence === f.sentence) === i).slice(0, SHOWN);
  const where = once(found.map((f) => (many && !/^[~/]/.test(f.path) ? `${f.path} of ${projectDisplayName(f.project)}` : f.path)));
  const quotes = shown.flatMap((f) => (f.under ? [f.under, f.sentence] : [f.sentence]));
  const have = where.length > 1 ? "have" : "has";
  if (!same.length) return { says: `${and(where)} ${have} the same words here:`, quotes, then: `If that means something else, a ${line}`, copy: true };
  const says = `${and(where)} ${have} this line already:`;
  if (lacking.length) return { says, quotes, then: `That does not reach ${and(lacking.map((l) => `${and(l.agents.map((a) => AGENT_NAMES[a]))}${many ? ` in ${projectDisplayName(l.project)}` : " here"}`))}. A ${line}`, copy: true };
  // Whoever copied the line yesterday does not still repeat it.
  if (r.last && r.last < Math.max(...same.map((f) => f.changed))) return { says, quotes, then: "You last typed it before that was last changed, so this may be settled.", copy: false };
  return { says, quotes, then: "You typed it again after that was last changed, so another line will not help. The file may be long, or say something else too.", copy: false };
}
