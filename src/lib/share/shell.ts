// What every page we serve as plain HTML has in common: the looks, the type, the head of
// the document, the way around and the switcher. No framework, and no inline styles or
// handlers: the style and the small scripts are named by hash in the policy, and the
// larger ones are files of our own, so nothing else could run here even if something else
// got in. Every page can be read, and its commands copied, without any of the scripts.

import { createHash } from "node:crypto";

import { escapeXml as esc, mascot, MASCOT_H, MASCOT_W } from "../cards/frame";
import { GITHUB_REPO } from "../links";
import { AUTO, LOOKS, THEME_CSS, THEME_SCRIPT } from "../themes";
import { COPY_SCRIPT } from "./copy";

export interface Page {
  status: number;
  html: string;
  headers: Record<string, string>;
}

export interface Doc {
  title: string;
  description: string;
  /** The picture this address unfurls as. */
  image?: { url: string; alt: string };
  url?: string;
  /** May search engines list it? */
  listed?: boolean;
  /** What only this page needs. */
  style?: string;
  /** Scripts already in the body, for the policy. */
  scripts?: string[];
  /** Its own file in /app. Every page has at least the one that changes looks. */
  app?: "looks" | "site";
  /** What its script may do besides: start our own worker, and show pictures it drew itself. */
  reads?: boolean;
  /** Which of the links at the top leads here. */
  at?: "guides";
  body: string;
}

/** The mascot, in the look's strong color. */
export const MARK = `<svg viewBox="0 0 ${MASCOT_W} ${MASCOT_H}" aria-hidden="true">${mascot(0, 0, 1, "currentColor")}</svg>`;

const STYLE = `
*,::before,::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:24px}
body{margin:0;min-height:100svh;background:var(--bg);color:var(--fg);font:450 18px/1.55 var(--text);overflow-x:clip;padding-bottom:calc(76px + env(safe-area-inset-bottom))}
::selection{background:var(--fg);color:var(--bg)}
.in{width:100%;max-width:1320px;margin-inline:auto;padding-inline:max(clamp(20px,4vw,48px),env(safe-area-inset-left)) max(clamp(20px,4vw,48px),env(safe-area-inset-right))}
h1,h2{--h:clamp(38px,5vw,74px);margin:0;font:var(--head-weight) calc(var(--h)*var(--head-size))/calc(var(--h)*1.05) var(--head);letter-spacing:var(--head-track);overflow-wrap:break-word}
h1>span,h2>span,h2 a>span{display:block}
/* The second ink of Print lies a little off in its headlines too. */
[data-theme=print] :is(h1,h2){text-shadow:.028em .024em 0 color-mix(in srgb,var(--spot) 70%,transparent)}
h3{margin:0;font-size:20px;line-height:1.35;font-weight:640;letter-spacing:-.01em}
p,ol,ul,dl,dd,figure{margin:0;padding:0}
p{text-wrap:pretty}
svg,img,canvas{display:block}
a{color:inherit;text-underline-offset:.18em;text-decoration-thickness:1.5px}
button,select,input{font:inherit;color:inherit}
button,select,summary,label{cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
code{font:500 .9em/1.5 var(--mono);overflow-wrap:anywhere}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:min(var(--corner),6px)}
[hidden]{display:none!important}
.off{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.soft{color:var(--muted)}
html:not(.js) .js-only{display:none}
.skip{position:absolute;z-index:9;left:16px;top:8px;padding:10px 16px;background:var(--fg);color:var(--bg);border-radius:var(--corner)}
.skip:not(:focus){clip-path:inset(50%);height:1px;width:1px;padding:0;overflow:hidden}
.top{position:relative;z-index:4;display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:72px}
.top a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.top nav{display:flex;gap:clamp(14px,2vw,28px)}
.top nav a{text-decoration-color:transparent;transition:text-decoration-color 160ms var(--out)}
@media (max-width:430px){.top nav a:last-child{display:none}}
.top nav a[aria-current]{text-decoration-color:var(--spot)}
.mark{gap:10px;font-size:19px;text-decoration:none}
.mark svg{width:26px;color:var(--spot)}
.button{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:50px;padding:8px 22px;border:1.5px solid var(--fg);border-radius:var(--corner);background:none;font-weight:600;line-height:1.25;text-decoration:none;text-align:center;transition:transform 160ms var(--out),background-color 160ms var(--out)}
.button.main{background:var(--fg);color:var(--bg)}
.button:active,.look:active{transform:scale(.97)}
/* A command: always there to be selected, and with a script one press copies it. */
.cmd{display:inline-flex;align-items:stretch;max-width:100%;border:1.5px solid var(--fg);border-radius:var(--corner);background:var(--panel);color:var(--fg)}
.cmd code{display:block;padding:11px 18px;font-size:16px;user-select:all;-webkit-user-select:all}
.cmd code span{white-space:nowrap}
.cmd button{flex:none;min-width:84px;min-height:48px;padding:0 18px;border:0;border-left:1.5px solid var(--fg);border-radius:0 max(0px,calc(var(--corner) - 2px)) max(0px,calc(var(--corner) - 2px)) 0;background:var(--fg);color:var(--bg);font-weight:600;transition:transform 160ms var(--out)}
.cmd button:active{transform:scale(.97)}
.cmd:has([data-state=selected]) code{background:var(--spot);color:var(--on-spot)}
/* The switcher. It stays where it is while the page behind it changes. */
.looks{position:fixed;z-index:8;left:50%;bottom:max(12px,env(safe-area-inset-bottom));translate:-50% 0;display:flex;gap:2px;max-width:calc(100vw - 16px);padding:5px;background:var(--panel);color:var(--fg);border:1px solid var(--rest);border-radius:calc(var(--corner) + 5px);view-transition-name:switcher}
/* In sight at once, so that it can take the focus, and out of it only once it has faded. */
.looks,.folded-looks{transition:opacity 200ms var(--out),transform 200ms var(--out),visibility 0s}
/* While somebody reads, it waits in the corner, where no line of text ends. */
.folded-looks{position:fixed;z-index:8;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:52px;height:52px;padding:0;background:var(--panel);color:var(--fg);border:1px solid var(--rest);border-radius:calc(var(--corner) + 5px);font-size:16px;font-weight:600;view-transition-name:switcher-folded}
.folded-looks b{display:none;font-weight:600}
.folded .looks{visibility:hidden;opacity:0;transform:translateY(16px);transition-delay:0s,0s,200ms}
html:not(.folded) .folded-looks{visibility:hidden;opacity:0;transform:scale(.8);transition-delay:0s,0s,200ms}
@media (max-width:1599px){.down .folded-looks:not(:focus-visible){opacity:0;transform:translateY(16px);pointer-events:none}}
@media (min-width:1440px){.folded-looks{padding:0 9px}.folded-looks b{display:block}}
.look{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 15px;border:0;border-radius:var(--corner);background:none;font-size:16px;font-weight:600;white-space:nowrap;transition:transform 160ms var(--out)}
.look i,.folded-looks i{flex:none;width:18px;height:18px;border-radius:50%;border:1px solid var(--look-line,var(--rest));background:radial-gradient(circle,var(--look-spot,var(--fg)) 0 3.5px,var(--look-bg,var(--panel)) 4.1px)}
.look[aria-pressed=true],.look[data-on]{background:var(--fg);color:var(--bg)}
.more{position:fixed;inset:auto auto calc(max(12px,env(safe-area-inset-bottom)) + 64px) 50%;translate:-50% 0;margin:0;width:min(440px,calc(100vw - 24px));padding:8px;background:var(--panel);color:var(--fg);border:1px solid var(--rest);border-radius:calc(var(--corner) + 5px);view-transition-name:more-looks}
.more:popover-open{display:grid;grid-template-columns:1fr 1fr;gap:2px}
.more .look{justify-content:flex-start}
.more .look:last-child{grid-column:1/-1}
@media (hover:hover){.top nav a:hover{text-decoration-color:currentColor}.look:not([aria-pressed=true],[data-on]):hover{background:color-mix(in oklab,var(--fg),transparent 88%)}.button:not(.main):hover{background:color-mix(in oklab,var(--fg),transparent 92%)}.button.main:hover,.cmd button:hover{background:color-mix(in oklab,var(--fg),var(--bg) 14%)}}
@media (max-width:560px){body{font-size:17px}.look{padding-inline:10px;gap:6px;font-size:15px}.look i{width:16px;height:16px}.top nav{font-size:16px}}
@media (max-width:360px){.looks .look{padding-inline:6px;gap:5px;font-size:14px}.looks [data-more] i{display:none}.top nav a[href="/guides"]{display:none}}
.foot{margin-top:clamp(56px,10vh,110px);padding-block:28px 36px;font-size:16px;color:var(--muted)}
.foot nav{display:flex;flex-wrap:wrap;gap:0 26px;color:var(--fg)}
.foot nav a{display:inline-flex;align-items:center;min-height:44px}
.foot p{max-width:74ch;margin-top:10px}
@media (prefers-reduced-motion:reduce){*,::before,::after{transition:none!important}}
@media print{.looks,.folded-looks,.more{display:none}}
`;

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

const look = (id: string, name: string) => `<button class="look" type="button" data-wear="${id}" aria-pressed="false"><i data-look="${id}"></i>${name}</button>`;
const LEADS = LOOKS.filter((l) => "lead" in l);
const SWITCHER = `<div class="looks js-only" role="group" aria-label="Look of this site">
${LEADS.map((l) => look(l.id, l.name)).join("")}<button class="look" type="button" popovertarget="more-looks" data-more><i></i>More looks</button>
</div>
<button class="folded-looks js-only" type="button" data-unfold aria-label="Looks of this site" title="Looks"><i></i><b>Looks</b></button>
<div class="more" id="more-looks" popover role="group" aria-label="More looks">${LOOKS.filter((l) => !LEADS.some((x) => x.id === l.id)).map((l) => look(l.id, l.name)).join("")}${look(AUTO, "Same as this computer")}</div>`;

const top = (at?: Doc["at"]) => `<header class="in top"><a class="mark" href="/">${MARK}agentmon</a><nav aria-label="Site"><a href="/guides"${at === "guides" ? ' aria-current="page"' : ""}>Guides</a><a href="/spend">Dashboard</a><a href="${GITHUB_REPO}">Source</a></nav></header>`;

export function document(d: Doc): Omit<Page, "status"> {
  const style = `${THEME_CSS}${STYLE}${d.style ?? ""}`;
  const scripts = [THEME_SCRIPT, ...(d.scripts ?? [])];
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(d.title)}</title>
<meta name="description" content="${esc(d.description)}">
${d.listed ? `<link rel="canonical" href="${esc(d.url ?? "")}">` : `<meta name="robots" content="noindex">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="agentmon">
<meta property="og:title" content="${esc(d.title)}">
<meta property="og:description" content="${esc(d.description)}">
${d.url ? `<meta property="og:url" content="${esc(d.url)}">\n` : ""}${
    d.image
      ? `<meta property="og:image" content="${esc(d.image.url)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(d.image.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(d.image.url)}">
<meta name="twitter:image:alt" content="${esc(d.image.alt.slice(0, 420))}">\n`
      : `<meta name="twitter:card" content="summary">\n`
  }<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/onest.woff2" as="font" type="font/woff2" crossorigin>
<style>${style}</style>
<script>${THEME_SCRIPT}</script>
<script type="module" src="/app/${d.app ?? "looks"}.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
${top(d.at)}
${d.body}
${SWITCHER}
</body>
</html>
`;
  return {
    html,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; style-src ${hash(style)}; script-src 'self' ${scripts.map(hash).join(" ")}; img-src 'self'${d.reads ? " blob:; worker-src 'self'" : ""}; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "x-content-type-options": "nosniff",
    },
  };
}

/** The links at the end of a page, and what has to be said about it. */
export const foot = (...lines: string[]) => `<footer class="in foot"><nav aria-label="More"><a href="/">agentmon</a><a href="/guides">Guides</a><a href="/spend">Dashboard</a><a href="${GITHUB_REPO}">Source</a></nav>${lines.map((l) => `<p>${l}</p>`).join("")}</footer>`;

/** A headline breaks where it is told to, so that it is as high in one typeface as in another. */
export const lines = (...l: string[]) => l.map((t) => `<span>${t}</span>`).join(" ");

/** A command to take along. */
/** An option stays in one piece where a narrow page has to break the line. */
export const command = (text: string, id = "") => `<span class="cmd"><code${id && ` id="${id}"`}>${esc(text).replace(/--[\w-]+/g, "<span>$&</span>")}</code><button class="js-only" type="button" data-copy>Copy</button></span>`;

/** A long name breaks after an underscore before it breaks anywhere else. */
export const breakable = (text: string) => esc(text).replace(/_/g, "_<wbr>");

/** The line in full, with the year inside its link cut short for the eye. What is copied or selected is all of it. */
const short = (prompt: string) => esc(prompt).replace(/(\/y\/)([\w-]{6})([\w-]{34,})/, '$1$2<span class="rest">$3</span>');

export const ACTION_STYLE = `
.do{max-width:760px}
.do>*+*{margin-top:12px}
.do .far{display:none}
@media (pointer:coarse),(max-width:720px){.do .far{display:block}.do button.far{display:flex}.do .button{width:100%}.do #copy{background:none;color:var(--fg)}}
.why{max-width:62ch;font-size:16px;color:var(--muted)}
#said{font-weight:640}
#line{padding:14px 16px;border:1.5px solid var(--fg);border-radius:var(--corner);background:var(--panel);font:400 14px/1.55 var(--mono);overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}
.rest{font-size:0}.rest::before{content:"…";font-size:14px}
`;

/** The one thing to do on a page about a year: a line for somebody's own agent. Comes with COPY_SCRIPT. */
export function action(label: string, prompt: string): string {
  return `<div class="do">
<p class="far">Yours is made where your coding agent is, on your computer.</p>
<button class="far button main" id="send" type="button">Send this page to my computer</button>
<button class="button main" id="copy" type="button">${breakable(label)}</button>
<p id="said" role="status">Copies this line${prompt.includes("/y/") ? ", with the whole link," : ""} to paste into Claude Code, Codex or OpenCode:</p>
<p id="line">${short(prompt)}</p>
<p class="why">It runs agentmon, a free tool that counts the logs your coding agent already keeps on your computer. Running it uploads nothing. <a href="${GITHUB_REPO}">Read the source</a></p>
<script>${COPY_SCRIPT}</script>
</div>`;
}
