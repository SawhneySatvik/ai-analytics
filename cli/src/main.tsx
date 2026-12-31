import { SOURCE_ORDER } from "@core/models";
import { SCOPES } from "./components/FilterBar.js";
import { describeOptions, oneOf, parse, parseSince, UsageError, type Options } from "./args.js";
import { summaryJson, summaryText } from "./commands/summary.js";
import { loadSnapshot, type Filters } from "./data.js";
import { CREDIT_LINE, STAR_LINE, VERSION } from "./meta.js";

const OPTIONS: Options = {
  from: { value: "<when>", help: "all, an age like 7d, 24h or 6w, or a date like 2026-11-18" },
  source: { value: "<tool>", help: "all, claude, codex or opencode" },
  scope: { value: "<scope>", help: "all, main or subagent" },
  json: { help: "print a JSON summary and exit" },
  "no-color": { help: "no colors (NO_COLOR works too)" },
  help: { short: "h", help: "show this help" },
  version: { short: "v", help: "print the version" },
};

const HELP = `agentmon: your AI coding usage, read on your own machine

Usage
  agentmon [options]

Options
${describeOptions(OPTIONS)}

Keys
  1-9, Tab, arrows   switch screens      up/down or j k   move
  Enter              open                Esc              back
  d  days   s  source   c  scope   r  refresh   ?  help   q  quit

Reads ~/.claude, ~/.codex and OpenCode. Nothing leaves your machine.

${CREDIT_LINE}
${STAR_LINE}
`;

export async function main(argv: string[]): Promise<number> {
  try {
    return await run(argv);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    process.stderr.write(`${e.message}\nRun agentmon --help to see every option.\n`);
    return 2;
  }
}

async function run(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.has("version")) {
    process.stdout.write(`agentmon ${VERSION}\n${CREDIT_LINE}\n${STAR_LINE}\n`);
    return 0;
  }
  if (args.positionals.length) throw new UsageError(`Unknown command "${args.positionals[0]}".`);

  const source = oneOf("source", args.values.source, ["all", ...SOURCE_ORDER] as const);
  const filters: Filters = {
    from: parseSince(args.values.from),
    source: source === "all" ? undefined : source,
    scope: oneOf("scope", args.values.scope, SCOPES) ?? "all",
  };

  // Ink needs a real terminal at both ends; anything else gets plain text.
  if (args.has("json") || !process.stdout.isTTY || !process.stdin.isTTY) {
    const snap = await loadSnapshot();
    const json = args.has("json");
    process.stdout.write(json ? JSON.stringify(summaryJson(snap, filters), null, 2) + "\n" : summaryText(snap, filters));
    return 0;
  }

  const { startDashboard } = await import("./dashboard.js");
  await startDashboard({ filters, range: args.values.from ?? "all" });
  return 0;
}
