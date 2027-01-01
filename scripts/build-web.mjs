// Bundles the dashboard (src/web) into plain files: one page's script and style,
// with the card drawings apart so that they load only when a card is shown.
//
//   node scripts/build-web.mjs            ->  public/app, for the hosted site
//   cli/tsup.config.ts calls buildWeb()   ->  cli/dist/web, for `agentmon web`

import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, context } from "esbuild";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildWeb({ outdir, hosted, watch = false }) {
  rmSync(outdir, { recursive: true, force: true });
  mkdirSync(outdir, { recursive: true });
  const options = {
    absWorkingDir: root,
    // On the site, folders are read by a worker of its own.
    entryPoints: { app: "src/web/main.tsx", ...(hosted && { reader: "src/web/reader.ts" }) },
    outdir,
    bundle: true,
    splitting: true,
    format: "esm",
    minify: !watch,
    jsx: "automatic",
    target: ["es2023", "chrome120", "firefox121", "safari17.2"],
    external: ["/fonts/*"],
    // The notices of GSAP and React stay at the end of the files they are in.
    legalComments: "eof",
    logLevel: "warning",
    define: {
      HOSTED: String(hosted),
      "process.env.NODE_ENV": '"production"',
      // Where links point. The hosted site says where it is; a published package always means the real one.
      "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify((hosted && process.env.NEXT_PUBLIC_SITE_URL) || ""),
    },
  };
  // The plain pages of the site have scripts of their own, apart from the dashboard's, so
  // that neither waits for code of the other.
  const site = { ...options, entryPoints: { looks: "src/site/looks.ts", site: "src/site/main.ts" } };
  if (watch) return Promise.all([options, ...(hosted ? [site] : [])].map(async (o) => (await context(o)).watch()));
  await build(options);
  if (hosted) weigh((await build({ ...site, metafile: true })).metafile);
  if (!hosted) {
    // The hosted site already serves these from their own places.
    cpSync(path.join(root, "public/fonts"), path.join(outdir, "fonts"), { recursive: true, filter: (file) => !file.endsWith(".txt") });
    copyFileSync(path.join(root, "app/icon.svg"), path.join(outdir, "icon.svg"));
  }
}

/** What the front page may weigh, compressed: what its first scene waits for, and everything it can ever ask for. */
const MAY_WEIGH = { first: 60_000, all: 150_000 };
function weigh({ outputs }) {
  const entry = Object.keys(outputs).find((file) => outputs[file].entryPoint === "src/site/main.ts");
  const reach = (kinds, file = entry, seen = new Set()) => {
    if (seen.has(file) || !outputs[file]) return seen;
    seen.add(file);
    for (const i of outputs[file].imports) if (kinds.includes(i.kind)) reach(kinds, i.path, seen);
    return seen;
  };
  const size = (files) => [...files].reduce((sum, file) => sum + gzipSync(readFileSync(path.join(root, file)), { level: 9 }).length, 0);
  const found = { first: size(reach(["import-statement"])), all: size(reach(["import-statement", "dynamic-import"])) };
  console.log(`front page script, compressed: ${(found.first / 1000).toFixed(1)} KB before the first scene, ${(found.all / 1000).toFixed(1)} KB in all`);
  for (const [part, most] of Object.entries(MAY_WEIGH)) if (found[part] > most) throw new Error(`The front page's script is ${found[part]} bytes (${part}), and may be ${most}. Load less of it, or later.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildWeb({ outdir: path.join(root, "public/app"), hosted: true, watch: process.argv.includes("--watch") });
