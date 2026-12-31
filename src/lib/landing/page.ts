// The front page. It opens with a year you can play and the line that makes yours.
//
// Three invented people, six cards each. A row of cards is an ordinary scrolling strip
// that snaps, so a swipe, a wheel, the arrow keys and the links all work before, and
// without, any script. Choosing a person is a radio button and a CSS rule. The Poster is
// in the page itself and plays itself in; other cards are pictures, loaded when near.

import { SIZES, TEMPLATES, toShared } from "../cards";
import { escapeXml as esc, mascot, MASCOT_H, MASCOT_W } from "../cards/frame";
import { poster } from "../cards/poster";
import { GITHUB_REPO } from "../links";
import { DRAW_SCRIPT } from "../share/motion";
import { action, colours, document, type Page } from "../share/shell";
import { SITE_URL } from "../site";
import { PASTE_PROMPT } from "../tokenYear/prompt";
import { landingImageAlt } from "./image";
import { exampleCard, handleOf, paletteOf, PEOPLE, pictureName, SHOWN, yearOf, type Person } from "./people";

const FIRST = PEOPLE[0].id;

/** Marks the card in view, moves between cards, and stays on the same card when the person changes. */
const STRIP_SCRIPT = `(function(){
var calm=matchMedia("(prefers-reduced-motion: reduce)"),at=0;
var people=Array.prototype.map.call(document.querySelectorAll(".person"),function(person){
  var strip=person.querySelector(".strip"),links=person.querySelectorAll(".cards a");
  var go=function(n,now){strip.scrollTo({left:n*strip.clientWidth,behavior:now||calm.matches?"auto":"smooth"})};
  var mark=function(){
    if(!strip.clientWidth)return;
    at=Math.round(strip.scrollLeft/strip.clientWidth);
    links.forEach(function(a,i){if(i===at)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current")});
  };
  strip.addEventListener("scroll",mark,{passive:true});
  strip.addEventListener("click",function(){go((at+1)%links.length)});
  links.forEach(function(a,i){a.addEventListener("click",function(e){e.preventDefault();go(i)})});
  return {id:person.dataset.who,go:go,mark:mark};
});
document.querySelectorAll("[name=who]").forEach(function(r){r.addEventListener("change",function(){
  var n=at;
  people.forEach(function(p){if(p.id===r.value){p.go(n,true);p.mark()}});
})});
})();`;

const STYLE = `
body{transition:background-color 260ms cubic-bezier(.23,1,.32,1)}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-block:14px 0}
.top a{display:inline-flex;align-items:center;min-height:44px;font-weight:700;text-decoration:none}
.top nav{display:flex;gap:22px}
.top nav a,.more a{text-decoration:underline;text-decoration-thickness:2px}
.mark{gap:10px;font-size:20px}
.mark svg{width:28px}
.open{display:grid;gap:0 clamp(28px,3.4vw,52px);padding-block:clamp(8px,2vh,24px) 0}
.open h1{margin:0}
.open .facts{margin-top:18px}
.stage{min-width:0;margin-inline:-16px}
.who,.cards{margin-inline:16px}
.who{border:0;padding:0;display:flex;flex-wrap:wrap;gap:0 20px;font-size:16px}
.who legend{padding:0;float:left;line-height:44px}
.who label{display:inline-flex;align-items:center;gap:8px;min-height:44px;cursor:pointer}
.who input{appearance:none;color:inherit;width:18px;height:18px;margin:0;border:2px solid currentColor;border-radius:50%;flex:none}
.who input:checked{background:radial-gradient(currentColor 0 4px,transparent 4.6px)}
.person{display:none}
${PEOPLE.map((p) => `:has(#${p.id}:checked) [data-who=${p.id}]`).join(",")}{display:block}
@supports not selector(:has(a)){[data-who=${FIRST}]{display:block}.who{display:none}}
.strip{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none;cursor:pointer}
.strip::-webkit-scrollbar{display:none}
.strip:focus-visible{outline-offset:0}
.strip figure{flex:0 0 100%;margin:0;scroll-snap-align:start;scroll-snap-stop:always}
.strip img{display:block;width:100%;height:auto;aspect-ratio:${SIZES.wide.w}/${SIZES.wide.h}}
.strip svg{aspect-ratio:${SIZES.wide.w}/${SIZES.wide.h}}
.cards{display:grid;grid-template-columns:repeat(6,1fr);gap:0 10px;margin-top:4px}
.cards a{display:block;padding:12px 0 12px;font-size:16px;line-height:1.2;text-decoration:none}
.cards a::before{content:"";display:block;height:4px;margin-bottom:8px;border-radius:2px;background:currentColor;opacity:.28}
.cards a:hover::before{opacity:.6}
.cards a[aria-current]{font-weight:700}
.cards a[aria-current]::before{opacity:1}
.more{padding-top:clamp(44px,8vh,88px)}
.more h2{font-size:clamp(24px,2.6vw,34px);line-height:1.1;letter-spacing:-.014em;margin:0 0 18px;max-width:24ch;text-wrap:balance}
.more section+section{margin-top:clamp(40px,7vh,72px)}
.more dl{display:grid;gap:22px clamp(28px,3.4vw,52px);margin:0}
.more dt{font-weight:700;font-size:20px;line-height:1.3}
.more dd{margin:4px 0 0;max-width:56ch}
.more p{max-width:66ch}
.more p+p{margin-top:12px}
code{font:400 .84em/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}
@media (min-width:721px){.more dl{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:1000px){
.open{grid-template-columns:minmax(0,25rem) minmax(0,1fr);grid-template-rows:auto auto 1fr}
.stage{grid-column:2;grid-row:1/4;margin-inline:0 -4%}
.who,.cards{margin-inline:4%}
.open h1{font-size:clamp(40px,3.5vw,48px)}
.open .do{margin-top:24px}
.open .do button{width:100%}
}
@media (max-width:720px){
.strip img,.strip svg{aspect-ratio:${SIZES.tall.w}/${SIZES.tall.h}}
.cards{grid-template-columns:repeat(3,1fr)}
.cards a{padding:8px 0 10px}
.who small{display:none}
.top nav{gap:16px;font-size:16px}
}
@media (max-width:350px){.mark{font-size:17px}.top nav{gap:12px;font-size:15px}}
@media (prefers-reduced-motion:reduce){body{transition:none}}
`;

/** The person's Poster, in both shapes, ready to play. */
function opening(who: Person): string {
  const both = SHOWN.map((size) =>
    poster(toShared(yearOf(who.id), handleOf(who.id))!, size, "npx agentmon year", true).replace("<svg ", `<svg class="${size === "wide" ? "wide" : "narrow"}" data-draw `),
  ).join("");
  // Both say the same lines, and a line is long once it is drawn, so each is sent once.
  const lines = [...both.matchAll(/<path transform="[^>]* d="([^"]*)"\/>/g)].map((m) => m[1]);
  const shared = [...new Set(lines.filter((d, i) => lines.indexOf(d) !== i))];
  return both
    .replace(/<path (transform="[^>]*) d="([^"]*)"\/>/g, (path, rest, d) => (shared.includes(d) ? `<use href="#line${shared.indexOf(d)}" ${rest}/>` : path))
    .replace(">", `><defs>${shared.map((d, i) => `<path id="line${i}" d="${d}"/>`).join("")}</defs>`);
}

function person(who: Person): string {
  const figures = TEMPLATES.map((t) => {
    const src = (size: (typeof SHOWN)[number]) => `/example/${pictureName(who.id, t.id, size)}`;
    const inside =
      who.id === FIRST && t.id === "poster"
        ? opening(who)
        : `<picture><source media="(max-width:720px)" srcset="${src("tall")}"><img loading="lazy" decoding="async" src="${src("wide")}" alt="${esc(exampleCard(who, t.id, "wide").alt)}"></picture>`;
    return `<figure id="${who.id}-${t.id}">${inside}</figure>`;
  });
  return `<div class="person" data-who="${who.id}">
<div class="strip" tabindex="0" role="group" aria-label="${who.name}'s six cards, side by side">${figures.join("")}</div>
<nav class="cards" aria-label="${who.name}'s cards">${TEMPLATES.map((t, i) => `<a href="#${who.id}-${t.id}"${i ? "" : ' aria-current="true"'}>${t.name}</a>`).join("")}</nav>
</div>`;
}

export function landingPage(): Page {
  const first = yearOf(FIRST);
  const paper = PEOPLE.map((p) => `:root:has(#${p.id}:checked){${colours(paletteOf(p.id))}}`).join("");
  const { html, headers } = document({
    title: "Token Year: your year with coding agents, drawn from its days",
    description: "Paste one line into Claude Code, Codex or OpenCode and get your year as cards to post. Counted from the logs on your computer. Running it uploads nothing.",
    image: { url: `${SITE_URL}/opengraph-image.png`, alt: landingImageAlt(first) },
    url: `${SITE_URL}/`,
    listed: true,
    style: `:root{${colours(paletteOf(FIRST))}}${paper}${STYLE}`,
    scripts: [DRAW_SCRIPT, STRIP_SCRIPT],
    body: `<header class="in top"><a class="mark" href="/"><svg viewBox="0 0 ${MASCOT_W} ${MASCOT_H}" aria-hidden="true">${mascot(0, 0, 1, "currentColor")}</svg>agentmon</a><nav aria-label="Site"><a href="/spend">Dashboard</a><a href="${GITHUB_REPO}">Source</a></nav></header>
<main class="in">
<div class="open">
<h1>Your year with coding agents, drawn from its days</h1>
<div class="stage">
${PEOPLE.map(person).join("\n")}
<fieldset class="who"><legend>Invented years:</legend>${PEOPLE.map((p, i) => `<label><input type="radio" name="who" id="${p.id}" value="${p.id}"${i ? "" : " checked"}><span><b>${p.name}</b><small>, ${p.about}</small></span></label>`).join("")}</fieldset>
<script>${DRAW_SCRIPT}</script>
<script>${STRIP_SCRIPT}</script>
</div>
<p class="facts">A Token Year is six cards about how you worked with Claude Code, Codex and OpenCode. Every bar is a day you worked. Yours are made from logs already on your computer.</p>
${action("Copy the line that makes yours", PASTE_PROMPT)}
</div>
<div class="more">
<section>
<h2>What it reads, and where that goes</h2>
<dl>
<div><dt>It reads</dt><dd>The logs that Claude Code, Codex and OpenCode keep on your computer: when you worked, which model answered, how many tokens it took. Your messages are in those files too, but they stay there. No card or link has any of them.</dd></div>
<div><dt>It uploads nothing</dt><dd>The cards are drawn on your computer. agentmon also keeps a small record there, in <code>~/.agentmon</code>, so your totals outlive the logs; it holds none of your messages. If your agent runs it, the totals it prints become part of that conversation, so they go to the company behind your agent, like anything else it reads.</dd></div>
<div><dt>A link is up to you</dt><dd>Ask for one and you get an address that holds your days, your totals and a name if you gave one. Whoever opens it sees your year and can put theirs next to it. No account, no database.</dd></div>
<div><dt>The figures are counted</dt><dd>Your agent writes the jokes. Every number is filled in by the tool, with the dates it counted from. Totals include tokens read again from cache, usually most of them. Claude Code deletes logs after 30 days by default. For days that are gone, agentmon adds what Claude Code itself reports, and the card says how much that is.</dd></div>
</dl>
</section>
<section>
<h2>Without an agent</h2>
<p><code>npx agentmon@latest year</code> does the same in a terminal, with plainer jokes. It needs Node 22.15 or later.</p>
<p>agentmon also has a dashboard for the rest of the year. <code>npx agentmon@latest web</code> opens it in your browser and <code>npx agentmon@latest</code> in your terminal, or you can <a href="/spend">look around it here</a>.</p>
</section>
</div>
<footer><p>Ana, Leo and Mia are invented, and so are their logs. agentmon is free and open source, and is not made by Anthropic, OpenAI or OpenCode.</p></footer>
</main>`,
  });
  return { status: 200, html, headers: { ...headers, "referrer-policy": "strict-origin-when-cross-origin", "cache-control": "public, max-age=0, must-revalidate" } };
}
