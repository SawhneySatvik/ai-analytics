// The page for an address that the site does not have.

import { command, document, foot, lines, MARK, type Page } from "./shell";

const STYLE = `
.lost{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:28px clamp(28px,6vw,96px);padding-top:clamp(28px,12vh,140px)}
.lost>div{padding-bottom:clamp(20px,5vh,52px)}
.lost svg{width:clamp(120px,24vw,360px);color:var(--spot);margin-bottom:-1.5px}
.lost h1{--h:clamp(38px,6vw,92px)}
.lost p{max-width:40ch;margin-top:clamp(14px,2.4vh,24px);font-size:20px}
.ways{border-top:1.5px solid var(--fg);padding-block:20px;display:flex;flex-wrap:wrap;gap:12px 28px;align-items:center}
.ways a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
@media (max-width:720px){.lost{grid-template-columns:minmax(0,1fr);padding-top:20px}.lost svg{justify-self:end}}
`;

export function lostPage(): Page {
  const { html, headers } = document({
    title: "There is no page here · agentmon",
    description: "This address leads nowhere.",
    style: STYLE,
    body: `<main id="main"><div class="in lost"><div><h1>${lines("There is", "no page here.")}</h1><p>The address may have a letter too many, or the page has moved.</p></div>${MARK}</div>
<div class="in"><nav class="ways" aria-label="Where to go"><a href="/">Front page</a><a href="/guides">Guides</a><a href="/year">Your year</a>${command("npx agentmon")}</nav></div></main>
${foot("Not made by or affiliated with Anthropic, OpenAI or OpenCode.")}`,
  });
  return { status: 404, html, headers };
}
