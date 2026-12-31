// The dashboard without a terminal: `--json`, and the short text shown when the
// output is piped.

import { PRICES_AS_OF } from "@core/pricing";
import { fmtCompact, fmtNum, fmtPct, fmtUSD } from "@core/format";
import type { Snapshot } from "@core/types";
import { derive, tok, type Filters } from "../data.js";
import { STAR_LINE, VERSION } from "../meta.js";

/** Raised when a field changes meaning or goes away; adding fields does not count. */
export const JSON_VERSION = 1;

export function summaryJson(snap: Snapshot, filters: Filters) {
  const d = derive(snap, filters);
  return {
    version: JSON_VERSION,
    agentmon: VERSION,
    builtAt: snap.builtAt,
    filters: { from: filters.from ?? null, source: filters.source ?? null, scope: filters.scope ?? "all" },
    summary: d.summary,
    models: d.models.map((m) => ({
      key: m.key,
      label: m.label,
      messages: m.messageCount,
      tokens: tok(m.usage),
      cost: m.cost,
      priced: m.priced,
    })),
    sources: d.sources.map((s) => ({
      source: s.source,
      label: s.label,
      messages: s.messageCount,
      tokens: tok(s.usage),
      cost: s.cost,
    })),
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
  const top = [...d.models].sort((a, b) => tok(b.usage) - tok(a.usage))[0];
  const row = (label: string, value: string) => `  ${label.padEnd(12)}${value}`;
  const lines = [
    "agentmon: AI coding usage on this machine",
    row("Tokens", fmtCompact(s.totalTokens)),
    row("List price", `${fmtUSD(s.cost)} at API rates, not what you paid`),
    row("Messages", fmtNum(s.messageCount)),
    row("Sessions", fmtNum(s.sessionCount)),
    row("Projects", fmtNum(s.projectCount)),
    row("Cache hit", fmtPct(s.cacheHitRate)),
    ...(top ? [row("Top model", `${top.label} (${fmtPct(tok(top.usage) / (s.totalTokens || 1))})`)] : []),
    ...(snap.warnings.length ? ["", ...snap.warnings.map((w) => `  ! ${w}`)] : []),
    "",
    "  Run agentmon in a terminal for the full dashboard.",
    `  ${STAR_LINE}`,
  ];
  return lines.join("\n") + "\n";
}
