# agentmon

[![Star on GitHub](https://img.shields.io/github/stars/SawhneySatvik/ai-analytics?style=social)](https://github.com/SawhneySatvik/ai-analytics)

A fast terminal dashboard for your local AI coding usage — **Claude Code**, **OpenAI Codex**, and **OpenCode** — in one place. Reads your data on-device; nothing ever leaves your machine.

```bash
npx agentmon
```

Built by **[Satvik Sawhney](https://satviksawhney.vercel.app)** — if you like it, please ⭐ the [repo](https://github.com/SawhneySatvik/ai-analytics).

<!-- screenshot -->

## Why

You already generate a goldmine of usage data locally (`~/.claude`, `~/.codex`, OpenCode's SQLite). `agentmon` turns it into an instant, keyboard-driven dashboard right in your terminal — tokens, cost, models, projects, sessions, and when you actually work.

## Install

Run it directly (no install):

```bash
npx agentmon
```

Or install globally:

```bash
npm i -g agentmon
agentmon
```

Requires **Node 22.15 or newer**, the first version that can open the compressed sessions Codex writes.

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

## Screens

| Screen | What it shows |
| --- | --- |
| **Overview** | Headline KPIs, a tokens-per-day sparkline, and your top models / projects / tools |
| **Models** | Per-model tokens, cost, and share |
| **Projects** | Every project ranked; press <kbd>Enter</kbd> to drill into its sessions |
| **Sessions** | Recent sessions; press <kbd>Enter</kbd> for a detail view (timeline, tools, models) |
| **Activity** | An hour × weekday heatmap plus by-hour and by-weekday breakdowns |

## Keys

```
1–5 / Tab / ← →   switch screens        ↑ ↓  or  j k   move selection
Enter             open detail           Esc            back
f   date range    s   source (CLI)      m   heatmap metric (Activity)
r   refresh       ?   help              q / Ctrl-C      quit
```

## Options

```
agentmon [options]          the dashboard
agentmon year [options]     your Token Year; see agentmon year --help
agentmon mcp                figures for your coding agent, over MCP

  --from <when>     all, an age like 7d, 24h or 6w, or a date like 2026-11-18
  --source <tool>   claude | codex | opencode     (default: all)
  --scope <scope>   all | main | subagent         (default: all)
  --json            print a JSON summary and exit (great for scripts/CI)
  --no-color        disable colors (also honors NO_COLOR)
  -h, --help        show help
  -v, --version     print version
```

When stdout isn't a TTY (e.g. piped), `agentmon` prints a concise text summary instead of the interactive UI. `--json` emits the full numbers for scripting.

## Configuration

Point it at non-default data directories or limit the sources via env vars:

```
CLAUDE_HOME        alternate Claude dir   (default: ~/.claude)
CODEX_HOME         alternate Codex dir    (default: ~/.codex)
OPENCODE_HOME      alternate OpenCode dir (default: ~/.local/share/opencode)
ANALYTICS_SOURCES  comma list, e.g. claude,codex   (default: all)
```

## Privacy

Everything runs locally. `agentmon` reads your own usage files and shows them in your terminal, in your cards or to the agent that asked. It makes no network call and uploads nothing. A Token Year link is made on your machine and goes only where you send it.

## Author

Built by **[Satvik Sawhney](https://satviksawhney.vercel.app)** —
[portfolio](https://satviksawhney.vercel.app) · [GitHub](https://github.com/SawhneySatvik).

If `agentmon` is useful to you, please **[⭐ star it on GitHub](https://github.com/SawhneySatvik/ai-analytics)**.
