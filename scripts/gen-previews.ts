// The pictures the front page unfurls as in a chat or a post: the headline over Ana's
// city, in each of the three looks the site leads with.
//
//   npm run gen:previews   ->  public/preview/<look>.png, app/opengraph-image.png,
//                              app/twitter-image.png (the first look, at the addresses
//                              that earlier links ask for)

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import subsetFont from "subset-font";

import faces from "../src/lib/faces.json";
import pictures from "../src/lib/landing/pictures.json";
import { drawPicture } from "../src/lib/picture";
import { SvgPen } from "../src/lib/picture/pen";
import { unpack, type PackedYear } from "../src/lib/picture/year";
import { PREVIEWS } from "../src/lib/previews";
import { lookOf } from "../src/lib/themes";

const ROOT = join(__dirname, "..");
const [W, H] = [1200, 630];
const LINES = ["Start in Claude Code.", "Finish in Codex."];
const COMMAND = "npx agentmon";

async function main() {
  // The renderer is a dependency of the command, not of the site.
  const fromCli = createRequire(join(ROOT, "cli", "package.json"));
  const { initWasm, Resvg } = fromCli("@resvg/resvg-wasm");
  await initWasm(readFileSync(fromCli.resolve("@resvg/resvg-wasm/index_bg.wasm")));
  const ana = unpack((pictures as unknown as Record<string, PackedYear>).ana);
  mkdirSync(join(ROOT, "public", "preview"), { recursive: true });
  for (const id of PREVIEWS) {
    const { colors, head } = lookOf(id);
    const face = faces[head.face as keyof typeof faces];
    const weight = face.weight.split(" ").at(-1)!;
    const font = await subsetFont(readFileSync(join(ROOT, "public", "fonts", `${face.file}.woff2`)), LINES.join("") + COMMAND, { targetFormat: "truetype", ...(face.weight.includes(" ") && { variationAxes: { wght: +weight } }) });
    const pen = new SvgPen();
    drawPicture(pen, id, ana, W, H, { stage: "hero", top: 250 });
    const size = 104 * head.size;
    const words = [...LINES.map((text, i) => [text, size, 126 + i * 108] as const), [COMMAND, size * 0.34, 290] as const].map(([text, px, y]) => `<text x="56" y="${y}" font-family="${head.face}" font-size="${px}" letter-spacing="${px * head.track}" fill="${colors.fg}">${text}</text>`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${colors.bg}"/>${pen.done()}${words.join("")}</svg>`;
    const png = new Resvg(svg, { font: { fontBuffers: [font], defaultFontFamily: head.face, loadSystemFonts: false } }).render().asPng();
    writeFileSync(join(ROOT, "public", "preview", `${id}.png`), png);
    console.log(id, png.length, "bytes");
  }
  for (const name of ["opengraph-image.png", "twitter-image.png"]) copyFileSync(join(ROOT, "public", "preview", `${PREVIEWS[0]}.png`), join(ROOT, "app", name));
}

void main();
