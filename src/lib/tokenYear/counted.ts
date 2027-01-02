// A Token Year without what Claude Code only reports. Prices exist for counted tokens
// alone, so the Receipt is drawn from this, days and dates included.

import { longestStreak } from "./build";
import type { TokenYear, YearDay } from "./types";
import { GRACE_DAYS } from "./words";

export function countedOnly(y: TokenYear): TokenYear {
  if (!y.totals.reported) return y;
  const { counted } = y.totals;
  const days = y.days.map((d) => ({ ...d, tokens: d.tokens - d.reported, reported: 0 }));
  const active = days.filter((d) => d.tokens > 0);
  const left = <T extends { tokens: number; reported: number; share: number }>(rows: T[]) =>
    rows.filter((r) => r.tokens > r.reported).map((r) => ({ ...r, tokens: r.tokens - r.reported, reported: 0, share: (r.tokens - r.reported) / counted })).sort((a, b) => b.tokens - a.tokens);
  const first = active[0]?.date ?? null;
  return {
    ...y,
    coverage: { ...y.coverage, first, last: active.at(-1)?.date ?? null, complete: first != null && days.findIndex((d) => d.date === first) < GRACE_DAYS, gaps: true, blankDays: 0, reported: null },
    totals: { ...y.totals, tokens: counted, reported: 0, undated: 0, activeDays: active.length },
    days,
    models: left(y.models),
    tools: left(y.tools),
    streak: longestStreak(days),
    busiest: active.reduce<YearDay | null>((a, d) => (!a || d.tokens > a.tokens ? d : a), null),
  };
}
