// What a set of logs could not tell us, as things to show next to the numbers.
// No Node, so the page in a browser says the same as `agentmon doctor`.

import { dateKey } from "./aggregate";
import { fmtBytes, fmtCompact, fmtNum } from "./format";
import { sourceLabel } from "./models";
import { lostPromptDays } from "./tokenYear/build";
import { fmtDate, fmtDay, includesLine, plural } from "./tokenYear/words";
import { take } from "./reported";
import type { Snapshot } from "./types";
import { totalTokens } from "./usage";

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
  const known = new Set(snap.reported?.known);
  const lost = lostPromptDays(snap).filter((d) => !known.has(d));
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
      detail: "Claude Code still lists the prompts, but nothing says how much each day used.",
    });
  }
  out.push(...reportedChecks(snap));
  if (health.malformedLines) out.push({ state: "note", label: "Damaged lines", text: `${plural(health.malformedLines, "log line")} could not be understood and ${health.malformedLines === 1 ? "was" : "were"} skipped.` });
  return out;
}

/** The whole story of what Claude Code reports: how much, why it may be wrong, and what was done with it. */
function reportedChecks(snap: Snapshot): Check[] {
  const r = snap.reported;
  if (!r) return [];
  const all = take(r, { whole: true });
  const days = new Set(r.days.map((d) => d.date)).size;
  const out: Check[] = [];
  const note = (label: string, text: string, detail?: string) => out.push({ state: "note", label, text, detail });
  if (all.tokens) {
    const parts = [days ? `${fmtCompact(all.tokens - all.undated)} on ${plural(days, "day")}` : "", all.undated ? `${fmtCompact(all.undated)} with no date` : ""].filter(Boolean);
    note(
      "Reported",
      `${fmtCompact(all.tokens)} tokens are Claude Code's own count, for days whose logs are gone: ${parts.join(" and ")}.`,
      `agentmon cannot check them. Claude Code's release notes say that its old totals were two to three times too high, and that it corrected only the days whose logs were still there. They have no price, project, session or hour.${all.undated ? " Those with no date join a year only when all of them must be from it." : ""}`,
    );
  }
  if (r.more) note("Higher in the logs", `On ${plural(r.more, "day")} the logs hold more than Claude Code reports, so the logs count.`, "Its corrections can lose sessions that were deleted.");
  if (r.corrected) note("Corrected", `Claude Code has since changed ${plural(r.corrected.days, "day")} from ${fmtCompact(r.corrected.was)} to ${fmtCompact(r.corrected.now)} tokens. The newer figures count.`);
  if (r.problem) note("Claude Code's file", `stats-cache.json ${r.problem}. ${r.at ? `The figures agentmon saved on ${fmtDate(dateKey(r.at))} count.` : "Nothing was saved from it before, so only logs count."}`);
  return out;
}

/** Every token there is, counted and reported. */
export const allTokens = (snap: Snapshot) => snap.messages.reduce((n, m) => n + totalTokens(m.usage), 0) + take(snap.reported, { whole: true }).tokens;
export const includedIn = (snap: Snapshot) => includesLine({ reported: take(snap.reported, { whole: true }).tokens });
/** The first line of the page: how much there is, and in how many replies if all of them are known. */
export const tokensLine = (c: { tokens: number; replies: number; includes: string | null }) => `${fmtCompact(c.tokens)} tokens${c.includes ? `. The logs hold ${plural(c.replies, "reply", "replies")}` : ` in ${plural(c.replies, "reply", "replies")}`}`;

export const NOTHING_MISSED: Check = { state: "ok", label: "Logs and prices", text: "Every log was read and every model has a price." };
/** Not knowing of a gap is not the same as there being none. */
export const deletedEarlier = (snap: Snapshot): Check => ({
  state: "note",
  label: "Deleted earlier",
  text: `${snap.reported?.known.length ? "Except for Claude Code's, logs" : "Logs"} that were gone before agentmon first ran are not in this total, and it cannot tell how many there were.`,
});
