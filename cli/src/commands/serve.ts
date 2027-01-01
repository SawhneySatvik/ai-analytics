// agentmon serve: the agents on this computer behind two addresses of OpenAI's API, for
// apps their owner is building. Off until started, and only as long as it runs.
//
// Claude Code has a switch of its own. Anthropic does not let third-party developers route
// requests through a person's Claude plan, and does not say whether a local tool that runs
// that person's own `claude` for them counts. That is theirs to decide, not ours.

import { homedir } from "node:os";

import { ledgerSetting } from "@core/ledger/store";
import { plural } from "@core/tokenYear/words";
import { describeOptions, parse, UsageError, type Options } from "../args.js";
import { claude } from "../serve/claude.js";
import { codex } from "../serve/codex.js";
import { counts } from "../serve/counts.js";
import { opencode } from "../serve/opencode.js";
import { stopAll } from "../serve/program.js";
import type { Found } from "../serve/route.js";
import { Agents, LIMITS, serving } from "../serve/server.js";
import { listen } from "../web/server.js";
import { keptToken } from "../web/token.js";

const PORT = 4479;
const OPTIONS: Options = {
  claude: { help: "let Claude Code answer too; read the note below first" },
  port: { value: "<number>", help: `where to serve it; ${PORT} when left out` },
  "at-once": { value: "<number>", help: `requests answered at the same time; ${LIMITS.atOnce} when left out` },
  timeout: { value: "<seconds>", help: `the longest an answer may take; ${LIMITS.seconds} when left out` },
  help: { short: "h", help: "show this help" },
};

const HELP = `agentmon serve: your own apps, answered by the agents you have

Usage
  agentmon serve [options]

Options
${describeOptions(OPTIONS)}

Point an app you are building at http://127.0.0.1:${PORT}/v1, with the key from
~/.agentmon/serve-token, and use it as you would OpenAI's API. It has /v1/models and
/v1/chat/completions, streaming included. It runs until you press Ctrl-C, and only
programs on this computer that have the key can use it.

Each request starts the agent's own program, in an empty folder, with no tools, no
files, no MCP servers and none of your instructions. The program signs in by itself:
agentmon never reads a login. The prompt goes to the company behind the model, and
counts against your plan, or against your API bill if the program is set up that way.
agentmon notes what each answer used, and no prompt or answer.

What an agent has no setting for, such as temperature or tools, is refused by name.

Claude Code is off. Anthropic does not let other developers route requests through a
person's Claude plan, and does not say whether a local tool that runs your own claude
for you counts. --claude turns it on. With an API key instead of a plan, this is not
in question: https://code.claude.com/docs/en/legal-and-compliance

This is for your own use. An app that you give to others needs API keys of its own:
the same code works once its base URL and key are changed.
`;

function whole(name: string, value: string | undefined, or: number, least: number, most: number): number {
  if (value === undefined) return or;
  const n = Number(value);
  if (/^\d+$/.test(value) && n >= least && n <= most) return n;
  throw new UsageError(`--${name} cannot be "${value}". Use a number from ${least} to ${most}.`);
}

const tell = (name: string, found: Found) => `  ${name.padEnd(13)}${found.state === "ready" ? `${plural(found.models.length, "model")}, on ${found.paid}` : found.state === "left-out" ? `left out: ${found.why}` : found.why}\n`;

export async function serve(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.positionals.length) throw new UsageError(`agentmon serve does not take "${args.positionals[0]}".`);
  if (process.platform === "win32") throw new UsageError("agentmon serve does not run on Windows yet: it cannot make sure there that nothing is left running.");
  const wanted = whole("port", args.values.port, PORT, 0, 65_535);
  const limits = { ...LIMITS, atOnce: whole("at-once", args.values["at-once"], LIMITS.atOnce, 1, 16), seconds: whole("timeout", args.values.timeout, LIMITS.seconds, 1, 3600) };

  const withClaude = args.has("claude");
  const agents = new Agents([codex, opencode(withClaude), ...(withClaude ? [claude] : [])]);
  const { token, file } = keptToken("serve");
  const stop = new AbortController();
  const keeps = ledgerSetting().on;
  const handler = serving({ token, agents, limits, count: keeps ? counts(new Date(), process.pid) : () => {}, stopped: stop.signal });
  // The port is in the settings of somebody's app, so another one would not do.
  const { server, port } = await listen(wanted, true, handler).catch((e: NodeJS.ErrnoException) => {
    throw new UsageError(e.code === "EADDRINUSE" ? `Port ${wanted} is in use. Choose another with --port.` : `Could not serve on port ${wanted}: ${e.message}`);
  });
  const stopped = new Promise<void>((done) => {
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, () => done());
  });

  const say = (text: string) => process.stdout.write(text);
  const url = `http://127.0.0.1:${port}/v1`;
  say(`agentmon answers at ${url}\n${file ? `The key is in ${file.replace(homedir(), "~")}.` : `The key for this run is ${token}`} Only programs on this computer that have it can ask.\n\nLooking at your agents…\n`);

  const ready = async () => {
    await Promise.all(agents.routes.map(async (r) => say(tell(r.name, await agents.look(r)))));
    if (!withClaude) say(`  ${claude.name.padEnd(13)}off. Whether Anthropic allows this with a Claude plan is unclear: agentmon serve --help\n`);
    const [first] = await agents.models();
    if (!first) return say("\nNone of them can answer. Sign in to one, and it is found with the next request.\n");
    const key = file ? `$(cat ${file.replace(homedir(), "~")})` : token;
    say(
      `\nEvery answer counts against your own plan or API bill, as if you had asked the agent yourself.${keeps ? "" : " With the ledger off, agentmon does not note what it used."}\n\nTry it:\n\n  curl ${url}/chat/completions -H "Authorization: Bearer ${key}" \\\n    -d '{"model": "${first}", "messages": [{"role": "user", "content": "Say hello."}]}'\n\nWith OpenAI's library:\n\n  new OpenAI({ baseURL: "${url}", apiKey: process.env.OPENAI_API_KEY })\n\nPress Ctrl-C to stop.\n`,
    );
  };
  void ready();

  await stopped;
  const closed = new Promise<void>((done) => server.close(() => done()));
  stop.abort(new Error("stopping"));
  await stopAll();
  // Whoever still waits for an answer hears that there will be none.
  await Promise.race([closed, new Promise((r) => setTimeout(r, 500))]);
  server.closeAllConnections();
  say("\nStopped.\n");
  return 0;
}
