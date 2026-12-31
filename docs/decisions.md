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

## Token Year cards

**The big figure is tokens.** The campaign is called Token Year and it is the number
people compare. Who someone is lives on the Type card.

**Chosen from three directions: the number bent by the days.** The others were a
calendar of moons and growth rings. The moons were accurate but read as a chart, with
large gaps for a short history. The rings were handsome, but nobody could find their
own week in them, and a full year turned to moire at phone size. Only the number says
what it is about in a second and still looks different for every history.

**The figure appears twice.** In a blind reading at phone width, the first lettering
was misread on three of six cards (7 as 1, 4 as 1). The digits were redrawn and a
second blind reading of eight new totals got all eight. The plain-type repeat stays
anyway, because a wrong reading would be repeated as fact.

**All bars share one scale.** An earlier version stood each bar on the bent lettering,
so an ordinary day in a busy month looked taller than a bigger day in a quiet one.

**Cards are outlines, not text.** Fonts would have to be present in the terminal, the
browser and the server, and would differ between them. Outlines cost about 70 KB a
card and remove the problem, along with the screenshot library the web page used.

**Local cards are drawn from the same reduced data a link holds**: 32 heights and a
night flag per day. What you see on your disk is what a friend will see.

**Versus has one round about volume.** The others are longest streak, cache use,
models tried, longest run on one prompt, days without an agent ("touched grass") and
finishing by 8pm, so stopping counts for something. Figures that print the same are a
tie. Touched grass is not judged when session logs are missing. A reviewer asked for
fewer rounds with one meaning each; seven stay because the brief asks for them, and
the result is now the headline so the rounds are there for whoever wants them.

**On Versus the winner is on top**, whoever made the card, so the scores read in the
order of the headline and both people get the same picture. Days off are counted over
the dates printed on the card.

**A close call is not shouted.** On the Type card neither end of a scale is bold when
the measurement sits next to our cut-off.

**The second review changed facts, not only looks.** Someone seeing the cards for the
first time pointed out that using two tools on one day is not "playing them against
each other", and that a share of days off did not match the dates beside it. Both were
fixed, and the first now shows the days in question.

**Cards say "I", the terminal says "you".** "41% of your prompts" on a posted card
would be talking to that person's followers.

**The receipt says "not my bill", not "not what I paid".** The first is true for
everyone. The second might not be for someone who pays per token.

**No receipt when nothing has a price.** It would print $0.00, which is false. Where
only some models have a price, the receipt lists the rest as "no price" and the post
says "at least".

**Decided here rather than asked.** The design guides used for this work ask for
sign-off on direction, palette and type before building. The brief says to decide and
write down why, so those choices are recorded here and in `DESIGN.md`.

**The nine old templates, the emoji personas and the badges page are gone.** They
said different things about the same person than the new agent type does.

## The command, the skill and the MCP server

**Cards go to `~/token-year-2026`, not the current folder.** An agent usually runs the
command inside a repository, where twenty pictures would be a nuisance and could be
committed. Where the home folder cannot be written to, they go to the temp folder.

**The paste prompt says `agentmon@latest`, cards print `agentmon`.** `npx agentmon` uses
an older copy if one is installed globally, and 0.1.1 has no `year`. A card has to be
short, and a person typing it can read the error.

**The prompt carries the command.** An agent told only to open a web page and follow it
is right to be careful. The page explains; the command works without it, and prints the
next step.

**Agents write words, never figures.** A story names figures as `{{placeholders}}`.
Digits, number words, unknown placeholders, comparisons with other people, links and
project names are refused, with every problem listed at once so one retry is enough.
"One" is allowed, since "one more thing" is not a claim.

**`token_year` is for recaps, `usage_summary` for questions.** The first comes with the
rules for writing a story, which would be noise in an answer about last month.

**The MCP server is written here.** The official library adds about 95 packages to
something mostly run through npx. The server has only tools, so the protocol is one
file. It speaks both the revision with a handshake and the 2026-07-28 one without, and
is checked against the official clients of each.

**It reads no logs until asked something.** Clients give a server a few seconds to say
what it can do; that takes 40 ms.

**Its first start through npx takes about five seconds,** because npx downloads the
package. After that it is under one. Codex waits ten seconds and Claude Code thirty, so
both are safe. OpenCode waits two, so the tools may be missing the very first time.

**"Replies per prompt" and "longest run" count the same replies.** Both include work
done by subagents. The first is an average over the period and the second the most after
any one prompt.

**It does not reuse `agentmon --json`,** which names projects. Project names leave only
through `what_drove_spend`, and only with `project_names`.

**The Claude Code plugin is called `token-year`.** Another project uses the AgentMon
name, so we do not take `/agentmon` there. The skill is `make-token-year`, because Codex
shows a model only the name at first.

**The skill and `year.md` are one text,** kept equal by a test, so an agent gets the
same instructions whichever way it arrives.
