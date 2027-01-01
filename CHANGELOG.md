# Changelog

Notable changes to **agentmon** (the `agentmon` terminal CLI) and the web
dashboard. This project follows [Semantic Versioning](https://semver.org).
agentmon reads local logs and uploads nothing.

## [Unreleased]

### Added

- **The site is made anew, from one year of work.** Every day is a building. Ask a question, and the day that
  holds the answer lights up; open your own folder, and the city is yours. Your folder is read in the browser
  and not uploaded, and its text is not searched there.
- **Nine looks** on every page of the site and in `agentmon web`: Model, Dark and City, and behind "More looks"
  Plain, Blueprint, Night, Print, Hatch and Tune. What you chose before moves to the nearest new one.
- **Three new cards**: City, Creature and Record. `agentmon year` draws them with the others. A link you get while
  one of them is chosen in `agentmon web` opens in its look.
- Guides on the site: switching agents without starting over, asking past sessions, and testing an app.

### Changed

- The pages behind shared links show the year as the chosen look draws it, and no longer play. Old links still
  open.
- The npm package is about 190 KB larger, for the typefaces of the looks and the new cards.

## [0.4.0] — January 2027 — Start in Claude Code, finish in Codex

Links, the ledger and settings carry over. If a script of yours reads `--json`, look at the second
point under Changed.

### Added

- **`agentmon handoff`: another coding agent carries on where one stopped.** It makes a brief of about
  2,000 tokens from a session's log: the goal in your words, decisions, files changed, commands and
  tests with their results, what failed, what is unfinished and git now. `--to codex` starts Codex with
  it after asking, and the MCP tools `list_sessions` and `pick_up` do the same from inside an agent.
  `--to` gives the brief as an argument, which other accounts on your computer can see while the agent
  runs. On Windows it does not start an agent that is installed as a `.cmd`. `--out` writes a file instead.
  Works between Claude Code, Codex and OpenCode. Grok Build is read from its published format and is
  untested.
- **`agentmon ask`: what was said in your past sessions.** "Why did we drop Redis?" gives the exact words,
  with who said them, to which agent, when, and a command that opens that place. It searches what you
  typed, your answers, plans you agreed to and what the agents wrote to you, in all sessions of the
  project whose logs are left. No model, no index and nothing kept. Also as the MCP tool
  `ask_sessions`, in `agentmon web` and at `/api/v1/ask`.
- Searching has a permission of its own. `agentmon handoff on` asks about it together with handoffs, and
  you can choose handoffs alone.
- **`agentmon repeats`: the instructions you type again and again.** It lists what you typed in three or
  more sessions, with your words, the dates and the agents, and a line to copy into `CLAUDE.md` or
  `AGENTS.md`. It never writes to those files, and quotes the line when one of them has it already. Also in
  `agentmon web` on a project's page and at `/api/v1/repeats`. It has the same permission as searching.
- **Every quote in a brief says where it is from,** such as `[claude 0f9b2c, 18 Dec 16:28]`, and that place
  opens with `agentmon ask --open` or a click. A question that was asked again in the same words stands
  there with both answers and dates, a plan with the one that came after it, and one line says when
  another session of the project decided something later.
- **"Hand this to another agent" in `agentmon web`.** It shows the brief as the other agent will get it,
  with black bars where secrets were taken out.
- **A local API.** While `agentmon web` runs, programs on your computer can read sessions, usage,
  handoffs and a stream of changes at `/api/v1`, with the key in `~/.agentmon/api-token`.
  `docs/openapi.json` describes it. It only reads.
- **`agentmon serve`: your own apps, answered by the agents you have.** It speaks enough of OpenAI's API
  for its client libraries: `/v1/models` and `/v1/chat/completions`, with streaming. Codex and OpenCode
  answer, and Claude Code with `--claude`. Each request starts the agent's own program in an empty
  folder without tools, files or your instructions, and agentmon never reads a login. Settings an agent
  does not have are refused by name. What answers used is a source of its own, "agentmon serve".
  Prompts go to the company behind the model and count against your plan. Claude Code is off at first
  because Anthropic's terms do not say whether this counts as your own use. Not on Windows yet, and not
  with OpenCode 2.
- Handoffs pass on text from your sessions, so they are off until you allow them for a project, in a
  terminal. Secrets and the values in your `.env` files are taken out where agentmon recognizes them,
  which is not everywhere. Nothing of a brief is stored.
- The ledger keeps Claude Code's daily and lifetime counts, so they outlast its file.
  `agentmon ledger read` reads new logs and says nothing, and `agentmon ledger daily` shows how to run
  that every day.
- On the site, Claude Code's count is read from the folder you open. Everything else in it that is not a
  log is still left alone.
- On the site: logs are read in the background, with progress by size and a way to stop, and your days
  appear as they are counted. After Claude Code you are offered Codex, and the other way round.

### Changed

- **Totals include what Claude Code reports for days whose logs are gone.** It deletes logs after 30
  days by default, and until now those days were missing. agentmon counts the logs as before and adds
  only what Claude Code's own count has beyond them, for each day and model. Cards, links, pages, the
  terminal, `--json` and MCP all show the same total and say how much of it is reported. That part
  cannot be checked and has no price, project or hour, so cost, projects, hours and Habits are still from
  logs alone. The active days, the streak and the busiest day of a Token Year do include reported days.
- `agentmon --json`, `agentmon year --json` and `agentmon doctor --json` are version 2. `tokens` has
  `counted`, `reported`, `undated` and `total` in the first two, and `summary.totalTokens` is the total.
  Before, it was what is now `counted`. Rows by model and by agent, and the days of `year --json`, hold
  reported tokens too: without `reported` you have the old figure. `doctor --json` has the total only.
- A link to a year with reported tokens needs this version. 0.3.1 says that such a link is cut off.
  Links made before still open.
- An agent that already has the MCP server gets three more tools, `list_sessions`, `pick_up` and
  `ask_sessions`. They answer with nothing from a session until you allow it for a project.
- Spend leads with tokens when Tokens is chosen.

### Fixed

- A round of Versus that cannot be judged is "not played". It was called a tie.
- Long project names no longer push the list off a phone's screen.
- **Opening your folder on the site.** The page told people to choose their home folder, which Chrome
  refuses. It now copies the path, shows the keys for your computer and leads with what works. A drop
  that found nothing said nothing; every try now ends in numbers, progress or a sentence about what was
  found and what to do.
- Dropping a folder on the site no longer looks through all of it, only where Claude Code and Codex
  keep their logs.

## [0.3.1] — 2027-01-01

### Fixed

- The site moved to [agentmon.satviksawhney.in](https://agentmon.satviksawhney.in), and 0.3.0 refused
  links on that address. Links on the old and the new address both work now.

## [0.3.0] — 2026-12-31 — Token Year

The first release after 0.1.1. There is no 0.2.0.

### Added

- **`agentmon year`**: a year with coding agents as cards to post: Poster, Type, Receipt, Plot
  twist and Roast, each in sizes for X, LinkedIn and stories. The work happens on the computer
  it runs on. An agent may add its own words with `--story`; it cannot write a figure.
- **`agentmon month`**: the same cards and links for a month. In the first week it is about the
  month that just ended. Both dashboards offer every month under Year.
- **Links and Versus**: `--share` makes a link that holds the year itself, after listing what is
  in it. `--vs <link>` puts two years next to each other in seven rounds.
- **For agents**: a paste prompt, a skill (`make-token-year`), a Claude Code plugin
  (`token-year@agentmon`) and `agentmon mcp` with six tools.
- **The ledger**: agentmon keeps what each log added up to in `~/.agentmon`, so totals no longer
  shrink when a coding agent deletes its logs, and next year's Token Year can hold a whole year.
  Logs that have not changed are not read again. No prompts, replies or code are stored.
  `agentmon ledger off` stops it; `agentmon ledger delete` removes it.
- **`agentmon doctor`**: what was read, what is missing and why, and whether your history is safe.
- **`agentmon web`**: the dashboard in a browser, from the published package, with no clone and no
  build. The same five sections and the same numbers as the terminal. Every filter, search, sort and
  opened row is in the address, so Back, reload and bookmarks work. Lists can be searched and sorted,
  everything works from the keyboard, and it fits a phone.
- **Spend by subagent, skill, MCP server and effort**, next to model, agent and kind of token, in
  both dashboards and in `what_drove_spend`. An MCP server is counted for the replies that were
  first to read its answers; older versions of Claude Code credited it with everything after.

### Changed

- **Node 22.15 or later** is required, up from 18, to read the compressed sessions Codex writes.
- Every response is counted once. Forked, resumed and copied Codex sessions, and Claude
  responses split over several files, were counted more than once before.
- Prices come from a file bundled with each release, generated from models.dev plus sourced
  corrections, and a model without a public price is named and left out of the total.
- **The terminal dashboard is rebuilt** in five sections: Year, Spend, Sessions, Projects and
  Habits. Token Year is the first one: choose a card, save it, copy the post or a link without
  leaving. Ctrl-K jumps to any session, project or model; `/` searches a list; `f` counts only what
  is chosen, on every section. Lists and details sit side by side in a wide window.
- The old screens are part of the five: Models, Sources and Cache are in Spend, Activity and Tools
  in Habits, and warnings behind `i`.
- It fits every window from 60 by 16, follows a light or a dark terminal, and works without any
  color. `--theme` or `AGENTMON_THEME` chooses.
- The web dashboard's ten pages are now the same five sections, and the old addresses lead to them.
  The warnings no longer ask you to edit a source file.
- The site's front page opens with an invented year you can play and the line that makes yours. It
  is plain HTML with no framework.
- The site keeps what it counted, so a reload no longer asks for your folder again, and it no longer
  offers OpenCode, whose database a browser cannot read.
- Days without any use are drawn in the web charts too, so a quiet month looks quiet.
- A Codex session is named by the name Codex gives it, no longer by the first words you typed.
- "Today" and "Last 7 days" in the dashboard start at midnight. `--from 7d` is still exactly
  seven days back from now.

### Removed

- The old marketing page and its animation library.
- The local server that needed a clone (`npm run dev` on your own logs), with its API. Use
  `npx agentmon@latest web`.
- The table of slash commands. It needed every prompt you ever typed to be read into the page.

Reasons for each of these are in [docs/decisions.md](docs/decisions.md).

## [0.1.1] — 2026-09-06 — pricing refresh

`agentmon` CLI 0.1.1. Branched off the deployed `main`. Pricing-only: no source
loaders, no UI work. (0.2.0 is reserved for the terminal-dashboard overhaul.)

### Fixed — models released since the last deploy were costing $0

`canonicalizeModel()` maps raw model strings through a hand-maintained lookup;
anything it misses falls through to `"unknown"`, which prices at **$0**. The
table had no entry for **Claude Opus 5** or **Claude Sonnet 5**, both released
after the last commit to `main`, so the largest part of most users' spend was
reported as zero. The dashboard did raise its amber "unpriced model" banner, but
the headline cost figure — the number people actually read — was silently short.

Measured against a real 869-file `~/.claude` corpus (141,744 priced assistant
messages): **141,683 of them are now priced, up from 408**, and the estimated
total moves from **$13.62 to $16,103.90**.

To stop this recurring, `canonicalizeModel()` now carries an explicit warning
that it is the one per-model map the compiler cannot enforce — every other map is
an exhaustive `Record<CanonicalModel, …>` that fails the build when incomplete.

### Changed — every rate verified against the vendor's own page

All rates are now transcribed from each vendor's public pricing page with the
source URL and fetch date cited inline (fetched **2026-09-06**). The
"⚠️ EDITABLE PLACEHOLDER" warnings are gone.

- **Anthropic** — full lineup: Fable 5.1, Mythos 5.1, Opus 5, Sonnet 5,
  Haiku 4.5, plus legacy (Fable/Mythos 5, Opus 4.8/4.7/4.6/4.5, Sonnet 4.6/4.5)
  and retired ids (Opus 4.1/4, Sonnet 4, Haiku 3.5) for older transcripts.
  - **Opus 4.8 / 4.7 corrected `$15/$75` → `$5/$25`** — they had been carrying
    the retired Opus 4.1-generation rate, overstating Opus cost 3×.
  - **Sonnet 5 is `$2/$10`.** The introductory price became permanent; the
    increase to `$3/$15` scheduled for 2026-09-01 was cancelled.
  - **Fable 5.1 / Mythos 5.1 break the usual cache-read rule** — `0.025×` base
    input ($0.25), not `0.1×`. Rates are transcribed, never derived, so this is
    correct rather than silently 4× high.
- **OpenAI** — **GPT-6 Astra** (`$10/$50`, released 2026-09-04) plus the GPT-5.6
  family (Sol `$4/$20`, Terra `$2/$12`, Luna `$0.20/$1.20`), GPT-5.4/5.3-codex/
  5.2/5.1, the mini/nano tiers, and the o-series. Note Sol is `$4/$20`; several
  third-party trackers list `$5/$30`.
- **Open-weight models** — new `OSS_PRICING` table quoting each maker's own
  first-party API, the same basis used for Anthropic and OpenAI: DeepSeek
  V4-Pro/V4-Flash, Kimi K3/K2.6, GLM-5.3/5.2/5.3-Flash, Qwen3.8-Max. Models run
  locally have no marginal token cost — OpenCode records `cost: 0` and that
  recorded zero is used as-is, so local stays free.

Deliberately not modelled, because transcripts do not record which tier a
request used: OpenAI long-context (>272k input) and fast-mode premiums, and
DeepSeek's 2× peak window (01:00–04:00 and 06:00–10:00 UTC, Mon–Fri — the
off-peak rate is stored). Qwen is the International/Singapore endpoint; the
Beijing endpoint is 60–70% cheaper. Each of these makes estimates conservative
rather than overstated.

### Changed — unrecognized models no longer get a guessed rate

`OPENAI_DEFAULT_RATES` silently charged *any* unrecognized non-Anthropic model at
GPT-5 rates while simultaneously flagging it as unpriced. That fabricated spend
and contradicted the warning. Unknown models now contribute `$0` and raise the
warning — the same honest behaviour the Anthropic path already had.

Rate lookup also strips OpenCode's `providerID/modelID` prefix, so
`deepseek/deepseek-v4-pro` resolves, and a trailing `-YYYYMMDD` snapshot suffix.

Non-Anthropic cache **writes** are now billed where the provider charges for them
(GPT-6 Astra, GPT-5.6 family; every other entry is 0). This is a real behaviour
change, not a no-op: OpenCode maps `tokens.cache.write` into `cacheCreate`, so an
OpenCode record on one of those models with no recorded cost previously had its
cache writes ignored and now has them billed. Codex only ever populates
`cacheRead`, so nothing changes there.

### Verification

Web `tsc` + `lint` + `next build` green; CLI `tsc` + `tsup` green (the TUI bundles
the same `src/lib` via the `@core` alias, so it inherits every rate). Rate tables
and canonicalization were additionally exercised against the real corpus through
the shipped modules — not a reimplementation.
