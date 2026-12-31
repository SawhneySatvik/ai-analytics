// The page that opens after the cards are made: every card in this folder, with
// the words to post beside it. One file, no network, no fonts to load.

import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { SIZES, type Size } from "@core/cards";
import { escapeXml as esc } from "@core/cards/frame";
import { paletteOf } from "@core/cards/palette";
import { LINK_PRIVACY, linkContents, NOT_IN_LINK } from "@core/share/contents";
import { called } from "@core/tokenYear/period";
import { coverageDates, includesLine } from "@core/tokenYear/words";
import type { TokenYear } from "@core/tokenYear/types";
import type { MadeCard } from "./cards.js";

const SIZE_NAMES: Record<Size, string> = { wide: "X", tall: "LinkedIn", story: "Story" };

export interface GalleryExtras {
  summary: string | null;
  link: string | null;
  /** The link is to a match. */
  versus: boolean;
}

export async function writeGallery(year: TokenYear, cards: MadeCard[], dir: string, { summary, link, versus }: GalleryExtras): Promise<string> {
  const p = paletteOf(year.type?.id ?? null);
  const image = (c: MadeCard) => {
    const size = (["wide", "tall", "story"] as const).find((s) => c.files[s])!;
    const { w, h } = SIZES[size];
    return `<img src="${esc(encodeURIComponent(basename(c.files[size]!)))}" alt="${esc(c.alt)}" width="${w}" height="${h}">`;
  };
  // The link goes with the card it opens to. What it holds is beside the button.
  const share = link
    ? `<div class="share"><p class="do"><button type="button" data-copy="link">${versus ? "Copy the link to send back" : "Copy a link friends can answer"}</button></p>
<p id="link" hidden>${esc(link)}</p>
<details><summary>What the link holds</summary>
<dl>${linkContents(link).map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.text)}</dd>`).join("")}</dl>
<p>${versus ? "It also holds the year you were sent. " : ""}${NOT_IN_LINK} ${LINK_PRIVACY}</p></details></div>`
    : "";
  const section = (c: MadeCard, i: number) => `<section aria-label="${esc(c.name)}">
${image(c)}
<div class="with"><p class="post" id="post-${c.id}">${link ? esc(c.post).replace(esc(link), (l) => `<span class="long">${l}</span>`) : esc(c.post)}</p>
<p class="do"><button type="button" data-copy="post-${c.id}">Copy post</button>${(Object.entries(c.files) as [Size, string][])
    .map(([s, f]) => `<a href="${esc(encodeURIComponent(basename(f)))}">${SIZE_NAMES[s]} size</a>`)
    .join("")}</p>${i === 0 ? share : ""}</div>
</section>`;

  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(called(year.period.id).heading)}, ${esc(coverageDates(year))}</title>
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
.long { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.share { margin-top: 10px; }
#link { margin: 10px 0 0; font: 13px/1.5 ui-monospace, Menlo, monospace; overflow-wrap: anywhere; }
summary { min-height: 44px; display: inline-flex; align-items: center; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
details p, dl { max-width: 62ch; margin: 0 0 12px; font-size: 15px; }
dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 16px; }
dt { font-weight: 600; }
dd { margin: 0; }
.said { margin: 0; max-width: 62ch; font-size: 20px; }
footer { font-size: 15px; max-width: 70ch; }
@media (max-width: 720px) { main { grid-template-columns: minmax(0, 1fr); } }
</style>
<main>
${section(cards[0], 0)}
${summary ? `<p class="said">${esc(summary)}</p>` : ""}
${cards.slice(1).map((c, i) => section(c, i + 1)).join("\n")}
<footer>Drag a card into your post, or find the files next to this page. Nothing here has been uploaded, and this page makes no network requests. ${esc(year.totals.reported ? `${coverageDates(year)}. ${includesLine(year.totals)}` : `Counted from logs dated ${coverageDates(year)}.`)}</footer>
</main>
<script>
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-copy]");
  if (!b) return;
  const post = document.getElementById(b.dataset.copy), was = b.textContent;
  if (post.id === "link") post.hidden = false;
  try {
    await navigator.clipboard.writeText(post.textContent);
    b.textContent = "Copied";
  } catch {
    getSelection().selectAllChildren(post);
    b.textContent = "Selected, now copy";
  }
  setTimeout(() => { b.textContent = was; }, 2000);
});
</script>
</html>
`;
  const path = join(dir, "index.html");
  await writeFile(path, html);
  return path;
}
