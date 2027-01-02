// Whether another session of the project decided something after this one did. Only that
// it did, when and where: what was decided stays in its own session.

import { askedBy, type Caller, type SessionFile } from "./find";
import type { Agent, SessionLog } from "./session";

export interface Later {
  agent: Agent;
  id: string;
  what: "answer" | "plan";
  at: number;
}

/** A brief is waited for, so this may not take long. What there was no time for is said. */
const STOP_AFTER = 2000;
const AT_ONCE = 8;

/** The last plan or answer in a session. */
export function lastDecision(log: SessionLog): { what: "answer" | "plan"; at: number } | null {
  const all = [...log.answers.map((a) => ({ what: "answer" as const, at: a.at })), ...log.plans.map((p) => ({ what: "plan" as const, at: p.at }))].filter((d) => d.at > 0);
  return all.reduce<{ what: "answer" | "plan"; at: number } | null>((best, d) => (!best || d.at >= best.at ? d : best), null);
}

export async function laterDecisions(dir: string, log: SessionLog, logs: SessionFile[], caller?: Caller | null, stopAfter = STOP_AFTER): Promise<{ later: Later[]; unreached: number; broken: number }> {
  const since = lastDecision(log)?.at ?? log.end;
  if (!Number.isFinite(since)) return { later: [], unreached: 0, broken: 0 };
  const isAsking = await askedBy(dir, caller);
  const todo = logs.filter((l) => l.active > since && !(l.agent === log.agent && l.id === log.id) && !isAsking(l));
  const stop = stopAfter > 0 ? AbortSignal.timeout(stopAfter) : AbortSignal.abort();
  const later: Later[] = [];
  let [unreached, broken] = [0, 0];
  for (let i = 0; i < todo.length; i += AT_ONCE) {
    const read = await Promise.all(
      todo.slice(i, i + AT_ONCE).map(async (l) => {
        if (!stop.aborted) {
          const log = await l.read("talk", stop).catch(() => null);
          if (log) return log;
        }
        if (stop.aborted) unreached++;
        else broken++;
        return null;
      }),
    );
    for (const s of read) {
      const d = s && !s.helper && s.asks.length ? lastDecision(s) : null;
      if (d && d.at > since) later.push({ agent: s!.agent, id: s!.id, ...d });
    }
  }
  later.sort((a, b) => b.at - a.at);
  // A session that was resumed holds the lines of the one before, times and all.
  const once = later.filter((d, i) => !later.slice(0, i).some((e) => e.agent === d.agent && e.at === d.at && e.what === d.what));
  return { later: once, unreached, broken };
}
