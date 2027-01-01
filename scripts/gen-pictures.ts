// The three invented years that the front page draws: six weeks, a working year and a
// very large one. Counted from synthetic logs by the code that counts real ones.
//
//   npm run gen:pictures   ->  src/lib/landing/pictures.json

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { ingestSourceFiles } from "../src/lib/browser/loaders";
import { pictureOf } from "../src/lib/picture/from";
import { pack, type PackedYear } from "../src/lib/picture/year";
import { parsePeriod } from "../src/lib/tokenYear/period";
import { PROFILES, synthesize } from "./synth";

const LATER = Date.parse("2027-01-15T12:00:00Z");

export async function countPictures(): Promise<Record<string, PackedYear>> {
  const out: Record<string, PackedYear> = {};
  for (const [id, profile] of [["ana", PROFILES.typical], ["mia", PROFILES.small], ["kai", PROFILES.enormous]] as const) {
    const files = [...synthesize(profile)].map(([relPath, text]) => ({ relPath, open: async () => new Blob([text]) }));
    const snapshot = await ingestSourceFiles(files);
    if (snapshot.warnings.length) throw new Error(`${id}: ${snapshot.warnings.join(" ")}`);
    out[id] = pack(pictureOf(snapshot, parsePeriod("2026", LATER)!));
  }
  return out;
}

if (process.argv[1]?.endsWith("gen-pictures.ts"))
  void countPictures().then((all) => {
    writeFileSync(join(__dirname, "..", "src", "lib", "landing", "pictures.json"), `${JSON.stringify(all)}\n`);
    for (const [id, y] of Object.entries(all)) console.log(id, y.models.reduce((n, m) => n + m[1], 0), "tokens on", y.days.filter(Boolean).length, "days,", y.models.length, "models");
  });
