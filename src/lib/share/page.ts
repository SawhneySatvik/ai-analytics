// The page behind a shared link. It is the poster: the paper runs to the edges, the
// person's days are the artwork, and what the card says is real text beside it.
//
// One HTML file with no framework. Everything on it comes from the address, through
// decodeYear: numbers, dates, names from fixed lists, and a handle of letters,
// digits and underscores. The script and style are named by hash in the policy, so
// nothing else could run here even if something else got in.

import { createHash } from "node:crypto";

import { drawYear, posterAlt, type Stage } from "../cards/poster";
import { escapeXml as esc, mascot, MASCOT_H, MASCOT_W } from "../cards/frame";
import { drawSwell, TOP_LEVEL, type Mark } from "../cards/lettering";
import { PALETTES, type Palette } from "../cards/palette";
import { datesLine, whoLine, withTools } from "../cards/parts";
import type { SharedYear } from "../cards/shared";
import { align, BOARD, boardColours, palettesFor, ranked, ROUND_NOTES, scaleNote, versusAlt, type Verdict } from "../cards/versus";
import { GITHUB_REPO } from "../links";
import { SITE_URL } from "../site";
import { PASTE_PROMPT, versusPrompt } from "../tokenYear/prompt";
import { plural } from "../tokenYear/words";
import { readCodes, yearLink, yearPath, type Shared } from "./link";
import { COPY_SCRIPT, DRAW_SCRIPT } from "./motion";

export interface Page {
  status: number;
  html: string;
  headers: Record<string, string>;
}

const STAGES: Record<"wide" | "narrow", Stage & { w: number; h: number }> = {
  wide: { w: 1200, h: 476, left: 0, right: 1200, sky: 0, base: 442, pixel: 4, month: 19 },
  narrow: { w: 640, h: 610, left: 0, right: 640, sky: 0, base: 562, pixel: 5, month: 24 },
};
const SHAPES = ["wide", "narrow"] as const;

/** A path as it ends up, with how it starts for the drawing to begin from. */
const drawn = (to: string, from: string, fill: string) => (to ? `<path d="${to}" data-from="${from}" fill="${fill}"/>` : "");

function yearArt(s: SharedYear, p: Palette): string {
  return SHAPES.map((shape) => {
    const g = STAGES[shape];
    const [end, start] = [drawYear(s, g, p.ink), drawYear(s, g, p.ink, 0)];
    const x = (end.mascot.x + g.pixel * 6).toFixed(0);
    // No taller than the year needs, with room for the note over the mascot's head.
    const top = Math.max(0, Math.floor(end.mascot.y - g.pixel * 2 - g.month * 1.2));
    return `<svg class="${shape}" data-draw viewBox="0 ${top} ${g.w} ${g.h - top}" role="img" aria-label="${esc(posterAlt(s))}">${drawn(end.year.days, start.year.days, p.day)}${drawn(end.year.nights, start.year.nights, p.night)}${drawn(end.year.letters, start.year.letters, p.ink)}<g data-lift="${(start.mascot.y - end.mascot.y).toFixed(1)}" data-x="${x}">${mascot(end.mascot.x, end.mascot.y, g.pixel, p.ink)}</g><g data-note data-x="${x}">${end.note}</g>${end.dates}</svg>`;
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
      let [day, night] = ["", ""];
      marks.forEach((d, i) => {
        if (!d.level) return;
        const x = x0 + i * cell;
        const y = base - (up * (h - 6) * d.level * grow) / TOP_LEVEL;
        const one = `M${x.toFixed(1)} ${y.toFixed(1)}H${(x + bar).toFixed(1)}V${base}L${x.toFixed(1)} ${base}z`;
        if (d.late) night += one;
        else day += one;
      });
      return { day, night };
    };
    const [end, start] = [paths(1), paths(0)];
    return `<svg class="${shape}" data-draw viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${digit.letters}" fill="${p.ink}"/>${drawn(end.day, start.day, p.day)}${drawn(end.night, start.night, p.night)}</svg>`;
  }).join("");
}

const STYLE = `
@font-face{font-family:Bricolage;font-weight:500;font-display:optional;src:url(/fonts/bricolage-500.woff2) format("woff2")}
@font-face{font-family:Bricolage;font-weight:700;font-display:optional;src:url(/fonts/bricolage-700.woff2) format("woff2")}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100svh;background:var(--paper);color:var(--ink);font:500 18px/1.5 Bricolage,system-ui,sans-serif}
.in{width:100%;max-width:1264px;margin:0 auto;padding-inline:max(16px,env(safe-area-inset-left)) max(16px,env(safe-area-inset-right))}
svg{display:block;width:100%;height:auto}
.narrow{display:none}
.year{padding-block:clamp(20px,4vh,48px) 0}
h1{font-size:clamp(30px,4.4vw,54px);line-height:1.05;letter-spacing:-.018em;font-weight:700;margin:clamp(18px,3vh,32px) 0 0;text-wrap:balance;overflow-wrap:anywhere}
p{margin:0;text-wrap:pretty}
.facts{margin-top:8px}
.keys{display:inline-block;white-space:nowrap;margin-left:.1em}
.key+.key{margin-left:.8em}
.key i{display:inline-block;width:.5em;height:.95em;vertical-align:-.12em;margin-right:.4em}
.do{margin-top:clamp(22px,3.4vh,36px);max-width:760px}
.do>*+*{margin-top:12px}
button{font:700 20px/1.1 Bricolage,system-ui,sans-serif;color:inherit;background:none;border:0;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
#copy{min-height:60px;padding:10px 24px;overflow-wrap:anywhere;text-wrap:balance;border-radius:8px;background:var(--ink);color:var(--paper);transition:transform 140ms cubic-bezier(.23,1,.32,1)}
#copy:active{transform:scale(.98)}
.far{display:none}
#send{display:inline;font-size:inherit;padding:12px 0;margin:-12px 0;text-decoration:underline;text-underline-offset:4px}
@media (pointer:coarse){.far{display:block}}
:focus-visible{outline:3px solid currentColor;outline-offset:4px;border-radius:4px}
.why{max-width:62ch;font-size:16px}
#said{font-weight:700}
#line{padding:14px 16px;border:2px solid currentColor;border-radius:8px;font:400 14px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}
.rest{font-size:0}.rest::before{content:"…";font-size:14px}
[hidden]{display:none!important}
footer{margin-top:clamp(36px,7vh,72px);padding-bottom:max(28px,env(safe-area-inset-bottom));font-size:15px;line-height:1.55}
footer p{max-width:74ch}
footer p+p{margin-top:8px}
a{color:inherit;text-underline-offset:3px}
.half{background:var(--paper);color:var(--ink);padding-top:clamp(16px,3vh,28px)}
.half.b{padding:0 0 clamp(16px,3vh,28px)}
.name{display:flex;flex-wrap:wrap;gap:0 14px;align-items:baseline;padding-block:0 14px}
.half.b .name{padding-block:14px 0}
.name b{font-size:clamp(20px,2.4vw,28px);line-height:1.2;overflow-wrap:anywhere;min-width:0}
.lost{width:52px;margin-bottom:-14px}
.board{padding-top:clamp(20px,3.4vh,40px)}
.board h1{margin-top:0}
.a{animation:down 520ms cubic-bezier(.23,1,.32,1) backwards}
.b{animation:up 520ms cubic-bezier(.23,1,.32,1) backwards}
@keyframes down{from{transform:translateY(-18px)}}
@keyframes up{from{transform:translateY(18px)}}
.rules{margin-top:14px;font-size:15px;max-width:640px}
@media (min-width:1000px){.board{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 72px;align-items:start}.board table{margin-top:0}.board footer{grid-column:1/-1}.board h1{font-size:46px}}
table{border-collapse:collapse;table-layout:fixed;width:100%;max-width:640px;margin-top:20px;font-variant-numeric:tabular-nums}
th,td{padding:9px 0;text-align:center;font-weight:500;border-bottom:1px solid rgb(255 255 255/.16)}
tr>:first-child{text-align:left}
tr>:last-child{text-align:right}
th:nth-child(2){width:28%}
td{white-space:nowrap;font-size:20px}
thead th{font-weight:700;overflow-wrap:anywhere;line-height:1.25;vertical-align:bottom}
.won{font-weight:700}
.off{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (max-width:720px){
.wide{display:none}.narrow{display:block}
#copy{width:100%}
thead th{font-size:14px}
tbody th{font-size:16px;line-height:1.25;padding-inline:4px}
}
@media (prefers-reduced-motion:reduce){.a,.b{animation:none}#copy{transition:none}}
`;

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

function respond(status: number, o: { title: string; description: string; image?: { path: string; alt: string }; root: string; body: string; url?: string }): Page {
  // Custom properties cannot go in a style attribute under this policy, so they join the sheet.
  const style = `${o.root}${STYLE}`;
  const scripts = [DRAW_SCRIPT, COPY_SCRIPT];
  const image = o.image && `${SITE_URL}/card/${o.image.path}`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:site_name" content="agentmon">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
${o.url ? `<meta property="og:url" content="${esc(o.url)}">\n` : ""}${
    image
      ? `<meta property="og:image" content="${esc(image)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(o.image!.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(image)}">
<meta name="twitter:image:alt" content="${esc(o.image!.alt.slice(0, 420))}">\n`
      : `<meta name="twitter:card" content="summary">\n`
  }<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/bricolage-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/bricolage-500.woff2" as="font" type="font/woff2" crossorigin>
<style>${style}</style>
</head>
<body>
${o.body}
<script>${scripts[1]}</script>
</body>
</html>
`;
  return {
    status,
    html,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; style-src ${hash(style)}; script-src ${scripts.map(hash).join(" ")}; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      // The address is the data, so it does not go along to other sites.
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
      "x-content-type-options": "nosniff",
      "cache-control": status === 200 ? "public, max-age=300, s-maxage=86400" : "no-store",
    },
  };
}

const root = (p: { paper: string; ink: string }) => `:root{--paper:${p.paper};--ink:${p.ink}}`;

/** The line in full, with the year inside its link cut short for the eye. What is copied or selected is all of it. */
const short = (prompt: string) => esc(prompt).replace(/(\/y\/)([\w-]{6})([\w-]{34,})/, '$1$2<span class="rest">$3</span>');

/** The one thing to do here. */
function action(label: string, prompt: string): string {
  return `<div class="do">
<button id="copy" type="button">${name(label)}</button>
<p class="far">On your phone? Your coding agent is on your computer, so <button id="send" type="button">send this page there</button>.</p>
<p id="said" role="status">Copies this line, with the whole link, to paste into Claude Code, Codex or OpenCode:</p>
<p id="line">${short(prompt)}</p>
<p class="why">It runs agentmon, a free tool that counts the logs your coding agent already keeps on your computer. Running it uploads nothing. <a href="${GITHUB_REPO}">Read the source</a></p>
</div>`;
}

const FOOT = `<footer>
<p>The link to this page holds everything on it: the days, the totals and the name. Anyone who has the link can read them, and it passes through our host, Vercel, when it is opened. We keep no copy. Figures are self-reported.</p>
<p><a href="/">What is a Token Year?</a></p>
</footer>`;

/** A long name breaks after an underscore before it breaks anywhere else. */
const name = (text: string) => esc(text).replace(/_/g, "_<wbr>");

const whose = (s: SharedYear) => (s.handle ? `@${s.handle}'s` : "this one");

function onePage({ mine: s }: Shared): Page {
  const p = PALETTES[s.type];
  const title = whoLine(s);
  return respond(200, {
    title,
    description: `A year ${withTools(s.tools)}, drawn from its days. Put yours next to it.`,
    image: { path: yearPath(s)!, alt: posterAlt(s) },
    url: yearLink(s)!,
    root: `${root(p)}.key-day i{background:${p.day}}.key-night i{background:${p.night}}`,
    body: `<main class="in year">
<div class="art">${yearArt(s, p)}</div>
<script>${DRAW_SCRIPT}</script>
<h1>${name(title)}</h1>
<p class="facts">With${esc(withTools(s.tools).slice(4))} on ${plural(s.activeDays, "day")}, ${esc(datesLine(s))}. Every bar is a day, taller when busier, with quiet days raised so they show: <span class="keys"><span class="key key-day"><i></i>mostly before 8pm</span><span class="key key-night"><i></i>after</span></span></p>
${action("Put yours next to mine", versusPrompt(yearLink(s)!, whose(s)))}
${FOOT}
</main>`,
  });
}

function table(v: Verdict): string {
  const cell = (value: string, wins: boolean, side: "a" | "b") => `<td class="${wins ? `won ${side}-ink` : ""}">${esc(value)}${wins ? `<span class="off">, won</span>` : ""}</td>`;
  return `<table>
<caption class="off">Seven rounds</caption>
<thead><tr><th scope="col" class="a-ink">${name(v.names[0])}</th><th scope="col"><span class="off">Round</span></th><th scope="col" class="b-ink">${name(v.names[1])}</th></tr></thead>
<tbody>${v.rounds.map((r) => `<tr>${cell(r.a, r.winner === "a", "a")}<th scope="row">${esc(r.label)}</th>${cell(r.b, r.winner === "b", "b")}</tr>`).join("")}</tbody>
</table>`.replace(/ class=""/g, "");
}

function twoPage({ mine, theirs }: Shared): Page {
  const [a, b, v] = ranked(mine, theirs!);
  const [pa, pb] = palettesFor(a.type, b.type);
  const [da, db] = align(a, b);
  const [ca, cb] = boardColours(pa, pb);
  const side = (s: SharedYear, who: string) => `<p class="name in"><b>${name(who)}</b> <span>${plural(s.activeDays, "day")}, ${esc(datesLine(s))}</span></p>`;
  return respond(200, {
    title: v.line,
    description: "Two years with coding agents, seven rounds. Put yours next to them.",
    image: { path: yearPath(mine, theirs)!, alt: versusAlt(a, b) },
    url: yearLink(mine, theirs)!,
    root: `${root({ paper: BOARD, ink: "#FFFFFF" })}.a{--paper:${pa.paper};--ink:${pa.ink}}.b{--paper:${pb.paper};--ink:${pb.ink}}.a-ink{color:${ca}}.b-ink{color:${cb}}`,
    body: `<main>
<div role="img" aria-label="${esc(`${v.names[0]} ${v.a}, ${v.names[1]} ${v.b}. Both years on one calendar, a bar for every day.`)}">
<div class="half a">${side(a, v.names[0])}<div class="in">${half(da, v.a, pa, 1)}</div></div>
<div class="half b"><div class="in">${half(db, v.b, pb, -1)}</div>${side(b, v.names[1])}</div>
</div>
<script>${DRAW_SCRIPT}</script>
<div class="in board">
<div>
<h1>${name(v.line)}</h1>
<p class="facts">${esc(scaleNote(v))}, so compare the shapes, not the heights.</p>
${action(`Put yours next to ${mine.handle ? `@${mine.handle}'s` : "mine"}`, versusPrompt(yearLink(mine)!, whose(mine)))}
</div>
<div>
${table(v)}
<p class="rules">${esc(ROUND_NOTES)}</p>
</div>
${FOOT}
</div>
</main>`,
  });
}

function brokenPage(): Page {
  const p = PALETTES.editor;
  return respond(404, {
    title: "This link is not complete",
    description: "Part of it is missing. Make your own Token Year instead.",
    root: root(p),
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
