// The list as text. As everywhere, a line that starts with ">" is quoted.

import { AGENT_NAMES, type Agent } from "../handoff/session";
import { dateOf } from "../handoff/source";
import { searchedText } from "../ask/text";
import { projectDisplayName } from "../projectPath";
import { plural } from "../tokenYear/words";
import { adviceOn, HOW, SESSIONS } from "./advice";
import type { Repeats } from "./index";

export function repeatsText(r: Repeats, now = Date.now()): string {
  const where = r.projects.length === 1 ? projectDisplayName(r.projects[0]) : `${r.projects.length} projects`;
  const ends = [
    ...searchedText(r.searched, now),
    ...(r.pasted ? [`${plural(r.pasted, "message")} left out as pasted.`] : []),
    ...(r.scripted ? [`${plural(r.scripted, "message")} left out as sent by a script.`] : []),
    HOW,
    "agentmon kept nothing of this and wrote to no file.",
  ];
  if (!r.repeats.length) return `${[`No instruction was typed in ${SESSIONS} or more sessions of ${where}.`, "", ...ends].join("\n")}\n`;
  const lines = r.repeats.flatMap((x, i) => {
    const agents = (Object.entries(x.byAgent) as [Agent, number][]).map(([a, n]) => `${n} of ${AGENT_NAMES[a]}`).join(", ");
    const days = !x.first ? "" : dateOf(x.first, now) === dateOf(x.last, now) ? `, on ${dateOf(x.last, now)}` : `, ${dateOf(x.first, now)} to ${dateOf(x.last, now)}`;
    const advice = adviceOn(x);
    return [
      `${i + 1}. In ${plural(x.sessions, "session")}, ${plural(x.times, "time")}${days}: ${agents}.${x.projects.length > 1 ? ` In ${x.projects.map((p) => projectDisplayName(p.project)).join(", ")}.` : ""}`,
      ...x.wordings.flatMap((w) => [`> ${w.text}`, `  ${plural(w.times, "time")}, last in ${w.last.source}`]),
      ...(x.more ? [`  and ${plural(x.more, "other wording")}`] : []),
      ...(advice.says ? [advice.says] : []),
      ...advice.quotes.map((q) => `> ${q}`),
      advice.then,
      ...(advice.copy ? [`- ${x.line}`] : []),
      "",
    ];
  });
  return `${[`${plural(r.repeats.length, "instruction")} typed in ${SESSIONS} or more sessions of ${where}`, "", ...lines, ...ends].join("\n")}\n`;
}
