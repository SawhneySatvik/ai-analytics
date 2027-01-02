// The key to a local address. The address checks keep other computers and other websites
// out; this keeps out other accounts on this computer and programs that were not given it.
// It is agentmon's own and opens nothing else.

import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { AGENTMON_HOME } from "@core/paths";

export const newToken = () => `agentmon_${randomBytes(32).toString("base64url")}`;

/** The key called `name`, kept in a file that only this account can read, so that a script still has it tomorrow. */
export function keptToken(name: "api" | "serve"): { token: string; file: string | null } {
  const file = path.join(AGENTMON_HOME, `${name}-token`);
  try {
    const token = readFileSync(file, "utf8").trim();
    if (/^agentmon_[\w-]{43}$/.test(token)) {
      chmodSync(file, 0o600);
      return { token, file };
    }
  } catch {
    /* there is none yet */
  }
  const token = newToken();
  try {
    mkdirSync(AGENTMON_HOME, { recursive: true, mode: 0o700 });
    writeFileSync(file, `${token}\n`, { mode: 0o600 });
    chmodSync(file, 0o600);
    return { token, file };
  } catch {
    return { token, file: null }; // good for this run
  }
}

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Whether `Authorization: Bearer …` has one of these keys. Takes as long for a near miss as for any other. */
export function hasToken(authorization: string | undefined, tokens: readonly string[]): boolean {
  const given = digest(authorization?.match(/^Bearer +(\S+) *$/i)?.[1] ?? "");
  return tokens.map((t) => timingSafeEqual(digest(t), given)).includes(true);
}
