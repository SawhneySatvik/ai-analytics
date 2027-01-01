// The site's typefaces, cut down to what its pages need: public/fonts/*.woff2, and
// src/lib/faces.json with the figures that make a fallback take the same room, so that
// nothing moves when the real one arrives.
//
// One face for text and one for each look's headlines. All are under the SIL Open Font
// License; their licences are copied next to them and ship with them.
// Run again only when a face, weight or character set changes: npm run gen:fonts

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as fontkit from "fontkit";
import subsetFont from "subset-font";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "fonts");
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join("");
const ASCII = range(0x20, 0x7e);
const TEXT = `${ASCII}${range(0xa0, 0xff)}ŁłŃńŚśŹźŻżĄąĆćĘęĞğİıŞşČčĎďĚěŇňŘřŠšŤťŮůŽžŐőŰűŒœ–—‘’“”„…•←↑→↓⌘−×€`;
const HEAD = `${ASCII}${range(0xc0, 0xff)}–—‘’“”…·×−`;

const FACES = [
  { name: "Onest", file: "onest", from: "@fontsource-variable/onest/files/onest-latin-wght-normal.woff2", chars: TEXT, axes: { wght: { min: 400, max: 700, default: 400 } }, weight: "400 700" },
  { name: "Hanken Grotesk", file: "hanken", from: "@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2", chars: HEAD, axes: { wght: 500 }, weight: "500" },
  { name: "Dela Gothic One", file: "dela", from: "@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2", chars: HEAD, weight: "400" },
  { name: "Geologica", file: "geologica", from: "@fontsource-variable/geologica/files/geologica-latin-wght-normal.woff2", chars: HEAD, axes: { wght: 300 }, weight: "300" },
  { name: "Instrument Sans", file: "instrument", from: "@fontsource-variable/instrument-sans/files/instrument-sans-latin-standard-normal.woff2", chars: HEAD, axes: { wght: 600, wdth: 88 }, weight: "600" },
  { name: "Big Shoulders", file: "shoulders", from: "@fontsource-variable/big-shoulders/files/big-shoulders-latin-wght-normal.woff2", chars: HEAD, axes: { wght: 850 }, weight: "850" },
  { name: "Bagel Fat One", file: "bagel", from: "@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2", chars: HEAD, weight: "400" },
  { name: "Anybody", file: "anybody", from: "@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2", chars: HEAD, axes: { wght: 900, wdth: 118 }, weight: "900" },
];

// How often each character turns up in our own sentences, near enough.
const SAMPLE = "Start in Claude Code. Finish in Codex. Your agents already know this. Now they can tell each other. Stop explaining your project twice.";
/** What Arial needs for the same text, per em. Measured once from the font itself. */
const ARIAL = 0.4402;
const wide = (font, text) => font.layout(text).advanceWidth / font.unitsPerEm / text.length;
const pct = (n) => `${(n * 100).toFixed(1)}%`;

mkdirSync(out, { recursive: true });
const faces = {};
for (const f of FACES) {
  const cut = await subsetFont(readFileSync(join(root, "node_modules", f.from)), f.chars, { targetFormat: "woff2", ...(f.axes && { variationAxes: f.axes }) });
  writeFileSync(join(out, `${f.file}.woff2`), cut);
  copyFileSync(join(root, "node_modules", ...f.from.split("/").slice(0, 2), "LICENSE"), join(out, `OFL-${f.name.replaceAll(" ", "-")}.txt`));
  const font = fontkit.create(cut);
  const fit = wide(font, SAMPLE) / ARIAL;
  faces[f.name] = { file: f.file, weight: f.weight, bytes: cut.length, fit: pct(fit), ascent: pct(font.ascent / font.unitsPerEm / fit), descent: pct(-font.descent / font.unitsPerEm / fit), gap: pct(font.lineGap / font.unitsPerEm / fit) };
}
writeFileSync(join(root, "src", "lib", "faces.json"), `${JSON.stringify(faces, null, 2)}\n`);
console.table(Object.fromEntries(Object.entries(faces).map(([k, v]) => [k, { bytes: v.bytes, fit: v.fit }])));
