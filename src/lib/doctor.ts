// Everything needed to decide whether to believe the numbers: what was read, what
// is missing and why, and whether next year's history is safe. Node only.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { dateKey } from "./aggregate";
import { getSnapshot } from "./cache";
import { allTokens, deletedEarlier, gapsIn, includedIn, NOTHING_MISSED, type Check } from "./gaps";
import { fmtBytes, fmtNum } from "./format";
import { ledgerBytes, ledgerContents, ledgerSetting, ledgerStatus, LEDGER_FILE } from "./ledger/store";
import { SOURCE_ORDER, sourceLabel } from "./models";
import { CLAUDE_HOME, CODEX_HOME, enabledSources, OPENCODE_DATA_DIR, SERVE_DIR } from "./paths";
import { PRICES_AS_OF } from "./pricing";
import { getEnabledLoaders } from "./sources";
import { servedUncounted } from "./sources/serve";
import { fmtDate, fmtDay, plural } from "./tokenYear/words";
import type { Snapshot, Source } from "./types";

export interface Checkup {
  /** Counted and reported together. */
  tokens: number;
  /** What Claude Code reports of them, in a sentence. */
  includes: string | null;
  replies: number;
  /** the days covered, in words */
  span: string | null;
  groups: { title: string; checks: Check[] }[];
}

const HOMES: Record<Source, string> = { claude: CLAUDE_HOME, codex: CODEX_HOME, opencode: OPENCODE_DATA_DIR, serve: SERVE_DIR };
const tilde = (p: string) => (p === homedir() || p.startsWith(homedir() + path.sep) ? `~${p.slice(homedir().length)}` : p);

const json = (file: string): Promise<Record<string, unknown> | null> => readFile(file, "utf8").then((t) => JSON.parse(t), () => null);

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
  const checks = SOURCE_ORDER.map((source): Check | null => {
    const label = sourceLabel(source);
    const home = tilde(HOMES[source]);
    if (!enabledSources().includes(source)) return source === "serve" ? null : { state: "note", label, text: "Left out by ANALYTICS_SOURCES." };
    const logs = found.get(source) ?? [];
    const s = bySource.get(source);
    const unread = snap.health.unread.filter((u) => u.source === source);
    if (!logs.length && !s) return source === "serve" ? null : { state: "note", label, text: `No history in ${home}.` };
    const size = logs.length ? `${source === "opencode" ? "one database" : plural(logs.length, "log")} in ${home}, ${fmtBytes(logs.reduce((n, l) => n + l.size, 0))}` : `no logs left in ${home}`;
    const sessions = s && Number.isFinite(s.first) ? `. ${plural(s.sessions.size, "session")}, ${span(dateKey(s.first), dateKey(s.last))}.` : ", with no usage in them.";
    return { state: unread.length ? "problem" : "ok", label, text: `${size[0].toUpperCase()}${size.slice(1)}${sessions}` };
  });
  // Most people never start agentmon serve, and need not hear that it has no history.
  return checks.filter((c) => c !== null);
}

async function gapChecks(snap: Snapshot): Promise<Check[]> {
  const out = gapsIn(snap);
  const stopped = enabledSources().includes("serve") ? await servedUncounted() : 0;
  if (stopped) out.push({ state: "note", label: sourceLabel("serve"), text: `${plural(stopped, "request")} ended early, before the agent said what ${stopped === 1 ? "it" : "they"} had used.`, detail: "Those tokens are in no total." });
  return [...(out.length ? out : [NOTHING_MISSED]), deletedEarlier(snap)];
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
    if (setting.on && keeps.days < 365) out.push({ state: "note", label: "Every day", text: "Your computer can read new logs by itself, so that none are lost. It is not set up for you.", detail: "To see how: agentmon ledger daily" });
  }
  return out;
}

export async function checkup(): Promise<Checkup> {
  const snap = await getSnapshot();
  const dated = snap.messages.filter((m) => m.ts);
  return {
    tokens: allTokens(snap),
    includes: includedIn(snap),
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
