// What every page we serve as plain HTML has in common: the paper, the type, the head
// of the document and the one thing to do. No framework, and no inline styles or
// handlers: the style and the scripts are named by hash in the policy, so nothing else
// could run here even if something else got in.

import { createHash } from "node:crypto";

import { escapeXml as esc } from "../cards/frame";
import { GITHUB_REPO } from "../links";
import { COPY_SCRIPT } from "./motion";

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
  /** Colours first, since custom properties cannot go in a style attribute under this policy; then what only this page needs. */
  style: string;
  /** Scripts already in the body, for the policy. */
  scripts: string[];
  body: string;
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
.do button{min-height:60px;padding:10px 24px;overflow-wrap:anywhere;text-wrap:balance;border:2px solid var(--ink);border-radius:8px;background:var(--ink);color:var(--paper);transition:transform 140ms cubic-bezier(.23,1,.32,1)}
.do button:active{transform:scale(.98)}
.do .far{display:none}
@media (pointer:coarse),(max-width:720px){.do .far{display:block}.do button{display:block;width:100%;padding-inline:12px}.do #copy{background:none;color:var(--ink)}}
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
.off{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (max-width:720px){
.wide{display:none}.narrow{display:block}
}
@media (prefers-reduced-motion:reduce){.do button{transition:none}}
`;

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

export function document(d: Doc): Omit<Page, "status"> {
  const style = `${STYLE}${d.style}`;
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
<link rel="preload" href="/fonts/bricolage-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/bricolage-500.woff2" as="font" type="font/woff2" crossorigin>
<style>${style}</style>
</head>
<body>
${d.body}
<script>${COPY_SCRIPT}</script>
</body>
</html>
`;
  return {
    html,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; style-src ${hash(style)}; script-src ${[...d.scripts, COPY_SCRIPT].map(hash).join(" ")}; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "x-content-type-options": "nosniff",
    },
  };
}

export const colours = (p: { paper: string; ink: string }) => `--paper:${p.paper};--ink:${p.ink}`;

/** A long name breaks after an underscore before it breaks anywhere else. */
export const breakable = (text: string) => esc(text).replace(/_/g, "_<wbr>");

/** The line in full, with the year inside its link cut short for the eye. What is copied or selected is all of it. */
const short = (prompt: string) => esc(prompt).replace(/(\/y\/)([\w-]{6})([\w-]{34,})/, '$1$2<span class="rest">$3</span>');

/** The one thing to do here. */
export function action(label: string, prompt: string): string {
  return `<div class="do">
<p class="far">Yours is made where your coding agent is, on your computer.</p>
<button class="far" id="send" type="button">Send this page to my computer</button>
<button id="copy" type="button">${breakable(label)}</button>
<p id="said" role="status">Copies this line${prompt.includes("/y/") ? ", with the whole link," : ""} to paste into Claude Code, Codex or OpenCode:</p>
<p id="line">${short(prompt)}</p>
<p class="why">It runs agentmon, a free tool that counts the logs your coding agent already keeps on your computer. Running it uploads nothing. <a href="${GITHUB_REPO}">Read the source</a></p>
</div>`;
}
