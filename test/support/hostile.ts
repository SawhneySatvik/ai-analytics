// A history in which every free-text field a log can hold carries a secret.
// Anything agentmon shares is built from this once in the tests, and none of
// SECRETS may appear in it.

import type { HistoryEntry } from "@/lib/types";
import { finalizeSnapshot } from "@/lib/snapshot";
import { mergeFiles } from "@/lib/sources/merge";
import { claudeFile, claudeUsage, codexFile, codexUsage, event, lines, prompt, reply } from "./logs";

export const SECRETS = [
  "acme-merger", "zebra-prompt", "zebra-title", "zebra-branch", "zebra-agent", "zebra-tool", "zebra-skill",
  "zebra-server", "zebra-plugin", "zebra-model", "zebra-host", "zebra-session", "zebra-history", "zebra-reply", "jane.doe",
];

const line = {
  cwd: "/Users/jane.doe/clients/acme-merger",
  gitBranch: "zebra-branch",
  attributionSkill: "zebra-skill",
  attributionMcpServer: "zebra-server",
  attributionPlugin: "zebra-plugin",
  version: "2.1.0",
};
const usage = claudeUsage({ in: 50_000, out: 9_000, write: 40_000, read: 900_000 });

export function hostileSnapshot() {
  const main = claudeFile(
    "-Users-jane-doe-clients-acme-merger/zebra-session.jsonl",
    lines(
      { type: "ai-title", sessionId: "zebra-session", aiTitle: "zebra-title" },
      { type: "custom-title", sessionId: "zebra-session", customTitle: "zebra-title" },
      prompt("zebra-prompt <script>alert(1)</script>", line),
      reply("h1", usage, { line, tools: [["t1", "mcp__zebra-server__zebra-tool"], ["t2", "zebra-tool"]] }),
      reply("h2", usage, { line, model: "zebra-model-70b" }),
      reply("h3", usage, { line, model: "gpt-zebra-model" }),
      reply("h4", usage, { line, model: "claude-zebra-model-9" }),
      reply("h5", usage, { line, model: "ft:gpt-6-sol:jane.doe::zebra-model" }),
      { ...reply("h6", usage, { line }), message: { ...reply("h6", usage).message, content: [{ type: "text", text: "zebra-reply" }] } },
    ),
  );
  const helper = claudeFile(
    "-Users-jane-doe-clients-acme-merger/zebra-session/subagents/agent-zebra-agent.jsonl",
    lines(reply("h7", usage, { line: { ...line, isSidechain: true } })),
    "zebra-agent",
  );
  const codex = codexFile(
    "rollout-zebra-session.jsonl",
    event("session_meta", { id: "zebra-session-2", cwd: "/Users/jane.doe/clients/acme-merger", originator: "zebra-host", git: { branch: "zebra-branch", repository_url: "git@zebra-host:acme-merger.git" } }),
    event("turn_context", { model: "zebra-model-codex", cwd: "/Users/jane.doe/clients/acme-merger" }),
    event("event_msg", { type: "user_message", message: "zebra-prompt" }),
    event("token_usage_record", { response_id: "hr", usage: codexUsage(80_000, 10_000, 4_000) }),
  );
  const history: HistoryEntry[] = [
    { source: "claude", display: "zebra-history", timestamp: Date.UTC(2026, 5, 1), project: "/Users/jane.doe/clients/acme-merger", sessionId: "zebra-session-3" },
  ];
  return finalizeSnapshot([mergeFiles([main, helper, codex], { history })]);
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
