// What a set of logs could not tell us, as things to show next to the numbers.
// No Node, so the page in a browser says the same as `agentmon doctor`.

import { fmtBytes, fmtCompact, fmtNum } from "./format";
import { sourceLabel } from "./models";
import { lostPromptDays } from "./tokenYear/build";
import { fmtDay, plural } from "./tokenYear/words";
import type { Snapshot } from "./types";

/** ok: as it should be. note: good to know. problem: the numbers are short, and it can be fixed. */
export interface Check {
  state: "ok" | "note" | "problem";
  label: string;
  text: string;
  /** what to do about it, or what it means */
  detail?: string;
}

/** Everything read badly, left without a price, or known to be gone. */
export function gapsIn(snap: Snapshot): Check[] {
  const { health } = snap;
  const out: Check[] = health.unread.map((u) => ({
    state: "problem",
    label: "Unread logs",
    text: `${plural(u.count, "file")} from ${sourceLabel(u.source)}, ${fmtBytes(u.bytes)}: ${u.reason}.`,
    detail: "Nothing in them is counted.",
  }));
  if (health.unpriced.length) {
    out.push({
      state: "note",
      label: "No price",
      text: `${fmtCompact(health.unpriced.reduce((n, m) => n + m.tokens, 0))} tokens from ${health.unpriced.map((m) => m.label).join(", ")}.`,
      detail: "They are in every token count and in no dollar figure, because no public list price was found.",
    });
  }
  const lost = lostPromptDays(snap);
  if (lost.length) {
    const months = new Map<string, number>();
    for (const d of lost.sort()) months.set(d.slice(0, 7), (months.get(d.slice(0, 7)) ?? 0) + 1);
    // Each year is named once, on its last month: 97 in May, 274 in Jun 2026.
    const all = [...months];
    const named = all.map(([m, n], i) => `${fmtNum(n)} in ${fmtDay(`${m}-01`).split(" ")[1]}${all[i + 1]?.[0].slice(0, 4) === m.slice(0, 4) ? "" : ` ${m.slice(0, 4)}`}`);
    out.push({
      state: "note",
      label: "Deleted logs",
      text: `${plural(lost.length, "prompt")} had their session log deleted before agentmon read it: ${named.join(", ")}.`,
      detail: "Claude Code still lists the prompts, but what they used cannot be recovered.",
    });
  }
  if (health.malformedLines) out.push({ state: "note", label: "Damaged lines", text: `${plural(health.malformedLines, "log line")} could not be understood and ${health.malformedLines === 1 ? "was" : "were"} skipped.` });
  return out;
}

export const NOTHING_MISSED: Check = { state: "ok", label: "Logs and prices", text: "Every log was read and every model has a price." };
/** Not knowing of a gap is not the same as there being none. */
export const DELETED_EARLIER: Check = { state: "note", label: "Deleted earlier", text: "Logs that were gone before agentmon first ran are not in this total, and it cannot tell how many there were." };
