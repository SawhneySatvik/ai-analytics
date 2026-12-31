import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.env.TZ = "America/Los_Angeles";

export default defineConfig({
  resolve: { alias: { "@core": path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/lib") } },
  test: { include: ["test/**/*.test.ts?(x)"], testTimeout: 60_000, globalSetup: "test/build.ts" },
});
