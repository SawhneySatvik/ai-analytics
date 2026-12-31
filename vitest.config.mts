import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// West of Greenwich on purpose: a date read as UTC lands on the wrong day here.
process.env.TZ = "America/Los_Angeles";

export default defineConfig({
  resolve: { alias: { "@": path.join(path.dirname(fileURLToPath(import.meta.url)), "src") } },
  test: { include: ["test/**/*.test.ts"], testTimeout: 30_000 },
});
