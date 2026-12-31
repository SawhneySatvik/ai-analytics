// agentmon doctor: what was read, what is missing and why.

import { checkup } from "@core/doctor";
import type { Check } from "@core/gaps";
import { fmtCompact, fmtNum } from "@core/format";
import { describeOptions, parse, UsageError, type Options } from "../args.js";
import { loadSnapshot } from "../data.js";
import { VERSION } from "../meta.js";
import { wrapText } from "../terminalCard.js";

const OPTIONS: Options = {
  json: { help: "print the checks as JSON" },
  help: { short: "h", help: "show this help" },
};

const HELP = `agentmon doctor: what the numbers cover, and what they leave out

Usage
  agentmon doctor [options]

Options
${describeOptions(OPTIONS)}

Exits with 1 when something can be fixed, such as a log that could not be read.
`;

const MARK: Record<Check["state"], string> = { ok: "ok", note: "--", problem: "!!" };
const COLOR: Record<Check["state"], string> = { ok: "32", note: "2", problem: "33" };

export async function doctor(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.positionals.length) throw new UsageError(`agentmon doctor does not take "${args.positionals[0]}".`);
  await loadSnapshot();
  const c = await checkup();
  const checks = c.groups.flatMap((g) => g.checks);
  const code = checks.some((k) => k.state === "problem") ? 1 : 0;
  if (args.has("json")) {
    process.stdout.write(`${JSON.stringify({ version: 1, agentmon: VERSION, ...c }, null, 2)}\n`);
    return code;
  }

  const depth = process.stdout.isTTY ? process.stdout.getColorDepth() : 1;
  const paint = (style: string, s: string) => (depth > 1 && s ? `\u001b[${style}m${s}\u001b[0m` : s);
  const columns = Math.min(process.stdout.columns ?? 100, 100);
  const label = Math.max(...checks.map((k) => k.label.length)) + 2;
  const indent = 6 + label;
  const out = [paint("1", c.span ? `${fmtCompact(c.tokens)} tokens in ${fmtNum(c.replies)} replies, ${c.span}` : "No history was found on this machine."), ""];
  for (const g of c.groups) {
    out.push(paint("1", g.title));
    for (const k of g.checks) {
      const lines = wrapText(k.text, columns - indent);
      out.push(`  ${paint(COLOR[k.state], MARK[k.state])}  ${k.label.padEnd(label)}${lines[0]}`);
      out.push(...lines.slice(1).map((l) => " ".repeat(indent) + l));
      if (k.detail) out.push(...wrapText(k.detail, columns - indent).map((l) => " ".repeat(indent) + paint("2", l)));
    }
    out.push("");
  }
  process.stdout.write(`${out.join("\n")}`);
  return code;
}
