import type { Source, Vendor } from "./types";

// ───────────────────────────────────────────────────────────────────────────
// MODEL IDENTITY — derived by rule, never by a list.
//
// A closed table silently dropped every model released after it was written, and
// those calls then cost $0. So names are parsed instead: `claude-opus-9-3` is
// recognised as "Opus 9.3" on the day it ships. Whether we know its PRICE is a
// separate question (see pricing.ts), and "no price on file" is always shown.
// ───────────────────────────────────────────────────────────────────────────

export interface ModelIdentity {
  /** stable grouping key, shared by every tool: "opus-5-6", "gpt-6.3-astra" */
  key: string;
  label: string;
  vendor: Vendor;
}

const SYNTHETIC: ModelIdentity = { key: "synthetic", label: "Synthetic", vendor: "none" };
const UNKNOWN: ModelIdentity = { key: "unknown", label: "Unknown model", vendor: "other" };

/** Reduce a raw id to its bare model name: no host, region, date or context suffix. */
export function bareModelId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .split("/")
    .pop()!
    .replace(/^(?:[a-z]{2,6}\.)?anthropic\./, "") // Bedrock: us.anthropic.claude-…
    .replace(/\[[^\]]*\]$/, "") // Claude Code: claude-opus-5-6[1m]
    .replace(/-v\d+(?::\d+)?$/, "") // Bedrock: …-v1:0
    .replace(/:(?:free|beta|latest|thinking)$/, "")
    .replace(/[@-]\d{8}$/, "") // -20251001 / @20251001
    .replace(/-\d{4}-\d{2}-\d{2}$/, "") // -2025-08-07
    .replace(/-latest$/, "");
}

const VENDOR_RULES: [RegExp, Vendor][] = [
  [/^(claude|fable|mythos|opus|sonnet|haiku)\b/, "anthropic"],
  [/^(gpt|chatgpt|codex|o\d)/, "openai"],
  [/^(gemini|gemma)/, "google"],
  [/^deepseek/, "deepseek"],
  [/^(kimi|moonshot)/, "moonshot"],
  [/^glm/, "zai"],
  [/^(qwen|qwq)/, "alibaba"],
  [/^grok/, "xai"],
  [/^(mistral|devstral|codestral|magistral|ministral)/, "mistral"],
  [/^minimax/, "minimax"],
  [/^llama/, "meta"],
];

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** `claude-opus-5-6`, `claude-3-5-sonnet` or a bare `opus` → family and version. */
export function parseClaude(id: string): { family: string; major: number; minor: number } | null {
  const modern = id.match(/^claude-([a-z]+)-(\d{1,2})(?:[-.](\d{1,2}))?$/);
  if (modern) return { family: modern[1], major: Number(modern[2]), minor: Number(modern[3] ?? 0) };
  const early = id.match(/^claude-(\d{1,2})(?:[-.](\d{1,2}))?-([a-z]+)$/);
  if (early) return { family: early[3], major: Number(early[1]), minor: Number(early[2] ?? 0) };
  return null;
}

const BRANDS: [RegExp, string][] = [
  [/^gpt-?/, "GPT-"],
  [/^chatgpt-?/, "ChatGPT "],
  [/^glm-?/, "GLM-"],
  [/^deepseek-?/, "DeepSeek "],
  [/^minimax-?/, "MiniMax "],
];

function prettyLabel(id: string): string {
  if (/^o\d/.test(id)) {
    const [head, ...rest] = id.split("-");
    return [head, ...rest].join("-");
  }
  for (const [re, brand] of BRANDS) {
    if (!re.test(id)) continue;
    const [head, ...rest] = id.replace(re, "").split("-");
    return `${brand}${cap(head)}${rest.length ? " " + rest.map(cap).join(" ") : ""}`.trim();
  }
  return id.split("-").map(cap).join(" ");
}

const cache = new Map<string, ModelIdentity>();

export function identifyModel(raw: string | undefined | null): ModelIdentity {
  if (!raw || !raw.trim()) return UNKNOWN;
  const hit = cache.get(raw);
  if (hit) return hit;
  const id = resolve(raw);
  cache.set(raw, id);
  return id;
}

function resolve(raw: string): ModelIdentity {
  if (raw.trim().startsWith("<")) return SYNTHETIC;
  const id = bareModelId(raw);
  if (!id || id === "unknown") return UNKNOWN;

  const c = parseClaude(id);
  if (c) {
    const version = c.minor ? `${c.major}.${c.minor}` : `${c.major}`;
    return {
      key: `${c.family}-${version.replace(".", "-")}`,
      label: `${cap(c.family)} ${version}`,
      vendor: "anthropic",
    };
  }
  const vendor = VENDOR_RULES.find(([re]) => re.test(id))?.[1] ?? "other";
  return { key: id, label: prettyLabel(id), vendor };
}

// ── ordering and colour ──────────────────────────────────────────────────────

const FAMILY_ORDER = ["fable", "mythos", "opus", "sonnet", "haiku"];

function claudeRank(key: string): [number, number] | null {
  const m = key.match(/^([a-z]+)-(\d+)(?:-(\d+))?$/);
  if (!m) return null;
  const family = FAMILY_ORDER.indexOf(m[1]);
  return family < 0 ? null : [family, -(Number(m[2]) * 100 + Number(m[3] ?? 0))];
}

/** Claude families first (newest first inside each), everything else after. */
export function compareModelKeys(a: string, b: string): number {
  const ra = claudeRank(a);
  const rb = claudeRank(b);
  if (ra && rb) return ra[0] - rb[0] || ra[1] - rb[1];
  if (ra) return -1;
  if (rb) return 1;
  return a.localeCompare(b, "en", { numeric: true });
}

const FAMILY_HUE: Record<string, number> = { fable: 330, mythos: 298, opus: 220, sonnet: 160, haiku: 38 };
const VENDOR_HUE: Partial<Record<Vendor, number>> = {
  openai: 172,
  google: 205,
  deepseek: 232,
  moonshot: 268,
  zai: 12,
  alibaba: 24,
  xai: 60,
  mistral: 18,
  minimax: 348,
  meta: 212,
};

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** One hue per family or vendor; newer Claude versions are brighter. */
export function modelColor(key: string): string {
  if (key === "synthetic") return "hsl(220 9% 55%)";
  if (key === "unknown") return "hsl(0 72% 58%)";
  const m = key.match(/^([a-z]+)-(\d+)(?:-(\d+))?$/);
  if (m && m[1] in FAMILY_HUE) {
    const version = Number(m[2]) + Number(m[3] ?? 0) / 10;
    const step = Math.max(0, Math.min(1, (version - 3) / 3));
    return `hsl(${FAMILY_HUE[m[1]]} ${Math.round(40 + 42 * step)}% ${Math.round(44 + 18 * step)}%)`;
  }
  const hue = VENDOR_HUE[identifyModel(key).vendor];
  const h = hash(key);
  return hue == null ? `hsl(${h % 360} 65% 55%)` : `hsl(${hue + (h % 28) - 14} ${50 + (h % 24)}% ${44 + (h % 20)}%)`;
}

export function modelLabel(key: string): string {
  const m = claudeRank(key) && key.match(/^([a-z]+)-(\d+)(?:-(\d+))?$/);
  if (m) return `${cap(m[1])} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
  return identifyModel(key === "synthetic" ? "<synthetic>" : key).label;
}

// ── source (tool) identity ───────────────────────────────────────────────────

export const SOURCE_ORDER: Source[] = ["claude", "codex", "opencode", "serve"];
/** The ones a person works with. What an app asked through `agentmon serve` says nothing about that person. */
export const isAgent = (s: Source): boolean => s !== "serve";

export const SOURCE_LABELS: Record<Source, string> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  serve: "agentmon serve",
};

export const SOURCE_COLORS: Record<Source, string> = {
  claude: "hsl(24 95% 58%)",
  codex: "hsl(158 64% 46%)",
  opencode: "hsl(217 91% 60%)",
  serve: "hsl(283 55% 62%)",
};

export function sourceLabel(s: Source): string {
  return SOURCE_LABELS[s] ?? s;
}

export function sourceColor(s: Source): string {
  return SOURCE_COLORS[s] ?? "hsl(0 0% 55%)";
}
