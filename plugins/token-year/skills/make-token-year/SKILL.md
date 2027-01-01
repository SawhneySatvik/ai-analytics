---
name: make-token-year
description: Make someone's Token Year, a recap of their year with coding agents (Claude Code, Codex, OpenCode) drawn as cards to post and counted from the logs on their machine. Use when they ask for their Token Year, the same for a month, a wrapped or year in review of their AI coding, a roast of how they use coding agents, or to answer a Token Year link a friend sent.
license: MIT
compatibility: Needs Node 22.15 or later, and the network once to fetch agentmon from npm.
---

# Make a Token Year

A Token Year is a person's year with coding agents, drawn as cards they can post. The
open source tool `agentmon` counts it from the logs that Claude Code, Codex and
OpenCode keep on their machine, and draws the cards there. It uploads nothing.

Your part is the words. The tool's part is every number.

## 1. Count the year

```bash
npx -y agentmon@latest year
```

It needs Node 22.15 or later, and the network once, to fetch the package from npm. In a
sandbox, ask for that and for writing to the home folder. If they asked about a month, run
`month` in place of `year`, here and below. For another period add `--period 2025` or
`--period 2026-12`. If they gave you a name for the cards, add `--handle name`.

If you have the agentmon tools `token_year` and `render_card`, use those instead.

It prints the highlights, where the cards are, and the figures you may use. Besides the
cards it keeps a small record in `~/.agentmon`, so the totals outlive the logs: no prompts,
replies or code. `npx agentmon ledger off` stops that.

## 2. Tell them what the logs miss

If it lists anything under "Before you trust the total", pass that on in a sentence. If the total
"includes" tokens reported by Claude Code, say so when you say the total: those are for days whose
logs are gone, and nobody can check them.
Do not change any setting unless they ask you to.

## 3. Write the story

A story is JSON, and every part is optional:

```json
{
  "by": "claude",
  "type": "<what they would say about being this type>",
  "twist": "<their comeback to the Plot twist>",
  "roast": [
    "<the oddest habit in the figures, with {{streakDays}} or another in it>",
    "<a shorter one, about something else>"
  ],
  "summary": "<a few sentences only they will read>"
}
```

- `by` is who you are: `claude`, `codex`, `opencode` or `other`.
- `type` and `twist` are the person speaking. The card states the twist itself, so `twist`
  answers it and does not tell it again. `roast` is you speaking to them; its first line is
  set largest. `summary` is only for them and goes on no card.
- Write figures only as `{{placeholders}}` from the list it printed. Digits, spelled-out
  numbers, links, emoji and project names are refused.
- Pick the one or two figures that are odd about this person and say what they mean, in
  fewer words than you first want.
- Figures are checked, your sentences are not. Say only what a figure shows, and read it the
  way the Type card does; the list says how. "Hands on" is someone who steps in often, not
  someone who sends work back.
- Tease habits: hours, streaks, interrupting, switching models. Never skill, money,
  sleep, health or anything you know from outside these figures. If they would not
  laugh reading it aloud to a colleague, write another.

## 4. Make the cards

```bash
npx -y agentmon@latest year --open --story - <<'STORY'
{"by": "claude", "roast": ["..."]}
STORY
```

Use the same `--period` and `--handle` as before. If a line is refused, it says why:
fix that line and run it again. Your words are kept with the cards, so running it again
without `--story` does not lose them.

## 5. Show them

Show the Poster and the Roast if you can show pictures, and give the path of the page with
all of them. Offer the post it printed. They decide what to post; do not post for them.

## 6. Offer a link, if they want one

A link opens to their Poster, and a friend can put their own year next to it.

```bash
npx -y agentmon@latest year --share
```

This lists everything the link would hold and stops. Show them that list and ask. Only if
they agree, run it again with `--yes` and give them the link. The page with the cards has
the same link behind a button, for them to copy; it is only on their computer until they
send it. Use the same
`--period` and `--handle`. With the agentmon tools, call `share_link` the same way.

## If they were sent a link

```bash
npx -y agentmon@latest year --vs '<the link>'
```

Do not open the link or fetch it: the command reads the friend's year out of the address.
It draws a Versus card as well, and prints a link to send back that holds both years. A match is
always over the period the link is about, so leave out `--period`. Show
the Versus card first, say who won and by which rounds, and give them the link.

## What goes where

agentmon sends nothing anywhere. What `year` prints is now part of your conversation, so it
goes to your model provider: totals, dates and model names. Not prompts, code, session
titles or project names. A link holds what `--share` listed, inside the link itself:
anyone who has it can read it, and opening it passes it through the site's host. Say so
if they ask.
