// agentmon web: the dashboard in a browser, served by this command while it runs.

import { homedir } from "node:os";

import { canOpen, openPath } from "../cards.js";
import { describeOptions, parse, UsageError, type Options } from "../args.js";
import { ledgerNotice, loadSnapshot } from "../data.js";
import { ROOT } from "../web/api.js";
import { dashboard, isBuilt, listen } from "../web/server.js";
import { keptToken, newToken } from "../web/token.js";

const PORT = 4477;
const OPTIONS: Options = {
  port: { value: "<number>", help: `where to serve it; ${PORT} or the next free one when left out` },
  "no-open": { help: "do not open a browser" },
  help: { short: "h", help: "show this help" },
};

const HELP = `agentmon web: the dashboard in your browser

Usage
  agentmon web [options]

Options
${describeOptions(OPTIONS)}

It runs until you press Ctrl-C. Only this computer can reach it, and it uploads
nothing. While it runs, other accounts on this computer can open it too and see your
totals, projects and session titles. What was said in a session takes the key in the
address it prints.

Programs on this computer can read sessions and usage, and ask past sessions or for
a handoff where you allowed it, at ${ROOT} with the key in ~/.agentmon/api-token.
${ROOT}/openapi.json describes it. To get a new key, delete that file and start
again.
`;

export async function web(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.positionals.length) throw new UsageError(`agentmon web does not take "${args.positionals[0]}".`);
  const asked = args.values.port;
  const wanted = asked === undefined ? PORT : Number(asked);
  if (!/^\d+$/.test(asked ?? "0") || wanted > 65_535) throw new UsageError(`--port cannot be "${asked}". Use a number up to 65535.`);
  if (!isBuilt()) throw new UsageError("This copy of agentmon was built without its web pages. Run npm run build in cli/ again.");

  const api = keptToken("api");
  // The page gets a key of its own, which ends with this run.
  const keys = { api: api.token, page: newToken(), code: newToken() };
  const { server, port } = await listen(wanted, asked !== undefined, dashboard(keys)).catch((e: NodeJS.ErrnoException) => {
    throw new UsageError(e.code === "EADDRINUSE" ? `Port ${wanted} is in use. Choose another with --port.` : `Could not serve on port ${wanted}: ${e.message}`);
  });
  const stopped = new Promise<void>((done) => {
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, () => done());
  });

  const url = `http://127.0.0.1:${port}`;
  // What comes after the # is never sent. Other accounts can see what a browser was started with, so that only gets the code.
  const opened = !args.has("no-open") && !!process.stdout.isTTY && canOpen() && (await openPath(`${url}/year#code=${keys.code}`));
  const key = api.file ? `the key is in ${api.file.replace(homedir(), "~")}` : `the key for this run is ${api.token}`;
  process.stdout.write(`agentmon is ${opened ? `open in your browser at ${url}` : `running at ${url}/year#key=${keys.page}`}\nOnly this computer can reach it. Programs on it can use ${url}${ROOT}; ${key}.\nPress Ctrl-C to stop.\n`);
  // The first read is under way before the page asks for it. If it fails, the page says why.
  void loadSnapshot().then(
    () => process.stderr.write(ledgerNotice()),
    () => {},
  );

  await stopped;
  server.close();
  server.closeAllConnections();
  process.stdout.write("\nStopped.\n");
  return 0;
}
