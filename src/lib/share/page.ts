// The page behind a shared link. It is the poster: the paper runs to the edges, the
// person's days are the artwork, and what the card says is real text beside it.
//
// Everything on it comes from the address, through decodeYear: numbers, dates, names
// from fixed lists, and a handle of letters, digits and underscores.

import { drawn, playable, posterAlt, type Stage } from "../cards/poster";
import { escapeXml as esc, mascot, MASCOT_H, MASCOT_W } from "../cards/frame";
import { drawSwell, TOP_LEVEL, type Mark } from "../cards/lettering";
import { paletteOf, type Palette } from "../cards/palette";
import { dayKeys, factsLine, whoLine, withTools, type Key } from "../cards/parts";
import type { SharedYear } from "../cards/shared";
import { align, BOARD, boardColours, palettesFor, matchNotes, ranked, tallest, tieNote, versusAlt, type Verdict } from "../cards/versus";
import { SITE_URL } from "../site";
import { called } from "../tokenYear/period";
import { PASTE_PROMPT, versusPrompt } from "../tokenYear/prompt";
import { includesLine, undatedLine } from "../tokenYear/words";
import { readCodes, yearLink, yearPath, type Shared } from "./link";
import { DRAW_SCRIPT } from "./motion";
import { action, breakable, colours, document, type Page } from "./shell";

const STAGES: Record<"wide" | "narrow", Stage & { w: number; h: number }> = {
  wide: { w: 1200, h: 476, left: 0, right: 1200, sky: 0, base: 442, pixel: 4, month: 19 },
  narrow: { w: 640, h: 610, left: 0, right: 640, sky: 0, base: 562, pixel: 5, month: 24 },
};
const SHAPES = ["wide", "narrow"] as const;

function yearArt(s: SharedYear, p: Palette): string {
  return SHAPES.map((shape) => {
    const g = STAGES[shape];
    const { svg, top } = playable(s, g, p);
    return `<svg class="${shape}" data-draw viewBox="0 ${top} ${g.w} ${g.h - top}" role="img" aria-label="${esc(posterAlt(s))}">${svg}</svg>`;
  }).join("");
}

/** Half of a match: the score, then every day, standing on or hanging from the line where the two meet. */
function half(marks: Mark[], score: number, p: Palette, up: 1 | -1): string {
  const sizes = { wide: { w: 1200, h: 190, score: 104, gap: 40 }, narrow: { w: 640, h: 210, score: 96, gap: 30 } };
  return SHAPES.map((shape) => {
    const { w, h, score: side, gap } = sizes[shape];
    const base = up === 1 ? h : 0;
    const x0 = side + gap;
    const digit = drawSwell(String(score), [{ level: 0, late: false }], { x: 0, width: side, base: up === 1 ? h - 16 : 16, low: h - 32, rise: 0, up });
    const cell = (w - x0) / marks.length;
    const bar = cell * (cell > 6 ? 0.76 : 0.82);
    const paths = (grow: number) => {
      let [day, night, gone] = ["", "", ""];
      marks.forEach((d, i) => {
        if (!d.level) return;
        const x = x0 + i * cell;
        const y = base - (up * (h - 6) * d.level * grow) / TOP_LEVEL;
        const one = `M${x.toFixed(1)} ${y.toFixed(1)}H${(x + bar).toFixed(1)}V${base}L${x.toFixed(1)} ${base}z`;
        if (d.gone) gone += one;
        else if (d.late) night += one;
        else day += one;
      });
      return { day, night, gone };
    };
    const [end, start] = [paths(1), paths(0)];
    return `<svg class="${shape}" data-draw viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${digit.letters}" fill="${p.ink}"/>${drawn(end.day, start.day, p.day)}${drawn(end.night, start.night, p.night)}${drawn(end.gone, start.gone, p.gone)}</svg>`;
  }).join("");
}

/** Only a match needs these. */
const MATCH_STYLE = `
.half{background:var(--paper);color:var(--ink);padding-top:clamp(16px,3vh,28px)}
.half.b{padding:0 0 clamp(16px,3vh,28px)}
.name{display:flex;flex-wrap:wrap;gap:0 14px;align-items:baseline;padding-block:0 14px}
.half.b .name{padding-block:14px 0}
.name b{font-size:clamp(20px,2.4vw,28px);line-height:1.2;overflow-wrap:anywhere;min-width:0}
.board{padding-top:clamp(20px,3.4vh,40px)}
.board h1{margin-top:0}
.a{animation:down 520ms cubic-bezier(.23,1,.32,1) backwards}
.b{animation:up 520ms cubic-bezier(.23,1,.32,1) backwards}
@keyframes down{from{transform:translateY(-18px)}}
@keyframes up{from{transform:translateY(18px)}}
.rules{margin-top:14px;font-size:15px;max-width:640px}
@media (min-width:1000px){.board{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto 1fr;gap:0 72px;align-items:start}.rounds{grid-column:2;grid-row:1/3}.board .do{grid-column:1}.board table{margin-top:0}.board footer{grid-column:1/-1}.board h1{font-size:46px}}
table{border-collapse:collapse;table-layout:fixed;width:100%;max-width:640px;margin-top:20px;font-variant-numeric:tabular-nums}
th,td{padding:9px 0;text-align:center;font-weight:500;border-bottom:1px solid rgb(255 255 255/.16)}
tr>:first-child{text-align:left}
tr>:last-child{text-align:right}
th:nth-child(2){width:28%}
td{white-space:nowrap;font-size:20px}
thead th{font-weight:700;overflow-wrap:anywhere;line-height:1.25;vertical-align:bottom}
.won{font-weight:700}
@media (max-width:720px){
thead th{font-size:14px}
tbody th{font-size:16px;line-height:1.25;padding-inline:4px}
}
@media (prefers-reduced-motion:reduce){.a,.b{animation:none}}
`;

function respond(status: number, o: { title: string; description: string; image?: { path: string; alt: string }; style: string; body: string; url?: string }): Page {
  const { html, headers } = document({ ...o, image: o.image && { url: `${SITE_URL}/card/${o.image.path}`, alt: o.image.alt }, scripts: [DRAW_SCRIPT] });
  return {
    status,
    html,
    headers: {
      ...headers,
      // The address is the data, so it does not go along to other sites.
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
      "cache-control": status === 200 ? "public, max-age=300, s-maxage=86400" : "no-store",
    },
  };
}

const FOOT = `<footer>
<p>The link to this page holds everything on it: the days, the totals and the name. Anyone who has the link can read them, and it passes through our host, Vercel, when it is opened. We keep no copy. Figures are self-reported.</p>
<p><a href="/">What is a Token Year?</a></p>
</footer>`;

/** The colours of the bars, in words. The class names go with the rules in tints. */
const KEY_IDS = ["day", "night", "gone"];
const keysOf = (keys: Key[]) => `<span class="keys">${keys.map(([, name], i) => `<span class="key key-${KEY_IDS[i]}"><i></i>${name}</span>`).join(" ")}</span>`;
const tints = (p: Palette, at = "") => [p.day, p.night, p.gone].map((c, i) => `${at}.key-${KEY_IDS[i]} i{background:${c}}`).join("");
/** What the total and the bars leave out or take on trust, in the order of the page. */
const madeUp = (s: SharedYear) => (s.reported ? ` ${includesLine(s)}${s.undated ? ` ${undatedLine(s.undated)}` : ""}` : "");

const whose = (s: SharedYear) => (s.handle ? `@${s.handle}'s` : "this one");

function onePage({ mine: s }: Shared): Page {
  const p = paletteOf(s.type);
  const { span, heading: title } = called(s.period);
  const line = whoLine(s);
  return respond(200, {
    title: line,
    description: `${span === "year" ? "A year" : title} ${withTools(s.tools)}, drawn from its days. Put yours next to it.`,
    image: { path: yearPath(s)!, alt: posterAlt(s) },
    url: yearLink(s)!,
    style: `:root{${colours(p)}}${tints(p)}`,
    body: `<main class="in year">
<div class="art">${yearArt(s, p)}</div>
<script>${DRAW_SCRIPT}</script>
<h1>${breakable(line)}</h1>
<p class="facts">With${esc(factsLine(s).slice(4))}. Tokens read again from cache are included.${esc(madeUp(s))} Every bar is a day, taller when busier: ${keysOf(dayKeys(p, s.days))}</p>
${action("Put yours next to mine", versusPrompt(yearLink(s)!, whose(s), s.period))}
${FOOT}
</main>`,
  });
}

function table(v: Verdict): string {
  const cell = (value: string, wins: boolean, side: "a" | "b") => `<td class="${wins ? `won ${side}-ink` : ""}">${esc(value)}${wins ? `<span class="off">, won</span>` : ""}</td>`;
  return `<table>
<caption class="off">Seven rounds</caption>
<thead><tr><th scope="col" class="a-ink">${breakable(v.names[0])}</th><th scope="col"><span class="off">Round</span></th><th scope="col" class="b-ink">${breakable(v.names[1])}</th></tr></thead>
<tbody>${v.rounds.map((r) => `<tr>${cell(r.a, r.winner === "a", "a")}<th scope="row">${esc(r.label)}</th>${cell(r.b, r.winner === "b", "b")}</tr>`).join("")}</tbody>
</table>`.replace(/ class=""/g, "");
}

function twoPage({ mine, theirs }: Shared): Page {
  const [a, b, v] = ranked(mine, theirs!);
  const [pa, pb] = palettesFor(a.type, b.type);
  const [da, db] = align(a, b);
  const [ca, cb] = boardColours(pa, pb);
  const side = (s: SharedYear, who: string) => `<p class="name in"><b>${breakable(who)}</b> <span>${esc(factsLine(s).replace(/^with .* on /, ""))}</span> ${keysOf([[pa.day, "before 8pm"], ...dayKeys(pa, s.days).slice(1)])}</p>`;
  return respond(200, {
    title: v.line,
    description: `${called(mine.period).span === "year" ? "Two years" : "Two people"} with coding agents, seven rounds. Put yours next to them.`,
    image: { path: yearPath(mine, theirs)!, alt: versusAlt(a, b) },
    url: yearLink(mine, theirs)!,
    style: `${MATCH_STYLE}:root{${colours({ paper: BOARD, ink: "#FFFFFF" })}}.a{${colours(pa)}}.b{${colours(pb)}}${tints(pa, ".a ")}${tints(pb, ".b ")}.a-ink{color:${ca}}.b-ink{color:${cb}}`,
    body: `<main>
<div role="img" aria-label="${esc(`${v.names[0]} ${v.a}, ${v.names[1]} ${v.b}. Both on one calendar, a bar for every day.`)}">
<div class="half a">${side(a, v.names[0])}<div class="in">${half(da, v.a, pa, 1)}</div></div>
<div class="half b"><div class="in">${half(db, v.b, pb, -1)}</div>${side(b, v.names[1])}</div>
</div>
<script>${DRAW_SCRIPT}</script>
<div class="in board">
<div class="verdict">
<h1>${breakable(v.line)}</h1>
<p class="facts">${esc(`${tieNote(v) && `${tieNote(v)}. `}Each is drawn to its own scale, ${tallest(a)} for ${v.names[0]} and ${tallest(b)} for ${v.names[1]}.`)}</p>
</div>
<div class="rounds">
${table(v)}
<p class="rules">${esc(matchNotes(a, b))}</p>
</div>
${action(`Put yours next to ${mine.handle ? `@${mine.handle}'s` : "mine"}`, versusPrompt(yearLink(mine)!, whose(mine), mine.period))}
${FOOT}
</div>
</main>`,
  });
}

function brokenPage(): Page {
  const p = paletteOf(null);
  return respond(404, {
    title: "This link is not complete",
    description: "Part of it is missing. Make your own Token Year instead.",
    style: `:root{${colours(p)}}.lost{width:52px;margin-bottom:-14px}`,
    body: `<main class="in year">
<svg class="lost" viewBox="0 0 ${MASCOT_W} ${MASCOT_H}" aria-hidden="true">${mascot(0, 0, 1, p.ink)}</svg>
<h1>This link is not complete</h1>
<p class="facts">A shared year is held in the link itself, and part of this one is missing or changed. Ask for it again, or make your own.</p>
${action("Make my Token Year", PASTE_PROMPT)}
<footer><p><a href="/">What is a Token Year?</a></p></footer>
</main>`,
  });
}

/** The page for a path such as `/y/<year>` or `/y/<mine>/<theirs>`. */
export function sharePage(codes: readonly string[]): Page {
  const shared = readCodes(codes);
  if (!shared) return brokenPage();
  return shared.theirs ? twoPage(shared) : onePage(shared);
}
