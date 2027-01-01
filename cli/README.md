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

```bash
npx agentmon@latest handoff              # a brief of the session you last typed in here
npx agentmon@latest handoff --to codex   # the same, and start Codex with it
```

Or say "pick up what Claude did here" to an agent that has the MCP server, or press "Hand this to another agent" next to a session in `agentmon web`. The brief holds what you asked for, what was decided, files changed, commands and tests with how they ended, what failed, what is unfinished and git as it is now, in about 2,000 tokens. No model writes it. In front of each quote is where it is from, such as `[claude 0f9b2c, 18 Dec 16:28]`, and `agentmon ask --open "claude 0f9b2c, 18 Dec 16:28"` shows that place. A question that was asked again in the same words stands there with both answers. It reads sessions of Claude Code, Codex and OpenCode; the reader for Grok Build has not been tried on a real session.

**Handoffs are off until you allow them, for each project, by typing its name in a terminal.** The agent that gets a brief sends it to the company behind its model, so text from a Claude Code session can reach OpenAI. Keys, tokens, passwords and the values in your `.env` files are taken out where agentmon recognizes them, which is not everywhere, so read a brief before you pass it on. `--to` gives the brief as an argument, which other accounts on the same computer can see while the agent runs, and on Windows it does not start an agent that is installed as a `.cmd`. `--out brief.md` writes a file that only you can read.

## Ask your past sessions

```bash
npx agentmon@latest ask "why did we drop redis"
```

Gives the exact words, with who said them, to which agent, when, and a command that opens that place. It looks through what you typed, your answers to questions, plans you agreed to and what the agents wrote to you, in every session of this project whose log is left. It is a search for words: no model, no index and no network. `--from codex`, `--since 2026-10` and `--json` do what they say. An agent with the MCP server has it as `ask_sessions`, and `agentmon web` has it next to "Hand this to another agent".

**It is off until you allow it, for each project, with `agentmon handoff on`.** An earlier yes to handoffs does not cover it, because it reaches further back than one session. What an agent finds goes to the company behind its model. Neither the question nor the answer is kept.

## What you keep typing

```bash
npx agentmon@latest repeats
```

Lists the instructions that you typed in three or more sessions of this project, with your own words, how often, when and to which agents, and a line to copy into `CLAUDE.md` or `AGENTS.md`. agentmon never writes to those files. If one of them has the line already it quotes it, and says which of your agents do not read that file. It is made for English: in other languages more replies get through. Two are the same only when they have the same words in the same order, so some that you would put together stay apart. `--all` takes every project that allows it together. It has the same permission as searching.

## Token Year

<img src="https://raw.githubusercontent.com/SawhneySatvik/ai-analytics/main/docs/cards/poster.png" alt="An invented example, @example_ana: 1.97B tokens since 8 Jan 2026. The number is bent by the days that made it, and every day is a bar on top; the busiest was 15 Oct." width="800">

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

<img src="https://raw.githubusercontent.com/SawhneySatvik/ai-analytics/main/docs/cards/six.png" alt="Six of the nine cards, from three invented people: a Poster, a Type, a Receipt, a Plot twist, a Roast and a Versus." width="800">

<img src="https://raw.githubusercontent.com/SawhneySatvik/ai-analytics/main/docs/cards/three.png" alt="The other three, all of one invented year. City: every day is a building, and a monster stands over the busiest. Creature: an animal with a stripe and a tooth for each model. Record: a disc with a groove for every day." width="800">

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

```bash
npx agentmon@latest       # in your terminal
npx agentmon@latest web   # in your browser
```

What the logs add up to, in five sections. To keep it, `npm i -g agentmon`.

<img src="https://raw.githubusercontent.com/SawhneySatvik/ai-analytics/main/docs/terminal.png" alt="The Year and Spend sections in a terminal, showing an invented year." width="800">

| Section | What it answers |
| --- | --- |
| **Year** | Your Token Year, or one of its months: choose a card, save it, copy the words to post or a link |
| **Spend** | Where the tokens went, by model, agent, kind of token, subagent, skill, MCP server and effort |
| **Sessions** | What happened in each session: its models, its tools and how each reply grew |
| **Projects** | Which work cost what, and when |
| **Habits** | Streaks, busiest day, hours of the week and tool calls |

Dollars are API list prices, not your bill. Tokens without a public price are counted and
named, and never in a dollar figure.

```
1 to 5, Tab       sections              up, down, Enter, Esc   move, open, go back
Ctrl-K            jump to any screen, project, session or model
/  search         o  sort               f  only what is chosen     x  clear
d  period         s  agent              c  main agent, subagents   m  dollars or tokens
i  what the numbers cover               ?  all keys                q  quit
```

In a terminal it fits any window from 60 by 16, answers the mouse, and follows a dark or a light terminal.
Choose for yourself with `--theme dark`, `light` or `none`, or with `AGENTMON_THEME`.

In a browser, `agentmon web` serves the same sections at `http://127.0.0.1:4477`, or the next free
port, until you press Ctrl-C. Only this computer can reach it, it answers no other website, and it
only reads. While it runs, other accounts on the same computer can open it too and see totals,
projects and session titles. What was said in a session takes the key in the address it opens or
prints. Filters, searches and opened rows are in the address, so Back, reload and bookmarks work.

Your own programs can read the same at `/api/v1`, with the key in `~/.agentmon/api-token`:

```bash
curl -H "Authorization: Bearer $(cat ~/.agentmon/api-token)" "http://127.0.0.1:4477/api/v1/usage?by=month"
```

There are `/sessions`, `/sessions/:id`, `/usage`, `/handoff/:id`, `/ask`, `/repeats` and `/events`, a stream of changes.
`/api/v1/openapi.json` describes them.

## For your agent

| | |
| --- | --- |
| Skill, for any agent | `npx skills add SawhneySatvik/ai-analytics --skill make-token-year -g` |
| Claude Code plugin | `/plugin marketplace add SawhneySatvik/ai-analytics`, then `/plugin install token-year@agentmon` |
| MCP, Claude Code | `claude mcp add --transport stdio --scope user agentmon -- npx -y agentmon@latest mcp` |
| MCP, Codex | `codex mcp add agentmon -- npx -y agentmon@latest mcp` |

The MCP server has nine tools. `list_sessions` and `pick_up` hand a session over, and
`ask_sessions` looks up what was said before. Six are about usage: `token_year`, `render_card`,
`share_link`, `usage_summary`, `what_drove_spend` and `compare_periods`. `npx agentmon mcp --help`
has the OpenCode settings.

## Answers for an app you are building

```bash
npx agentmon@latest serve
```

This puts the agents you already have behind `/v1/models` and `/v1/chat/completions` of OpenAI's API, at `http://127.0.0.1:4479/v1`, until you press Ctrl-C. OpenAI's client libraries work with that base URL and the key in `~/.agentmon/serve-token`, streaming included. Models are named `codex/…` and `opencode/…`. It runs on macOS and Linux, and takes OpenCode 1 but not yet 2.

Each request starts the agent's own program in an empty folder, with no tools, no files, no MCP servers, no hooks and none of your instructions. The program signs in by itself; agentmon never reads a login. Your prompt goes to the company behind the model and counts against your plan, or your API bill if the program is set up that way. What an agent has no setting for, such as `temperature` or tools, is refused by name. Web pages are refused, so ask from your app's server.

**Claude Code is off until you start it with `--claude`.** Anthropic does not let other developers route requests through a person's Claude plan, and [its terms](https://code.claude.com/docs/en/legal-and-compliance) do not say whether a local tool that runs your own `claude` for you counts. This is for your own use: an app you give to others needs API keys of its own, and the same code works with them.

## Options

```
agentmon [options]          the dashboard
agentmon year [options]     your Token Year; see agentmon year --help
agentmon month [options]    the same for a month
agentmon web [options]      the dashboard in your browser; --port, --no-open
agentmon doctor             what the numbers cover, and what they leave out
agentmon ledger             the record that outlives your logs: read, daily, on, off, delete
agentmon ask "..."          what was said in this project's past sessions; --from, --since, --open
agentmon repeats            instructions that you typed in session after session; --all, --since
agentmon handoff            a brief of a session, for another agent to carry on; list, on, off
agentmon mcp                figures for your coding agent, over MCP
agentmon serve              answers your own apps with the agents you have; --claude, --port

  --from <when>     all, an age like 7d, 24h or 6w, or a date like 2026-11-18
  --source <tool>   claude | codex | opencode | serve   (default: all)
  --scope <scope>   all | main | subagent         (default: all)
  --json            print a JSON summary and exit (great for scripts/CI)
  --theme <look>    dark | light | none           (default: found from the terminal)
  --no-color        disable colors (also honors NO_COLOR)
  -h, --help        show help
  -v, --version     print version
```

When stdout isn't a TTY (e.g. piped), `agentmon` prints a concise text summary instead of the interactive UI. `--json` emits the full numbers for scripting; its `tokens` has `counted`, `reported`, `undated` (a part of `reported`) and `total`.

## Configuration

Point it at non-default data directories or limit the sources via env vars:

```
CLAUDE_HOME        alternate Claude dir   (default: ~/.claude)
CODEX_HOME         alternate Codex dir    (default: ~/.codex)
OPENCODE_HOME      alternate OpenCode dir (default: ~/.local/share/opencode)
ANALYTICS_SOURCES  comma list, e.g. claude,codex   (default: all)
GROK_HOME          alternate Grok dir     (default: ~/.grok), for handoffs
AGENTMON_HOME      the ledger, keys and what you allowed (default: ~/.agentmon)
AGENTMON_LEDGER    off: neither read nor write the ledger
AGENTMON_THEME     dark, light or none, for the dashboard
```

## Your history, kept

Claude Code deletes session logs after 30 days unless you change that, and your totals would shrink with them. So agentmon keeps its own record in `~/.agentmon/ledger.db` of what each log added up to. Run agentmon at least every 4 weeks and next year's Token Year will have the whole year in it. It also makes every run after the first much faster.

Days that were gone before that are filled in from Claude Code's own count in `~/.claude/stats-cache.json`: agentmon counts what the logs hold, adds only what Claude Code reports beyond it for each day and model, and says how much that is. It cannot check that part, and Claude Code's release notes say old days may be too high. Reported tokens have no price, project, session or hour, so cost, projects and Habits are from logs alone. The active days, streak and busiest day of a Token Year include reported days. agentmon never writes to that file. The ledger keeps what it said, in case Claude Code drops a day later.

To lose nothing even if you forget, `agentmon ledger daily` prints a line that makes your computer read new logs every day. It sets nothing up itself.

The ledger holds token counts, times, project folders, session titles, and the names of models, tools, skills, agents and branches. It never holds a prompt, a reply or code, and only your user account can read it. `agentmon ledger off` stops it and `agentmon ledger delete` removes it.

`agentmon doctor` lists what was read, what is missing and why.

## Privacy

Everything runs locally. `agentmon` reads your own usage files and shows them in your terminal, in a page only your computer can open, in your cards, to the agent that asked or to a program you gave its key. It writes the cards you ask for, and in `~/.agentmon` its own record, its keys, what you allowed and what answers of `agentmon serve` used. It makes no network call and uploads nothing. A Token Year link is made on your machine and goes only where you send it.

What an agent is told becomes part of its conversation and goes to the company behind its model. Answers about usage hold totals, dates and model names, and the names of projects, skills, MCP servers and subagents only when it asks for them. A handoff, an answer from your past sessions and the list of what you keep typing hold text from them, which is why they are off until you allow them for that project. The list is not given to an agent. While `agentmon serve` runs, what your app asks goes the same way, through the agent that answers; agentmon keeps neither the prompt nor the answer.

## Author

Built by **[Satvik Sawhney](https://satviksawhney.vercel.app)** ([GitHub](https://github.com/SawhneySatvik)).
If it is useful to you, a star on the [repo](https://github.com/SawhneySatvik/ai-analytics) helps others find it.

Not made by or affiliated with Anthropic, OpenAI or OpenCode.
