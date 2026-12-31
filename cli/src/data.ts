// Bridge to the shared data layer (src/lib, aliased as @core).

import { existsSync } from "node:fs";

import {
  applyFilters,
  modelBreakdown,
  projectBreakdown,
  sourceBreakdown,
  summarize,
  type SourceRecord,
  type Summary,
} from "@core/aggregate";
import { getSnapshot } from "@core/cache";
import { ledgerStatus } from "@core/ledger/store";
import { setParseWorker } from "@core/sources/pool";
import type { Filters, ModelRecord, ProjectRecord, Snapshot } from "@core/types";

export type { Filters };
export { look, type Cut, type View } from "@core/view";

/** Total tokens for a usage bucket (matches the web's model/project totals). */
export const tok = (u: { input: number; output: number; cacheCreate: number; cacheRead: number }) => u.input + u.output + u.cacheCreate + u.cacheRead;

// Present in the published bundle; absent when running from source.
const worker = new URL("./worker.js", import.meta.url);
if (existsSync(worker)) setParseWorker(worker);

/** Build (or rebuild, when `force`) the snapshot from the enabled sources. */
export async function loadSnapshot(force = false): Promise<Snapshot> {
  return getSnapshot(force);
}

/** Said once, by the run that starts the ledger, because it is the first thing agentmon keeps. */
export function ledgerNotice(): string {
  const s = ledgerStatus();
  return s?.state === "on" && s.created
    ? "\nagentmon now keeps its own record in ~/.agentmon, so your totals still count after your\nagents delete old logs. It holds no prompts or code. To stop: npx agentmon ledger off\n"
    : "";
}
export const ledgerIsOn = () => ledgerStatus()?.state === "on";

/** The totals behind `--json` and the plain summary. */
export function derive(snap: Snapshot, filters: Filters) {
  const messages = applyFilters(snap.messages, filters);
  return { summary: summarize(messages), models: modelBreakdown(messages), projects: projectBreakdown(messages), sources: sourceBreakdown(messages) } satisfies {
    summary: Summary;
    models: ModelRecord[];
    projects: ProjectRecord[];
    sources: SourceRecord[];
  };
}
