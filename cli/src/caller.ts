import type { Caller } from "@core/handoff/find";
import { AGENT_NAMES, type Agent } from "@core/handoff/session";
import { insideAgent } from "./agents.js";

/** The session that is running this command, if an agent is. */
export function callerHere(env: NodeJS.ProcessEnv = process.env): Caller | null {
  if (env.CLAUDE_CODE_SESSION_ID) return { agent: "claude", id: env.CLAUDE_CODE_SESSION_ID };
  if (env.CODEX_THREAD_ID) return { agent: "codex", id: env.CODEX_THREAD_ID };
  const by = insideAgent(env);
  const agent = (Object.keys(AGENT_NAMES) as Agent[]).find((a) => AGENT_NAMES[a] === by);
  return agent ? { agent, since: Date.now() - 60_000 } : null;
}
