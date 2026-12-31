// A history in which every free-text field a log can hold carries a secret.
// Anything agentmon shares is built from this once in the tests, and none of
// SECRETS may appear in it.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { HistoryEntry } from "@/lib/types";
import { finalizeSnapshot } from "@/lib/snapshot";
import { readStats, recordOf, rowsOf, type Reading } from "@/lib/reported";
import { mergeFiles } from "@/lib/sources/merge";
import { claudeFile, claudeUsage, codexFile, codexUsage, event, lines, prompt, reply } from "./logs";
import { statsText } from "./stats";

export const SECRETS = [
  "acme-merger", "zebra-prompt", "zebra-title", "zebra-branch", "zebra-agent", "zebra-tool", "zebra-skill",
  "zebra-server", "zebra-plugin", "zebra-effort", "zebra-model", "zebra-host", "zebra-session", "zebra-history", "zebra-reply", "jane.doe",
];

const line = {
  cwd: "/Users/jane.doe/clients/acme-merger",
  gitBranch: "zebra-branch",
  attributionSkill: "zebra-skill",
  attributionMcpServer: "zebra-server",
  attributionPlugin: "zebra-plugin",
  effort: "zebra-effort",
  version: "2.1.0",
};
const usage = claudeUsage({ in: 50_000, out: 9_000, write: 40_000, read: 900_000 });

const project = "-Users-jane-doe-clients-acme-merger";
const MAIN = {
  path: `${project}/zebra-session.jsonl`,
  text: lines(
    { type: "ai-title", sessionId: "zebra-session", aiTitle: "zebra-title" },
    { type: "custom-title", sessionId: "zebra-session", customTitle: "zebra-title" },
    prompt("zebra-prompt <script>alert(1)</script>", line),
    reply("h1", usage, { line, tools: [["t1", "mcp__zebra-server__zebra-tool"], ["t2", "zebra-tool"]] }),
    reply("h2", usage, { line, model: "zebra-model-70b" }),
    reply("h3", usage, { line, model: "gpt-zebra-model" }),
    reply("h4", usage, { line, model: "claude-zebra-model-9" }),
    reply("h5", usage, { line, model: "ft:gpt-6-sol:jane.doe::zebra-model", tools: [["t3", "mcp__zebra-server__zebra-tool"]] }),
    { ...reply("h6", usage, { line }), message: { ...reply("h6", usage).message, content: [{ type: "text", text: "zebra-reply" }] } },
  ),
};
const HELPER = {
  path: `${project}/zebra-session/subagents/agent-zebra-agent.jsonl`,
  text: lines(reply("h7", usage, { line: { ...line, isSidechain: true } })),
};
const CODEX = {
  path: "rollout-zebra-session.jsonl",
  events: [
    event("session_meta", { id: "zebra-session-2", cwd: "/Users/jane.doe/clients/acme-merger", originator: "zebra-host", git: { branch: "zebra-branch", repository_url: "git@zebra-host:acme-merger.git" } }),
    event("turn_context", { model: "zebra-model-codex", cwd: "/Users/jane.doe/clients/acme-merger" }),
    event("event_msg", { type: "user_message", message: "zebra-prompt" }),
    event("token_usage_record", { response_id: "hr", usage: codexUsage(80_000, 10_000, 4_000) }),
  ],
};
const HISTORY = { display: "zebra-history", timestamp: Date.UTC(2026, 5, 1), project: "/Users/jane.doe/clients/acme-merger", sessionId: "zebra-session-3" };

/** Claude Code counts any model that went through it, under whatever name it has. */
const STATS = statsText({ days: { "2026-07-01": { "zebra-model-70b": 40_000_000, "ft:gpt-6-sol:jane.doe::zebra-model": 30_000_000, "claude-zebra-model-9": 20_000_000 } }, undated: { "zebra-model-old": 5_000_000 }, since: "2026-06-01", upto: "2026-11-18" });

/** `reported`: with what Claude Code itself counted, too. */
export function hostileSnapshot(reported = false) {
  const history: HistoryEntry[] = [{ source: "claude", ...HISTORY }];
  const files = [claudeFile(MAIN.path, MAIN.text), claudeFile(HELPER.path, HELPER.text, "zebra-agent"), codexFile(CODEX.path, ...CODEX.events)];
  return finalizeSnapshot([mergeFiles(files, { history, stats: reported ? recordOf(rowsOf(readStats(STATS, 1) as Reading)) : null })]);
}

/** The same history as files in a home folder, for the command itself to read. */
export function writeHostileHome(home: string): void {
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), text);
  };
  write(`.claude/projects/${MAIN.path}`, MAIN.text);
  write(`.claude/projects/${HELPER.path}`, HELPER.text);
  write(`.claude/projects/${HELPER.path.replace(/jsonl$/, "meta.json")}`, JSON.stringify({ agentType: "zebra-agent" }));
  write(".claude/history.jsonl", lines(HISTORY));
  write(".claude/stats-cache.json", STATS);
  write(`.codex/sessions/2026/06/01/${CODEX.path}`, lines(...CODEX.events));
}

/** The secrets found in some output, whatever its case or escaping. */
export function leaks(output: unknown): string[] {
  const text = (typeof output === "string" ? output : JSON.stringify(output)).toLowerCase();
  let decoded = text;
  try {
    decoded += decodeURIComponent(text);
  } catch {
    // not URL text
  }
  return SECRETS.filter((s) => decoded.includes(s) || decoded.includes(s.replace(/-/g, " ")));
}
