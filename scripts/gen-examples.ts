// Counts three invented histories, with the same code that counts real ones, and draws
// their cards for the READMEs.
//
//   npm run gen:examples   ->  src/lib/landing/years.json, docs/cards/*.png

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { ingestSourceFiles } from "../src/lib/browser/loaders";
import { buildTokenYear } from "../src/lib/tokenYear/build";
import { parsePeriod } from "../src/lib/tokenYear/period";
import type { TokenYear } from "../src/lib/tokenYear/types";
import { PROFILES, synthesize } from "./synth";

const ROOT = join(__dirname, "..");
const LATER = Date.parse("2027-01-15T12:00:00Z");

/** The three years, counted from scratch. */
export async function countExamples(): Promise<Record<string, TokenYear>> {
  const years: Record<string, TokenYear> = {};
  for (const [id, profile] of [["ana", PROFILES.typical], ["leo", PROFILES.bursts], ["mia", PROFILES.small]] as const) {
    const files = [...synthesize(profile)].map(([relPath, text]) => ({ relPath, open: async () => new Blob([text]) }));
    const snapshot = await ingestSourceFiles(files);
    if (snapshot.warnings.length) throw new Error(`${id}: ${snapshot.warnings.join(" ")}`);
    years[id] = buildTokenYear(snapshot, parsePeriod("2026", LATER)!);
  }
  return years;
}

async function main() {
  const years = await countExamples();
  const out = join(ROOT, "src", "lib", "landing", "years.json");
  writeFileSync(out, `${JSON.stringify(years)}\n`);
  for (const [id, y] of Object.entries(years)) console.log(id, y.totals.tokens, "tokens on", y.totals.activeDays, "days");

  // The renderer is a dependency of the command, not of the site.
  const fromCli = createRequire(join(ROOT, "cli", "package.json"));
  const { initWasm, Resvg } = fromCli("@resvg/resvg-wasm");
  await initWasm(readFileSync(fromCli.resolve("@resvg/resvg-wasm/index_bg.wasm")));
  const png = (svg: string): Uint8Array => new Resvg(svg).render().asPng();
  // Imported only now: people.ts reads the file just written.
  const { exampleCard, PEOPLE } = await import("../src/lib/landing/people");
  const docs = join(ROOT, "docs", "cards");
  mkdirSync(docs, { recursive: true });
  const [ana, leo, mia] = PEOPLE;
  writeFileSync(join(docs, "poster.png"), png(exampleCard(ana, "poster", "wide").svg));
  // One card of each kind, from different people, two to a row.
  const six = [exampleCard(leo, "poster", "wide"), exampleCard(mia, "type", "wide"), exampleCard(ana, "receipt", "wide"), exampleCard(leo, "twist", "wide"), exampleCard(mia, "roast", "wide"), exampleCard(ana, "versus", "wide")];
  const [w, h, gap] = [800, 450, 16];
  const at = six.map((c, i) => c.svg.replace(/^<svg [^>]*>/, `<svg x="${(i % 2) * (w + gap)}" y="${Math.floor(i / 2) * (h + gap)}" width="${w}" height="${h}" viewBox="0 0 1200 675">`));
  writeFileSync(join(docs, "six.png"), png(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2 + gap}" height="${h * 3 + gap * 2}">${at.join("")}</svg>`));
  // The three that came with the nine looks, as they hang on the front page.
  const three = (["city", "creature", "disc"] as const).map((id, i) => exampleCard(ana, id, "tall").svg.replace(/^<svg [^>]*>/, `<svg x="${i * (540 + gap)}" width="540" height="675" viewBox="0 0 1080 1350">`));
  writeFileSync(join(docs, "three.png"), png(`<svg xmlns="http://www.w3.org/2000/svg" width="${540 * 3 + gap * 2}" height="675">${three.join("")}</svg>`));
}

if (process.argv[1]?.endsWith("gen-examples.ts")) void main();
