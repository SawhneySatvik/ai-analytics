// The page that opens after the cards are made: every card in this folder, with
// the words to post beside it. One file, no network, no fonts to load.

import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { SIZES, type Size } from "@core/cards";
import { escapeXml as esc } from "@core/cards/frame";
import { PALETTES } from "@core/cards/palette";
import { coverageDates } from "@core/tokenYear/words";
import type { TokenYear } from "@core/tokenYear/types";
import type { MadeCard } from "./cards.js";

const SIZE_NAMES: Record<Size, string> = { wide: "X", tall: "LinkedIn", story: "Story" };

export async function writeGallery(year: TokenYear, cards: MadeCard[], dir: string, summary: string | null): Promise<string> {
  const p = PALETTES[year.type!.id];
  const image = (c: MadeCard) => {
    const size = (["wide", "tall", "story"] as const).find((s) => c.files[s])!;
    const { w, h } = SIZES[size];
    return `<img src="${esc(encodeURIComponent(basename(c.files[size]!)))}" alt="${esc(c.alt)}" width="${w}" height="${h}">`;
  };
  const section = (c: MadeCard) => `<section aria-label="${esc(c.name)}">
${image(c)}
<div class="with"><p class="post" id="post-${c.id}">${esc(c.post)}</p>
<p class="do"><button type="button" data-copy="post-${c.id}">Copy post</button>${(Object.entries(c.files) as [Size, string][])
    .map(([s, f]) => `<a href="${esc(encodeURIComponent(basename(f)))}">${SIZE_NAMES[s]} size</a>`)
    .join("")}</p></div>
</section>`;

  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Token Year, ${esc(coverageDates(year))}</title>
<style>
:root { --paper: ${p.paper}; --ink: ${p.ink}; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 17px/1.5 system-ui, sans-serif; }
main { max-width: 1200px; margin: 0 auto; padding: clamp(16px, 4vw, 48px); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: clamp(40px, 6vw, 72px) clamp(20px, 3vw, 36px); }
section:first-of-type, .said, footer { grid-column: 1 / -1; }
img { display: block; width: 100%; height: auto; outline: 1px solid color-mix(in srgb, var(--ink) 22%, transparent); }
.with { padding-top: 14px; }
.post { margin: 0; white-space: pre-line; max-width: 62ch; overflow-wrap: anywhere; }
.do { margin: 14px 0 0; display: flex; flex-wrap: wrap; gap: 4px 18px; align-items: center; }
button { font: inherit; font-weight: 600; min-height: 44px; padding: 0 18px; border: 0; border-radius: 6px; background: var(--ink); color: var(--paper); cursor: pointer; }
a { color: inherit; min-height: 44px; display: inline-flex; align-items: center; text-underline-offset: 3px; }
:focus-visible { outline: 3px solid var(--ink); outline-offset: 3px; }
.said { margin: 0; max-width: 62ch; font-size: 20px; }
footer { font-size: 15px; max-width: 70ch; }
@media (max-width: 720px) { main { grid-template-columns: minmax(0, 1fr); } }
</style>
<main>
${section(cards[0])}
${summary ? `<p class="said">${esc(summary)}</p>` : ""}
${cards.slice(1).map(section).join("\n")}
<footer>Drag a card into your post, or find the files next to this page. Nothing here has been uploaded, and this page makes no network requests. Counted from logs dated ${esc(coverageDates(year))}.</footer>
</main>
<script>
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-copy]");
  if (!b) return;
  const post = document.getElementById(b.dataset.copy);
  try {
    await navigator.clipboard.writeText(post.textContent);
    b.textContent = "Copied";
  } catch {
    getSelection().selectAllChildren(post);
    b.textContent = "Selected, now copy";
  }
  setTimeout(() => { b.textContent = "Copy post"; }, 2000);
});
</script>
</html>
`;
  const path = join(dir, "index.html");
  await writeFile(path, html);
  return path;
}
