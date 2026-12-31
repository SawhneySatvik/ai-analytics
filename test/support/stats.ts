// Claude Code's stats-cache.json, invented. The shape is that of the real file.

export interface Stats {
  /** Tokens by day and model. */
  days: Record<string, Record<string, number>>;
  /** Tokens by model that no day accounts for. */
  undated?: Record<string, number>;
  /** The whole lifetime totals, when they are not simply the two above. */
  life?: Record<string, number>;
  since: string;
  upto: string;
  /** Days with activity and no amount. */
  bare?: string[];
  version?: unknown;
}

export function statsText({ days, undated = {}, life, since, upto, bare = [], version = 5 }: Stats): string {
  const all: Record<string, number> = life ?? { ...undated };
  if (!life) for (const models of Object.values(days)) for (const [m, n] of Object.entries(models)) all[m] = (all[m] ?? 0) + n;
  return JSON.stringify({
    version,
    dailyModelTokensVersion: 6,
    lastComputedDate: upto,
    dailyActivity: [...new Set([...bare, ...Object.keys(days)])].sort().map((date) => ({ date, messageCount: 9, sessionCount: 1, toolCallCount: 3 })),
    dailyModelTokens: Object.entries(days).map(([date, tokensByModel]) => ({ date, tokensByModel })),
    modelUsage: Object.fromEntries(Object.entries(all).map(([m, n]) => [m, { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: n, cacheCreationInputTokens: 0, webSearchRequests: 0, costUSD: 0 }])),
    totalSessions: 4,
    firstSessionDate: `${since}T20:00:00.000Z`,
  });
}
