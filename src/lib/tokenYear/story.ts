// Words by the person's own agent, figures by us. An agent writes captions, a
// summary and a roast as JSON and names figures as {{placeholders}}. Nothing it
// writes can state a number, so a card cannot be wrong because an agent was.

import type { CardWords } from "../cards";
import { dollars } from "../cards/parts";
import { canDraw } from "../cards/type";
import { fmtCompact, fmtNum } from "../format";
import { sourceLabel } from "../models";
import { projectDisplayName } from "../projectPath";
import type { Snapshot } from "../types";
import type { TokenYear } from "./types";
import { fmtDay, fmtHour, fmtMinutes, pct, weekdayOf } from "./words";

/** Every figure a story may use, already written out the way the cards write it. */
export function placeholders(y: TokenYear): Record<string, string> {
  const { totals: t, busiest, longestRun, type } = y;
  const axis = (id: string) => type?.axes.find((a) => a.id === id)?.value ?? 0;
  const top = y.models[0];
  const all: Record<string, string | null> = {
    period: y.period.label,
    firstDay: y.coverage.first && fmtDay(y.coverage.first),
    lastDay: y.coverage.last && fmtDay(y.coverage.last),
    tokens: fmtCompact(t.tokens),
    reportedTokens: t.reported ? fmtCompact(t.reported) : null,
    activeDays: fmtNum(t.activeDays),
    prompts: fmtNum(t.prompts),
    replies: fmtNum(t.replies),
    repliesPerPrompt: t.prompts && type ? fmtNum(Math.max(1, Math.round(axis("leash")))) : null,
    sessions: fmtNum(t.sessions),
    projects: fmtNum(t.projects),
    toolCalls: fmtNum(t.toolCalls),
    listPrice: t.listPrice >= 0.005 ? dollars(t.listPrice) : null,
    cacheHitRate: t.counted ? pct(t.cacheHitRate) : null,
    // Nobody knows how many of the reported tokens went to helpers.
    helperShare: t.counted && !t.reported ? pct(t.helperTokens / t.counted) : null,
    models: fmtNum(y.models.length),
    topModel: top?.label ?? null,
    topModelShare: top ? pct(top.share) : null,
    topTool: y.tools[0]?.label ?? null,
    streakDays: fmtNum(y.streak.days),
    busiestDay: busiest && fmtDay(busiest.date),
    busiestWeekday: busiest && weekdayOf(busiest.date),
    busiestTokens: busiest && fmtCompact(busiest.tokens),
    busiestHour: type && fmtHour(y.hours.indexOf(Math.max(...y.hours))),
    nightShare: type && pct(axis("clock")),
    topDaysShare: type && pct(axis("rhythm")),
    longestRunReplies: longestRun && fmtNum(longestRun.replies),
    longestRunTime: longestRun && fmtMinutes(longestRun.minutes),
  };
  return Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => !!e[1]));
}

/** Most characters each part may have once its figures are filled in. */
export const STORY_LIMITS = { type: 80, twist: 100, roast: 100, roastLines: 3, summary: 500 } as const;

/** Who may sign a story. A fixed list, so a card cannot be signed with any text. */
export const AUTHORS: Record<string, string> = {
  claude: sourceLabel("claude"),
  codex: sourceLabel("codex"),
  opencode: sourceLabel("opencode"),
  other: "my agent",
};

export interface Story {
  words: CardWords;
  summary: string | null;
}
export type StoryResult = { story: Story; problems: null } | { story: null; problems: string[] };

const NUMBER_WORDS =
  /\b(?:zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|[mbtz]illions?|dozens?|percent|percentage|half|halves|thirds?|quarters?|twice|thrice|double|triple)\b/i;
const COMPARISON = /\b(?:percentile|rank(?:ed|ing|s)?|average|than most|most (?:people|developers|users)|other (?:people|developers|users)|(?:any|every)one else)\b/i;
const COMMON = new Set(["agent", "agents", "agentmon", "claude", "code", "codex", "coding", "opencode", "prompt", "prompts", "token", "tokens", "year", "month", "test", "tests", "work", "main", "with", "this", "that"]);

/** Every project in the logs, by the name of its folder. */
export const projectNames = (snap: Snapshot): Set<string> => new Set(snap.messages.map((m) => projectDisplayName(m.projectPath)));

/** Names from the logs that must not end up on a card, as patterns. */
function privatePatterns(names: Iterable<string>): RegExp[] {
  const out: RegExp[] = [];
  for (const name of new Set(names)) {
    const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const joined = words.join("");
    if (joined.length < 4 || COMMON.has(joined.toLowerCase())) continue;
    out.push(new RegExp(`(?<![\\p{L}\\p{N}])${words.join("[^\\p{L}\\p{N}]*")}(?![\\p{L}\\p{N}])`, "iu"));
  }
  return out;
}

/**
 * Check a story and fill in its figures. Every problem is reported at once, in
 * words an agent can act on, since it is the one who will read them.
 */
export function readStory(input: unknown, y: TokenYear, privateNames: Iterable<string> = []): StoryResult {
  const problems: string[] = [];
  const values = placeholders(y);
  const secret = privatePatterns(privateNames);

  function text(at: string, v: unknown, limit: number): string | undefined {
    const bad = (why: string) => void problems.push(`${at}: ${why}`);
    if (typeof v !== "string") return bad("must be text.");
    const raw = v.trim();
    if (!raw) return bad("is empty. Leave it out instead.");
    if (raw.length > 2000) return bad(`is too long. Use at most ${limit} characters.`);
    if (/^<.*>$/s.test(raw)) return bad("is still the example. Write your own line there.");

    const unknown = new Set<string>();
    const plain = raw.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (_, name: string) => {
      if (!Object.hasOwn(values, name)) unknown.add(name);
      return " \u0000 ";
    });
    if (unknown.size) return bad(`{{${[...unknown].join("}}, {{")}}} is not a figure we have. Use one of: ${Object.keys(values).join(", ")}.`);
    if (/[{}]/.test(plain)) return bad("has a stray { or }. Figures are written {{likeThis}}.");
    // Two figures side by side, or one glued to a letter, make a new number.
    if (/\}\}[\s.,:'+*x×-]*\{\{/.test(raw) || /[\p{L}\p{N}.]\{\{|\}\}[\p{L}\p{N}]|\}\}[.,]\{\{/u.test(raw)) return bad("puts a figure directly against another figure or a letter. Separate them with words.");
    const number = plain.match(/\p{N}+/u)?.[0] ?? plain.match(NUMBER_WORDS)?.[0] ?? plain.match(/[%$€£¥₹]/)?.[0];
    if (number) return bad(`"${number}" is a figure. Write figures only as placeholders such as {{activeDays}}, so they are always the counted ones.`);
    const compared = plain.match(COMPARISON)?.[0];
    if (compared) return bad(`"${compared}" compares with other people. agentmon knows nothing about anyone else.`);
    if (/[/\\_@~<>`|#*]|\w\.\w|www\b/i.test(plain)) return bad("has a link, handle, path, file name or markup. Use plain sentences.");
    if (secret.some((p) => p.test(plain))) return bad("contains a project name from the logs. Cards are public, so leave names out.");

    const filled = raw.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (_, name: string) => values[name]).replace(/\s+/g, " ");
    const odd = [...filled].find((c) => !canDraw(c));
    if (odd) return bad(`"${odd}" cannot be drawn on a card. Use Latin letters and ordinary punctuation, no emoji.`);
    if (filled.length > limit) return bad(`is ${filled.length} characters with its figures filled in. Use at most ${limit}.`);
    return filled;
  }

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { story: null, problems: ['A story is a JSON object such as {"by": "claude", "twist": "...", "roast": ["..."]}.'] };
  }
  const { by, type, twist, roast, summary, ...rest } = input as Record<string, unknown>;
  for (const k of Object.keys(rest)) problems.push(`${JSON.stringify(k.slice(0, 40))} is not part of a story. Use by, type, twist, roast and summary.`);
  if (by !== undefined && !(typeof by === "string" && Object.hasOwn(AUTHORS, by))) problems.push(`by: must be one of ${Object.keys(AUTHORS).join(", ")}.`);

  const words: CardWords = {};
  if (type !== undefined) words.type = text("type", type, STORY_LIMITS.type);
  if (twist !== undefined) words.twist = text("twist", twist, STORY_LIMITS.twist);
  if (roast !== undefined) {
    if (!Array.isArray(roast) || !roast.length || roast.length > STORY_LIMITS.roastLines) {
      problems.push(`roast: must be a list of one to three lines.`);
    } else {
      const lines = roast.map((l, i) => text(`roast line ${i + 1}`, l, STORY_LIMITS.roast) ?? "");
      words.roast = { lines, by: typeof by === "string" && Object.hasOwn(AUTHORS, by) ? AUTHORS[by] : AUTHORS.other };
    }
  }
  const said = summary === undefined ? null : (text("summary", summary, STORY_LIMITS.summary) ?? null);
  if (!problems.length && !words.type && !words.twist && !words.roast && !said) problems.push("The story is empty. Write at least one of type, twist, roast or summary.");
  return problems.length ? { story: null, problems } : { story: { words, summary: said }, problems: null };
}
