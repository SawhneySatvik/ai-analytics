# Coding CLI Usage Analytics

[![Star on GitHub](https://img.shields.io/github/stars/SawhneySatvik/ai-analytics?style=social)](https://github.com/SawhneySatvik/ai-analytics)

Built by **[Satvik Sawhney](https://satviksawhney.vercel.app)** · [GitHub](https://github.com/SawhneySatvik) — if you find this useful, please ⭐ the [repo](https://github.com/SawhneySatvik/ai-analytics).

A dashboard over your AI coding-CLI usage — tokens, cost (estimated), models,
projects, sessions, tools, cache behavior, and activity patterns. It reads
**Claude Code** (`~/.claude`), **OpenAI Codex CLI** (`~/.codex`), and **OpenCode**
(`~/.local/share/opencode`), with a `source` filter and per-tool breakdown to
compare them.

**Your data never leaves your device.** Every way of running this reads the
transcripts on *your* machine and aggregates them locally — there is no upload and
no analytics back-end.

## Token Year

Your year with coding agents as cards to post: a Poster, a Type, a Receipt, a Plot twist
and a Roast. Paste this into Claude Code, Codex or OpenCode:

```text
Make my Token Year, a recap of my year with coding agents. Run `npx -y agentmon@latest year`: it counts my local agent logs, draws the cards on this machine and uploads nothing. Then do what it prints to add a short roast in your own words, and show me the Poster. How it works: https://agentmon-ai-analytics.vercel.app/year.md
```

Or run it yourself:

```bash
npx agentmon@latest year
```

It draws the cards on your machine, in sizes for X, LinkedIn and stories, and opens them.
Cards hold totals, dates and model names, never project names or prompts.

agentmon itself sends nothing anywhere. If an agent runs it, the totals it prints become part of
that conversation, so they go to the model provider your agent uses. The agent writes
words only: every figure on a card is filled in by agentmon.

### Send it, and compare

```bash
npx agentmon@latest year --share        # lists what a link would hold, asks, then makes it
npx agentmon@latest year --vs '<link>'  # your year next to a friend's, and a link to send back
```

The link is the data: the days, the totals and a name if you gave one, up to about 450
characters. There is no database and no account. Anyone who has the link can read it, and
opening it passes it through the site's host, Vercel, which draws the page and the preview
picture from the address. Prompts, code, project names, model names and cost are never in
it. Figures are self-reported.

### For your agent

| | |
| --- | --- |
| Skill, for any agent | `npx skills add SawhneySatvik/ai-analytics --skill make-token-year -g` |
| Claude Code plugin | `/plugin marketplace add SawhneySatvik/ai-analytics`, then `/plugin install token-year@agentmon` |
| MCP, Claude Code | `claude mcp add --transport stdio --scope user agentmon -- npx -y agentmon@latest mcp` |
| MCP, Codex | `codex mcp add agentmon -- npx -y agentmon@latest mcp` |

The MCP server has six tools: `token_year`, `render_card`, `share_link`, `usage_summary`,
`what_drove_spend` and `compare_periods`. `npx agentmon mcp --help` has the OpenCode
settings.

## Three ways to use it

| | What | Reads your data |
| --- | --- | --- |
| **Local dashboard** | The full Next.js web app, run on your machine | The **server** reads `~/.claude` etc. at request time |
| **Hosted web** | A site you can share as a URL (e.g. Vercel) | The **browser** reads the visitor's own files on-device (zero upload) |
| **Terminal TUI** | `npx agentmon` — a keyboard-driven dashboard in your terminal | Reads your data on-device |

Same data layer and the same numbers across all three — only *where the files are
read* differs.

---

## 1. Local dashboard

```bash
cd analytics
npm install
npm run dev      # http://localhost:4477 (this computer only)
```

`npm run build && npm start` runs the production build on the same port.

The local app is **SSR**: the Node server reads your `~/.claude` / `~/.codex` /
OpenCode data directly, so it works with zero setup and always reflects the latest
transcripts (hit **Refresh** to re-ingest).

### Pages

Overview · Tools (per-source) · Models · Projects · Sessions · Tool Calls ·
Activity · Cache · **Token Year**. A global filter bar scopes everything by date range,
project, model, branch, source, and main-vs-subagent.

### Themes

Six curated themes via the header theme menu (+ an **Auto / system** option),
persisted with no flash on reload: **Midnight** (default dark), **Nord**, **Mono**,
**Paper**, **Rosé**, and **Solar**. Charts recolor per theme.

### Token Year cards

`/share` draws your year as a Poster, a Type, a Receipt, a Plot twist and a Roast, in
sizes for X, LinkedIn and stories. Cards are drawn and saved on your device. They
hold totals, dates and model names, never project names or prompts. See
[DESIGN.md](./DESIGN.md).

### Fast revisits

Navigations are instant after the first load: a stale-while-revalidate client cache
dedupes and shares `/api/*` requests across pages, and the server memoizes each
aggregation per snapshot signature.

---

## 2. Hosted web (client-side, zero upload)

A second build target produces the public site. Its pages are static, and the *browser*
reads the visitor's own files and does all ingestion and aggregation on-device, so you
can host one URL and anyone gets their own dashboard without installing anything.

```bash
npm run build:hosted                       # no /api routes; demo dataset bundled
npx next start -H 127.0.0.1 -p 4477        # preview locally
```

Two routes run on the server, and only for shared links: `/y/<year>` returns the page and
`/card/<year>` its preview picture, both drawn from the address alone. `vercel.json` is
set up for this; point Vercel at the repo. To host it somewhere else, set
`NEXT_PUBLIC_SITE_URL` when building, and `AGENTMON_SITE_URL` for the command.

**Connecting data in the browser:**

- **Connect your home folder** (Chromium — Chrome/Edge): the File System Access
  picker opens at your home folder; select it and the app finds the *hidden*
  `~/.claude` and `~/.codex` inside automatically (nothing else on disk is read).
- **Upload / drag-and-drop** (every browser): pick or drop a folder / `.jsonl`
  files. A built-in "Can't find your folder?" helper shows how to reveal hidden
  folders for your OS.
- **Try the demo**: a bundled synthetic dataset so anyone can explore instantly.

Granted folders are remembered (IndexedDB) so you don't re-pick on return. Currently
covers **Claude + Codex**; OpenCode (SQLite) on the web is a follow-up.

> Generate/refresh the bundled demo with `npm run gen:demo`
> (→ `public/demo-snapshot.json`).

---

## 3. Terminal TUI — `agentmon`

A fast, fullscreen, keyboard-first dashboard for the same data, distributable via
`npx`:

```bash
npx agentmon
```

It reuses this repo's data layer (bundled in) and ships only `ink` + `react`. See
[`cli/README.md`](cli/README.md) for screens, keys, flags (`--json`, `--from`,
`--source`, …), and packaging.

---

## How it works

- **Ingestion** is a source-agnostic orchestrator: each CLI tool has its own loader
  under `src/lib/sources/` that discovers its files and normalizes them into one
  shared `MessageRecord` shape, tagged with a `source`. The **per-file parsing** is
  pure (`sources/claudeParse.ts`, `sources/codexParse.ts`) and shared by both the
  Node loaders and the in-browser ingest; `src/lib/snapshot.ts` (`finalizeSnapshot`)
  combines results, materializes cost, and sorts.
  - **Claude** streams every `~/.claude/projects/**/*.jsonl` transcript (including
    nested `subagents/`), dedups resumed/forked lines by `uuid`, folds the multiple
    JSONL lines of one response into a single record per `message.id` (Claude writes
    one line per content block, all repeating the same `usage` — naive summing
    overcounts output ~4.7×), reads the final `message.usage` directly, and counts
    subagent/sidechain tokens.
  - **Codex** reads `~/.codex/sessions/**/rollout-*.jsonl` and derives per-turn usage
    by **diffing the cumulative `total_token_usage`** between `token_count` events
    (the per-event `last_token_usage` is unreliable on older builds), reconciling
    exactly to each session's final total. The model name comes from `turn_context`.
  - **OpenCode** reads the SQLite DB at `~/.local/share/opencode/opencode.db` via
    Node's built-in `node:sqlite` (no extra dependency), one record per assistant
    `message`. OpenCode persists a real USD `cost`, so that value is used as-is
    (`0` for free/local models is correct). *Local/TUI only for now.*
- **Caching** (`src/lib/cache.ts`) parses once and reuses the result until the files'
  mtime/size signature changes. The **Refresh** button forces a rebuild.
- **Aggregation** (`src/lib/aggregate.ts`) computes all summaries/breakdowns from the
  in-memory records, scoped by the global filters. The same pure response builders
  (`src/lib/responses.ts`) back both the API routes and the in-browser static client,
  so the numbers are identical everywhere.
- **Cost** (`src/lib/pricing.ts`) is an estimate at **API list prices**, not what you
  paid. Rates are bundled with each release in `src/lib/prices.json`, generated by
  `npm run gen:prices` from models.dev plus the sourced corrections in
  `scripts/price-overrides.json`. Long-context tiers, fast mode, US-only inference and
  web searches are included. A model with no public price is named and left out of the
  dollar total; it is never counted as $0.

Why each of these works the way it does is in [docs/decisions.md](docs/decisions.md).

## Config

Environment variables (apply to the local app and the TUI):

- `CLAUDE_HOME` — alternate Claude data dir (defaults to `~/.claude`).
- `CODEX_HOME` — alternate Codex data dir (defaults to `~/.codex`).
- `OPENCODE_HOME` — alternate OpenCode data dir (defaults to
  `~/.local/share/opencode`).
- `ANALYTICS_SOURCES` — comma-separated list of tools to ingest
  (e.g. `claude,codex,opencode`; defaults to all). Set `ANALYTICS_SOURCES=claude`
  for the Claude-only view.

## Scripts

```bash
npm run dev           # local dashboard (SSR) on :4477
npm run build         # local production build
npm start             # serve the local production build
npm run build:hosted  # production build of the public site
npm run gen:demo      # regenerate public/demo-snapshot.json from invented logs
npm run gen:prices    # refresh src/lib/prices.json
npm run lint && npm run typecheck && npm test
```

## Notes

- Totals can be checked with `python3 scripts/independent-count.py`, which shares no code
  with agentmon.
- Day buckets use the machine's (or visitor's) local timezone.
- Honors `prefers-reduced-motion`.

## Author

Built by **[Satvik Sawhney](https://satviksawhney.vercel.app)** —
[portfolio](https://satviksawhney.vercel.app) · [GitHub](https://github.com/SawhneySatvik).

If this is useful to you, please **[⭐ star the repo](https://github.com/SawhneySatvik/ai-analytics)** —
it genuinely helps.
