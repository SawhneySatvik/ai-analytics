// Generates agentmon's brand assets from the pixel-mascot matrix:
//   app/icon.svg            — SVG favicon (theme-independent, fixed accent)
//   app/icon.png            — 48px raster fallback
//   app/apple-icon.png      — 180px iOS touch icon
//
// The social card is drawn by scripts/gen-examples.ts.
// Rasterized with @resvg/resvg-js (lives in cli/node_modules). Run once and
// commit the outputs; re-run if the mascot or wordmark changes.
//   node scripts/gen-brand.mjs

import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
function loadResvg() {
  for (const p of ["@resvg/resvg-js", join(ROOT, "cli/node_modules/@resvg/resvg-js"), join(ROOT, "node_modules/@resvg/resvg-js")]) {
    try {
      return require(p).Resvg;
    } catch {
      /* try next */
    }
  }
  throw new Error("@resvg/resvg-js not found (install it in cli/ or root)");
}
const Resvg = loadResvg();

const ACCENT = "#609bfb";

// Pixel mascot — mirrors src/components/Logo.tsx
const PIXELS = [
  "...#....#...",
  "...#....#...",
  "..########..",
  ".##########.",
  "############",
  "##oo####oo##",
  "##oo####oo##",
  "############",
  "####::::####",
  ".##########.",
  "..##....##..",
  "............",
];

function pixels(ox, oy, cell, body, eye) {
  let s = `<g shape-rendering="crispEdges">`;
  for (let y = 0; y < PIXELS.length; y++) {
    const row = PIXELS[y];
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (c === ".") continue;
      const fill = c === "o" ? eye : body;
      const op = c === ":" ? 0.5 : 1;
      s += `<rect x="${ox + x * cell}" y="${oy + y * cell}" width="${cell + 0.5}" height="${cell + 0.5}" fill="${fill}" fill-opacity="${op}"/>`;
    }
  }
  return s + `</g>`;
}

function iconSVG(size = 64) {
  const cell = (size * 0.75) / 12; // mascot fills ~75% of the tile
  const off = (size - cell * 12) / 2;
  const r = size * 0.22;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#141b29"/><stop offset="1" stop-color="#0a0d14"/>
  </linearGradient></defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#bg)"/>
  <rect x="0.75" y="0.75" width="${size - 1.5}" height="${size - 1.5}" rx="${r - 0.75}" fill="none" stroke="${ACCENT}" stroke-opacity="0.3" stroke-width="1.5"/>
  ${pixels(off, off, cell, ACCENT, "#0c1018")}
</svg>`;
}

function renderPng(svg, width) {
  const r = new Resvg(svg, { fitTo: { mode: "width", value: width } });
  return r.render().asPng();
}

const app = join(ROOT, "app");
writeFileSync(join(app, "icon.svg"), iconSVG(64));
writeFileSync(join(app, "icon.png"), renderPng(iconSVG(64), 48));
writeFileSync(join(app, "apple-icon.png"), renderPng(iconSVG(64), 180));

console.log("brand assets written to app/: icon.svg, icon.png, apple-icon.png");
