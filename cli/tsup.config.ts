import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "tsup";

import { buildWeb } from "../scripts/build-web.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Bundle the CLI and the shared `src/lib` data layer into ESM. React, Ink and the
// image renderer stay external and are installed from npm. The worker is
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
  external: ["react", "react/*", "ink", "ink/*", "@resvg/resvg-wasm"],
  // The pages of `agentmon web`. The licence of everything that is copied into a bundle
  // travels with it: the open fonts of the pages and of the card lettering, what measures
  // the width of text, and what draws the pages.
  async onSuccess() {
    await buildWeb({ outdir: path.join(__dirname, "dist/web"), hosted: false });
    mkdirSync(path.join(__dirname, "dist/licenses"), { recursive: true });
    for (const font of ["Bricolage-Grotesque", "Martian-Mono"]) {
      copyFileSync(path.resolve(__dirname, `../src/lib/cards/type/OFL-${font}.txt`), path.join(__dirname, `dist/licenses/OFL-${font}.txt`));
    }
    const fonts = path.resolve(__dirname, "../public/fonts");
    for (const text of readdirSync(fonts).filter((f) => f.endsWith(".txt"))) copyFileSync(path.join(fonts, text), path.join(__dirname, "dist/licenses", text));
    for (const name of ["string-width", "strip-ansi", "ansi-regex", "get-east-asian-width"]) {
      copyFileSync(path.join(__dirname, "node_modules", name, "license"), path.join(__dirname, `dist/licenses/MIT-${name}.txt`));
    }
    for (const name of ["react", "react-dom", "scheduler"]) {
      copyFileSync(path.join(__dirname, "../node_modules", name, "LICENSE"), path.join(__dirname, `dist/licenses/MIT-${name}.txt`));
    }
  },
  esbuildOptions(options) {
    // The site's address can be set when the site is built. Here it runs on someone's
    // machine, whose own project may set the same name, so only our name counts.
    options.define = { ...options.define, "process.env.NEXT_PUBLIC_SITE_URL": "process.env.AGENTMON_SITE_URL" };
    options.alias = { "@core": path.resolve(__dirname, "../src/lib") };
    options.jsx = "automatic";
  },
});
