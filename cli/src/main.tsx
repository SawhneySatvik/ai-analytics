import { SOURCE_ORDER } from "@core/models";
import { closest, describeOptions, oneOf, parse, parseSince, SCOPES, UsageError, type Options } from "./args.js";
import { summaryJson, summaryText } from "./commands/summary.js";
import { ledgerNotice, loadSnapshot, type Filters } from "./data.js";
import { CREDIT_LINE, STAR_LINE, VERSION } from "./meta.js";
import { THEMES } from "./ui/theme.js";

const OPTIONS: Options = {
  from: { value: "<when>", help: "all, an age like 7d, 24h or 6w, or a date like 2026-11-18" },
  source: { value: "<tool>", help: "all, claude, codex, opencode or serve" },
  scope: { value: "<scope>", help: "all, main or subagent" },
  json: { help: "print a JSON summary and exit" },
  theme: { value: "<look>", help: "dark, light or none; found from the terminal when left out" },
  "no-color": { help: "no colors (NO_COLOR works too)" },
  help: { short: "h", help: "show this help" },
  version: { short: "v", help: "print the version" },
};

// Loaded only when asked for, so each starts as fast as it can.
const COMMANDS: Record<string, { help: string; load: () => Promise<(argv: string[]) => Promise<number>> }> = {
  year: { help: "your Token Year: the year as cards to post", load: async () => (await import("./commands/year.js")).year },
  month: { help: "the same for a month", load: async () => (await import("./commands/year.js")).month },
  web: { help: "the dashboard in your browser", load: async () => (await import("./commands/web.js")).web },
  doctor: { help: "what the numbers cover, and what they leave out", load: async () => (await import("./commands/doctor.js")).doctor },
  ledger: { help: "the record that outlives your logs: on, off, delete", load: async () => (await import("./commands/ledger.js")).ledger },
  serve: { help: "answers your own apps with the agents you have, as OpenAI's API", load: async () => (await import("./commands/serve.js")).serve },
  handoff: { help: "lets another coding agent carry on where one stopped", load: async () => (await import("./commands/handoff.js")).handoff },
  ask: { help: "finds what was said in this project's past sessions", load: async () => (await import("./commands/ask.js")).ask },
  repeats: { help: "instructions you type again and again, and a line to save each", load: async () => (await import("./commands/repeats.js")).repeats },
  mcp: { help: "lets your coding agent ask about your usage", load: async () => (await import("./commands/mcp.js")).mcp },
};

const HELP = `agentmon: your AI coding usage, read on your own machine

Usage
  agentmon [options]            the dashboard
${Object.entries(COMMANDS)
  .map(([name, c]) => `  ${`agentmon ${name}`.padEnd(30)}${c.help}`)
  .join("\n")}

Options
${describeOptions(OPTIONS)}

Keys
  1-5, Tab   sections: Year, Spend, Sessions, Projects, Habits
  Ctrl-K     jump to any screen, project, session or model
  /  search   o  sort   f  only this   x  clear   ?  all keys   q  quit

Reads ~/.claude, ~/.codex and OpenCode. agentmon itself sends nothing anywhere.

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
  if (Object.hasOwn(COMMANDS, argv[0] ?? "")) {
    const code = await (await COMMANDS[argv[0]].load())(argv.slice(1));
    // These say it themselves, or have nobody to say it to.
    if (argv[0] !== "mcp" && argv[0] !== "web" && argv[0] !== "serve" && !argv.includes("--json")) process.stderr.write(ledgerNotice());
    return code;
  }
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.has("version")) {
    process.stdout.write(`agentmon ${VERSION}\n${CREDIT_LINE}\n${STAR_LINE}\n`);
    return 0;
  }
  if (args.positionals.length) {
    const word = args.positionals[0];
    const near = Object.hasOwn(COMMANDS, word) ? word : closest(word, Object.keys(COMMANDS));
    throw new UsageError(`Unknown command "${word}".${near === word ? ` Put it first: agentmon ${word}.` : near ? ` Did you mean agentmon ${near}?` : ""}`);
  }

  const source = oneOf("source", args.values.source, ["all", ...SOURCE_ORDER] as const);
  const filters: Filters = {
    from: parseSince(args.values.from),
    source: source === "all" ? undefined : source,
    scope: oneOf("scope", args.values.scope, SCOPES) ?? "all",
  };

  const theme = oneOf("theme", args.values.theme ?? (process.env.AGENTMON_THEME || undefined), THEMES);

  // The dashboard needs a real terminal at both ends; anything else gets plain text.
  if (args.has("json") || !process.stdout.isTTY || !process.stdin.isTTY || process.env.TERM === "dumb") {
    const snap = await loadSnapshot();
    const json = args.has("json");
    process.stdout.write(json ? JSON.stringify(summaryJson(snap, filters), null, 2) + "\n" : summaryText(snap, filters));
    if (!json) process.stderr.write(ledgerNotice());
    return 0;
  }

  const { startDashboard } = await import("./dashboard.js");
  await startDashboard({ filters, from: args.values.from ?? "all", theme });
  return 0;
}
