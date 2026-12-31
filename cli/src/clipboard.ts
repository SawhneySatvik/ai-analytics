// Two small things a terminal command may do for the person in front of it.

import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";

/** True when the text is now on the clipboard. False where there is no clipboard command. */
export async function copyText(text: string): Promise<boolean> {
  const commands: [string, ...string[]][] =
    process.platform === "darwin" ? [["pbcopy"]] : process.platform === "win32" ? [["clip"]] : process.env.WAYLAND_DISPLAY ? [["wl-copy"]] : process.env.DISPLAY ? [["xclip", "-selection", "clipboard"], ["xsel", "-ib"]] : [];
  for (const [command, ...args] of commands) {
    const done = await new Promise<boolean>((resolve) => {
      const child = spawn(command, args, { stdio: ["pipe", "ignore", "ignore"] });
      child.once("error", () => resolve(false));
      child.once("exit", (code) => resolve(code === 0));
      child.stdin.once("error", () => resolve(false));
      child.stdin.end(text);
    });
    if (done) return true;
  }
  return false;
}

/** No is the answer to anything but yes. */
export async function ask(question: string): Promise<boolean> {
  const line = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await line.question(`${question} [y/N] `)).trim());
  } catch {
    return false; // Ctrl-C or a closed terminal
  } finally {
    line.close();
  }
}
