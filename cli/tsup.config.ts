import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "tsup";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Bundle the CLI and the shared `src/lib` data layer into ESM. React, Ink and the
// optional image renderer stay external and are installed from npm. The worker is
// a second entry because worker threads load a file, not a function.
export default defineConfig({
  entry: { index: "src/index.tsx", worker: "../src/lib/sources/worker.ts" },
  format: ["esm"],
  target: "node22",
  platform: "node",
  bundle: true,
  clean: true,
  sourcemap: false,
  dts: false,
  minifyWhitespace: true,
  banner: { js: "#!/usr/bin/env node" },
  external: ["react", "react/*", "ink", "ink/*", "@resvg/resvg-js"],
  // The card lettering is drawn from two open fonts, whose licence travels with them.
  async onSuccess() {
    mkdirSync(path.join(__dirname, "dist/licenses"), { recursive: true });
    for (const font of ["Bricolage-Grotesque", "Martian-Mono"]) {
      copyFileSync(path.resolve(__dirname, `../src/lib/cards/type/OFL-${font}.txt`), path.join(__dirname, `dist/licenses/OFL-${font}.txt`));
    }
  },
  esbuildOptions(options) {
    // The site's address is read from these when the site is built. Here it runs on
    // someone's machine, whose own project may set them, so only our name counts.
    options.define = { ...options.define, "process.env.NEXT_PUBLIC_SITE_URL": "process.env.AGENTMON_SITE_URL", "process.env.VERCEL_PROJECT_PRODUCTION_URL": "undefined" };
    options.alias = { "@core": path.resolve(__dirname, "../src/lib") };
    options.jsx = "automatic";
  },
});
