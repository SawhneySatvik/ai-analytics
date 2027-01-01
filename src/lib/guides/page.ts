// Three short guides, each for one question. Everything in them that is a command is run
// by cli/test/guides.test.ts, and what they show as printed comes out of that run.
//
// Handing over works the same way between all the agents, so it has one page, with what
// is different for each pair.

import { escapeXml as esc } from "../cards/frame";
import { said } from "../landing/said";
import { dayIndex } from "../landing/words";
import pictures from "../landing/pictures.json";
import { unpack, type PackedYear } from "../picture/year";
import { howToRead, PICTURE_STYLE, yearFigure } from "../share/picture";
import { command, document, foot, lines, type Page } from "../share/shell";
import { SITE_URL } from "../site";
import shown from "./shown.json";

export type GuideId = "switch" | "ask" | "test-address";
interface Guide {
  id: GuideId;
  /** Where broken lines may break. */
  title: string[];
  /** For a tab, a search engine and a link. */
  name: string;
  about: string;
  command: string;
}
export const GUIDES: Guide[] = [
  { id: "switch", title: ["Take a session", "to another agent"], name: "From Claude Code to Codex, and back", about: "One agent is out of tokens, or stuck. The next one gets a brief of the session, and carries on.", command: "npx agentmon handoff --to codex" },
  { id: "ask", title: ["Ask your", "past sessions"], name: "Ask your past sessions", about: "You told one of your agents why, months ago. Ask, and get the exact words, the day and the session.", command: 'npx agentmon ask "why did we drop redis"' },
  { id: "test-address", title: ["Test your AI app", "with Codex or OpenCode"], name: "Test your AI app with Codex or OpenCode", about: "While you build, your app asks an address on your own computer, and an agent you already have answers.", command: "npx agentmon serve" },
];

const ana = pictures.ana as unknown as PackedYear;
const year = unpack(ana);
const c = (text: string) => `<code>${esc(text)}</code>`;

/** What a terminal shows, with what is quoted and where it is from easy to find. */
function terminal(typed: string, text: string, label: string, under: string): string {
  // A block ends its own line, so the break around it is not written a second time.
  const lit = esc(text.trimEnd())
    .replace(/\n?((?:^&gt;.*\n?)+)/gm, (_, quote: string) => `<span class="q">${quote.trimEnd()}</span>`)
    .replace(/(^|>)(\[(?:claude|codex|opencode) [^\]]+\])/gm, "$1<b>$2</b>");
  return `<figure class="printed"><pre tabindex="0" role="region" aria-label="${esc(label)}"><span class="typed">$ ${esc(typed)}</span>\n\n${lit}</pre><figcaption class="soft">${under}</figcaption></figure>`;
}

const part = (title: string, ...body: string[]) => `<section><h2>${title}</h2>${body.map((b) => (b.startsWith("<") ? b : `<p>${b}</p>`)).join("")}</section>`;
const list = (...items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

const INVENTED = "From the invented logs of an invented shop. This is what the command printed for them.";
const ALLOW = (what: string) =>
  part(
    "The first time, it asks you",
    command("npx agentmon handoff on"),
    `${what} is off until you allow it, for each project, by typing its name in a terminal of your own. An agent cannot do that for you.`,
  );
const TOOLS = (say: string) =>
  part(
    "From inside an agent",
    "Add agentmon’s tools once:",
    command("claude mcp add --transport stdio --scope user agentmon -- npx -y agentmon@latest mcp"),
    command("codex mcp add agentmon -- npx -y agentmon@latest mcp"),
    `${say} It works only in projects where you have allowed it.`,
  );

const BODY: Record<GuideId, { example: string; parts: string[]; picture?: string }> = {
  switch: {
    example: terminal("npx agentmon handoff --to codex", shown.handoff, "A whole brief, and the question before Codex starts", INVENTED),
    parts: [
      ALLOW("Handing over"),
      part(
        "What goes along",
        list(
          "What you asked for, in your own words, each with its day and time.",
          "What an agent asked you, and what you answered. If you decided otherwise since, in another session, it says so.",
          "The files it changed, the commands it ran, and how the tests ended.",
          "What failed, what is still open on the to-do list, and git as it is now.",
        ),
        `That is up to about 2,000 tokens. ${c("npx agentmon handoff --tokens 4000")} gives a long session more room. No model writes it: every line is quoted from the log, or worked out from it.`,
      ),
      part(
        "What stays behind",
        list(
          "The agent’s reasoning, and most of what its tools printed.",
          "Pictures you sent, and what helper agents did beyond what was written about them. The brief says when there were any.",
          "Keys and passwords, where agentmon recognizes them. It cannot recognize them all, so read the brief.",
          "Settings, permissions, skills and MCP servers. The next agent has its own.",
        ),
        "The old session stays as it was. The last line of the brief is the command that opens it again.",
      ),
      part(
        "Claude Code to Codex",
        command("npx agentmon handoff --to codex"),
        "Codex gets the brief as its first message. The title of the session goes along, and a plan that you agreed to.",
        `Codex reads ${c("AGENTS.md")} and not ${c("CLAUDE.md")}. If your rules are only in the second, tell Codex to read it, or copy them over.`,
      ),
      part(
        "Codex to Claude Code",
        command("npx agentmon handoff --to claude"),
        "It takes the last session of Codex or OpenCode. Codex’s logs have no titles and do not mark a plan, so the brief starts with the first thing you asked.",
        `Claude Code reads ${c("AGENTS.md")} only where there is no ${c("CLAUDE.md")}. If you have both, a line that says ${c("@AGENTS.md")} in the second brings in the first.`,
      ),
      part(
        "Either one to OpenCode",
        command("npx agentmon handoff --to opencode"),
        `OpenCode reads ${c("AGENTS.md")}, and ${c("CLAUDE.md")} in a folder without one, so your rules mostly come along by themselves.`,
      ),
      part(
        "Another session than the last one",
        command("npx agentmon handoff list"),
        `This lists the sessions of the project, and ${c("--session")} with the start of an id takes that one. ${c("npx agentmon handoff --from codex")} takes the last one of Codex. Only to read the brief, type ${c("npx agentmon handoff")}, and no agent starts.`,
      ),
      TOOLS("Then open the other agent in the same folder and say: “Pick up what Claude did here.”"),
      part("Where the text goes", "The brief is made on your computer. agentmon sends it nowhere and keeps no copy. The agent that gets it sends it to the company behind its model: OpenAI for Codex, Anthropic for Claude Code, Google for Antigravity, and for OpenCode whichever one it is set to. So text from a Claude Code session can reach OpenAI. Before agentmon starts an agent, you see the whole brief and are asked. An agent that you tell to pick up the work gets it at once."),
      part("Turn it off", command("npx agentmon handoff off"), "This ends it for the project you are in, and searching its past sessions too."),
    ],
  },
  ask: {
    picture: yearFigure(year, { stage: "hero", glow: said.asked[0].answers.map((a) => dayIndex(year, a.date)), label: `Ana’s invented year. ${said.asked[0].answers.length} days stand out: the ones with an answer to “${said.asked[0].question}”`, still: { src: "/example/sky-model.svg", w: 1440, h: 560 } }),
    example: terminal('npx agentmon ask "why did we drop redis"', shown.ask, "Two answers, and what was searched", INVENTED),
    parts: [
      ALLOW("Searching"),
      part("See what was said around it", command("npx agentmon ask --open 7f3a21@16:20"), "Each answer comes with the command that opens its place. A brief names its places in the same way, and they open like this too.", terminal("npx agentmon ask --open 7f3a21@16:20", shown.open, "The place of the first answer, with what was said before and after", "The whole of that session, since it is a short one.")),
      part(
        "Ask so that it finds something",
        "It is a search for words, and no model takes part. So use words that somebody would have said at the time.",
        list(
          `Words in quotation marks are found exactly as they are: ${c("npx agentmon ask '\"cold after every deploy\"'")}`,
          `Only what one agent’s sessions hold: ${c("npx agentmon ask redis --from codex")}`,
          `Only what was said since a day, a month or a year: ${c("npx agentmon ask redis --since 2026-10")}`,
        ),
        "When nothing fits, it says so, and says what it searched.",
      ),
      part(
        "What it looks through",
        "What you typed, your answers to an agent’s questions, plans you agreed to, and what the agents wrote to you. Every session of Claude Code, Codex and OpenCode in this project counts, as long as its log is still on your computer.",
        "It does not look through commands, files or reasoning. It finds what was said, which may not be so any more.",
      ),
      TOOLS("Then an agent can look for itself before it asks you something you have answered already."),
      part("What you keep typing", command("npx agentmon repeats"), `The same permission covers this. It lists instructions you typed in three sessions or more, with a line for each that you can put into ${c("CLAUDE.md")} or ${c("AGENTS.md")}. agentmon does not write to those files.`),
      part("Where the text goes", "In your own terminal, nowhere. The logs are read each time, and agentmon keeps no index, no question and no answer. If an agent asks, what it finds becomes part of its conversation and goes to the company behind its model. Keys and passwords are taken out where agentmon recognizes them."),
      part("Turn it off", command("npx agentmon handoff off"), "This ends searching and handing over for the project you are in."),
    ],
  },
  "test-address": {
    example: terminal("npx agentmon serve", shown.serve, "What it says when it starts", "Printed for two invented accounts. Yours lists the models you have."),
    parts: [
      part(
        "Point your app at it",
        `<pre class="code" tabindex="0" aria-label="Code"><code>${esc(`const client = new OpenAI({
  baseURL: "http://127.0.0.1:4479/v1",
  apiKey: process.env.AGENTMON_KEY,
});
const answer = await client.chat.completions.create({
  model: "codex/gpt-5.5",
  messages: [{ role: "user", content: "Say hello." }],
});`)}</code></pre>`,
        `The key is in ${c("~/.agentmon/serve-token")}, which only your account can read. Put it where your app keeps its settings, as ${c("AGENTMON_KEY")}.`,
      ),
      part("Or ask without an app", command(`curl http://127.0.0.1:4479/v1/chat/completions -H "Authorization: Bearer $(cat ~/.agentmon/serve-token)" -d '{"model": "codex/gpt-5.5", "messages": [{"role": "user", "content": "Say hello."}]}'`)),
      part(
        "What works",
        list(`${c("/v1/models")} lists the models of the agents that are installed and signed in.`, `${c("/v1/chat/completions")} answers with text, at once or as a stream, with your system message and the turns before.`, `An answer says how many tokens it took. A stream does when your app asks for it, with ${c("include_usage")} in ${c("stream_options")}. They show up in your dashboard.`),
      ),
      part(
        "What does not",
        list(
          `Tools, pictures, ${c("temperature")} and ${c("max_tokens")}. The agents have no setting for them, so a request with one is refused, and the answer says which.`,
          "Requests from a web page. Ask from your app’s server.",
          "Your files and instructions. Each request starts the agent’s own program in an empty folder, without tools.",
          "Windows, for now.",
        ),
        `Claude Code does not answer here unless you turn it on, and ${c("npx agentmon serve --help")} says why.`,
      ),
      part("Where the text goes", "Only the address is on your computer. The agent sends your prompt to the company behind the model, and it counts against your plan, or your API bill if the agent is set up that way. The start says which. agentmon notes how much each answer used, and no prompt and no answer. It never reads a login: the agent’s own program signs in."),
      part("Before others use your app", `This is for your own testing. An app that you give to others needs API keys of its own. The code stays as it is: change the address, the key and the name of the model.`),
      part("Turn it off", `Press Ctrl-C. Nothing goes on running. To make the key useless, delete ${c("~/.agentmon/serve-token")}, and the next start makes a new one.`),
    ],
  },
};

const STYLE = `${PICTURE_STYLE}
.guide h1{--h:clamp(38px,5.6vw,84px)}
.guide h2{--h:clamp(25px,2.3vw,33px);text-wrap:balance}
.guide .lead{max-width:38ch;margin:clamp(14px,2.2vh,24px) 0 clamp(18px,3vh,30px);font-size:clamp(19px,1.55vw,23px);line-height:1.4}
.guide .year-pic{height:clamp(240px,42svh,460px);pointer-events:none}
@media (min-width:1000px){.guide .year-pic{height:clamp(360px,62svh,640px);margin-top:max(-26svh,-250px)}.open{position:relative;z-index:1}}
.open{padding-top:clamp(12px,4vh,48px)}
.open .soft{max-width:62ch;margin-top:14px;font-size:16px}
.cmd{max-width:100%}.cmd code{min-width:0}
.body{display:grid;gap:clamp(28px,5vh,56px) clamp(36px,5vw,88px);margin-top:clamp(28px,5vh,56px)}
.parts{min-width:0;max-width:62ch}
.parts section+section{margin-top:clamp(36px,5.6vh,60px)}
.parts section>*+*{margin-top:14px}
.parts ul{display:grid;gap:9px;padding-left:1.15em}
.parts li::marker{color:var(--spot)}
.printed{min-width:0}.parts .printed{margin-top:20px}
.printed pre,.code{margin:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:min(var(--corner),14px)}
.printed pre{max-height:min(66svh,640px);padding:20px 22px 24px;background:var(--fg);color:var(--bg);font:500 14px/1.6 var(--mono);overscroll-behavior:contain}
.printed pre:focus-visible{outline-offset:-6px;outline-color:var(--bg)}
.printed .typed{font-weight:700}
.printed b{font-weight:500;opacity:.86}
.printed .q{display:block;margin:0 -8px;padding:0 8px;background:color-mix(in oklab,var(--bg),transparent 88%)}
.printed figcaption{margin-top:10px;font-size:16px}
.code{padding:16px 18px;border:1.5px solid var(--fg);background:var(--panel);font:500 15px/1.65 var(--mono)}
.code code{font:inherit}
.next{margin-top:clamp(56px,10vh,110px);padding-top:28px;border-top:1.5px solid var(--fg)}
.all{margin-top:clamp(20px,4vh,40px)}
.all li{display:grid;gap:10px clamp(28px,5vw,80px);padding-block:clamp(22px,3.6vh,38px);border-top:1.5px solid var(--fg);align-items:center}
.all,.next ul{list-style:none;padding:0}
.all h2{--h:clamp(28px,3.4vw,50px)}
.all a,.next a{text-decoration-color:var(--spot);text-decoration-thickness:.06em}
.all p{max-width:46ch;margin-top:10px}
.next ul{display:flex;flex-wrap:wrap;gap:4px 36px}
.next a{display:inline-flex;align-items:center;min-height:44px;font-weight:600;font-size:20px;text-decoration-thickness:2px}
@media (min-width:1000px){.body{grid-template-columns:minmax(0,1fr) minmax(0,1.06fr);align-items:start}.body>.printed{position:sticky;top:24px;grid-column:2;grid-row:1}.printed pre{max-height:calc(100svh - 190px)}.all li{grid-template-columns:minmax(0,1fr) auto}.all .cmd{justify-self:end}}
@media (max-width:560px){.cmd code{padding-inline:14px;font-size:15px}.printed pre{padding:16px;font-size:13px;max-height:60svh}.code{font-size:13.5px;padding:14px}}
`;

function respond(o: { path: string; title: string; description: string; body: string }): Page {
  const { html, headers } = document({
    title: o.title,
    description: o.description,
    url: `${SITE_URL}${o.path}`,
    image: { url: `${SITE_URL}/preview/model.png`, alt: "Start in Claude Code. Finish in Codex. Under it an invented year as a city, a building for each day." },
    listed: true,
    at: "guides",
    style: STYLE,
    body: o.body,
  });
  return { status: 200, html, headers };
}

const FOOT = foot("The sessions, the people and the key in these examples are invented.", "What is said here about the files that each agent reads was true in their own documents on 1 January 2027.", "Not made by or affiliated with Anthropic, OpenAI or OpenCode.");

/** One guide, or the list of them. */
export function guidePage(which: GuideId | null): Page {
  if (!which)
    return respond({
      path: "/guides",
      title: "Guides to agentmon",
      description: GUIDES.map((g) => `${g.name}.`).join(" "),
      body: `<main id="main" class="guide"><div class="in open"><h1>${lines("What do you", "want to do?")}</h1>
<ol class="all">${GUIDES.map((g) => `<li><div><h2><a href="/guides/${g.id}">${lines(...g.title)}</a></h2><p>${g.about}</p></div>${command(g.command)}</li>`).join("")}</ol>
<p class="soft">Each takes one command, in the folder of your project. You need Node 22.15 or later. If you have used agentmon before, write ${c("npx agentmon@latest")} once, and you have the newest.</p></div></main>
${FOOT}`,
    });
  const g = GUIDES.find((x) => x.id === which)!;
  const { example, parts, picture } = BODY[which];
  return respond({
    path: `/guides/${g.id}`,
    title: `${g.name} · agentmon`,
    description: g.about,
    body: `<main id="main" class="guide">
<div class="in open"><h1>${lines(...g.title)}</h1><p class="lead">${g.about}</p>${command(g.command)}</div>
${picture ? `${picture}<div class="in"><p class="soft">Ana’s invented year, and the days that hold the answer. ${howToRead(year)}</p></div>` : ""}
<div class="in body">${example}<div class="parts">${parts.join("\n")}</div></div>
<nav class="in" aria-label="Other guides"><div class="next"><ul>${GUIDES.filter((x) => x !== g).map((x) => `<li><a href="/guides/${x.id}">${x.name}</a></li>`).join("")}</ul></div></nav>
</main>
${FOOT}`,
  });
}
