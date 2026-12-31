# Decisions

Why agentmon works the way it does, newest milestone last. Each entry says what
was decided, why, and what would change it.

## Correct numbers (0.2.0)

**A response is counted once, by its id.** Claude Code writes one line per
content block and repeats the usage on each; resuming a session copies earlier
lines into a new file. The last line of an id wins within a file, the larger
count wins across files, and tool calls are counted by their own ids.

**Only advisor steps are added from `usage.iterations`.** The top-level totals
already equal the sum of the other steps. There is one exception: when history
is carried into a new transcript, the copy's totals are set to zero but its steps
are kept. The steps then stand in for the totals, and the shared id stops the
copy from being added to its original.

**Codex usage comes from per-response records.** Older rollouts only have a
running total, and a forked or resumed thread starts that total at its parent's.
Read as usage, that repeats everything the parent did. So the first total in a
file is only a baseline: the size of the last call says what was new. Subagent
threads have their own response ids and do not repeat their parent.

**Models are named by rule.** `claude-opus-5-6` becomes "Opus 5.6" because of its
shape, not because of a list. The old lookup table priced any new model at $0
until someone remembered to edit it.

**No price means "no price", never $0.** Unpriced models keep their tokens, are
left out of the dollars, and are named in a visible note. OpenAI's automatic
review model (`codex-auto-review`) has no public price, so it is always listed.

**Prices ship with each release.** `npm run gen:prices` builds `prices.json` from
models.dev plus `scripts/price-overrides.json`, which names its sources. No
network access at run time. Long-context tiers, fast mode, US-only inference and
web searches are priced. Two OpenAI pages disagree on long-context output for
GPT-6.3 Astra ($60 or $80) and GPT-6.2 Sol ($15 or $20); we use the lower figure,
from the model pages. OpenAI's priority tier is not priced separately.

**Dollars are API list prices.** They are not what anyone on a subscription paid,
and every surface says so. OpenCode records a cost per message; we use it when it
is above zero. A recorded zero is kept only for local and free models, because
OpenCode also writes zero for subscription logins.

**Files are streamed and never held whole.** V8 cannot hold a string over about
512 MB, so the largest sessions used to disappear without a word. The CLI spreads
files over worker threads and falls back to one thread if workers cannot start. A
file that still cannot be read is named, with the reason, on every surface.

**A project is its folder.** Commands run in subfolders, subagents and worktrees
all belong to the repository they came from.

**The local server answers this machine only.** It binds to 127.0.0.1 and checks
the Host, Origin and Sec-Fetch-Site headers, because a website open in the same
browser could otherwise read session titles.

**Node 22.15 is the minimum.** It is the first version that opens the compressed
sessions Codex now writes.

**Next.js stays on 15.5.** 15.5.31 has the security fixes; version 16 is a
separate migration.

**Examples are invented.** `scripts/synth.ts` writes histories in the real log
formats for tests, the demo and every sample card.

### How the totals were checked

`scripts/independent-count.py` was written separately, in another language, from
notes on the formats. On a real machine with a long history it matched agentmon
exactly for every Claude Code and Codex model, and a second price calculation with
hand-typed rates matched to the cent. Both were
written by the same author from the same reading of the formats, so this rules out
coding mistakes, not a shared misunderstanding. Totals have not been compared
with a provider's invoice.

## Token Year

**One object feeds everything.** `src/lib/tokenYear/` turns a snapshot and a
period into a versioned `TokenYear`. The terminal, cards, links, skill and MCP
server read it and nothing else, so a figure cannot differ between them.

**It is written field by field from an allow-list.** Project names, titles,
paths, prompts, branches and custom tool or agent names never enter it. A model
whose name is not public knowledge is filed under "Other models", because
fine-tunes and private endpoints are often named after clients.
`test/privacy.test.ts` hides names in every field a log can hold and looks for
them in what comes out.

**It says what the logs cover.** A period whose logs start more than a week late
is "since 24 Nov", never the year. Claude Code keeps its list of typed prompts
after deleting the sessions, so prompts without a session show how much is
missing. Where many are missing, facts about shares of the whole are not offered,
and a gap in the logs is not called time off.

**Agent types use fixed cut-offs.** Replies per prompt (15), share of tokens on
the busiest tenth of days (35%) and share of prompts between 8pm and 5am (35%)
give eight types. We picked the cut-offs. They are not percentiles, because we
hold no data about anyone else.

**The plot twist is measured against an ordinary year, not other people.** Each
candidate is scored by its distance from what the figure would be if nothing were
unusual, such as two weekend days in seven.

**In January and February the default is the year that just ended.**
