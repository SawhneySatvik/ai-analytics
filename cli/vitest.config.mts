import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.env.TZ = "America/Los_Angeles";
process.env.AGENTMON_HOME = mkdtempSync(path.join(tmpdir(), "agentmon-test-"));

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: { alias: { "@core": path.join(root, "../src/lib"), "@": path.join(root, "../src") } },
  test: { include: ["test/**/*.test.ts?(x)"], testTimeout: 60_000, globalSetup: "test/build.ts" },
});
