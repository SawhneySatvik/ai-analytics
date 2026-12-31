// Builds the hosted site into .next/, ready for `next start` or Vercel.
//
// Every page is static and reads logs in the browser. The two routes that draw a
// shared link (app/y and app/card) are the only code that runs on the server.
// app/api reads the disk of the machine it runs on, so it must not be in a public
// build: it is moved aside for the build and always put back (try/finally).

import { spawnSync } from "node:child_process";
import { existsSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = join(root, "app", "api");
const stash = join(root, ".api-stash");
const nextBin = join(root, "node_modules", ".bin", "next");

function run(cmd, args, env) {
  const res = spawnSync(cmd, args, { stdio: "inherit", cwd: root, env });
  return res.status ?? 1;
}

// 1. refresh the bundled demo dataset
if (run(join(root, "node_modules", ".bin", "tsx"), [join(root, "scripts", "gen-demo.ts")], process.env) !== 0) {
  process.exit(1);
}

// 2. move app/api aside, build, put it back
let moved = false;
let code = 1;
try {
  if (existsSync(apiDir)) {
    if (existsSync(stash)) rmSync(stash, { recursive: true, force: true });
    renameSync(apiDir, stash);
    moved = true;
  }

  code = run(nextBin, ["build"], {
    ...process.env,
    NEXT_PUBLIC_STATIC_MODE: "1",
  });
} finally {
  if (moved) {
    if (existsSync(apiDir)) rmSync(apiDir, { recursive: true, force: true });
    renameSync(stash, apiDir);
  }
}

// Exit only now: leaving inside `try` would skip putting app/api back.
if (code !== 0) process.exit(code);

console.log("\n✓ Hosted site built. Try it with: npx next start -H 127.0.0.1 -p 4477");
