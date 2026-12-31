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
  esbuildOptions(options) {
    options.alias = { "@core": path.resolve(__dirname, "../src/lib") };
    options.jsx = "automatic";
  },
});
