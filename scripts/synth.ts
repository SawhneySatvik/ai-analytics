// Invented coding histories, written in the agents' real log formats.
//
// Tests, the public demo and every example card come from here, so no real
// history is ever needed or published. Same seed, same files.
//
//   npx tsx scripts/synth.ts <profile> <folder>    a home folder to point at

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Rng = () => number;

export function rng(seed: number): Rng {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Release {
  from: string;
  main: string;
  helper: string;
}

/** Which models were in use when. The dates only need to be plausible. */
const CLAUDE: Release[] = [
  { from: "2025-01-01", main: "claude-opus-4-5", helper: "claude-haiku-4-5-20251001" },
  { from: "2026-02-10", main: "claude-opus-4-6", helper: "claude-sonnet-4-6" },
  { from: "2026-04-20", main: "claude-opus-4-8", helper: "claude-sonnet-4-6" },
  { from: "2026-07-15", main: "claude-opus-5", helper: "claude-sonnet-5" },
  { from: "2026-10-01", main: "claude-opus-5-5", helper: "claude-sonnet-5-5" },
  { from: "2026-12-01", main: "claude-opus-5-6", helper: "claude-haiku-5-5" },
];
const CODEX: Release[] = [
  { from: "2025-01-01", main: "gpt-5.4", helper: "gpt-5.4-mini" },
  { from: "2026-05-10", main: "gpt-5.5", helper: "gpt-5.4-mini" },
  { from: "2026-08-01", main: "gpt-6-sol", helper: "gpt-6-luna" },
  { from: "2026-11-05", main: "gpt-6.2-sol", helper: "gpt-6-luna" },
];
const at = (list: Release[], day: string) => list.filter((r) => r.from <= day).at(-1)!;

export interface Profile {
  seed: number;
  start: string;
  end: string;
  /** Chance that a session uses Codex rather than Claude Code. */
  codex: number;
  /** Rough number of sessions for a day; 0 is a day off. */
  sessions: (day: Date, index: number, r: Rng) => number;
  /** Hour a session starts. */
  hour: (day: Date, r: Rng) => number;
  turns: [number, number];
  steps: [number, number];
  /** Context size, in tokens, at the start and at the most. */
  context: [number, number];
  subagents: number;
  projects: string[];
}

const between = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const inRange = (d: Date, from: string, to: string) => {
  const key = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return key >= from && key <= to;
};

export const PROFILES = {
  /** Six weeks in: discovered it, got hooked, never looked back. */
  small: {
    seed: 11,
    start: "2026-11-18",
    end: "2026-12-30",
    codex: 0,
    sessions: (d, i, r) => (isWeekend(d) ? (r() < 0.35 ? 1 : 0) : r() < 0.35 + i / 70 ? between(r, 1, 2 + Math.floor(i / 14)) : 0),
    hour: (_d, r) => between(r, 19, 23),
    turns: [2, 8],
    steps: [2, 9],
    context: [18_000, 160_000],
    subagents: 0.05,
    projects: ["recipe-box", "portfolio"],
  },
  /** A working year: weekdays, a summer break, one hard launch in October. */
  typical: {
    seed: 23,
    start: "2026-01-06",
    end: "2026-12-30",
    codex: 0.3,
    sessions: (d, i, r) => {
      if (inRange(d, "08-03", "08-21") || inRange(d, "04-13", "04-19") || inRange(d, "12-24", "12-28")) return 0;
      const launch = inRange(d, "10-05", "10-30");
      if (isWeekend(d)) return launch ? between(r, 1, 3) : r() < 0.1 ? 1 : 0;
      if (r() < (launch ? 0 : 0.18)) return 0;
      return between(r, 1, 2) + Math.floor(i / 120) + (launch ? between(r, 3, 6) : 0);
    },
    hour: (_d, r) => pick(r, [9, 9, 10, 10, 11, 13, 14, 14, 15, 16, 17, 20]),
    turns: [2, 9],
    steps: [2, 10],
    context: [22_000, 190_000],
    subagents: 0.15,
    projects: ["storefront", "billing-api", "design-system", "infra", "mobile", "docs"],
  },
  /** The same year with fewer, shorter sessions, small enough to load on a web page. */
  demo: {
    seed: 23,
    start: "2026-01-01",
    end: "2026-12-31",
    codex: 0.3,
    sessions: (d, i, r) => {
      if (inRange(d, "08-03", "08-21") || inRange(d, "04-13", "04-19")) return 0;
      const launch = inRange(d, "10-05", "10-30");
      if (isWeekend(d)) return launch ? 1 : r() < 0.08 ? 1 : 0;
      if (r() < (launch ? 0 : 0.35)) return 0;
      return 1 + (launch ? 2 : 0) + (i > 200 && r() < 0.3 ? 1 : 0);
    },
    hour: (_d, r) => pick(r, [9, 9, 10, 10, 11, 13, 14, 14, 15, 16, 17, 20]),
    turns: [1, 3],
    steps: [1, 7],
    context: [40_000, 400_000],
    subagents: 0.12,
    projects: ["storefront", "billing-api", "design-system", "infra", "mobile", "docs"],
  },
  /** Fleets of agents, most nights, all year. */
  enormous: {
    seed: 47,
    start: "2026-01-01",
    end: "2026-12-31",
    codex: 0.45,
    sessions: (d, i, r) => {
      if (inRange(d, "03-08", "03-15")) return 0;
      const wave = 1 + Math.sin((i / 366) * Math.PI * 7) * 0.7;
      return r() < 0.05 ? 0 : Math.max(1, Math.round((2 + i / 60) * wave * (0.6 + r())));
    },
    hour: (_d, r) => pick(r, [22, 23, 0, 0, 1, 1, 2, 3, 11, 14, 18, 21]),
    turns: [2, 8],
    steps: [8, 26],
    context: [60_000, 880_000],
    subagents: 0.5,
    projects: ["kernel", "compiler", "render-farm", "atlas", "scheduler", "evals", "gateway", "notebook", "crawler", "mesh"],
  },
  /** Hardly there until autumn, then a few enormous unattended runs. */
  bursts: {
    seed: 91,
    start: "2026-04-03",
    end: "2026-12-31",
    codex: 0.4,
    sessions: (d, _i, r) => {
      if (inRange(d, "12-13", "12-21") || inRange(d, "12-26", "12-29")) return between(r, 5, 9);
      if (inRange(d, "11-20", "11-23")) return between(r, 2, 6);
      if (inRange(d, "11-01", "12-31")) return r() < 0.45 ? 1 : 0;
      return r() < 0.09 ? 1 : 0;
    },
    hour: (_d, r) => pick(r, [11, 12, 15, 18, 21, 23, 0, 1, 2]),
    turns: [1, 3],
    steps: [25, 140],
    context: [30_000, 900_000],
    subagents: 0.6,
    projects: ["simulator", "studio", "paper", "sandbox"],
  },
  /** A single afternoon. */
  oneDay: {
    seed: 5,
    start: "2026-12-12",
    end: "2026-12-12",
    codex: 0,
    sessions: () => 1,
    hour: () => 15,
    turns: [4, 4],
    steps: [3, 6],
    context: [16_000, 60_000],
    subagents: 0,
    projects: ["first-try"],
  },
} satisfies Record<string, Profile>;

const TASKS = [
  "add pagination to the sessions table",
  "why does this test only fail on CI?",
  "write tests for the pricing module",
  "make the empty state friendlier",
  "find what is slow on first load",
  "move the job queue to its own package",
  "fix the race in the upload handler",
  "tidy the settings form",
  "add a dry run flag",
  "explain how auth works here",
];
const TOOLS = ["Read", "Read", "Edit", "Edit", "Bash", "Bash", "Bash", "Grep", "Glob", "Write", "WebFetch", "TodoWrite"];
const AGENTS = ["Explore", "code-reviewer", "general-purpose"];
const SKILLS = ["code-review", "code-review", "write-tests", "release-notes", "frontend-design"];
const MCP_TOOLS = ["mcp__github__get_pull_request", "mcp__github__search_code", "mcp__playwright__browser_snapshot", "mcp__postgres__query"];
const EFFORTS = ["medium", "high", "high", "high", "xhigh"];
/** Older logs hold no effort and no skill, here as in life. */
const NOTED_SINCE = "2026-05-20";
const HOME = "/Users/demo/code";

/** Everything one history leaves on disk: path inside the home folder → text. */
export function synthesize(p: Profile): Map<string, string> {
  const r = rng(p.seed);
  // Names have draws of their own, so that changing them moves no count.
  const x = rng(p.seed + 7919);
  const files = new Map<string, string[]>();
  const add = (file: string, line: unknown) => {
    const lines = files.get(file) ?? files.set(file, []).get(file)!;
    lines.push(JSON.stringify(line));
  };
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join("");
  const id = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;

  const day = new Date(`${p.start}T12:00:00`);
  const last = new Date(`${p.end}T23:59:59`);
  for (let i = 0; day <= last; i++, day.setDate(day.getDate() + 1)) {
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    for (let s = p.sessions(day, i, r); s > 0; s--) {
      const start = new Date(day);
      start.setHours(p.hour(day, r), between(r, 0, 59), between(r, 0, 59));
      const project = pick(r, p.projects.slice(0, Math.max(1, Math.ceil((p.projects.length * (i + 20)) / 200))));
      const session = { id: id(), project, cwd: `${HOME}/${project}`, start: start.getTime(), limit: last.getTime(), effort: key >= NOTED_SINCE ? pick(x, EFFORTS) : null };
      if (r() < p.codex) codexSession(session, at(CODEX, key));
      else claudeSession(session, at(CLAUDE, key));
    }
  }

  interface Session {
    id: string;
    project: string;
    cwd: string;
    start: number;
    limit: number;
    effort: string | null;
  }

  function toolName(): string {
    const name = pick(r, TOOLS);
    return x() < 0.07 ? pick(x, MCP_TOOLS) : name;
  }

  function claudeSession(s: Session, models: Release) {
    const folder = `.claude/projects/${s.cwd.replace(/[^a-zA-Z0-9]/g, "-")}`;
    const main = `${folder}/${s.id}.jsonl`;
    let ts = s.start;
    const stamp = () => new Date(Math.min(ts, s.limit)).toISOString();

    const respond = (file: string, model: string, context: number, agent: string | null, skill: string | null) => {
      const wrote = between(r, 400, 9_000);
      const usage = {
        input_tokens: between(r, 2, 40),
        output_tokens: between(r, 120, 2_600),
        cache_creation_input_tokens: wrote,
        cache_read_input_tokens: Math.max(0, context - wrote),
        cache_creation: agent
          ? { ephemeral_5m_input_tokens: wrote, ephemeral_1h_input_tokens: 0 }
          : { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: wrote },
        service_tier: "standard",
      };
      const message = `msg_${hex(24)}`;
      const base = { cwd: s.cwd, sessionId: s.id, version: "2.1.0", gitBranch: "main", isSidechain: !!agent };
      const blocks: unknown[] = [{ type: "text", text: "On it." }];
      for (let n = between(r, 0, 2); n > 0; n--) blocks.push({ type: "tool_use", id: `toolu_${hex(24)}`, name: toolName(), input: {} });
      // One line per content block, each repeating the usage: the real format.
      for (const block of blocks) {
        ts += between(r, 200, 4_000);
        add(file, {
          type: "assistant",
          uuid: id(),
          timestamp: stamp(),
          ...base,
          ...(agent ? { attributionAgent: agent } : {}),
          ...(s.effort ? { effort: s.effort } : {}),
          ...(skill ? { attributionSkill: skill } : {}),
          message: { id: message, role: "assistant", model, content: [block], usage },
        });
      }
      return wrote;
    };

    let context = between(r, p.context[0], p.context[0] * 2);
    const title = pick(r, TASKS);
    for (let turn = between(r, ...p.turns); turn > 0; turn--) {
      const text = turn === 1 ? "looks good, ship it" : pick(r, TASKS);
      const skill = s.effort && x() < 0.25 ? pick(x, SKILLS) : null;
      add(main, {
        type: "user",
        uuid: id(),
        timestamp: stamp(),
        cwd: s.cwd,
        sessionId: s.id,
        origin: { kind: "human" },
        promptSource: "typed",
        message: { role: "user", content: text },
      });
      add(".claude/history.jsonl", { display: text, timestamp: ts, project: s.cwd, sessionId: s.id });
      for (let step = between(r, ...p.steps); step > 0; step--) {
        ts += between(r, 4_000, 60_000);
        context += respond(main, models.main, context, null, skill);
        if (context > p.context[1]) context = p.context[0]; // compacted
      }
      if (r() < p.subagents) {
        const agent = pick(r, AGENTS);
        const name = `agent-${hex(16)}`;
        add(`${folder}/${s.id}/subagents/${name}.meta.json`, { agentType: agent });
        let small = p.context[0];
        for (let step = between(r, ...p.steps); step > 0; step--) {
          ts += between(r, 2_000, 20_000);
          small += respond(`${folder}/${s.id}/subagents/${name}.jsonl`, models.helper, small, agent, null);
        }
      }
      ts += between(r, 20_000, 900_000);
    }
    add(main, { type: "ai-title", aiTitle: title, sessionId: s.id });
  }

  function codexSession(s: Session, models: Release) {
    const d = new Date(s.start);
    const two = (n: number) => String(n).padStart(2, "0");
    const ymd = [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())];
    const clock = [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join("-");
    const file = `.codex/sessions/${ymd.join("/")}/rollout-${ymd.join("-")}T${clock}-${s.id}.jsonl`;
    let ts = s.start;
    const log = (type: string, payload: unknown) =>
      add(file, { timestamp: new Date(Math.min(ts, s.limit)).toISOString(), type, payload });

    log("session_meta", { id: s.id, session_id: s.id, cwd: s.cwd, cli_version: "0.140.0", source: "cli", git: { branch: "main" } });
    log("turn_context", { cwd: s.cwd, model: models.main, ...(s.effort ? { effort: s.effort } : {}) });
    let context = between(r, p.context[0], p.context[0] * 2);
    const total = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0, total_tokens: 0 };
    for (let turn = between(r, ...p.turns); turn > 0; turn--) {
      const text = pick(r, TASKS);
      log("event_msg", { type: "user_message", message: text });
      add(".codex/history.jsonl", { session_id: s.id, ts: Math.floor(ts / 1000), text });
      for (let step = between(r, ...p.steps); step > 0; step--) {
        ts += between(r, 4_000, 70_000);
        for (let n = between(r, 0, 2); n > 0; n--) log("response_item", { type: "function_call", name: "exec_command", call_id: `call_${hex(24)}`, arguments: "{}" });
        const fresh = between(r, 300, 8_000);
        const output = between(r, 100, 2_200);
        const usage = {
          input_tokens: context + fresh,
          cached_input_tokens: context,
          output_tokens: output,
          reasoning_output_tokens: Math.floor(output / 3),
          total_tokens: context + fresh + output,
        };
        for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += usage[k];
        log("token_usage_record", { response_id: `resp_${hex(32)}`, usage });
        log("event_msg", { type: "token_count", info: { total_token_usage: { ...total }, last_token_usage: usage } });
        context += fresh;
        if (context > Math.min(p.context[1], 250_000)) context = p.context[0];
      }
      ts += between(r, 20_000, 900_000);
    }
  }

  return new Map([...files].map(([file, lines]) => [file, lines.join("\n") + "\n"]));
}

export function writeHome(files: Map<string, string>, home: string): void {
  for (const [file, text] of files) {
    const target = join(home, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, home] = process.argv.slice(2);
  const profile = PROFILES[name as keyof typeof PROFILES];
  if (!profile || !home) {
    console.error(`usage: tsx scripts/synth.ts <${Object.keys(PROFILES).join("|")}> <folder>`);
    process.exit(2);
  }
  const files = synthesize(profile);
  writeHome(files, home);
  const bytes = [...files.values()].reduce((n, t) => n + t.length, 0);
  console.log(`${files.size} files, ${(bytes / 1e6).toFixed(1)} MB in ${home}`);
}
