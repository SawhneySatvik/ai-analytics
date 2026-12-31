const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Epoch ms, a local calendar date, or any date the platform can parse. */
export function parseBoundary(value: string | null, isEnd: boolean): number | undefined {
  if (!value) return undefined;
  if (/^\d{5,}$/.test(value)) return Number(value);
  const d = value.match(DATE_ONLY);
  if (d) {
    const [y, m, day] = d.slice(1).map(Number);
    const real = new Date(y, m - 1, day);
    if (real.getMonth() !== m - 1 || real.getDate() !== day) return undefined; // 2026-02-30
    // Local midnight. `new Date("2026-12-01")` would be midnight UTC, which is
    // still 30 November west of Greenwich.
    return isEnd ? new Date(y, m - 1, day + 1).getTime() - 1 : real.getTime();
  }
  const t = Date.parse(value);
  return Number.isNaN(t) ? undefined : t;
}
