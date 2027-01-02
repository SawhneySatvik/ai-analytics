// People who do not exist, and links that were tampered with.

import { rng } from "../../scripts/synth";
import { dayAt, type SharedYear } from "@/lib/cards/shared";

export const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const TYPES = ["editor", "lamplighter", "firefighter", "crammer", "dispatcher", "lighthouse", "launch", "storm"] as const;

/** Any year a person could have, from a seed. */
export function someone(seed: number): SharedYear {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const complete = r() < 0.4;
  const length = complete ? 365 : int(1, 365);
  const start = complete ? "2026-01-01" : dayAt({ start: "2026-01-01" }, 365 - length);
  const days = Array.from({ length }, () => (r() < 0.3 ? { level: 0, late: false } : { level: int(1, 30), late: r() < 0.5 }));
  days[complete ? int(0, 6) : 0] = { level: int(1, 30), late: r() < 0.5 };
  days[int(0, Math.min(length, 7) - 1)] = { level: 31, late: r() < 0.5 };
  if (!complete && !days[0].level) days[0] = { level: 5, late: false };
  const on = days.map((d, i) => (d.level ? i : -1)).filter((i) => i >= 0);
  const busiestTokens = 10 ** (r() * 9) * (1 + r() * 9);
  return {
    handle: r() < 0.3 ? null : Array.from({ length: int(1, 15) }, () => CHARS.replace("-", "")[int(0, 62)]).join(""),
    period: "2026", start, days, complete,
    first: dayAt({ start }, on[0]), last: dayAt({ start }, on.at(-1)!),
    activeDays: on.length,
    streak: Math.max(...days.map((_, i) => { let n = 0; while (days[i + n]?.level) n++; return n; })),
    gaps: r() < 0.2,
    tokens: busiestTokens * (on.length === 1 ? 1 : 1 + r() * (on.length - 1)), busiestTokens,
    type: TYPES[int(0, 7)], lateShare: r() < 0.1 ? r() / 100 : r(), cacheHitRate: r() < 0.1 ? 1 - r() / 100 : r(),
    models: int(1, 40), longestRun: int(0, 4000),
    reported: 0, undated: 0,
    tools: ([["claude"], ["codex", "claude"], ["opencode", "claude", "codex"]] as const)[int(0, 2)].slice(),
  };
}

/** Put a right check on a wrong body, by the same sum the code uses. */
export function reseal(code: string): string {
  const body = code.slice(3);
  let h = 0x811c9dc5;
  for (let i = 0; i < body.length; i++) h = Math.imul(h ^ body.charCodeAt(i), 0x01000193) >>> 0;
  const v = (h ^ (h >>> 12) ^ (h >>> 24)) & 0xfff;
  return `1${CHARS[v >> 6]}${CHARS[v & 63]}${body}`;
}
