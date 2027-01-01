// Asks agentmon on this computer for what takes a key: briefs, and what was said.

import { pageKey } from "./key";

export interface Refused {
  refused: string;
  message: string;
  project?: string;
}

/** Null when it was called off. */
export async function askLocal<T extends object>(path: string, signal?: AbortSignal): Promise<T | Refused | null> {
  const res = await fetch(`/api/v1${path}`, { headers: { authorization: `Bearer ${await pageKey()}` }, cache: "no-store", signal }).catch(() => null);
  if (signal?.aborted) return null;
  if (!res) return { refused: "stopped", message: "agentmon is no longer running. Start it again with npx agentmon@latest web." };
  const body = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string; project?: string } }) | null;
  if (signal?.aborted) return null;
  if (res.ok && body) return body;
  const e = body?.error;
  return { refused: e?.code ?? "failed", message: e?.message ?? `agentmon answered with error ${res.status}.`, project: e?.project };
}

// A question on its way from one page to the next. Not in the address, which a browser remembers.
let question = "";
export const passQuestion = (q: string) => void (question = q);
export function takeQuestion(): string {
  const q = question;
  question = "";
  return q;
}
