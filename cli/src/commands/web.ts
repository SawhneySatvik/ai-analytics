// agentmon web: the dashboard in a browser, served by this command while it runs.

import { canOpen, openPath } from "../cards.js";
import { describeOptions, parse, UsageError, type Options } from "../args.js";
import { ledgerNotice, loadSnapshot } from "../data.js";
import { dashboard, isBuilt, listen } from "../web/server.js";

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
nothing. While it runs, other accounts on this computer can open it too.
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

  const { server, port } = await listen(wanted, asked !== undefined, dashboard()).catch((e: NodeJS.ErrnoException) => {
    throw new UsageError(e.code === "EADDRINUSE" ? `Port ${wanted} is in use. Choose another with --port.` : `Could not serve on port ${wanted}: ${e.message}`);
  });
  const stopped = new Promise<void>((done) => {
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, () => done());
  });

  const url = `http://127.0.0.1:${port}`;
  const opened = !args.has("no-open") && !!process.stdout.isTTY && canOpen() && (await openPath(url));
  process.stdout.write(`agentmon is ${opened ? "open in your browser" : "running"} at ${url}\nOnly this computer can reach it. Press Ctrl-C to stop.\n`);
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
