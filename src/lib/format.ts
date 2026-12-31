// Display formatters shared across the dashboard. Pure, no side effects.

export function fmtNum(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

const UNITS: [number, string][] = [
  [1e3, "K"],
  [1e6, "M"],
  [1e9, "B"],
  [1e12, "T"],
];

/** Compact, about three digits: 1.2K, 34K, 3.40M, 340M, 21.8B. */
export function fmtCompact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 999.5) return String(Math.round(n));
  for (const [size, unit] of UNITS) {
    const v = n / size;
    const abs = Math.abs(v);
    const digits = abs >= 99.95 ? 0 : abs >= 9.995 || unit === "K" ? 1 : 2;
    const text = v.toFixed(digits);
    // 999,999 is 1.00M, not 1000K: move up when rounding reaches the next unit.
    if (Math.abs(Number(text)) < 1000 || unit === "T") return text + unit;
  }
  return String(n);
}

export function fmtBytes(n: number): string {
  if (n < 1e3) return `${n} bytes`;
  for (const [size, unit] of [[1e9, "GB"], [1e6, "MB"]] as const) if (n >= size * 0.995) return `${(n / size).toFixed(n >= size * 9.95 ? 0 : 1)} ${unit}`;
  return `${Math.round(n / 1e3)} KB`;
}

export function fmtTokens(n: number | null | undefined): string {
  return fmtCompact(n);
}

export function fmtUSD(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "$0";
  if (Math.abs(n) < 0.01) return "<$0.01";
  if (Math.abs(n) < 100) return `$${n.toFixed(2)}`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function fmtPct(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(digits)}%`;
}

export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "—";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem ? `${h}h ${rem}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

export function relativeTime(input: string | number | null | undefined): string {
  if (input == null) return "—";
  const then = typeof input === "number" ? input : new Date(input).getTime();
  if (!Number.isFinite(then)) return "—";
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(then).toLocaleDateString();
}

export function fmtDateTime(input: string | number | null | undefined): string {
  if (input == null) return "—";
  const t = typeof input === "number" ? input : new Date(input).getTime();
  if (!Number.isFinite(t)) return "—";
  return new Date(t).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function fmtDate(input: string | number | null | undefined): string {
  if (input == null) return "—";
  const t = typeof input === "number" ? input : new Date(input).getTime();
  if (!Number.isFinite(t)) return "—";
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
