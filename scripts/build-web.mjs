// Bundles the dashboard (src/web) into plain files: one page's script and style,
// with the card drawings apart so that they load only when a card is shown.
//
//   node scripts/build-web.mjs            ->  public/app, for the hosted site
//   cli/tsup.config.ts calls buildWeb()   ->  cli/dist/web, for `agentmon web`

import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, context } from "esbuild";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildWeb({ outdir, hosted, watch = false }) {
  rmSync(outdir, { recursive: true, force: true });
  mkdirSync(outdir, { recursive: true });
  const options = {
    absWorkingDir: root,
    entryPoints: { app: "src/web/main.tsx" },
    outdir,
    bundle: true,
    splitting: true,
    format: "esm",
    minify: !watch,
    jsx: "automatic",
    target: ["es2023", "chrome120", "firefox121", "safari17.2"],
    external: ["/fonts/*"],
    legalComments: "none",
    logLevel: "warning",
    define: {
      HOSTED: String(hosted),
      "process.env.NODE_ENV": '"production"',
      // Where links point. The hosted site says where it is; a published package always means the real one.
      "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify((hosted && process.env.NEXT_PUBLIC_SITE_URL) || ""),
      "process.env.VERCEL_PROJECT_PRODUCTION_URL": JSON.stringify((hosted && process.env.VERCEL_PROJECT_PRODUCTION_URL) || ""),
    },
  };
  if (watch) return (await context(options)).watch();
  await build(options);
  if (!hosted) {
    // The hosted site already serves these from their own places.
    mkdirSync(path.join(outdir, "fonts"));
    copyFileSync(path.join(root, "public/fonts/bricolage-700.woff2"), path.join(outdir, "fonts/bricolage-700.woff2"));
    copyFileSync(path.join(root, "app/icon.svg"), path.join(outdir, "icon.svg"));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildWeb({ outdir: path.join(root, "public/app"), hosted: true, watch: process.argv.includes("--watch") });
