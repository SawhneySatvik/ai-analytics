// Everything needed to decide whether to believe the numbers: what was read, what
// is missing and why, and whether next year's history is safe. Node only.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { dateKey } from "./aggregate";
import { getSnapshot } from "./cache";
import { fmtBytes, fmtCompact, fmtNum } from "./format";
import { ledgerBytes, ledgerContents, ledgerSetting, ledgerStatus, LEDGER_FILE } from "./ledger/store";
import { SOURCE_ORDER, sourceLabel } from "./models";
import { CLAUDE_HOME, CODEX_HOME, enabledSources, OPENCODE_DATA_DIR } from "./paths";
import { PRICES_AS_OF } from "./pricing";
import { getEnabledLoaders } from "./sources";
import { lostPromptDays } from "./tokenYear/build";
import { fmtDate, fmtDay, plural } from "./tokenYear/words";
import type { Snapshot, Source } from "./types";
import { totalTokens } from "./usage";

/** ok: as it should be. note: good to know. problem: the numbers are short, and it can be fixed. */
export interface Check {
  state: "ok" | "note" | "problem";
  label: string;
  text: string;
  /** what to do about it, or what it means */
  detail?: string;
}
export interface Checkup {
  tokens: number;
  replies: number;
  /** the days covered, in words */
  span: string | null;
  groups: { title: string; checks: Check[] }[];
}

const HOMES: Record<Source, string> = { claude: CLAUDE_HOME, codex: CODEX_HOME, opencode: OPENCODE_DATA_DIR };
const tilde = (p: string) => (p === homedir() || p.startsWith(homedir() + path.sep) ? `~${p.slice(homedir().length)}` : p);

const json = (file: string): Promise<Record<string, unknown> | null> => readFile(file, "utf8").then((t) => JSON.parse(t), () => null);

/** Daily totals from Claude Code's own statistics file. It has overcounted, so they never join a total. */
async function claudeStats(): Promise<{ days: number; from: string; tokens: number } | null> {
  const stats = await json(path.join(CLAUDE_HOME, "stats-cache.json"));
  const days = (Array.isArray(stats?.dailyModelTokens) ? stats.dailyModelTokens : []) as { date?: unknown; tokensByModel?: Record<string, unknown> }[];
  const known = days.filter((d) => typeof d?.date === "string" && /^\d{4}-\d\d-\d\d$/.test(d.date) && d.tokensByModel);
  const tokens = known.reduce((n, d) => n + Object.values(d.tokensByModel!).reduce<number>((a, t) => a + (Number(t) || 0), 0), 0);
  return tokens > 0 ? { days: known.length, from: known.map((d) => d.date as string).sort()[0], tokens } : null;
}

/** Days Claude Code keeps session logs, and whether someone chose that. */
async function claudeKeeps(): Promise<{ days: number; chosen: boolean }> {
  const days = (await json(path.join(CLAUDE_HOME, "settings.json")))?.cleanupPeriodDays;
  return typeof days === "number" && days >= 0 ? { days, chosen: true } : { days: 30, chosen: false };
}

const span = (from: string, to: string) => (from === to ? fmtDate(to) : `${from.slice(0, 4) === to.slice(0, 4) ? fmtDay(from) : fmtDate(from)} to ${fmtDate(to)}`);

async function logChecks(snap: Snapshot): Promise<Check[]> {
  const loaders = getEnabledLoaders();
  const found = new Map((await Promise.all(loaders.map((l) => l.discover()))).map((d) => [d.source, d.logs]));
  const bySource = new Map<Source, { first: number; last: number; sessions: Set<string> }>();
  for (const m of snap.messages) {
    const s = bySource.get(m.source) ?? { first: Infinity, last: 0, sessions: new Set() };
    if (m.ts) {
      s.first = Math.min(s.first, m.ts);
      s.last = Math.max(s.last, m.ts);
    }
    s.sessions.add(m.sessionId);
    bySource.set(m.source, s);
  }
  return SOURCE_ORDER.map((source): Check => {
    const label = sourceLabel(source);
    const home = tilde(HOMES[source]);
    if (!enabledSources().includes(source)) return { state: "note", label, text: "Left out by ANALYTICS_SOURCES." };
    const logs = found.get(source) ?? [];
    const s = bySource.get(source);
    const unread = snap.health.unread.filter((u) => u.source === source);
    if (!logs.length && !s) return { state: "note", label, text: `No history in ${home}.` };
    const size = logs.length ? `${source === "opencode" ? "one database" : plural(logs.length, "log")} in ${home}, ${fmtBytes(logs.reduce((n, l) => n + l.size, 0))}` : `no logs left in ${home}`;
    const sessions = s && Number.isFinite(s.first) ? `. ${plural(s.sessions.size, "session")}, ${span(dateKey(s.first), dateKey(s.last))}.` : ", with no usage in them.";
    return { state: unread.length ? "problem" : "ok", label, text: `${size[0].toUpperCase()}${size.slice(1)}${sessions}` };
  });
}

async function gapChecks(snap: Snapshot): Promise<Check[]> {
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
  const stats = await claudeStats();
  if (stats && enabledSources().includes("claude")) {
    out.push({
      state: "note",
      label: "Claude Code's count",
      text: `${fmtCompact(stats.tokens)} tokens on ${plural(stats.days, "day")} since ${fmtDate(stats.from)} (reported by Claude Code, unverified).`,
      detail: "Before version 2.1.354 it was reported to count some replies more than once, so it is not in any agentmon total.",
    });
  }
  if (health.malformedLines) out.push({ state: "note", label: "Damaged lines", text: `${plural(health.malformedLines, "log line")} could not be understood and ${health.malformedLines === 1 ? "was" : "were"} skipped.` });
  if (!out.length) out.push({ state: "ok", label: "Unread, unpriced", text: "Every log was read and every model has a price." });
  // Not knowing of a gap is not the same as there being none.
  return [...out, { state: "note", label: "Deleted earlier", text: "Logs that were gone before agentmon first ran are not in this total, and it cannot tell how many there were." }];
}

async function keepChecks(snap: Snapshot): Promise<Check[]> {
  const out: Check[] = [];
  const status = ledgerStatus();
  const setting = ledgerSetting();
  const claude = enabledSources().includes("claude") && snap.messages.some((m) => m.source === "claude");
  const keeps = await claudeKeeps();
  if (!setting.on) {
    out.push({ state: "note", label: "Ledger", text: `Off, ${setting.by === "environment" ? "by AGENTMON_LEDGER" : "by your setting"}.`, detail: "Logs that are deleted will no longer count. Turn it on with: agentmon ledger on" });
  } else if (status?.state === "unavailable") {
    out.push({ state: "problem", label: "Ledger", text: `${tilde(LEDGER_FILE)} cannot be used: ${status.why}.`, detail: "The numbers are right, but slower, and deleted logs will not count." });
  } else {
    const held = await ledgerContents();
    const kept = snap.health.kept.reduce((n, k) => n + k.files, 0);
    out.push({
      state: "ok",
      label: "Ledger",
      text: `On. ${tilde(LEDGER_FILE)} remembers ${plural(held?.logs ?? 0, "log")}, ${fmtBytes(ledgerBytes())}.`,
      detail: kept ? `${kept === 1 ? "1 of them has" : `${fmtNum(kept)} of them have`} since been deleted and still ${kept === 1 ? "counts" : "count"}.` : undefined,
    });
    const older = snap.health.kept.reduce((n, k) => n + k.olderReader, 0);
    if (older) out.push({ state: "note", label: "Older readings", text: `${plural(older, "deleted log")} ${older === 1 ? "was" : "were"} read by an earlier version and cannot be read again.` });
  }
  if (claude) {
    const what = keeps.chosen ? `Deletes session logs after ${plural(keeps.days, "day")}, as you set it.` : "Deletes session logs after 30 days, unless you set it otherwise.";
    const often = keeps.days >= 365 ? undefined : setting.on && status?.state !== "unavailable"
      ? `agentmon remembers what it has read, so run it at least every ${keeps.days < 28 ? plural(Math.max(1, keeps.days), "day") : "4 weeks"}, or set "cleanupPeriodDays": 400 in ${tilde(path.join(CLAUDE_HOME, "settings.json"))}.`
      : `To keep a year, set "cleanupPeriodDays": 400 in ${tilde(path.join(CLAUDE_HOME, "settings.json"))}.`;
    out.push({ state: keeps.days >= 365 ? "ok" : "note", label: "Claude Code", text: what, detail: often });
  }
  return out;
}

export async function checkup(): Promise<Checkup> {
  const snap = await getSnapshot();
  const dated = snap.messages.filter((m) => m.ts);
  return {
    tokens: snap.messages.reduce((n, m) => n + totalTokens(m.usage), 0),
    replies: snap.distinctMessageCount,
    span: dated.length ? span(dateKey(dated[0].ts), dateKey(dated.at(-1)!.ts)) : null,
    groups: [
      { title: "What was read", checks: await logChecks(snap) },
      { title: "What could be missing", checks: await gapChecks(snap) },
      { title: "Keeping your history", checks: await keepChecks(snap) },
      { title: "This copy", checks: [{ state: "ok", label: "Prices", text: `API list prices as of ${fmtDate(PRICES_AS_OF)}. What you pay may differ.` }, { state: "ok", label: "Node", text: process.versions.node }] },
    ],
  };
}
