// The dashboard without a terminal: `--json`, and the short text shown when the
// output is piped.

import { sourceLabel } from "@core/models";
import { PRICES_AS_OF } from "@core/pricing";
import { fmtCompact, fmtNum, fmtPct, fmtUSD } from "@core/format";
import type { Snapshot } from "@core/types";
import type { TokenParts } from "@core/reported";
import { includesLine } from "@core/tokenYear/words";
import { derive, look, tok, type Filters } from "../data.js";
import { STAR_LINE, VERSION } from "../meta.js";

/** Raised when a field changes meaning or goes away; adding fields does not count. */
export const JSON_VERSION = 2;

export function summaryJson(snap: Snapshot, filters: Filters) {
  const d = derive(snap, filters);
  const view = look(snap, filters, null);
  const reported = view.reported();
  const counted = d.summary.totalTokens;
  const tokens: TokenParts = { counted, reported: reported.tokens, undated: reported.undated, total: counted + reported.tokens };
  const extra = new Map(reported.models.map((m) => [m.model, m]));
  const more = (key: string) => {
    const n = extra.get(key)?.tokens ?? 0;
    extra.delete(key);
    return n;
  };
  const row = (r: Parameters<typeof tok>[0], beyond: number) => ({ tokens: tok(r) + beyond, reported: beyond });
  const models = d.models.map((m) => ({ key: m.key, label: m.label, messages: m.messageCount, ...row(m.usage, more(m.key)), cost: m.cost, priced: m.priced }));
  // Models that no log names any more. Nothing says what they cost.
  for (const m of extra.values()) models.push({ key: m.model, label: m.label, messages: 0, tokens: m.tokens, reported: m.tokens, cost: 0, priced: false });
  const sources = d.sources.map((s) => ({ source: s.source, label: s.label, messages: s.messageCount, ...row(s.usage, s.source === "claude" ? reported.tokens : 0), cost: s.cost }));
  if (reported.tokens && !sources.some((s) => s.source === "claude")) sources.push({ source: "claude", label: sourceLabel("claude"), messages: 0, tokens: reported.tokens, reported: reported.tokens, cost: 0 });
  return {
    version: JSON_VERSION,
    agentmon: VERSION,
    builtAt: snap.builtAt,
    filters: { from: filters.from ?? null, source: filters.source ?? null, scope: filters.scope ?? "all" },
    /** `reported` is Claude Code's own count, for days whose logs are gone; `undated` is the part of that with no date. */
    tokens,
    /** Everything in here is from logs, but for the total. */
    summary: { ...d.summary, totalTokens: tokens.total },
    models,
    sources,
    topProjects: d.projects.slice(0, 10).map((p) => ({
      name: p.projectName,
      tokens: tok(p.usage),
      cost: p.cost,
      sessions: p.sessionCount,
    })),
    prices: { basis: "API list prices", asOf: PRICES_AS_OF },
    health: snap.health,
    warnings: snap.warnings,
  };
}

export function summaryText(snap: Snapshot, filters: Filters): string {
  const d = derive(snap, filters);
  const s = d.summary;
  const view = look(snap, filters, null);
  const top = [...view.groups("model")].sort((a, b) => b.tokens - a.tokens)[0];
  const includes = includesLine({ reported: view.reported().tokens });
  const row = (label: string, value: string) => `  ${label.padEnd(12)}${value}`;
  const lines = [
    "agentmon: AI coding usage on this machine",
    row("Tokens", fmtCompact(view.tokens())),
    ...(includes ? [row("", includes), row("", `The rest of this is from logs, which hold ${fmtCompact(s.totalTokens)}.`)] : []),
    row("List price", `${fmtUSD(s.cost)} at API rates, not what you paid`),
    row("Messages", fmtNum(s.messageCount)),
    row("Sessions", fmtNum(s.sessionCount)),
    row("Projects", fmtNum(s.projectCount)),
    row("Cache hit", fmtPct(s.cacheHitRate)),
    ...(top ? [row("Top model", `${top.label} (${fmtPct(top.tokens / (view.tokens() || 1))}${includes ? " of all tokens" : ""})`)] : []),
    ...(snap.warnings.length ? ["", ...snap.warnings.map((w) => `  ! ${w}`)] : []),
    "",
    "  Run agentmon in a terminal for the full dashboard.",
    `  ${STAR_LINE}`,
  ];
  return lines.join("\n") + "\n";
}
