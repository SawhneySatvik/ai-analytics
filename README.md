# agentmon

**Start in Claude Code. Finish in Codex.** Your coding agents keep logs on your computer, and each reads
only its own. agentmon reads them all, so that one agent can carry on where another stopped, you can ask
what was said months ago, and you can see what the year came to.

```bash
npx agentmon@latest handoff --to codex            # carry on in another agent, with a brief of the session
npx agentmon@latest ask "why did we drop redis"   # the exact words, with the agent, the day and the session
npx agentmon@latest repeats                       # what you keep typing, and a line to save it
npx agentmon@latest year                          # your year as cards to post
npx agentmon@latest web                           # all of it, in your browser
```

For Claude Code, Codex and OpenCode, with Node 22.15 or later. There is no account, nothing to set up and no
model of its own. agentmon uploads nothing. But what an agent is given goes to the company behind its model,
so handing over and searching are off until you allow them, for each project.

## Hand a session to another agent

Out of tokens in one agent, or want a second pair of eyes? In the project's folder:

```bash
npx agentmon@latest handoff              # a brief of the session you last typed in
npx agentmon@latest handoff --to codex   # the same, and start Codex with it
```

Or say "pick up what Claude did here" to an agent that has the MCP server, or press "Hand this to
another agent" next to a session in `agentmon web`, which shows the brief with what was taken out.

The brief is about 2,000 tokens, made from the log on your computer: what you asked for in your
words, what was decided, files changed, commands and tests with how they ended, what failed, what
is unfinished, git as it is now, and where the whole session is. No model writes it, there is
nothing to set up or to save, and what the log does not hold is listed as missing. Everything
quoted is marked as quoted, so that the next agent reads it as a record and not as orders.

In front of each quote is where it is from, such as `[claude 0f9b2c, 18 Dec 16:28]`. That place opens
with `npx agentmon ask --open "claude 0f9b2c, 18 Dec 16:28"`, or with a click in `agentmon web`. When
a question was asked again in the same words, the brief has both answers and both dates. It also says
when another session of the project has decided something since, and where.

**Handoffs are off until you allow them, for each project, by typing its name in a terminal.** With
searching, below, this is the part of agentmon that passes on what you and your agents wrote. Whichever agent gets a
brief sends it to the company behind its model, so text from a Claude Code session can reach OpenAI.
No option, key or tool call allows it, and agentmon does not ask inside an agent. That is a rule and not
a wall: a program that runs as you can read the logs, or write the file with your answer, without agentmon.
Keys, tokens, passwords and the values in your `.env` files are
taken out where agentmon recognizes them, which is not everywhere, so read a brief before you pass
it on. agentmon keeps no copy. `agentmon handoff off` ends it, and searching with it.

`--to` gives the brief to the agent as an argument, which other accounts on the same computer can see
while it runs. On Windows it does not start an agent that is installed as a `.cmd`. `--out brief.md`
writes a file that only you can read, and works everywhere.

| | Read | Start with `--to` |
| --- | --- | --- |
| Claude Code, Codex, OpenCode | yes | yes |
| Grok Build | from its published source, not yet tried on a real session | no |
| Antigravity | no, its format is not published | yes |

## Ask your past sessions

"Why did we drop Redis?" You told one of your agents, some weeks ago. In the project's folder:

```bash
npx agentmon@latest ask "why did we drop redis"
```

You get the exact words, with who said them, to which agent, when, and a command that opens that place
in its session:

```
[codex 7f3a21, 14 Oct 16:20] You wrote to Codex:
> Then let's drop Redis. The cache is cold after every deploy, and Postgres is fast enough.
More of it: npx agentmon ask --open 7f3a21@16:20

Searched 9 sessions from 10 Sept to 16 Dec: 7 of Claude Code, 1 of Codex, 1 of OpenCode.
```

`--from codex` and `--since 2026-10` narrow it down, and `--json` is for scripts. An agent with the MCP
server can look for itself before it asks you again, and `agentmon web` has the same search next to
"Hand this to another agent".

It looks through what you typed, your answers to an agent's questions, plans you agreed to and what
the agents wrote to you, in every session of that project whose log is left. Not commands, files or
reasoning. It is a search for words and no model takes part, so use words that would have been said.
When nothing fits, it says so and says what it searched. 200 sessions or 500 MB of logs take one to two
seconds on an M2. After ten it stops and says how many sessions it did not get to, and from when.

**Searching is off until you allow it, for each project, by typing its name in a terminal.** It reaches
further back than one brief, so an earlier yes to handoffs does not cover it. `agentmon handoff on` asks
about both, and you can choose handoffs alone. What an agent finds goes to the company behind its model.
The logs are read each time: agentmon keeps no index, no question and no answer.

A log tells which project it is from by the folder it ran in. So sessions of a git worktree outside the
project's folder are found while the worktree exists, and not after it has been deleted.

## What you keep typing

```bash
npx agentmon@latest repeats
```

```
1. In 16 sessions, 16 times, 2 Sept to 5 Dec: 12 of Claude Code, 4 of Codex.
> Use pnpm, not npm.
  12 times, last in [claude 28fa0c, 2 Dec 12:36]
> please use pnpm not npm
  4 times, last in [codex 29fa0c, 5 Dec 13:37]
A line to copy into CLAUDE.md and AGENTS.md:
- Use pnpm, not npm
```

It lists the instructions that you typed in three or more sessions, with your own words, the dates and the
agents, and a line to copy so that you need not say it again. **agentmon never writes to `CLAUDE.md` or
`AGENTS.md`.** Where one of them has the line already, it quotes it and says which of your agents do not
read that file. `--all` takes every project that allows it together, `--since` and `--json` work as above,
and `agentmon web` has the list on a project's page.

Two are the same when they have the same words in the same order, once capitals, punctuation and words
like "please" are put aside. So "use pnpm" and "don't use pnpm" never meet, and some that you would put
together stay apart. Commands, pasted text, questions and short replies are left out, and what scripts sent
as far as the log tells. A resumed session counts once. It is made for English: in other languages more
replies get through. It has the same permission as searching.

## Token Year

<img src="docs/cards/poster.png" alt="An invented example, @example_ana: 1.97B tokens since 8 Jan 2026. The number is bent by the days that made it, and every day is a bar on top; the busiest was 15 Oct." width="800">

Your year with coding agents, drawn from its days. Paste this into Claude Code, Codex or
OpenCode:

```text
Make my Token Year, a recap of my year with coding agents. Run `npx -y agentmon@latest year`: it counts my local agent logs, draws the cards on this machine and uploads nothing. It will ask you for a short roast: write it in your own words, then show me the Poster and the Roast. How it works: https://agentmon.satviksawhney.in/year.md
```

Or run it yourself:

```bash
npx agentmon@latest year
```

You get cards to post, in sizes for X, LinkedIn and stories. You can also
[look at an invented year](https://agentmon.satviksawhney.in/) first.

**Everything is counted and drawn on your computer, and agentmon uploads nothing.** Cards
hold totals, dates and model names, never prompts, code or project names. If your agent runs
it, the totals it prints become part of that conversation, so they go to the company behind
your agent. The agent writes the jokes; every figure is filled in by agentmon.

For a month in place of the year, run `npx agentmon@latest month`.

There are nine cards:

<img src="docs/cards/six.png" alt="Six of the nine cards, from three invented people: a Poster, a Type, a Receipt, a Plot twist, a Roast and a Versus." width="800">

<img src="docs/cards/three.png" alt="The other three, all of one invented year. City: every day is a building, and a monster stands over the busiest. Creature: an animal with a stripe and a tooth for each model. Record: a disc with a groove for every day." width="800">

### Put yours next to a friend's

```bash
npx agentmon@latest year --share        # lists what a link would hold, asks, then makes it
npx agentmon@latest year --vs '<link>'  # your year next to theirs, and a link to send back
```

The link is the data: the days, the totals and a name if you gave one, up to about 520
characters. There is no database and no account. Anyone who has the link can read it, and
opening it passes it through the site's host, Vercel, which draws the page and the preview
picture from the address. Prompts, code, project names, model names and cost are never in
it. Figures are self-reported.

## The dashboard

What the logs add up to, in five sections.

```bash
npx agentmon@latest web   # in your browser
npx agentmon@latest       # in your terminal
```

| Section | What it answers |
| --- | --- |
| **Year** | Your Token Year, or one of its months: choose a card, save it, copy the words to post or a link |
| **Spend** | Where the tokens went, by model, agent, kind of token, subagent, skill, MCP server and effort |
| **Sessions** | What happened in each session: its models, its tools and how each reply grew |
| **Projects** | Which work cost what, and when |
| **Habits** | Streaks, busiest day, hours of the week and tool calls |

Both read the same files with the same code and show the same rows.

### In your browser

`agentmon web` serves the dashboard at `http://127.0.0.1:4477` until you press Ctrl-C, or on
the next free port. `--port` picks one and `--no-open` leaves the browser alone. Only this
computer can reach it, it answers no other website, and it only reads. While it runs, other
accounts on the same computer can open it too and see totals, projects and session titles. What
was said in a session takes a key, which is in the address agentmon opens or prints.

Every filter, search, sort and opened row is in the address, so Back, reload and bookmarks
work. All of that comes after the `#`, which a browser never sends anywhere, and a project
appears there as a code and never by its folder. There are nine looks, or it follows your
computer. `?` lists the keys.

### From your own programs

The same server answers programs on your computer at `/api/v1`, and only reads. They need the key
in `~/.agentmon/api-token`, which is made the first time and which only your account can read:

```bash
curl -H "Authorization: Bearer $(cat ~/.agentmon/api-token)" "http://127.0.0.1:4477/api/v1/usage?by=month"
```

| | |
| --- | --- |
| `/api/v1/sessions` | sessions, newest first; `agent`, `project`, `from`, `to`, `limit`, `offset` |
| `/api/v1/sessions/:id` | one session by model and tool |
| `/api/v1/usage` | tokens and list prices; `by=day`, `month`, `model`, `agent` or `project` |
| `/api/v1/handoff/:id` | a brief, for projects where you allowed handoffs |
| `/api/v1/ask` | what was said in past sessions, for projects where you allowed searching; `q`, `project`, `agent`, `from` |
| `/api/v1/ask/:place` | what was said around one place that an answer names; `project` |
| `/api/v1/repeats` | instructions typed in three or more sessions, for the same projects; `project`, `from` |
| `/api/v1/events` | a stream that says which sessions were written to |

[`docs/openapi.json`](docs/openapi.json) describes it all, and the server hands it out at
`/api/v1/openapi.json`. Sessions come with their titles, which can repeat what you typed.
To get a new key, delete the file and start `agentmon web` again. For an app
that should have [answers from a model](#answers-for-an-app-you-are-building), this is the wrong key.

### On the site, without installing anything

The [same pages](https://agentmon.satviksawhney.in/spend) can count a folder you open: `~/.claude`, `~/.codex`, or one
after the other. Both are hidden, so the page shows the keys that get your computer's folder window there and copies the
path for you. If your browser will not take the folder, drag it onto the page. The files are read by your browser and are
not uploaded. The counts are kept in that browser, so a reload shows them again, until you choose "Forget what was read
here". A browser cannot read OpenCode's database; the command can.

### In your terminal

It needs a window of at least 60 by 16. Keys and options are in [`cli/README.md`](cli/README.md).

## For your agent

| | |
| --- | --- |
| Skill, for any agent | `npx skills add SawhneySatvik/ai-analytics --skill make-token-year -g` |
| Claude Code plugin | `/plugin marketplace add SawhneySatvik/ai-analytics`, then `/plugin install token-year@agentmon` |
| MCP, Claude Code | `claude mcp add --transport stdio --scope user agentmon -- npx -y agentmon@latest mcp` |
| MCP, Codex | `codex mcp add agentmon -- npx -y agentmon@latest mcp` |

The MCP server has nine tools. `list_sessions` and `pick_up`
[hand a session over](#hand-a-session-to-another-agent), and `ask_sessions`
[looks up what was said before](#ask-your-past-sessions). Six are about usage: `token_year`,
`render_card`, `share_link`, `usage_summary`, `what_drove_spend` and `compare_periods`.
`npx agentmon mcp --help` has the OpenCode settings.

## Answers for an app you are building

`agentmon serve` puts the agents you already have behind two addresses of OpenAI's API, so that an
app on your computer can use them while you build it:

```bash
npx agentmon@latest serve
```

```js
const client = new OpenAI({ baseURL: "http://127.0.0.1:4479/v1", apiKey: process.env.OPENAI_API_KEY });
await client.chat.completions.create({ model: "codex/gpt-5.5", messages: [{ role: "user", content: "Say hello." }] });
```

The key is in `~/.agentmon/serve-token`. `/v1/models` lists what is installed and signed in, as `codex/…` and
`opencode/…`, and `/v1/chat/completions` answers, streaming included. It runs until you press Ctrl-C, on macOS
and Linux.

- **An answer, not an agent on your disk.** Each request starts the agent's own program in an empty
  folder, with no tools, no files, no MCP servers, no hooks and none of your instructions.
- **Your prompt goes to the company behind the model,** and counts against your plan, or your API bill if
  the program is set up that way. The start says which. The program signs in by itself, and agentmon never
  reads a login. It notes what each answer used, and no prompt or answer.
- **Nothing is passed over in silence.** An agent has no setting for `temperature`, `max_tokens`, tools or
  pictures, so a request with one is refused by name. So is a model that is not there; no other one answers.
- **It is slower to start than an API,** since a program starts each time: on a Mac with an M-series chip
  about 0.05 s for Codex, 0.4 s for Claude Code and 1.3 s for OpenCode, before the model's own time.
- **Ask from your app's server.** Web pages are refused, as they are everywhere in agentmon.

**Claude Code is off until you start it with `--claude`.** Anthropic does not let other developers route
requests through a person's Claude plan, and [its terms](https://code.claude.com/docs/en/legal-and-compliance)
do not say whether a local tool that runs your own `claude` for you counts. With an API key it is not in question.
Antigravity is not offered, because [Google's terms](https://antigravity.google/terms) forbid this use. Nor are
OpenCode 2 and Grok Build, which have not been tested: only OpenCode 1 answers for now.

**This is for you, on your machine.** An app you give to others needs API keys of its own. The same code
works: change `baseURL`, the key and the model's name.

## How it works

- **Reading** (`src/lib/sources/`): each tool has a loader that finds its logs and a parser
  that turns one log into one shared shape. Parsers are pure, so the browser uses the same
  ones, and they run in worker threads on a computer. Then `merge.ts` counts every response
  once, by its id, however many files a resumed, forked or copied session left it in.
  - **Claude Code**: `~/.claude/projects/**/*.jsonl`, subagents included. One response is
    logged on several lines that repeat its usage; it is counted once. Its own daily count,
    `~/.claude/stats-cache.json`, fills in days whose logs are gone; see "The total" below.
  - **Codex**: `~/.codex/sessions` and `archived_sessions`, compressed ones too. Usage comes
    from the record of each response, or from the running total in versions without one.
  - **OpenCode**: its SQLite database, through Node's built-in `node:sqlite`. A cost it
    recorded is used as it is. Not available in the hosted app.
- **The ledger** (`src/lib/ledger/`): a small database in `~/.agentmon` that keeps what each
  log added up to. A log that has not changed is not opened again, one that grew is read from
  where it stopped, and one that was deleted still counts. Coding agents delete old logs, so
  without it your totals shrink. It holds token counts, times, folders, session titles and
  the names of models, tools, skills, agents and branches; never a prompt, a reply or code.
  It also keeps Claude Code's daily and lifetime counts, with the time they were read.
  If it cannot be used, the logs are read in full. `agentmon ledger off` turns it off.
- **The total** (`src/lib/reported.ts`) is what the logs hold plus what Claude Code reports
  beyond them. Claude Code deletes logs after 30 days by default but keeps a count for each
  day and model. For each, agentmon counts the logs and adds only what that count has on top,
  so nothing is in twice. The total says how much of it is reported, everywhere it is shown.
  agentmon cannot check that part, and Claude Code's release notes say its old days may be too
  high. It has no price, project, session or hour, so cost, projects and Habits are from logs
  alone. The active days, streak and busiest day of a Token Year include reported days. Tokens it has no date for join a year only when they must all be from that year.
- **Checking** (`src/lib/doctor.ts`): `agentmon doctor` says what was read, what is missing
  and why, and whether next year's history is safe.
- **Aggregation** (`src/lib/aggregate.ts`, `explore.ts`, `view.ts`) works out every total and row
  in memory. `agentmon web` sends the counts to the page once (`wire.ts`), and the page works
  out each view itself with these same functions, so a filter needs no request and the browser
  and the terminal cannot disagree.
- **Cost** (`src/lib/pricing.ts`) is an estimate at **API list prices**, not what you
  paid. Rates are bundled with each release in `src/lib/prices.json`, generated by
  `npm run gen:prices` from models.dev plus the sourced corrections in
  `scripts/price-overrides.json`. Long-context tiers, fast mode, US-only inference and
  web searches are included. A model with no public price is named and left out of the
  dollar total; it is never counted as $0.

- **Handoffs** (`src/lib/handoff/`) read one session again, from its own log, when a brief is asked
  for, and look through later ones of the project for a decision made since. **Asking** (`src/lib/ask/`) and **repeats** (`src/lib/repeats/`) read every session of the project.
  Nothing from any of them goes into the ledger.
- **Answers for apps** (`cli/src/serve/`) come from the agents' own programs. What they used is in
  `~/.agentmon/serve`, one line for each request, and shows up as "agentmon serve" and nowhere else:
  the agents are told to save no session.

Why each of these works the way it does is in [docs/decisions.md](docs/decisions.md).

## Config

Environment variables, for every command:

- `CLAUDE_HOME` — alternate Claude data dir (defaults to `~/.claude`).
- `CODEX_HOME` — alternate Codex data dir (defaults to `~/.codex`).
- `OPENCODE_HOME` — alternate OpenCode data dir (defaults to
  `~/.local/share/opencode`).
- `ANALYTICS_SOURCES` — comma-separated list of tools to ingest
  (e.g. `claude,codex,opencode,serve`; defaults to all). Set `ANALYTICS_SOURCES=claude`
  for the Claude-only view.
- `GROK_HOME`: alternate Grok Build data dir (defaults to `~/.grok`), for handoffs.
- `AGENTMON_HOME`: where agentmon keeps its files: the ledger, its keys and what you allowed
  (defaults to `~/.agentmon`).
- `AGENTMON_LEDGER=off`: neither read nor write the ledger.
- `AGENTMON_THEME`: `dark`, `light` or `none`, for the terminal.

## Scripts

```bash
npm ci && npm --prefix cli ci   # both have a lockfile
npm run web           # build the command and open its dashboard on your own logs
npm run dev           # the site on http://127.0.0.1:4477
npm run build         # the site, as it is deployed
npm start             # serve that build
npm run gen:examples  # recount the invented years on the front page and redraw the cards above
npm run gen:previews  # redraw the pictures that a link to the front page shows
npm run gen:fonts     # cut the typefaces of the looks down to the letters that are used
npm run gen:prices    # refresh src/lib/prices.json
npm run lint && npm run typecheck && npm test
```

The site is a small Next.js app: a front page, guides, the dashboard and the pages behind shared
links. `/y/<year>` and `/card/<year>` are the only routes that run on a server, and they draw
from the address alone. `vercel.json` is set up for this; point Vercel at the repo. To host it
somewhere else, set `NEXT_PUBLIC_SITE_URL` when building, and `AGENTMON_SITE_URL` for the
command. The dashboard is `src/web/`, one React app bundled by `scripts/build-web.mjs` for the
site and for the command.

## Notes

- What is counted from logs can be checked with `python3 scripts/independent-count.py`, which
  shares no code with agentmon.
- Day buckets use the machine's (or visitor's) local timezone.
- Honors `prefers-reduced-motion`.

## Author

Built by **[Satvik Sawhney](https://satviksawhney.vercel.app)** ([GitHub](https://github.com/SawhneySatvik)).
If it is useful to you, a star on the [repo](https://github.com/SawhneySatvik/ai-analytics) helps others find it.

Not made by or affiliated with Anthropic, OpenAI or OpenCode.
