// Builds the public demo: a year of invented logs, read by the same code that
// reads real ones.
//
//   npm run build:web   ->  public/app/demo.json

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { dateKey, summarize } from "../src/lib/aggregate";
import { ingestSourceFiles } from "../src/lib/browser/loaders";
import { toWire } from "../src/lib/wire";
import { PROFILES, synthesize } from "./synth";

const OUT = join(__dirname, "..", "public", "app", "demo.json");

async function main() {
  // The demo year ends today, so "last 7 days" shows something whenever it is opened.
  const today = new Date();
  const start = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate() + 1);
  const files = synthesize({ ...PROFILES.demo, start: dateKey(start.getTime()), end: dateKey(today.getTime()) });

  const snapshot = await ingestSourceFiles(
    [...files].map(([relPath, text]) => ({ relPath, open: async () => new Blob([text]) })),
  );
  if (snapshot.warnings.length) throw new Error(`the demo has problems: ${snapshot.warnings.join(" ")}`);

  mkdirSync(dirname(OUT), { recursive: true });
  const json = JSON.stringify(toWire(snapshot));
  writeFileSync(OUT, json);
  const s = summarize(snapshot.messages);
  console.log(`demo.json: ${s.messageCount} messages, ${s.activeDays} active days, ${(s.totalTokens / 1e6).toFixed(0)}M tokens, ${(json.length / 1024).toFixed(0)} KB`);
}

void main();
