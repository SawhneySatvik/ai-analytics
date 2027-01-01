// The page behind a shared link: the person's year as the look that is worn draws it, and
// what the card says as real text beside it.
//
// Everything on it comes from the address, through decodeYear: numbers, dates, names
// from fixed lists, and a handle of letters, digits and underscores.

import { escapeXml as esc } from "../cards/frame";
import { factsLine, whoLine, withTools } from "../cards/parts";
import { pictureAlt } from "../cards/pictures";
import { posterAlt } from "../cards/poster";
import type { SharedYear } from "../cards/shared";
import { matchNotes, ranked, tallest, tieNote, versusAlt, type Verdict } from "../cards/versus";
import { pictureOfShared } from "../picture/from";
import { SITE_URL } from "../site";
import { called } from "../tokenYear/period";
import { PASTE_PROMPT, versusPrompt } from "../tokenYear/prompt";
import { includesLine, undatedLine } from "../tokenYear/words";
import { readCodes, yearLink, yearPath, type Shared } from "./link";
import { COPY_SCRIPT } from "./copy";
import { howToRead, PICTURE_STYLE, yearFigure } from "./picture";
import { action, ACTION_STYLE, breakable, document, foot, type Page } from "./shell";

const STYLE = `${PICTURE_STYLE}${ACTION_STYLE}
.hero{height:clamp(300px,54svh,600px)}
.said{padding-top:clamp(24px,4vh,44px)}
h1{--h:clamp(32px,4vw,58px);max-width:22ch}
.facts{max-width:66ch;margin-top:16px;display:grid;gap:10px}
.do{margin-top:clamp(24px,4vh,36px)}
@media (min-width:1000px){.said{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,31rem);gap:0 clamp(40px,6vw,96px)}.said .do{margin-top:0;grid-column:2;grid-row:1/3}}
`;

/** Only a match needs these. */
const MATCH_STYLE = `
.two{display:grid;gap:8px clamp(20px,3vw,48px)}
.side{display:grid;grid-template-columns:auto 1fr;gap:0 18px;align-items:end}
.side .year-pic{grid-column:1/-1;height:clamp(190px,34svh,400px)}
.score{font:var(--head-weight) calc(76px*var(--head-size))/80px var(--head);letter-spacing:var(--head-track);font-variant-numeric:tabular-nums}
.side[data-won] .score{color:var(--accent)}
.name{min-width:0;padding-bottom:9px;line-height:1.3}
.name b{display:block;font-size:22px;overflow-wrap:anywhere}
.name span{font-size:16px}
@media (min-width:720px){.two{grid-template-columns:repeat(2,minmax(0,1fr))}}
table{border-collapse:collapse;table-layout:fixed;width:100%;margin-top:clamp(24px,4vh,40px);font-variant-numeric:tabular-nums}
th,td{padding:10px 0;text-align:center;font-weight:500;border-bottom:1px solid var(--line)}
tr>:first-child{text-align:left}
tr>:last-child{text-align:right}
th:nth-child(2){width:34%;color:var(--muted);font-size:16px;line-height:1.3;padding-inline:6px}
td{white-space:nowrap;font-size:20px}
thead th{font-weight:640;overflow-wrap:anywhere;line-height:1.25;vertical-align:bottom}
.won{font-weight:700;color:var(--accent)}
.rules{margin-top:14px;font-size:16px;color:var(--muted);max-width:66ch}
.rounds{grid-column:1}
`;

function respond(status: number, o: { title: string; description: string; image?: { path: string; alt: string }; style?: string; body: string; url?: string }): Page {
  const { html, headers } = document({ ...o, style: `${STYLE}${o.style ?? ""}`, image: o.image && { url: `${SITE_URL}/card/${o.image.path}`, alt: o.image.alt }, scripts: [COPY_SCRIPT] });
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

const HELD = "The link to this page holds everything on it: the days, the totals and the name. Anyone who has the link can read them, and it passes through our host, Vercel, when it is opened. We keep no copy. Figures are self-reported.";

/** What the total leaves out or takes on trust. */
const madeUp = (s: SharedYear) => (s.reported ? ` ${includesLine(s)}${s.undated ? ` ${undatedLine(s.undated)}` : ""}` : "");
/** The picture the link unfurls as, for who has no script. */
const still = (path: string) => ({ src: `/card/${path}`, w: 1200, h: 630 });

const whose = (s: SharedYear) => (s.handle ? `@${s.handle}'s` : "this one");

function onePage({ mine: s }: Shared): Page {
  const { span, heading: title } = called(s.period);
  const line = whoLine(s);
  const y = pictureOfShared(s);
  return respond(200, {
    title: line,
    description: `${span === "year" ? "A year" : title} ${withTools(s.tools)}, drawn from its days. Put yours next to it.`,
    image: { path: yearPath(s)!, alt: posterAlt(s) },
    url: yearLink(s)!,
    body: `<main id="main">
${yearFigure(y, { stage: "hero", label: pictureAlt(s), still: still(yearPath(s)!) })}
<div class="in said">
<div>
<h1>${breakable(line)}</h1>
<div class="facts"><p>With${esc(factsLine(s).slice(4))}. Tokens read again from cache are included.${esc(madeUp(s))}</p>
<p class="soft">${howToRead(y)}</p></div>
</div>
${action("Put yours next to mine", versusPrompt(yearLink(s)!, whose(s), s.period))}
</div>
</main>
${foot(HELD)}`,
  });
}

function table(v: Verdict): string {
  const cell = (value: string, wins: boolean) => `<td${wins ? ' class="won"' : ""}>${esc(value)}${wins ? `<span class="off">, won</span>` : ""}</td>`;
  return `<table>
<caption class="off">Seven rounds</caption>
<thead><tr><th scope="col">${breakable(v.names[0])}</th><th scope="col"><span class="off">Round</span></th><th scope="col">${breakable(v.names[1])}</th></tr></thead>
<tbody>${v.rounds.map((r) => `<tr>${cell(r.a, r.winner === "a")}<th scope="row">${esc(r.label)}</th>${cell(r.b, r.winner === "b")}</tr>`).join("")}</tbody>
</table>`;
}

function twoPage({ mine, theirs }: Shared): Page {
  const [a, b, v] = ranked(mine, theirs!);
  const side = (s: SharedYear, who: string, score: number, won: boolean) => `<section class="side"${won ? " data-won" : ""}>
${yearFigure(pictureOfShared(s), { stage: "fill", label: pictureAlt(s), still: still(yearPath(s)!) })}
<p class="score">${score}</p>
<p class="name"><b>${breakable(who)}</b><span>${esc(factsLine(s).replace(/^with .* on /, ""))}</span></p>
</section>`;
  return respond(200, {
    title: v.line,
    description: `${called(mine.period).span === "year" ? "Two years" : "Two people"} with coding agents, seven rounds. Put yours next to them.`,
    image: { path: yearPath(mine, theirs)!, alt: versusAlt(a, b) },
    url: yearLink(mine, theirs)!,
    style: MATCH_STYLE,
    body: `<main id="main">
<div class="in two">
${side(a, v.names[0], v.a, v.a > v.b)}
${side(b, v.names[1], v.b, v.b > v.a)}
</div>
<div class="in said">
<div>
<h1>${breakable(v.line)}</h1>
<div class="facts"><p>${esc(`${tieNote(v) && `${tieNote(v)}. `}Each is drawn to its own scale, ${tallest(a)} for ${v.names[0]} and ${tallest(b)} for ${v.names[1]}.`)}</p>
<p class="soft">${howToRead(pictureOfShared(b.reported && !a.reported ? b : a))}</p></div>
</div>
<div class="rounds">
${table(v)}
<p class="rules">${esc(matchNotes(a, b))}</p>
</div>
${action(`Put yours next to ${mine.handle ? `@${mine.handle}'s` : "mine"}`, versusPrompt(yearLink(mine)!, whose(mine), mine.period))}
</div>
</main>
${foot(HELD)}`,
  });
}

function brokenPage(): Page {
  return respond(404, {
    title: "This link is not complete",
    description: "Part of it is missing. Make your own Token Year instead.",
    body: `<main id="main" class="in said">
<div>
<h1>This link is not complete</h1>
<div class="facts"><p>A shared year is held in the link itself, and part of this one is missing or changed. Ask for it again, or make your own.</p></div>
</div>
${action("Make my Token Year", PASTE_PROMPT)}
</main>
${foot()}`,
  });
}

/** The page for a path such as `/y/<year>` or `/y/<mine>/<theirs>`. */
export function sharePage(codes: readonly string[]): Page {
  const shared = readCodes(codes);
  if (!shared) return brokenPage();
  return shared.theirs ? twoPage(shared) : onePage(shared);
}
