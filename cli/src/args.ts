// Command-line options. Nothing is ignored: an option we do not know, or a value
// we cannot use, stops the run with a suggestion instead of quietly doing
// something other than what was asked.

import { parseArgs } from "node:util";

import { parseBoundary } from "@core/request";

export interface Option {
  short?: string;
  /** Placeholder shown in help; an option without one is a switch. */
  value?: string;
  help: string;
}
export type Options = Record<string, Option>;

/** Which part of the work to count: everything, the main agent, or its helpers. */
export const SCOPES = ["all", "main", "subagent"] as const;

export class UsageError extends Error {}

export interface Parsed {
  values: Record<string, string | undefined>;
  has: (name: string) => boolean;
  positionals: string[];
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** The nearest known word, when it is close enough to be a typo of it. */
export function closest(word: string, known: Iterable<string>): string | null {
  let best: string | null = null;
  let score = Math.max(2, Math.floor(word.length / 3)) + 1;
  for (const k of known) {
    const d = k.startsWith(word) && word.length > 1 ? 1 : distance(word, k);
    if (d < score) {
      best = k;
      score = d;
    }
  }
  return best;
}

const didYouMean = (word: string | null) => (word ? ` Did you mean ${word}?` : "");

export function parse(argv: string[], options: Options): Parsed {
  const { tokens, positionals } = parseArgs({
    args: argv,
    options: Object.fromEntries(
      Object.entries(options).map(([name, o]) => [
        name,
        { type: o.value ? "string" : "boolean", ...(o.short ? { short: o.short } : {}) } as const,
      ]),
    ),
    strict: false,
    allowPositionals: true,
    tokens: true,
  });

  const values: Parsed["values"] = {};
  const seen = new Set<string>();
  for (const t of tokens) {
    if (t.kind !== "option") continue;
    const spec = Object.hasOwn(options, t.name) ? options[t.name] : null;
    if (!spec) {
      const near = closest(t.name, Object.keys(options));
      throw new UsageError(`Unknown option ${t.rawName}.${didYouMean(near && `--${near}`)}`);
    }
    // `--source --json` means the value was forgotten, not that it is "--json".
    if (spec.value && (t.value == null || t.value === "" || (!t.inlineValue && /^--?\w/.test(t.value)))) {
      throw new UsageError(`--${t.name} needs a value: --${t.name} ${spec.value}`);
    }
    if (!spec.value && t.value != null) throw new UsageError(`--${t.name} does not take a value.`);
    values[t.name] = t.value ?? "";
    seen.add(t.name);
  }
  return { values, has: (n) => seen.has(n), positionals };
}

/** One of a fixed set of words. */
export function oneOf<T extends string>(option: string, value: string | undefined, allowed: readonly T[]): T | undefined {
  if (value == null) return undefined;
  const v = value.toLowerCase();
  const hit = allowed.find((a) => a.toLowerCase() === v);
  if (hit) return hit;
  throw new UsageError(
    `--${option} cannot be "${value}".${didYouMean(closest(v, allowed))} Choose ${allowed.slice(0, -1).join(", ")} or ${allowed.at(-1)}.`,
  );
}

const UNIT: Record<string, number> = { h: 3_600_000, d: 86_400_000, w: 7 * 86_400_000 };

/** `all`, an age such as `36h`, `45d` or `6w`, or a year, month or day such as `2026-11-18`. */
export function parseSince(value: string | undefined, now = Date.now(), option = "from"): number | undefined {
  if (value == null || value.toLowerCase() === "all") return undefined;
  const age = value.toLowerCase().match(/^(\d+)([hdw])$/);
  if (age && Number(age[1]) > 0) return now - Number(age[1]) * UNIT[age[2]];
  const from = /^\d{4}(?:-\d{2}){0,2}$/.test(value) ? parseBoundary(`${value}-01-01`.slice(0, 10), false) : undefined;
  if (from != null && Number.isFinite(from)) return from;
  throw new UsageError(`--${option} cannot be "${value}". Use all, an age like 7d, 24h or 6w, or a date like 2026-11-18.`);
}

/** The options block of a help page, aligned. */
export function describeOptions(options: Options): string {
  const rows = Object.entries(options).map(([name, o]) => [
    `${o.short ? `-${o.short}, ` : "    "}--${name}${o.value ? ` ${o.value}` : ""}`,
    o.help,
  ]);
  const width = Math.max(...rows.map((r) => r[0].length)) + 2;
  return rows.map(([a, b]) => `  ${a.padEnd(width)}${b}`).join("\n");
}
