// Refreshes src/lib/prices.json, the price list bundled with each release.
//
//   npm run gen:prices                 fetch models.dev and rewrite the file
//   npm run gen:prices -- --from x.json   use a saved copy of models.dev/api.json
//
// models.dev supplies base rates and context tiers. price-overrides.json adds
// what it lacks (1-hour cache writes, fast mode, retired models), each with its
// source. The app itself never fetches prices.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { identifyModel } from "../src/lib/models.ts";

const VENDORS = ["anthropic", "openai", "google", "deepseek", "moonshotai", "zai", "alibaba", "xai", "mistral", "minimax"];
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

const fromIdx = process.argv.indexOf("--from");
const db =
  fromIdx > 0
    ? JSON.parse(readFileSync(process.argv[fromIdx + 1], "utf8"))
    : await fetch("https://models.dev/api.json").then((r) => {
        if (!r.ok) throw new Error(`models.dev answered ${r.status}`);
        return r.json();
      });
const over = JSON.parse(readFileSync(here("./price-overrides.json"), "utf8"));

const round = (n) => Math.round(n * 1e6) / 1e6;

/** Rates for one tier. An absent cache rate means that bucket bills as plain input. */
function rates(c, vendor) {
  const write = c.cache_write ?? c.cacheWrite5m ?? c.input;
  const r = {
    input: c.input,
    output: c.output,
    cacheRead: c.cache_read ?? c.cacheRead ?? c.input,
    cacheWrite5m: write,
    cacheWrite1h: vendor === "anthropic" ? round(c.input * over.anthropic.cacheWrite1hMultiplier) : write,
  };
  return r;
}

const models = {};
for (const vendor of VENDORS) {
  const list = Object.entries(db[vendor]?.models ?? {}).sort(([a], [b]) => a.length - b.length || a.localeCompare(b));
  for (const [id, m] of list) {
    if (m.cost?.input == null || m.cost?.output == null) continue;
    const { key } = identifyModel(id);
    if (key in models || key === "unknown" || /healthcare|embedding|tts|image|audio|realtime/.test(key)) continue;
    const tiers = (m.cost.tiers ?? [])
      .filter((t) => t.tier?.type === "context")
      .map((t) => ({ over: t.tier.size, ...rates(t, vendor) }))
      .sort((a, b) => a.over - b.over);
    models[key] = { ...rates(m.cost, vendor), ...(tiers.length ? { tiers } : {}) };
  }
}
for (const vendor of ["anthropic", "openai"]) {
  for (const [key, c] of Object.entries(over[vendor].models)) models[key] ??= rates(c, vendor);
}
for (const [key, fast] of Object.entries(over.anthropic.fast)) models[key].fast = fast;

const out = {
  asOf: new Date().toISOString().slice(0, 10),
  sources: ["https://models.dev", over.anthropic.source, over.openai.source],
  webSearchPer1000: over.anthropic.webSearchPer1000,
  usGeoMultiplier: over.anthropic.usGeoMultiplier,
  models: Object.fromEntries(Object.entries(models).sort(([a], [b]) => a.localeCompare(b))),
};
const body = Object.entries(out.models).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n");
const { models: _drop, ...head } = out;
writeFileSync(
  here("../src/lib/prices.json"),
  JSON.stringify(head, null, 2).replace(/\n}$/, `,\n  "models": {\n${body}\n  }\n}\n`),
);
console.log(`${Object.keys(out.models).length} models priced as of ${out.asOf}`);
