// How to have a computer read new logs every day. agentmon prints the line and never
// runs it: what starts by itself on a machine is for its owner to set up.

/** Folders someone has moved, which a scheduled run would not know of. */
const PLACES = ["CLAUDE_HOME", "CODEX_HOME", "OPENCODE_HOME", "AGENTMON_HOME", "ANALYTICS_SOURCES"];
const quoted = (s: string) => `"${s.replace(/[\\"$`]/g, "\\$&")}"`;

export function dailyLines(platform: string, node: string, script: string, env: NodeJS.ProcessEnv): string[] {
  // npx keeps what it runs in a cache, which can be emptied at any time.
  if (/[\\/]_npx[\\/]/.test(script)) {
    return ["To read new logs every day, agentmon has to stay on this computer. Install it first:", "", "  npm install -g agentmon", "", "Then run: agentmon ledger daily"];
  }
  const intro = ["agentmon can read new logs every day at noon, so that none are deleted before it has.", "It sets nothing up itself. To start, run this line:", ""];
  if (platform === "win32") {
    return [...intro, `  schtasks /Create /SC DAILY /ST 12:00 /TN agentmon /TR "\\"${node}\\" \\"${script}\\" ledger read"`, "", "To stop:", "", "  schtasks /Delete /TN agentmon /F"];
  }
  const set = PLACES.filter((name) => env[name]).map((name) => `${name}=${quoted(env[name]!)} `);
  // In a crontab a % ends the command, and all of it goes through one pair of single quotes.
  const line = `0 12 * * * ${set.join("")}${quoted(node)} ${quoted(script)} ledger read`.replace(/%/g, "\\%").replace(/'/g, `'\\''`);
  return [
    ...intro,
    `  (crontab -l 2>/dev/null; echo '${line}') | crontab -`,
    "",
    "To stop:",
    "",
    "  crontab -l | grep -v 'ledger read' | crontab -",
    "",
    "A computer that is asleep at noon skips that day and reads those logs the next time.",
  ];
}
