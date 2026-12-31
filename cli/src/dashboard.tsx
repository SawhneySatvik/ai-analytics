// Starts the full-screen dashboard and puts the terminal back as it was,
// however it ends.

import { TerminalInput, MOUSE_OFF } from "./terminal.js";
import type { Filters } from "./data.js";
import { modeFor, modeFromEnv, themeOf, type Mode } from "./ui/theme.js";

export interface DashboardOptions {
  filters: Filters;
  from: string;
  /** Asked for by name; otherwise worked out from the terminal. */
  theme?: Mode;
}

async function pickMode(asked: Mode | undefined, input: TerminalInput): Promise<Mode> {
  if (process.env.NO_COLOR || process.stdout.getColorDepth() < 4) return "none";
  if (asked) return asked;
  const behind = await input.background();
  return behind ? modeFor(behind) : (modeFromEnv(process.env) ?? "dark");
}

export async function startDashboard({ filters, from, theme }: DashboardOptions): Promise<void> {
  const input = new TerminalInput(process.stdin, (s) => process.stdout.write(s));
  const depth = process.stdout.getColorDepth();
  const mode = await pickMode(theme, input);
  // Bold and inverse are not colors, and without color they carry the meaning. This
  // is read when Ink loads, so Ink is only loaded once it is settled.
  if (mode === "none") process.env.FORCE_COLOR = "1";
  const [{ render }, { App }] = await Promise.all([import("ink"), import("./ui/App.js")]);

  const after = new Set<string>();
  const app = render(<App printLater={(text) => after.add(text)} filters={filters} from={from} theme={themeOf(mode)} depth={depth} input={input} motion={mode !== "none" && !process.env.SSH_CONNECTION} />, {
    stdin: input as unknown as NodeJS.ReadStream,
    alternateScreen: true,
    // Whoever is looking at a terminal gets the dashboard, also when it says CI.
    interactive: true,
    incrementalRendering: true,
  });
  input.mouse(true);
  const restore = () => process.stdout.write(MOUSE_OFF);
  process.once("exit", restore);
  const stop = (signal: NodeJS.Signals) => {
    app.unmount();
    process.exit(signal === "SIGINT" ? 130 : signal === "SIGHUP" ? 129 : 143);
  };
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const s of signals) process.once(s, stop);
  try {
    await app.waitUntilExit();
  } finally {
    for (const s of signals) process.off(s, stop);
    process.off("exit", restore);
    restore();
    input.close();
    for (const text of after) process.stdout.write(`${text}\n`);
  }
}
