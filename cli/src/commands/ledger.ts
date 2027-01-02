// agentmon ledger: agentmon's own record of what your logs held.

import { existsSync } from "node:fs";
import { homedir } from "node:os";

import { fmtBytes, fmtNum } from "@core/format";
import { deleteLedger, ledgerBytes, ledgerContents, LEDGER_FILE, ledgerSetting, ledgerStatus, setLedger } from "@core/ledger/store";
import { SERVE_DIR } from "@core/paths";
import { dateKey } from "@core/aggregate";
import { fmtDate, plural } from "@core/tokenYear/words";
import { closest, describeOptions, parse, UsageError, type Options } from "../args.js";
import { ask } from "../clipboard.js";
import { loadSnapshot } from "../data.js";
import { dailyLines } from "../daily.js";

const OPTIONS: Options = {
  yes: { help: "with delete, do not ask" },
  help: { short: "h", help: "show this help" },
};
const ACTIONS = ["read", "daily", "on", "off", "delete"] as const;

const HELP = `agentmon ledger: a record of your logs that outlives them

Usage
  agentmon ledger            read anything new and say what is on record
  agentmon ledger read       only read anything new, and say nothing unless it fails
  agentmon ledger daily      show how to have your computer do that every day
  agentmon ledger off        stop reading and writing it
  agentmon ledger on         start again
  agentmon ledger delete     delete it

Options
${describeOptions(OPTIONS)}

Coding agents delete old session logs. The ledger keeps what each one added up to,
so your totals do not shrink, and so unchanged logs are not read twice. It also keeps
each figure that Claude Code reports in its own statistics file. It holds
token counts, times, models, tool, skill and agent names, project folders, branches
and session titles. It never holds a prompt, a reply or code. It stays on this
machine, in ${LEDGER_FILE.replace(homedir(), "~")}.
`;

const say = (...lines: string[]) => process.stdout.write(`${lines.join("\n")}\n`);

export async function ledger(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  const [word, extra] = args.positionals;
  if (extra) throw new UsageError(`agentmon ledger takes one word: ${ACTIONS.join(", ")}.`);
  const action = ACTIONS.find((a) => a === word);
  if (word && !action) {
    const near = closest(word, ACTIONS);
    throw new UsageError(`agentmon ledger cannot "${word}".${near ? ` Did you mean ${near}?` : ""} Choose ${ACTIONS.join(", ")}, or nothing.`);
  }
  if (args.has("yes") && action !== "delete") throw new UsageError("--yes goes with agentmon ledger delete.");
  const file = LEDGER_FILE.replace(homedir(), "~");

  if (action === "daily") {
    say(...dailyLines(process.platform, process.execPath, process.argv[1], process.env));
    return 0;
  }

  if (action === "on" || action === "off") {
    const on = action === "on";
    try {
      setLedger(on);
    } catch (e) {
      process.stderr.write(`That could not be saved: ${(e as Error).message}\n`);
      return 1;
    }
    if (ledgerSetting().by === "environment") say(`Saved, but AGENTMON_LEDGER is set in your environment and decides instead: it is ${ledgerSetting().on ? "on" : "off"}.`);
    else say(on ? "The ledger is on. Logs count from now on even after they are deleted." : `The ledger is off. ${ledgerBytes() ? `What it held is still in ${file}, unused. To delete it: agentmon ledger delete` : "There is nothing on record."}`);
    return 0;
  }

  if (action === "delete") {
    // Another thing than the ledger, which holds what logs added up to. These are the only record there is.
    const served = existsSync(SERVE_DIR) ? ` What answers of agentmon serve used is not in it, but in ${SERVE_DIR.replace(homedir(), "~")}. Delete that folder to forget it too.` : "";
    if (!ledgerBytes()) {
      say(`There is no ledger to delete.${served}`);
      return 0;
    }
    if (!args.has("yes")) {
      const held = await ledgerContents();
      const cost = held?.gone ? `${plural(held.gone, "log")} on record ${held.gone === 1 ? "is" : "are"} gone from disk, and will no longer count anywhere. This cannot be undone.` : "Everything on record is still in your logs, so nothing is lost today.";
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        say(`${cost} To go ahead: agentmon ledger delete --yes`);
        return 1;
      }
      if (!(await ask(`${cost}\nDelete ${file}?`))) {
        say("Kept.");
        return 0;
      }
    }
    deleteLedger();
    say(`Deleted ${file}.${ledgerSetting().on ? " The next run starts a new one. To stop that: agentmon ledger off" : ""}${served}`);
    return 0;
  }

  const { on, by } = ledgerSetting();
  if (!on) {
    say(`The ledger is off, ${by === "environment" ? "by AGENTMON_LEDGER" : "by your setting"}. Turn it on with: agentmon ledger on`);
    return 0;
  }
  const snap = await loadSnapshot();
  const status = ledgerStatus();
  if (action === "read" && status?.state === "on") return 0;
  if (status?.state === "unavailable") {
    process.stderr.write(`${file} cannot be used: ${status.why}.\nThe numbers are right, but slower, and deleted logs will not count.\n`);
    return 1;
  }
  const held = await ledgerContents();
  const kept = snap.health.kept.reduce((n, k) => n + k.files, 0);
  say(`${fmtNum(held?.logs ?? 0)} logs on record in ${file}, ${fmtBytes(ledgerBytes())}.`, kept ? `${fmtNum(kept)} of them ${kept === 1 ? "has" : "have"} been deleted from disk and still ${kept === 1 ? "counts" : "count"}.` : "All of them are still on disk.");
  const days = snap.reported?.known.length;
  if (days) say(`It also holds Claude Code's own count for ${plural(days, "day")}, last read on ${fmtDate(dateKey(snap.reported!.at))}.`);
  return 0;
}
