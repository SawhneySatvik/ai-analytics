// agentmon repeats: what a person keeps typing, with a line to save it for good.

import { HandoffError } from "@core/handoff";
import { allowedProjects } from "@core/handoff/consent";
import { repeats as repeatsIn } from "@core/repeats";
import { HOW } from "@core/repeats/advice";
import { repeatsText } from "@core/repeats/text";
import { describeOptions, parse, parseSince, UsageError, type Options } from "../args.js";

const OPTIONS: Options = {
  all: { help: "every project where searching is allowed, taken together" },
  since: { value: "<when>", help: "only what was typed since 2026, 2026-10, 2026-10-14, or in the last 30d" },
  json: { help: "print the list as JSON" },
  help: { short: "h", help: "show this help" },
};

const wrapped = (text: string, width = 88) => text.replace(new RegExp(`(.{1,${width}})(?: |$)`, "g"), "$1\n").trimEnd();

const HELP = `agentmon repeats: the instructions you type again and again

Usage
  agentmon repeats
  agentmon repeats --all --since 2026

Options
${describeOptions(OPTIONS)}

Lists what you typed in at least three different sessions: how often, when, to which
agents, and your own words. Under each is a line to copy into CLAUDE.md or AGENTS.md, so
that you need not type it again. agentmon never writes to those files. If one of them has
the line already, it quotes it.

${wrapped(HOW)}

It reads what agentmon ask reads, so it has the same permission, and is off until you
allow it for the project with agentmon handoff on. Nothing is kept or sent.
`;

export async function repeats(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.positionals.length) throw new UsageError(`agentmon repeats lists them all and takes no words. To look for some: agentmon ask ${JSON.stringify(args.positionals.join(" "))}`);
  const since = parseSince(args.values.since, Date.now(), "since");
  const all = args.has("all") ? allowedProjects("ask") : [];
  try {
    // With none allowed, this project is the one that it is refused for.
    const r = await repeatsIn(all.length ? all : [process.cwd()], { since });
    process.stdout.write(args.has("json") ? `${JSON.stringify({ version: 1, ...r }, null, 2)}\n` : repeatsText(r));
    return r.repeats.length ? 0 : 1;
  } catch (e) {
    if (!(e instanceof HandoffError)) throw e;
    process.stderr.write(`${e.message}\n`);
    return 1;
  }
}
