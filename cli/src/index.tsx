// Thin launcher: settle colors and warnings before anything loads Ink.

// Ink's color library reads FORCE_COLOR but not NO_COLOR, so translate.
if (process.argv.includes("--no-color") || process.env.NO_COLOR) {
  process.env.NO_COLOR = "1";
  process.env.FORCE_COLOR = "0";
}

// `node:sqlite` (OpenCode's database) announces itself as experimental, and Node
// remarks on having both color variables; either would corrupt a full-screen UI.
process.removeAllListeners("warning");
process.on("warning", (w) => {
  if (/SQLite|NO_COLOR/i.test(w.message)) return;
  process.stderr.write(`${w.name}: ${w.message}\n`);
});

const { main } = await import("./main.js");
process.exitCode = await main(process.argv.slice(2));

export {};
