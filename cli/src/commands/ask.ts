// agentmon ask: what was said in this project's past sessions, word for word.

import { ask as askSessions, openPlace } from "@core/ask";
import { answersText, placeText } from "@core/ask/text";
import { AGENT_NAMES, HandoffError, type Agent } from "@core/handoff";
import { describeOptions, oneOf, parse, parseSince, UsageError, type Options } from "../args.js";
import { callerHere } from "../caller.js";

const AGENTS = Object.keys(AGENT_NAMES) as Agent[];

const OPTIONS: Options = {
  from: { value: "<agent>", help: `only sessions of this agent: ${AGENTS.join(", ")}` },
  since: { value: "<when>", help: "only what was said since 2026, 2026-10, 2026-10-14, or in the last 30d" },
  open: { value: "<place>", help: "show a place that an answer or a brief names: 7f3a21@16:20, or as it is printed there" },
  json: { help: "print the answers as JSON" },
  help: { short: "h", help: "show this help" },
};

const HELP = `agentmon ask: finds what was said in this project's past sessions

Usage
  agentmon ask "why did we drop redis"
  agentmon ask --open 7f3a21@16:20

Options
${describeOptions(OPTIONS)}

Searches what you typed, your answers to an agent's questions, plans you agreed to, and
what the agents wrote to you, in every session of this project whose log is left. Not
commands, files or reasoning. It is an ordinary search for words, so use ones that would
have been said. Put words in "quotation marks" to find them exactly as they are.

Sessions of a git worktree outside the project's folder are found while the worktree exists.

It is off until you allow it for the project, with agentmon handoff on. The logs are read
each time and no text or question is kept. agentmon itself sends nothing. If an agent runs
this, what it prints goes to the company behind that agent's model.

Reads sessions of Claude Code, Codex and OpenCode. The reader for Grok Build follows its
published source and has not been tried on a real session.
`;

export async function ask(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  const question = args.positionals.join(" ").trim();
  const place = args.values.open;
  const json = args.has("json");
  if (place !== undefined && (question || args.has("from") || args.has("since"))) throw new UsageError("--open shows one place, so it takes no question, --from or --since.");
  if (place === undefined && !question) throw new UsageError('Ask something: agentmon ask "why did we drop redis"');
  const from = oneOf("from", args.values.from, AGENTS);
  const since = parseSince(args.values.since, Date.now(), "since");
  const caller = callerHere();
  // An agent is told that what it reads is a record. The same words would only puzzle a person.
  const reader = caller ? "agent" : "person";
  const print = (value: unknown, text: () => string) => void process.stdout.write(json ? `${JSON.stringify(value, null, 2)}\n` : text());
  try {
    if (place !== undefined) {
      const p = await openPlace(process.cwd(), place);
      print({ version: 1, ...p }, () => placeText(p, reader));
      return 0;
    }
    const r = await askSessions(process.cwd(), question, { from, since, caller });
    print({ version: 1, ...r }, () => answersText(r, reader));
    return r.answers.length ? 0 : 1;
  } catch (e) {
    if (!(e instanceof HandoffError)) throw e;
    process.stderr.write(`${e.message}\n`);
    return 1;
  }
}
