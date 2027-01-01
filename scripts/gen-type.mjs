// Turns the card typefaces into plain outlines: src/lib/cards/type/*.json.
//
// Cards are drawn with outlines instead of text so that they look the same in a
// terminal's PNG, a browser and a link preview, with no font to find or install.
// Run again only when a face, weight or character set changes: npm run gen:type
//
// All faces are under the SIL Open Font License; the licences sit beside the
// output and ship with it.

import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as fontkit from "fontkit";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "src", "lib", "cards", "type");
const pkg = (name) => join(root, "node_modules", "@fontsource", name);

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i));
const ASCII = range(0x20, 0x7e);
const LATIN = [...ASCII, ...range(0xc0, 0xff), ..."¡¿£€°·×÷“”‘’–—…•"];

const FACES = [
  { name: "bold", package: "bricolage-grotesque", weight: 700, chars: LATIN, kern: true },
  { name: "text", package: "bricolage-grotesque", weight: 500, chars: LATIN, kern: true },
  { name: "mono", package: "martian-mono", weight: 400, chars: ASCII, kern: false },
  // The headlines of the three posters, out of the site's own files (gen-fonts.mjs), where weight and width are settled.
  { name: "dela", file: "dela", chars: [...ASCII, "’"], kern: true },
  { name: "bagel", file: "bagel", chars: [...ASCII, "’"], kern: true },
  { name: "anybody", file: "anybody", chars: [...ASCII, "’"], kern: true },
];

/** Relative, integer path data that can be appended after any `M x y`. */
function outline(path) {
  let d = "";
  let [px, py] = [0, 0];
  let [sx, sy] = [0, 0];
  const rel = (args) => {
    let s = "";
    let last = [px, py];
    for (let i = 0; i < args.length; i += 2) {
      const x = Math.round(args[i]);
      const y = -Math.round(args[i + 1]) || 0;
      for (const n of [x - px, y - py]) s += (s && n >= 0 ? " " : "") + n;
      last = [x, y];
    }
    [px, py] = last;
    return s;
  };
  for (const { command, args } of path.commands) {
    if (command === "moveTo") {
      d += "m" + rel(args);
      [sx, sy] = [px, py];
    } else if (command === "lineTo") d += "l" + rel(args);
    else if (command === "quadraticCurveTo") d += "q" + rel(args);
    else if (command === "bezierCurveTo") d += "c" + rel(args);
    else if (command === "closePath") {
      d += "z";
      [px, py] = [sx, sy];
    }
  }
  return d;
}

for (const face of FACES) {
  const file = face.file ? join(root, "public", "fonts", `${face.file}.woff2`) : join(pkg(face.package), "files", `${face.package}-latin-${face.weight}-normal.woff2`);
  const font = fontkit.create(readFileSync(file));
  const glyphs = {};
  for (const c of new Set(face.chars)) {
    const cp = c.codePointAt(0);
    if (!font.hasGlyphForCodePoint(cp)) {
      console.warn(`${face.name}: no glyph for ${JSON.stringify(c)}`);
      continue;
    }
    const g = font.glyphForCodePoint(cp);
    glyphs[c] = [Math.round(g.advanceWidth), outline(g.path)];
  }
  const kern = {};
  if (face.kern) {
    for (const a of ASCII) {
      for (const b of ASCII) {
        const run = font.layout(a + b, { liga: false, clig: false });
        if (run.glyphs.length !== 2) continue;
        const k = Math.round(run.positions[0].xAdvance - run.glyphs[0].advanceWidth);
        if (Math.abs(k) > 2) kern[a + b] = k;
      }
    }
  }
  const data = { upm: font.unitsPerEm, cap: Math.round(font.capHeight), x: Math.round(font.xHeight), kern, glyphs };
  writeFileSync(join(out, `${face.name}.json`), JSON.stringify(data) + "\n");
  console.log(`${face.name}: ${Object.keys(glyphs).length} glyphs, ${Object.keys(kern).length} pairs, ${(JSON.stringify(data).length / 1024).toFixed(0)} KB`);
}
copyFileSync(join(pkg("bricolage-grotesque"), "LICENSE"), join(out, "OFL-Bricolage-Grotesque.txt"));
copyFileSync(join(pkg("martian-mono"), "LICENSE"), join(out, "OFL-Martian-Mono.txt"));
for (const name of ["Dela-Gothic-One", "Bagel-Fat-One", "Anybody"]) copyFileSync(join(root, "public", "fonts", `OFL-${name}.txt`), join(out, `OFL-${name}.txt`));
