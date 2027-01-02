// agentmon handoff: what another coding agent needs to know to carry on.

import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";

import { fmtDateTime } from "@core/format";
import { TOKENS } from "@core/handoff/brief";
import { allow, allowedProjects, allowedSince, CONSENT_FILE, withdraw } from "@core/handoff/consent";
import { AGENT_NAMES, handoff as makeHandoff, HandoffError, labelOf, sessionsOf, type Agent, type Caller, type Found } from "@core/handoff";
import { projectOf } from "@core/handoff/project";
import { plural } from "@core/tokenYear/words";
import { findProgram, insideAgent, TARGETS, type Target } from "../agents.js";
import { closest, describeOptions, oneOf, parse, UsageError, type Options } from "../args.js";
import { callerHere } from "../caller.js";

const AGENTS = Object.keys(AGENT_NAMES) as Agent[];
const TO = Object.keys(TARGETS) as Target[];

const OPTIONS: Options = {
  from: { value: "<agent>", help: `take the last session of this agent: ${AGENTS.join(", ")}` },
  session: { value: "<id>", help: "take this session; the start of its id is enough" },
  to: { value: "<agent>", help: `start this agent with the brief, after asking you: ${TO.join(", ")}` },
  out: { value: "<file>", help: "write the brief to a file instead" },
  tokens: { value: "<number>", help: `about how long it may be; ${TOKENS.usual.toLocaleString("en-US")} when left out` },
  help: { short: "h", help: "show this help" },
};
const ACTIONS = ["list", "on", "off"] as const;

const HELP = `agentmon handoff: lets another coding agent carry on where one stopped

Usage
  agentmon handoff               print a brief of the session you last typed in here
  agentmon handoff --to codex    start Codex with it, after asking you
  agentmon handoff list          the sessions of this project
  agentmon handoff on            allow handoffs for this project, and searching its past sessions
  agentmon handoff off           stop allowing both

Options
${describeOptions(OPTIONS)}

The brief is made from the session's log on this computer: what you asked for, what was
decided, files changed, commands and tests with how they ended, what failed, what is
unfinished, and git as it is now. No model writes it. What the log does not hold, it says.

Handoffs are off until you allow them, for each project. A brief holds text from your
session, and the agent that gets it sends it to the company behind its model. Keys,
tokens and passwords that agentmon recognizes are taken out. It cannot recognize them
all, so read the brief first. agentmon itself sends nothing and keeps no copy.

Reads sessions of Claude Code, Codex and OpenCode. The reader for Grok Build follows
its published source and has not been tried on a real session.
`;

const say = (...lines: string[]) => process.stderr.write(`${lines.join("\n")}\n`);
const short = (p: string) => (p === homedir() || p.startsWith(homedir() + path.sep) ? `~${p.slice(homedir().length)}` : p);

/** A question to the person, kept off stdout so that the brief can be piped. Null without an answer. */
async function question(text: string): Promise<string | null> {
  const line = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await line.question(text)).trim();
  } catch {
    return null; // Ctrl-C or a closed terminal
  } finally {
    line.close();
  }
}

/** Why nobody can be asked here, or null if somebody can. */
function nobodyToAsk(): string | null {
  const agent = insideAgent();
  if (agent) return `This runs inside ${agent}. Open a terminal of your own for it.`;
  return process.stdin.isTTY && process.stderr.isTTY ? null : "It asks you a question, so it needs a terminal.";
}

const SEARCHING = [
  "- Searching: agentmon may look through everything that you and the agents said to each other",
  "  in all sessions of this project, as far back as the logs go, and pass on what fits a question.",
];
const passedOn = (what: string) => [
  `- The agent that gets ${what} sends it to the company behind its model. Text from a Claude Code`,
  "  session can so reach OpenAI or Google, and text from a Codex session Anthropic.",
];
const REST = ["- Keys, tokens and passwords that agentmon recognizes are taken out. It cannot catch them all.", ""];

/** Asks the person to allow what is still off for the project. There is no other way to allow it. */
async function askToAllow(dir: string): Promise<boolean> {
  const project = projectOf(dir);
  const name = path.basename(project) || project;
  const had = !!allowedSince(dir);
  const no = nobodyToAsk();
  if (no) {
    say(`${had ? `Searching past sessions is off for ${short(project)}, and only you can turn it on` : `Handoffs are off for ${short(project)}, and only you can turn them on`}. ${no}`, "", `  cd ${JSON.stringify(project)}`, "  npx agentmon handoff on");
    return false;
  }
  if (project === projectOf(homedir()) || path.dirname(project) === project) {
    say(`${short(project)} is not a project. Go to the folder of one first.`);
    return false;
  }
  if (had) {
    say(`Handoffs are on for ${name}. Searching its past sessions is off. If you turn that on too:`, "", ...SEARCHING, ...passedOn("an answer"), "- Any agent that has agentmon's MCP server can then search this project without asking you again.", ...REST);
  } else {
    say(
      `Handoffs and searching past sessions are off for ${name}. If you turn them on:`,
      "",
      "- Handoffs: agentmon may make a brief of a session of this project, for another agent to carry",
      "  on from. It holds your messages, the agent's last answer, commands, the ends of failed",
      "  output, and file names.",
      ...SEARCHING,
      ...passedOn("either"),
      "- Any agent that has agentmon's MCP server can then do both in this project without asking",
      "  you again.",
      ...REST,
    );
  }
  say(`This is for ${short(project)} and its git worktrees, until you run: npx agentmon handoff off`, "");
  const answer = await question(had ? `To turn it on, type the project's name, ${name}: ` : `For both, type the project's name, ${name}. For handoffs alone, type ${name} handoffs: `);
  if (answer !== name && (had || answer !== `${name} handoffs`)) {
    say("Still off.");
    return false;
  }
  const both = answer === name;
  allow(dir, both ? "ask" : "handoff");
  say(`${had ? "Searching is on" : both ? "Handoffs and searching are on" : "Handoffs are on, and searching is off,"} for ${name}. The permission is in ${short(CONSENT_FILE)}.`, "");
  return true;
}

const describe = (f: Found) => `${AGENT_NAMES[f.agent]}, last typed in ${fmtDateTime(f.typed)}: ${labelOf(f, 70)}`;

function readTokens(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value.replace(/[,_]/g, ""));
  if (Number.isInteger(n) && n >= TOKENS.least && n <= TOKENS.most) return n;
  throw new UsageError(`--tokens cannot be "${value}". Use a number from ${TOKENS.least} to ${TOKENS.most}.`);
}

function save(file: string, text: string): string {
  const full = path.resolve(file);
  const old = existsSync(full) ? readFileSync(full, "utf8").slice(0, 200) : null;
  if (old != null && !old.startsWith("Handoff from ")) throw new UsageError(`${file} is there already and is not a brief. Choose another name.`);
  writeFileSync(full, text, { mode: 0o600 });
  return full;
}

export async function handoff(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  const [word, extra] = args.positionals;
  const action = ACTIONS.find((a) => a === word);
  if (extra || (word && !action)) {
    const near = word && !action ? (TO.includes(word as Target) ? `--to ${word}` : closest(word, ACTIONS)) : null;
    throw new UsageError(`agentmon handoff does not take "${action ? extra : word}".${near ? ` Did you mean agentmon handoff ${near}?` : ""}`);
  }
  const dir = process.cwd();
  const from = oneOf("from", args.values.from, AGENTS);
  const to = oneOf("to", args.values.to, TO);
  const tokens = readTokens(args.values.tokens);
  const given = Object.keys(OPTIONS).filter((o) => o !== "help" && args.has(o));
  if (action === "on" || action === "off") {
    if (given.length) throw new UsageError(`agentmon handoff ${action} takes no options.`);
    return action === "on" ? on(dir) : off(dir);
  }
  if (action === "list" && given.some((o) => o !== "from")) throw new UsageError("agentmon handoff list only takes --from.");
  if (to && args.has("out")) throw new UsageError("Use --to or --out, not both.");

  if (!allowedSince(dir) && !(await askToAllow(dir))) return 1;
  const who = callerHere();
  try {
    if (action === "list") return await list(dir, from, who);
    const program = to ? findProgram(to) : null;
    if (to && !program) {
      say(`${TARGETS[to].name} is not installed here: there is no "${TARGETS[to].program}" to run. To get the brief anyway, leave out --to.`);
      return 1;
    }
    const made = await makeHandoff(dir, { from, id: args.values.session, to: to as Agent | undefined, caller: who, tokens });
    if (to && made.from.agent === to) throw new HandoffError("itself", `That is a ${AGENT_NAMES[made.from.agent]} session already.`);
    const { brief } = made;
    if (args.values.out) {
      const file = save(args.values.out, brief.text);
      say(`From ${describe(made.from)}`, `Wrote ${short(file)}, about ${brief.tokens.toLocaleString("en-US")} tokens${brief.removed ? `, ${plural(brief.removed, "secret")} taken out` : ""}. Read it before you pass it on.`);
      return 0;
    }
    process.stdout.write(brief.text);
    const more = made.others.length ? ["Other sessions: npx agentmon handoff list"] : [];
    if (process.stdout.isTTY || to) say("", `From ${describe(made.from)}`, `About ${brief.tokens.toLocaleString("en-US")} tokens${brief.removed ? `, ${plural(brief.removed, "secret")} taken out` : ""}.`, ...more);
    return to ? await start(to, program!, brief.text, existsSync(made.from.cwd) ? made.from.cwd : dir) : 0;
  } catch (e) {
    if (!(e instanceof HandoffError)) throw e;
    say(e.message);
    return 1;
  }
}

async function start(to: Target, program: string, text: string, cwd: string): Promise<number> {
  const { name, company, start: argsFor } = TARGETS[to];
  const no = nobodyToAsk();
  if (no) {
    say("", `${name} was not started. ${no}`);
    return 1;
  }
  // A .cmd file is run by a shell, which would read the brief as commands.
  if (/\.(?:cmd|bat)$/i.test(program)) {
    say("", `${name} cannot be started with a brief safely on this computer. Use --out, and tell ${name} to read the file.`);
    return 1;
  }
  say("", `${name} gets the text above as its first message, and sends it to ${company}.`);
  const answer = await question(`Start ${name} in ${short(cwd)}? [y/N] `);
  if (!/^y(es)?$/i.test(answer ?? "")) {
    say("Not started.");
    return 1;
  }
  return new Promise((done) => {
    const child = spawn(program, argsFor(text), { cwd, stdio: "inherit" });
    const ignore = () => {}; // Ctrl-C is for the agent
    process.on("SIGINT", ignore);
    child.once("error", (e) => {
      say(`${name} did not start: ${e.message}`);
      done(1);
    });
    child.once("exit", (code) => {
      process.off("SIGINT", ignore);
      done(code ?? 1);
    });
  });
}

async function on(dir: string): Promise<number> {
  if (allowedSince(dir, "ask")) {
    say(`Handoffs and searching are on for ${short(projectOf(dir))} already.`);
    return 0;
  }
  return (await askToAllow(dir)) ? 0 : 1;
}

function off(dir: string): number {
  const was = withdraw(dir);
  const rest = allowedProjects();
  say(`Handoffs and searching ${was ? "are now" : "were already"} off for ${short(projectOf(dir))}.${rest.length ? ` Handoffs are still on for ${rest.map(short).join(", ")}.` : " They are on for no project."}`);
  return 0;
}

async function list(dir: string, from: Agent | undefined, who: Caller | null): Promise<number> {
  const all = await sessionsOf(dir, { from, caller: who });
  if (!all.length) {
    say(`There is no ${from ? `${AGENT_NAMES[from]} ` : ""}session in ${path.basename(projectOf(dir))} that you typed in.`);
    return 1;
  }
  const rows = all.map((f) => [fmtDateTime(f.typed), AGENT_NAMES[f.agent], f.id, labelOf(f, 60)]);
  const width = (i: number) => Math.max(...rows.map((r) => r[i].length));
  process.stdout.write(`${rows.map((r) => `${r[0].padEnd(width(0))}  ${r[1].padEnd(width(1))}  ${r[2].padEnd(width(2))}  ${r[3]}`).join("\n")}\n`);
  say("", "To hand one over: npx agentmon handoff --session <id>");
  return 0;
}
