// The front page: ten scenes, each with something that moves because it explains something.
//
// All of it is here as plain HTML first, with its finished state as what is seen, so it can
// be read and its commands copied without any script. src/site/main.ts then draws the
// city and answers the controls, and src/site/scenes.ts, which comes later, moves it.

import { escapeXml as esc } from "../cards/frame";
import { GITHUB_REPO } from "../links";
import { unpack, type PackedYear } from "../picture/year";
import { PREVIEWS, type Preview } from "../previews";
import { howToRead } from "../share/picture";
import { command, document, foot, lines, MARK, type Page } from "../share/shell";
import { SITE_URL } from "../site";
import { lookOf, LOOKS, type LookId } from "../themes";
import pictures from "./pictures.json";
import { POSTERS } from "./posters";
import { said } from "./said";
import { LANDING_STYLE } from "./style";
import { AGENTS, dayText, INVENTED, modelRows, nameOf, sumOf } from "./words";

const ana = (pictures as unknown as Record<string, PackedYear>).ana;
const year = unpack(ana);

/** Nothing in it can end the script it is in. */
const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/** An agent's name in the headline is a control. Under it is an ordinary select, so keys and phones work as they always do. */
const pick = (end: "from" | "to", chosen: string) =>
  `<span class="pick"><span data-${end} aria-hidden="true">${nameOf(chosen)}</span><select class="js-only" data-pick="${end}" aria-label="${end === "from" ? "The agent you start in" : "The agent you finish in"}">${AGENTS.map((a) => `<option value="${a.id}"${a.id === chosen ? " selected" : ""}>${a.name}</option>`).join("")}</select><span class="off no-js">${nameOf(chosen)}</span>.</span>`;

/** No agent runs on a phone, so there is no folder to open there. The page goes to where they are. */
const openFolder = (kind = "") => `<a class="button${kind}" href="/spend" data-open><span class="here">See my own year</span><span class="away">Send to my computer</span></a>`;

const HERO = `<section class="beat first" aria-labelledby="title">
<div class="in say">
<h1 id="title">${lines(`Start in ${pick("from", "claude")}`, `Finish in ${pick("to", "codex")}`)}</h1>
<p class="lead">agentmon reads the sessions your coding agents already keep on your computer, so that the next one can <a href="#handoff">carry on where the last one stopped</a>.</p>
<div class="do">${command("npx agentmon", "command")}${openFolder()}</div>
<p class="soft what"><span class="roomy">Shows your own days in the terminal. No account.</span> The year below is invented.</p>
</div>
</section>`;

const YOURS = `<section class="beat yours" id="year" aria-labelledby="year-title">
<canvas class="own" aria-hidden="true"></canvas>
<div class="in say">
<h2 id="year-title">${lines("Every day", "you worked", `is a <span class="reads"><span class="city">building.</span><span class="creature">bar.</span><span class="roll">column.</span></span>`)}</h2>
<div class="facts">
<p class="lead"><span data-whose>An invented example, Ana’s year:</span> <b data-sum>${sumOf(year)}</b>.</p>
<p class="soft" data-how>${howToRead(year)}</p>
</div>
<div class="do">${openFolder(" main")}<p class="soft" data-promise><span class="here">Counted from your .claude or .codex folder, in this browser. Nothing is uploaded.</span><span class="away">Sends yourself this page’s address. Your logs are on the computer you code on.</span></p><a class="button main" href="/spend" data-more-of hidden>See all of it</a><button class="button" type="button" data-forget hidden>Forget it</button></div>
<div class="whose js-only">
<fieldset class="set" data-people><legend class="off">Whose year</legend>${INVENTED.map((p, i) => `<label><input type="radio" name="who" value="${p.id}"${i ? "" : " checked"}><span>${p.name}<i>, ${p.about}</i></span></label>`).join("")}<label hidden data-own><input type="radio" name="who" value="own"><span>Yours</span></label></fieldset>
</div>
<div class="walk js-only">
<label for="day">Walk through the year</label>
<input id="day" type="range" min="0" max="${year.days.length - 1}" value="${year.days.length - 1}">
<output for="day" data-day aria-live="off">${esc(dayText(year, year.days.length - 1))}</output>
</div>
<div class="reading" data-reading hidden><p data-far aria-hidden="true"></p><span class="off" role="status" data-far-said></span><progress max="1" aria-label="Reading your folder"></progress><button class="button" type="button" data-stop>Stop</button></div>
<div class="aside" data-aside role="status"></div>
</div>
</section>`;

const [first] = said.asked;
const [answer] = first.answers;
const ASK = `<section class="beat asked" id="ask" aria-labelledby="ask-title">
<div class="hold">
<canvas class="own" aria-hidden="true"></canvas>
<div class="in say">
<h2 id="ask-title">${lines("Your agents already", "know this. Now they", "can tell each other.")}</h2>
<p class="typed" data-typed aria-hidden="true">${esc(first.question)}</p>
<div class="questions js-only" role="group" aria-label="Questions">${said.asked.map((q, i) => `<button type="button" data-question="${i}" aria-pressed="${!i}">${esc(q.question)}</button>`).join("")}</div>
<p class="soft">Invented questions and answers.</p>
</div>
<div class="also" data-also aria-hidden="true"></div>
<figure class="said" data-said>
<div role="status">
<figcaption data-who>${esc(answer.who)}</figcaption>
<p class="of" data-of${answer.question ? "" : " hidden"}>${esc(answer.question ?? "")}</p>
<blockquote data-quote>${esc(answer.quote)}</blockquote>
<p class="source"><code data-source>${esc(answer.source)}</code></p>
</div>
<button class="js-only" type="button" data-next>Next answer</button>
</figure>
</div>
</section>`;

const ASK_NOTES = `<section class="in asking" aria-label="Asking your own sessions">
${command('npx agentmon ask "why did we drop redis"')}
<div>
<p>It looks through this project’s sessions of Claude Code, Codex and OpenCode that are still on your computer, and gives you the exact words with the agent, the day and the session. It also says what it searched: “${esc(first.searched)}”</p>
<p>It is off until you allow it for a project. agentmon uploads nothing, but an agent that asks sends what it reads to the company behind its model. <a href="/guides/ask">How to ask</a></p>
<p class="soft">This page only counts a folder you open. To search it, use the command.</p>
</div>
</section>`;

const { repeat } = said;
/** A brief, as the next agent gets it. Every line is out of agentmon's own code (scripts/gen-said.ts). */
const sheet = () => {
  const b = said.briefs.claude;
  const [before, secret] = b.then.split(/(?=\[removed: )/);
  const line = (label: string, text: string, kind = "") => `<div${kind}><dt>${label}</dt><dd>${text}</dd></div>`;
  return `<dl class="sheet" data-sheet>
<div class="top-line"><dt>The brief</dt><dd><code data-brief-from>${esc(b.from)}</code></dd></div>
${line("You asked", esc(b.asked))}
${line("Then", `${esc(before)}<span class="bar" data-bar>${esc(secret.slice(1, -1))}</span>`)}
${line("Decided", `${esc(b.decided[0])} <b>${esc(b.decided[1])}.</b>`)}
${line("Changed", b.changed.map((c) => `<code>${esc(c)}</code>`).join("<br>"))}
${line("Tests", `<code>${esc(b.ran[1])}</code>`)}
${line("Left to do", esc(b.left.replace(/^\[to do\] /, "")), ' class="left"')}
</dl>`;
};

const HANDOFF = `<section class="pass" id="handoff" aria-labelledby="handoff-title">
<div class="hold">
<div class="in head"><h2 id="handoff-title">${lines("Stop explaining", "your project twice.")}</h2><p class="lead">agentmon finds what you keep typing, and offers it as one line for your rules. And it turns a session you stopped into a brief for the next agent.</p></div>
<div class="in stage">
<div class="again">
<ul class="slips">${repeat.typed.map((t) => `<li><q>${esc(t.text)}</q><code>${esc(t.source)}</code></li>`).join("")}</ul>
<p class="kept"><b>${esc(repeat.line)}</b><span>Typed in three sessions. agentmon finds it and offers the line. You put it in <code>CLAUDE.md</code> and <code>AGENTS.md</code>.</span></p>
</div>
<div class="carry">
<div class="win" data-from-win><h3 data-from>${nameOf("claude")}</h3><p class="you">${esc(said.briefs.claude.asked)}</p><p>Rounding is half up now. One test still fails: an expired code is accepted.</p><p class="soft">17 Dec, 15:37. The session ends here.</p></div>
${sheet()}
<span class="carrier" aria-hidden="true"><i></i>${MARK}</span>
<div class="win" data-to-win><h3 data-to>${nameOf("codex")}</h3><p class="got">The brief</p><p>An expired code has to show an error, and one test still fails for it. I start in src/checkout.ts.</p><p class="soft">An example reply.</p></div>
</div>
</div>
</div>
</section>
<section class="in versus" aria-labelledby="versus-title">
<h3 id="versus-title">The same request, the next morning.</h3>
<div class="two">
<div class="without"><h4>Without the brief</h4><p class="you">Carry on with the discount codes.</p><p>Which discount codes do you mean? I don’t see earlier work on them. Where should the field go, where do the codes come from, and how do you want to round?</p></div>
<div class="with"><h4>With the brief</h4><p class="you">Carry on with the discount codes.</p><p>The field is in, codes come from the coupons table, and rounding is half up. What is left: an expired code should show an error. One of 13 tests fails for that, so I start there.</p></div>
</div>
<p class="soft">Example replies, written for this page.</p>
<div class="two how">
<div>${command("npx agentmon handoff on")}<p>Turns it on for this project. It asks you, in a terminal, and never an agent. agentmon takes out the keys and passwords it recognizes. It can miss one, so read a brief before you pass it on.</p></div>
<div>${command("npx agentmon handoff --to codex", "to-command")}<p>Writes the brief from the log on your computer and starts <span data-to>${nameOf("codex")}</span> with it. No model writes it: it is quotes and facts from that log and from git. The next agent sends it to the company behind its model. <a href="/guides/switch">What changes between agents</a></p></div>
</div>
</section>`;

const CODE = `<span class="n">// npx agentmon serve</span>
const client = new OpenAI({
  baseURL: <mark>"http://127.0.0.1:4479/v1"</mark>,
  apiKey: process.env.AGENTMON_KEY,
});
const answer = await client.chat
  .completions.create({
    model: "codex/gpt-5.5",
    messages: [{
      role: "user",
      content: "Name my coffee app.",
    }],
    stream: true,
  });`;
export const EXAMPLE_ANSWER = "Second Cup, because nobody opens a coffee app before the first one.";

const SERVE = `<section class="serve" id="test-address" aria-labelledby="serve-title">
<div class="in">
<div class="words"><h2 id="serve-title">${lines("Test your AI app", "with the agents", "you have.")}</h2>
<p class="lead">agentmon gives your app an address on your own computer that speaks like OpenAI’s API. Codex or OpenCode answers.</p>
<p>It is for your own testing, and text only. The address is on your computer, the model is not: prompts go to the company behind it and count against your plan. The key is in <code>~/.agentmon/serve-token</code>. <a href="/guides/test-address">What it can and can’t answer</a></p></div>
<div class="term"><pre tabindex="0" aria-label="Code"><code>${CODE}</code></pre><button class="button main js-only" type="button" data-run>Run it</button></div>
</div>
<div class="wire"><canvas aria-hidden="true"></canvas><i class="light" aria-hidden="true"></i><div class="window"><p data-answer>${esc(EXAMPLE_ANSWER)}</p><small>An example, not a recording</small></div></div>
</section>`;

const MODELS = `<section class="spent" id="models" aria-labelledby="models-title">
<div class="in">
<div class="words"><h2 id="models-title">${lines("See where", "the tokens went.")}</h2><p class="lead js-only">Choose a model, and the days it worked light up.</p></div>
<canvas role="img" aria-label="The year, with the chosen model’s part of each day in color"></canvas>
<div class="table"><table><caption data-table-of>Ana’s invented year</caption><thead><tr><th scope="col">Model</th><th scope="col">Tokens</th><th scope="col">List price</th></tr></thead><tbody data-rows>${modelRows(year)}</tbody></table>
<button class="text js-only" type="button" data-all aria-expanded="false">Show all ${year.models.length} models</button>
<p class="soft">These are API list prices, not a bill. With your own folder open, it also says how much was counted from logs and how much Claude Code reports.</p></div>
</div>
</section>`;

const small = (id: LookId) => {
  const l = lookOf(id);
  return `<button type="button" data-wear="${id}" data-look="${id}" aria-pressed="false"${l.lead ? ' class="lead-look"' : ""}><canvas aria-hidden="true"></canvas><span><b>${l.name}</b> ${l.about}</span></button>`;
};
const TRY = `<section class="try" id="looks" aria-labelledby="looks-title">
<div class="in"><h2 id="looks-title">Try it on.</h2><p class="lead">Nine looks for the same year. Press one, and this whole site wears it.</p>
<div class="nine js-only" role="group" aria-label="Looks">${LOOKS.map((l) => small(l.id)).join("")}</div>
<p class="no-js">The looks are ${LOOKS.map((l) => l.name).join(", ")}. Changing them takes JavaScript.</p></div>
</section>`;

const POST = `<section class="post" id="posters" aria-labelledby="posters-title">
<div class="in"><div class="words"><h2 id="posters-title">Post it.</h2><p class="lead">Your year as a picture, in the style you like. It is drawn on your computer, and you see it before anyone else does.</p><a class="button" href="/year">Choose yours</a></div>
<div class="wall">${POSTERS.map((p) => `<figure class="${p.id}"><img src="/example/${p.file}" width="${p.w}" height="${p.h}" alt="${esc(p.alt)}" loading="lazy">${p.id === "disc" ? '<canvas aria-hidden="true" hidden></canvas>' : ""}<figcaption><span><b>${p.name}</b> ${p.about}</span>${p.id === "disc" ? '<button class="button js-only" type="button" data-play aria-pressed="false">Play it</button>' : ""}</figcaption></figure>`).join("")}</div>
<p class="soft">Drawn from Ana’s invented year.</p></div>
</section>`;

const QA: [q: string, a: string][] = [
  ["What does it read?", "The session logs that Claude Code, Codex and OpenCode already write on your computer, and the daily count that Claude Code keeps. For a handoff it also reads git, and for a handoff or a search your project’s <code>.env</code> files, only to take their values out of the text. To find rules you have written down already, it reads <code>CLAUDE.md</code> and <code>AGENTS.md</code>. It never reads a login. On this site, your browser reads only the folder you open."],
  [
    "What leaves my computer?",
    `agentmon uploads nothing, and there is no account and no analytics. Text leaves only through an agent, which sends what it reads to the company behind its model. Once you allow a project, any agent on this computer can take a brief of it without asking you again, and search it if you allowed that too. What you used needs no permission: an agent with agentmon’s tools gets totals, dates and model names, where a card was saved, and, if it asks, the names of projects, skills, MCP servers and subagents. A prompt you send to the test address goes to the company behind that model. A link to your year holds its totals, and whoever opens it passes them through this site’s host. <a href="${GITHUB_REPO}">The source is public.</a>`,
  ],
  ["Which agents does it work with?", "Claude Code, Codex and OpenCode, in every direction. A browser cannot open OpenCode’s database, so for that you need the command."],
  ["What is in a handoff?", "About 2,000 tokens, made from the log: what you asked for in your words, what was decided, which files changed, how the tests ended, what failed and what is left. Each quote says where it is from, and you can open that place. What the log does not hold is listed as missing."],
  ["Does it remember things about me?", "No. It looks things up in your sessions when you or an agent ask, and keeps nothing of what it found. It does keep counts, with the titles of sessions, so that your totals survive when an agent deletes its old logs."],
  ["What does it cost?", "Nothing. It is open source and has no model of its own. A brief or an answer that an agent reads counts against your plan like anything else you give it."],
  ["How do I remove it?", "<code>npx</code> installs nothing that runs by itself. What agentmon keeps is in the folder <code>~/.agentmon</code>: delete it, and its settings and counts are gone. If you added the MCP server, remove it with <code>claude mcp remove agentmon</code> or <code>codex mcp remove agentmon</code>. What this site counted is in your browser until you press “Forget it”."],
];
const QUESTIONS = `<section class="quest" id="questions" aria-labelledby="questions-title"><div class="in answers">
<h2 id="questions-title">Questions</h2>
<div>${QA.map(([q, a], i) => `<details${i === 1 ? " open" : ""}><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>
</div></section>`;

const END = `<section class="end" aria-labelledby="end-title">
<div class="in say"><h2 id="end-title">${lines("It stays on", "your computer.")}</h2>
<p class="lead">agentmon reads your logs where they are, uploads nothing and needs no account. An agent sends what it reads to the company behind its model, so agentmon gives it the words of your sessions only in projects you allowed.</p>
<div class="do">${command("npx agentmon")}${openFolder()}</div></div>
<canvas aria-hidden="true"></canvas>
</section>`;

/** Getting a hidden folder open. Filled in for this kind of computer by src/site/yours.ts. */
const OPENER = `<dialog id="opener" aria-labelledby="opener-title"><form method="dialog"><button class="close" aria-label="Close">×</button></form>
<h2 id="opener-title">Open your logs</h2>
<p>Claude Code and Codex each keep theirs in a hidden folder. Your browser reads it here, and nothing is uploaded.</p>
<div class="do"><button class="button main" type="button" data-folder="claude">Open .claude</button><button class="button main" type="button" data-folder="codex">Open .codex</button></div>
<div data-found role="status"></div>
<div data-steps></div>
<p class="soft">Or drag the folder onto this page. Something in the way? The <a href="/spend">dashboard</a> has other ways, and <code>npx agentmon web</code> finds the folders by itself, OpenCode’s too.</p>
<input type="file" multiple hidden data-upload aria-label="Your .claude or .codex folder"></dialog>
<div class="dropping" data-dropping hidden>Let go to build your city</div>`;

const DESCRIPTION = "Carry work from Claude Code to Codex or OpenCode, ask what was decided in past sessions, and see your whole year as a city. Everything is read on your computer.";

export function landingPage(look: Preview = PREVIEWS[0]): Page {
  const body = `<main id="main">
<div class="world" id="world">
<div class="sky"><canvas id="sky" role="img" aria-label="Ana’s invented year, day by day: ${sumOf(year)}"></canvas>${still("sky")}</div>
${HERO}${YOURS}${ASK}
</div>
${ASK_NOTES}${HANDOFF}${SERVE}${MODELS}${TRY}${POST}${QUESTIONS}${END}
</main>
${OPENER}
<script type="application/json" id="ana">${json(ana)}</script>
${foot("Ana, Mia, Kai and everything they say on this page are invented. Their years are counted from invented logs by the code that counts real ones.", "Not made by or affiliated with Anthropic, OpenAI or OpenCode.")}`;
  const { html, headers } = document({
    title: "agentmon: start in Claude Code, finish in Codex",
    description: DESCRIPTION,
    url: `${SITE_URL}/`,
    image: { url: `${SITE_URL}/preview/${look}.png`, alt: `Start in Claude Code. Finish in Codex. Under it an invented year as a city, a building for each day.` },
    listed: true,
    style: LANDING_STYLE,
    app: "site",
    reads: true,
    body,
  });
  return { status: 200, html, headers };
}

/** For who has no script: the same year, drawn when the site was built. */
function still(name: string): string {
  return `<noscript><picture><source media="(prefers-color-scheme:dark)" srcset="/example/${name}-dark.svg"><img src="/example/${name}-model.svg" width="1440" height="560" alt="Ana’s invented year as a city, a building for each day"></picture></noscript>`;
}
