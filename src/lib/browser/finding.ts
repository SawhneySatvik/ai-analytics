// What an attempt to read a folder came to when it did not come to numbers: one sentence
// for what was found, and what to do about it. No attempt may end without either.

import { sourceLabel } from "../models";
import { fmtNum } from "../format";
import type { DataHealth, Source } from "../types";
import type { Seen } from "./collect";
import { isLog } from "./places";

export interface Finding {
  said: string;
  next: string;
  /** Another way in that is worth showing with it. */
  show?: "other" | "command";
  /** Nothing went wrong, so it is not said as a warning. */
  quiet?: true;
}

/** Where a data folder is, the way this computer writes it. */
export type Where = (folder: string) => string;

/** Somebody's own name for a thing can be any word, so it is quoted. */
const cut = (name: string) => (/^\.(claude|codex)$/.test(name) ? name : `“${name.length > 40 ? `${name.slice(0, 38)}…` : name}”`);
export function namesOf(names: string[]): string {
  const all = [...new Set(names)].map(cut);
  return all.length > 2 ? `those ${all.length} things` : all.join(" and ");
}
const logs = (n: number) => (n === 1 ? "1 log" : `${fmtNum(n)} logs`);

export interface Tried {
  seen: Seen;
  /** Logs found, whether or not they could be read. */
  logs: number;
  sources: Source[];
  unread: DataHealth["unread"];
}

/** Why there are no numbers. Only asked when there are none. */
export function explain({ seen, logs: found, sources, unread }: Tried, where: Where): Finding {
  const name = namesOf(seen.names);
  const lost = unread.reduce((n, u) => n + u.count, 0);
  if (found && lost >= found) {
    const zipped = unread.find((u) => u.reason.includes("npx agentmon"));
    return {
      said: `${logs(found)} in ${name}, and none could be read: ${zipped ? "this browser cannot open compressed sessions" : unread[0].reason}.`,
      next: zipped ? "The command can read them:" : "Check that you can open them yourself, or read them with the command:",
      show: "command",
    };
  }
  if (found) return { said: `${logs(found)} from ${sources.map(sourceLabel).join(" and ") || "a coding agent"}, with no replies in ${found === 1 ? "it" : "them"} yet.`, next: "There is nothing to count until your agent has answered something." };
  if (seen.refused.length && !seen.files) return { said: `The browser was not allowed to look inside ${name}.`, next: "Check that you can open it yourself, or read it with the command:", show: "command" };
  if (seen.opencode) return { said: "That is OpenCode’s folder, and a browser cannot open its database.", next: "The command can:", show: "command" };
  if (seen.data?.empty) return { said: `${seen.data.name} is empty.`, next: `Your agent’s logs are in ${where(seen.data.name)}. If that is the one you opened, it has not kept any yet.` };
  if (seen.data) return { said: `${name === seen.data.name ? name : `${seen.data.name} in ${name}`} holds settings and no logs.`, next: `A project can have a ${seen.data.name} of its own. The one with the logs is ${where(seen.data.name)}.` };
  if (!seen.names.length) return { said: "That was not a folder or a file.", next: `Drag the folder itself here: ${where(".claude")} or ${where(".codex")}.` };
  const easier = `It is easier to open the whole folder, ${where(".claude")} or ${where(".codex")}.`;
  if (!seen.folder && seen.names.some(isLog)) return { said: `${name} ${seen.names.length === 1 ? "is not a Claude Code or Codex log" : "are not Claude Code or Codex logs"}.`, next: easier };
  if (!seen.folder) return { said: `${name} ${seen.names.length === 1 ? "is not a log" : "are not logs"}.`, next: `Logs end in .jsonl. ${easier}` };
  if (!seen.anything) return { said: `${name} is empty.`, next: `The logs are in ${where(".claude")} and ${where(".codex")}.` };
  return { said: `There are no Claude Code or Codex logs in ${name}.`, next: `They are in ${where(".claude")} and ${where(".codex")}.` };
}

/** The browser says the same when someone closes its window and when it turns a folder down. */
export const CLOSED: Finding = { said: "No folder was opened.", next: "If your browser would not take it, use one of the other ways below.", show: "other", quiet: true };
export const STOPPED: Finding = { said: "Stopped. Nothing was kept.", next: "Open the folder again whenever you like.", quiet: true };
