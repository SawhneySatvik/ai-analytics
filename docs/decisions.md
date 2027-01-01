# Decisions

Why agentmon works the way it does, newest milestone last. Each entry says what
was decided, why, and what would change it.

## Correct numbers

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
browser could otherwise read session titles. (The server is `agentmon web` now; see
the last section.)

**Node 22.15 is the minimum.** It is the first version that opens the compressed
sessions Codex now writes.

**Next.js stayed on 15.5 until the old web app was gone.** 15.5.31 had the security fixes, and
moving ten pages to 16 only to delete them made no sense. The site is on 16 now; it is a few route
handlers, and none of them needed a change.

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
is "since 24 Nov 2026", never the year. Days that Claude Code reports count as covered. Claude Code keeps its list of typed prompts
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

**A day's height is in proportion to its tokens.** Heights first followed the tokens to the power
0.6, to keep a launch week from flattening the rest of a year. A reviewer measured the bars against
the figures printed next to them and got 1.5 times the total, so the card overstated ordinary days.
Drawn straight, a year of bursts is mostly short bars, which is what it was. An active day still gets
at least one step of the 31, so none disappears.

**All bars share one scale.** An earlier version stood each bar on the bent lettering,
so an ordinary day in a busy month looked taller than a bigger day in a quiet one.

**A person's name starts the line.** A fresh reader of the first set saw the number and
missed whose it was, so the foot of a card now reads "@name used 1.97B tokens in 2026".
Every card prints one command, `npx agentmon year`, which makes all of them. With
`--template` on the end it was half the size.

**Jokes and types say only what was counted.** "Reads every line" and "every dusk" went,
because counts cannot show either. A line about someone's prompts needs 40 a day.

**A day is drawn from 6am.** From midnight, one night's work was split between the two
ends of the chart.

**A year's barcode has a stripe a week.** 365 stripes blurred to grey.

**Cards are outlines, not text.** Fonts would have to be present in the terminal, the
browser and the server, and would differ between them. Outlines cost about 70 KB a
card and remove the problem, along with the screenshot library the web page used.

**Local cards are drawn from the same reduced data a link holds**: 32 heights and a
night flag per day. What you see on your disk is what a friend will see.

**On Versus a person has one color.** Their bars and the rounds they won share it. Before, yellow meant
both "after 8pm" and "won this round" on one card; hours are a round of their own there already. Each
strip says what its tallest bar stands for ("up to 476M a day"), because two years 23 times apart look
alike when each is drawn to its own scale.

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
through `what_drove_spend`, and only with `names`.

**The Claude Code plugin is called `token-year`.** Another project uses the AgentMon
name, so we do not take `/agentmon` there. The skill is `make-token-year`, because Codex
shows a model only the name at first.

**The skill and `year.md` are one text,** kept equal by a test, so an agent gets the
same instructions whichever way it arrives.

## The share link

**The link is the data.** A year is packed into at most 408 characters of the address, or 476
with reported tokens: a version, a check, the totals, and one character per day. The server draws from that and
stores nothing, so there is no database to leak, no account and nothing to delete. The cost
is a long link that cannot be edited or withdrawn once sent, and the command says so before
making one.

**It holds only checked values.** Numbers, dates, names from fixed lists, and a handle of
letters, digits and underscores. A code is refused unless its check matches, its figures
could all be true together, and packing it again gives the same text. The check catches
links cut short in a chat, not forgery: anyone can invent figures, so the page says
"self-reported" and stays out of search.

**The page is one HTML file with no framework**, about 8 KB compressed. It has a content
policy that names its style and the scripts in it by hash, so nothing in an address could run
even if the checks above failed. React would have added about 100 KB for one button.

**The year on the page is drawn in the look that is on.** Until the site had nine looks it was the
Poster, and played once as a wave of days. Now it is the city, the animal or the roll, the same as on
the front page, so somebody who sees a friend's year and then makes one meets one thing and not two.
It stands finished, and the card itself is still what a chat shows for the link.

**The line to paste is on the page before anyone copies it.** A fresh reader would not
paste something unseen into a tool that runs commands. The year inside the link is cut short
for the eye; the whole line is what gets copied.

**On a touch screen the page says where the agent is.** Most links are opened on a phone,
and the line to paste is no use there, so the page offers to send itself to the computer.

**The match preview leaves the rounds out.** Fourteen figures cannot be read in a chat
bubble, so it shows who won and says the rounds are behind the link.

**Preview pictures are 1200 × 630.** Sites crop a link's picture to about that shape, and
the 16:9 card would lose the line with its dates. The same drawing is shown with a little
more margin at the sides.

**The hosted site is now a normal Next.js build on Vercel** instead of a static export,
because these two routes need a server. Everything else is still static. An edge function or
a second project would have split one small feature over two deployments. The `app/api`
routes, which read the disk, are left out of the hosted build as before.

**The picture is drawn with `next/og`**, which is already in Next.js, rather than the native
renderer the command uses. It is slower (about 140 ms against 13) but adds no native
dependency to the site, and each picture is cached for good.

**`--share` asks, and an agent cannot answer for someone.** In a terminal it lists what the
link holds and asks. Without a terminal it only prints the list, and says to run it again
with `--yes` once the person has agreed. The same goes for the `share_link` tool.

**`--vs` prints a link without asking.** That run was started by a friend's link and is meant
to end with one to send back. Making it sends nothing, and what it holds is printed with it.

**A friend's link is answered with its own period**, so opening a 2026 link in March 2027
still compares 2026.

**Links to other sites are refused** even though nothing is ever fetched, so nobody gets
used to pasting unknown addresses into this command. The address the command uses comes from
`AGENTMON_SITE_URL` only: `NEXT_PUBLIC_SITE_URL` is a name other projects set too.

**The site's addresses are a list in the code, today's first.** The address used to come from Vercel
when it was built there. Hours after 0.3.0 was published a domain was connected, the next build moved
every shared page to it, and the published command refused those links. Now a connected domain changes
nothing by itself. To move the site, its new address is added to the list and published first, and old
addresses stay on the list, because links on them have been sent.

**The Versus card prints `npx agentmon year`**, not `--vs <link>`. Someone who sees the
picture in a feed has no link, and `<link>` typed into a shell is an error.

## The front door

**The front page is one HTML file with no framework.** It has one job, and the old page sent
323 kB of JavaScript before anyone saw a card. It is made at build time from the same shell as
a shared link. Hosted, `/` is rewritten to `/welcome/model`; locally `/` is still the dashboard.

**It shows invented people and says so.** Their logs come from `scripts/synth.ts` and are
counted by the code that counts real ones; a test recounts them and fails if the page is out of
date. Their names all start with `example_`, so a roast on a public page never lands on
somebody's real account. Their agents' lines go through the same check as anyone's.

**The old marketing page is gone, not kept beside it.** It led with features and repeated what
the dashboard shows. With it went framer-motion, which nothing else used. The parts that did
work, choosing a folder, dropping files and the demo, are now what a dashboard address shows
until there is something to show, so a link to `/models` opens Models once it can.

**The total says "cache included".** Most tokens in a coding agent's logs are the same text read
again from cache. The vendors count them and so do we, but a reader who does not know that will
think the number is wrong, and one who does will ask. So the Poster says it.

**On a phone the first button sends the page to a computer.** Two fresh readers in a row were stuck
there: links are mostly opened on a phone, and the line to paste is no use on one.

**The line to paste does not say "do what it prints".** That is how a hostile page would put it,
and people are right to be wary of it. It says what will be asked for: a short roast.

**No word stands alone on a card's last line.** Agents write these lines, so we cannot fix them
by hand.

**An answer ends a run.** "One prompt, so many replies" is the figure people will repeat, and it
was too high wherever the agent had stopped to ask something and the person answered. An answer
is not a prompt, so it is not counted as one, but it is a person's hand on the work. Approving a
command leaves no trace in the logs, so a run may still hold some of those.

**The agent's words are kept with the cards**, in `story.json`, with their placeholders. Drawing
the cards again used to put the stock roast back without a word. The figures are filled in again
each time, and the check runs again too.

**A suggested post claims only what we know.** "You can tell exactly what happened to me in
October" was not something a counter could say.

**The image renderer is WebAssembly and always installed.** It was a native package, listed as
optional so that a machine without a build could still get SVG files. Then a fresh agent on a
machine that has a build got SVG files too: one download had failed, and npm does not mention it
when the package is optional. X and LinkedIn take no SVG, so that person had nothing to post. The
same renderer as WebAssembly drew all 36 cards we compared exactly alike, and is a smaller download
(0.95 MB against 1.7). It takes about 40 ms a card instead of 23, which nobody will see.

**The skill's example is not a story.** It had lines good enough to use, so agents used them: one
put ours on a card word for word, and another read "I send it back until it is right" as a fact
about the person. It now says what belongs in each place, and the command refuses it unfilled.
The next agent wrote "7 replies for each prompt means you let it run" beside a Type card that says
"Hands on", so the list of figures now says how the Type card reads each one.

**A line never ends inside "Claude Code".** The first roast an outside agent wrote broke there, in
the largest words on the card.

## The ledger

**It stores what each log held, not daily totals.** A resumed session copies its earlier lines
into a new file. With daily totals, deleting the first file and keeping the second would count
those lines twice. Keeping one entry per log, and merging entries the way logs are merged, counts
each response once whether its log is still there or not.

**It is SQLite, with one compressed row per log.** `node:sqlite` comes with Node 22.15, is
already used for OpenCode, and copes with two copies running at once. It is experimental in Node
22, so nothing depends on it: a ledger that is locked, unwritable, damaged or from a newer version
means the logs are read in full and the numbers are the same. A damaged file is set aside, never
deleted, because it may be the only record of something.

**An entry remembers which version of the reader made it.** When a parser learns something, logs
that are still on disk are read again. Those that are gone cannot be, and `doctor` counts them.
Names and makers of models are not stored but worked out from the model's id, so those improve
for old days too.

**A log that is still growing is read from where it stopped**, if it is over 1 MB and three days
old at most. Before trusting that place, the start of the file and the 4 KB before it are
compared with what they were. A file that was rewritten is read from the top.

**No prompt text, so no Codex titles taken from prompts.** agentmon used to name a Codex session
after the first 120 characters typed into it. Codex now keeps names of its own; those are used,
and read fresh each time instead of stored. A session without one is shown by its project.

**The first run says so, once.** It is the first thing agentmon leaves on a computer apart from
cards someone asked for.

**What Claude Code counted is kept there too**, in a table of its own: a row for each day and one
for its lifetime totals, with the time of reading and the version of its format. A day it drops is
kept. A day it corrects gets a new row, the new one counts, and `doctor` shows both. If its file is
gone, damaged or in an unknown format, the saved figures are used and their age is said. agentmon
never writes to that file, and `ledger off` stops this as well.

**Reading every day is offered, and never set up.** `agentmon ledger daily` prints the line for cron
or the Task Scheduler, and how to undo it. A job that starts by itself is the person's to install.

**A session OpenCode deletes is kept too**, but a database that cannot be opened is not taken for
an empty one.

## Counted and reported

**The total is what we counted plus what Claude Code reports beyond it.** Until 0.3.1 its
`stats-cache.json` was shown by `doctor` and used nowhere else, since its old days were reported to be
too high and nobody can check them. That made the total defensible and the recap wrong: Claude Code
deletes logs after 30 days, so most of a year could be missing from it. A year without its deleted
months is wrong about the year. So they are in, and every place that shows the total says how
much of it is reported. It is never called verified or exact.

**Nothing counts twice.** For each day and model we count the logs, and add only what the report has
on top. The logs are the least a day can be, because Claude Code's own corrections can lose sessions
that were deleted.

**Its days are on its clock.** Claude Code dates a reply by the time zone it ran in and we date it by the
one we run in, so a history read in another time zone had tokens in twice. On days whose logs
are all still there the two counts agree almost to the token, but only on the right clock, so the clock
on which most days agree is the one used. After a journey, a day that agrees on any clock has nothing
missing, and what is left over on one day is first taken for what lacks on the day beside it. That can
only make the total smaller.

**Tokens with no date join a year only when it is proven.** Claude Code's lifetime totals hold more
than its days do. They are from between its first session and the day it last counted, so when both are
in one year, so are they. A year's proof is saved, since by February the file can no longer give it.
They never join a month or a day and are in no bar, and a chart says so where its bars do not add up to
the total. In a link they are a field of their own.

**Reported tokens have no price, project, session or hour.** Cost, projects, habits, the Receipt and the
hours on the Type come from logs only, and say so. Facts that need every log are not offered when much
is only reported: no comparison with the period before, no days off, no share for helpers.

**On a card a day that is mostly reported is grey**, with "hours unknown" in the key, because day and
night colours would be made up. In the dashboard such bars are striped, so they still show the model
that is chosen. The calendar in Habits, which is about logs, outlines those days and leaves them empty.

**The link has a second form for it.** A year without reported tokens is packed as before, so older
versions open it; a test holds links made by 0.3.1. One with them starts with a 2, which older versions
refuse as "not a complete link".

**On Versus the total gets a star**, and a round where a figure is unknown is "not played", not tied.

**`--json` went to version 2**, because `totalTokens` now means the whole. `tokens` has the parts.

**On Tokens, the total is the headline of Spend.** It was the dollars whichever was chosen. On List price
the line below names the figure it is about, because "Includes 1.50B" under a large price read as part of
the price. A note over the rows of models says why their replies and prices are of fewer tokens.

## The five sections and the terminal

**One set of sections, shared.** `src/lib/explore.ts` names the sections, the periods, the ways to
group spending and the orders of a list, and works out the rows. The terminal and the web app only
draw them, so they cannot disagree. A new way to group spending is one entry there.

**Year comes first.** It is what agentmon is for. The nine old screens became four more: Spend holds
models, tools, caching and cost; Habits holds activity and tool calls. What the numbers cover is a
page behind `i` that opens over any section, and the header turns yellow when something could not be
read or priced. Without that it says "coverage" and shows no tick, since deleted logs leave no warning.

**The terminal is drawn as rows of text, not as boxes.** Every row knows its own width, and a click
is matched against what was drawn at that place. The old dashboard worked out where a click had landed
with sums in about nine places, which went wrong whenever a row wrapped. A row that would be too long is cut by the
columns it takes, so a title in Chinese or with an emoji in it cannot break a table.

**Our own reader for the mouse.** Ink 8 hides mouse reports from the app, and lets half of one
through as typing when it arrives in two pieces. `cli/src/terminal.ts` sits in front of Ink and
takes them out first.

**The terminal is asked for its background color**, and dressed for it. One that does not answer
within a quarter of a second gets the dark look, unless `COLORFGBG` says otherwise; `--theme`
settles it. Ordinary text always keeps the terminal's own color, so a wrong guess is still legible.

**Without color, what is chosen is inverse, and a chart shows only the whole.** Bold and inverse are not
colors, so `NO_COLOR` keeps them. A stacked bar in two shades either loses its height, since shading
comes in whole characters, or relies on faint text that some terminals do not draw.

**Dollars or tokens is one switch.** It changes the bars, the shares and the order of every list
together, so a list is never sorted by one and drawn by the other.

**Bars in lists are thin lines, and the longest row fills the space.** Full blocks ran into each
other and became one shape. Days are always drawn from zero, quiet ones included; weeks replace days
when there is no room, and the words next to the chart say so.

**A dollar figure that leaves something out says "at least" or ends in "+".** A row without any known
price says "no price" and never $0.

**Every card has its own terminal picture.** The Receipt is printed as a receipt and sentences stay
sentences, because a terminal sets text better than half-block pixels can. The Poster and the Type are
drawn. The first version scaled the cards' smooth lettering down, and at ten pixels its B read as an 8
and its bars had uneven widths. So a terminal has its own small pixel font and bars of whole pixels on
one level line; only the saved card bends. This needs no image renderer. When the window has no room
or no colors for a picture, the screen says why and that `e` still saves the card.

**A list that stops says what it leaves out.** Its last row is "11 more" with their price and tokens,
so the rows add up to the figure above them.

**What a bar measures stands right next to it.** The first version drew a bar by price beside a token
count, and a reader took the longer bar next to the smaller number for a mistake.

**`/` searches the list you are looking at; Ctrl-K finds anything.** The unreleased terminal branch
used `/` for both, so there was no way to narrow a list.

**What came over from the unreleased `pricing-and-sources` branch**, rewritten to fit: the jump-to
list and the way it scores matches, comparing a period with the one before it, the calendar of days,
tables that use the whole window, "Agents" as the name for coding tools, and saying what to do on an
empty screen. Left there: the sidebar, since five sections fit on one row even at 60 columns; the
sweeping loader and the drawn-in wordmark, since the bar now shows how much has really been read;
the badges, which the agent type replaced; and the Cursor and Gemini loaders, as decided before.

**No colors for models in lists.** There are more models than colors anyone can tell apart, and the
name is right there. Color marks what is chosen, what is wrong and how much.

**The width of text is measured by `string-width`**, copied into the bundle with its licence, so
installing agentmon still brings only Ink, React and the image renderer.

**"Last 7 days" starts at midnight, `--from 7d` does not.** Someone pressing a key means days.
Someone writing an age in a script means that age, and it keeps meaning it.

## The dashboard in a browser

**`agentmon web` replaces the server that needed a clone.** The package carries the page already
built, and one file, `cli/src/web/server.ts`, serves it. The site serves the same bundle, so there is
one web app where there were two builds of one, and the trick of moving `app/api` out of the way
during a build is gone.

**The page is a plain React app bundled with esbuild**, not an export of the Next.js site. An export
brings Next's own runtime and router, about 100 KB compressed that one page with five addresses has
no use for. The bundle is about 550 KB in the package and has React's licences next to it. Next.js
stays for the site, which has pages behind shared links to draw.

**The page gets all the counts once and works out every view itself**, with the functions the terminal
uses. Two servers and a cache used to work them out, and could differ. A year of 21,848 replies is
2.2 MB; 214,169 replies are 19 MB, and changing a filter there took at most 0.2 seconds, so there is
no worker. Nothing of a prompt, a reply or a branch name is sent, not even to a page on the same computer.

**Every view is an address, and all but the section comes after the `#`.** A browser does not send that
part, so not even the site learns what someone looks at. A project is in it as a code made from its
folder, because addresses get pasted into chats. An address with something unknown in it still opens,
and a project that is not on this computer counts nothing instead of everything.

**Who can reach it.** It listens on 127.0.0.1. The numbers are refused to any other website, to a
domain pointed at this address, and to pages of other programs on this computer. The empty page itself
is not refused to a link, so a bookmark or a note can open it. Other accounts on the same computer can
open it while it runs, as with every local server without a password; `agentmon web --help` says so.

**Our own charts, not a library.** They are bars and squares. Each one is also a single slider for a
keyboard and a screen reader, which reads out the day and its figures.

**No table of slash commands.** It was the only thing that needed the text of prompts to be read into
the page, so the text is no longer read at all.

**Single keys can be turned off** on the page of keys. Someone who talks to their computer can set them
off by accident.

**Looks are one list,** `src/lib/themes.ts`, with their contrast checked in the tests. There were six, as
colors only. Since the site was made anew there are nine, see "Nine looks".

**Framer Motion was not needed.** The mascot walks to the bar you point at and fields change color.
CSS does both, and stops when the computer asks for less motion.

**An effect never returns what a browser gave it.** Newer Chrome returns a promise from
`scrollIntoView`, React took it for a cleanup function, and the whole page went blank on the first
letter typed in Find. A lint rule now refuses the pattern, and an error draws a message in place of a
blank page.

**Two reviewers saw only the pictures**, each new to the project. What they misread was changed: the
busiest day by tokens and by price were different days a line apart, so the sentence now follows the
switch; "without prompt caching" read as a second cost; colors had no noun ("every bar is a day").
Kept on purpose: lettering that bends, since the bend is the data; weeks counted back from the last
day, so that no bar is a part of a week; and cents on small amounts only.

**A finger slides over the calendar and a link opens the day.** Its squares are 12 points on a phone,
too small to tap one for sure.

**On a phone, the site does not offer to read a folder.** There are no agent logs on one. It says where
they are and opens the invented data.

## Months, and what the money went on

**A month is the same thing with another period.** `agentmon month` has the cards, the links and the
match of `agentmon year`. In the first week of a month it is about the one that just ended, which is
when people look back. A month's card says `npx agentmon month`, so a friend makes the same kind.

**The words for a period come from one place,** `called()` in `period.ts`, and a test looks for "year"
in every post, caption and report of a month. A card that calls October a year is wrong in public.

**A match is over one stretch of time.** A December next to a whole year read as a win by 5 to 2. The
command refuses `--vs` with another `--period`, the site draws no page for such a link, and the
dashboard draws the match for the period of the friend's link, whatever is on the other cards.

**The front page does not mention months.** It has enough to say.

**An MCP server is credited with the replies that were first to read its answer:** the one right after
a reply that called it. Claude Code writes a server into its own logs, but before 2.1.222 it credited a
server with everything after one call, and Codex writes none. Worked out from the calls, it means the
same for every agent and version, and for logs that only the ledger still has. It can differ a little
from what newer versions of Claude Code write themselves. What a long answer costs when later replies
read it again is not counted here, and the page says so.

**Skills and subagents are taken as the log has them,** and effort as the agent wrote it down. What a
log does not say is a row of its own, "No skill recorded" or "Not recorded", always last and without a
bar, so the rows add up to the total and nobody takes the gap for an answer. A way to split the money
that these logs have nothing for is not offered.

**Names of skills, servers and subagents are private,** like those of projects. They can name a client.
They are on the screen, but they are a code in an address, numbered in what an agent is told unless it
asks for names, and never on a card or in a link.

**"Now", a view of sessions as they run, was left out.** It was the last and optional part of the plan,
and other tools already do it well. Codex writes its limits into its logs, so it can still be built.

## The release

**Everything goes out once, as 0.3.0.** The plan was 0.2.0 with Token Year and 0.3.0 with the rest.
Both were finished before either was published. A bar on a card also means something slightly
different in the two: links made by the first would have been drawn with ordinary days too tall by
the second. With one release there are no such links. The number 0.2.0 is skipped, not reused.

## Opening a folder on the site

**Nobody is told to choose their home folder.** The page, an error and the README all said Chrome
could take it. Chrome refuses it, and Desktop, Documents and Downloads too, and since `.claude` is
hidden in the window, home is what people picked next. The page now leads with the way that works:
the button copies the path, and the keys that get the window there stand next to it before it opens.

**One rule says which folders are opened** (`src/lib/browser/places.ts`), for the picker, a drop and
an upload: where Claude Code and Codex keep logs, and nothing else. A drop used to go through
everything it was given. So a home folder can still be dropped, and only its data folders are looked
into. Someone's own `~/projects` is told from Claude Code's by how the folders in it are named.

**Every try ends in something to see**: numbers, how far it has got, or one sentence that says what was
found and what to do. A drop with nothing in it used to change nothing on the page. The sentences are
in `finding.ts`, which knows no browser, so the tests go through all of them.

**A closed window is not called an error.** Chrome gives the page the same `AbortError` when someone
presses Cancel and when it turns a folder down, so the page cannot know which it was. It says that no
folder was opened and shows the two other ways.

**Logs are read in a worker, one, oldest first.** 2.2 GB in 5,200 files took 11 to 13 seconds in Chrome
on an M-series Mac, with the page answering all the while, so more workers would add code for little.
Progress is in bytes, since one log can be most of a folder. Stopping ends the worker. The oldest log
comes first so that the year fills in from January; a day is only drawn once it is counted.

**The two agents are kept apart, and joined to be shown.** That is what lets Codex be added after
Claude Code by a drop, which a browser gives once and never again. Files of an agent that is already
counted replace its earlier ones, and the page says so, because the two cannot be checked for copies
of each other any more. Folders can be opened again, so those are counted together.

**Two pages were drawn, and the one with the year on it was kept.** The other set `~/.claude` across the
page as the button. It was louder, but it did not look like something to press, and it had nowhere to
show what comes of it. On this one the line at the bottom is a Poster nobody has made yet, and the days
stand up on it as they are read.

**People who had never seen the pages said what confused them, from pictures alone.** They did not know
which button copies the path, what the page would show them, or why a browser would say "upload" on a
page that uploads nothing. In a folder called "wrong", "no logs in wrong" read as a mistake of ours. So
each of those is said now, and a folder's own name is quoted.

## Handing a session over

**No memory of its own.** Other tools for this record as the agent works, with hooks, a database or a
model that sums up. All of them need to be there before the session that matters. The logs are there
already, so a brief is read out of one when it is wanted. It costs no tokens to make, has nothing to
forget to save, and never disagrees with what happened.

**It is the one part that passes on what people wrote.** Until now agentmon could say that no prompt
leaves it. So this is off, for each project, until the person types the project's name in a terminal. A
`y` was not enough: the question says that text will go from one company's agent to another's, and a
name has to be read. Worktrees of a repository count as that project. The home folder cannot be one.

**An agent cannot allow it.** There is no option and no argument for it, the question needs a real
terminal, and it is not asked where a coding agent's mark is in the environment. That stops an agent
that follows its instructions. One that runs as you can write any file of yours, this permission
included, and nothing here pretends to stop that.

**The check is in one place** (`src/lib/handoff/index.ts`), below the command and the MCP tools, so
that no way in can forget it.

**Two kinds of line, and only two.** A line that starts with `>` is quoted. All others are ours and say
only what follows from the log. Text in a session can be from anybody, a web page or an issue, and may
give orders. So each quoted line is marked by itself. A block with a start and an end can be closed by
what is in it; a line cannot be, once every kind of line break and control character is gone. The tests
plant orders in every field and look for them outside a quote.

**What is not in the log is said to be missing.** Logs do not mark a goal, so the brief says "the first
thing they asked" and not "the goal is". They seldom mark decisions. A test run through `| tail` ends
with 0 when it fails, so the brief says whose exit code it is. Nobody is told that a test passed.

**What the person went back on is left out.** Claude Code's log is a tree, and a message sent after
going back starts a new branch. Only the branch that leads to the last message is read.

**The session is the one they last typed in,** not the one written last, which may be a job that has run
by itself for hours. Sessions that an agent started do not count, and nor does the one that is asking.
The brief names the others that were in use that day.

**Secrets are taken out by what they look like, by the name before them and by value.** The values in
the project's own `.env` files are read for this alone, because a password that is a word can only be
known that way. It takes out too much rather than too little. It cannot find them all and says so, in
the question and in the brief.

**Grok Build is read, and labelled untested.** Its source is public, so the format is known, but no real
session was there to try. **Antigravity is not read:** its conversations are in a database of packed
fields with no published description, and a guess could put words in someone's mouth. It can be handed
a brief, since starting it with a message is documented.

**Copying is not sending, and the page shows that.** The mascot used to walk all the way to the other
agent when the brief was copied. To someone who had just read where the text can end up, that looked as
if it had gone. It stops halfway now, and the page says that nothing has been sent. The warning about
secrets and the brief itself come before the button, since on a phone they came after it. And the
permission says that an agent can then take a brief without asking again, which nobody had understood.

**`--to` passes the brief as the first message,** the way each agent documents. Other accounts on the
same computer can see the arguments of a running program. `--out` writes a file that only you can read.
On Windows an agent installed as a `.cmd` file is not started, since a shell would read the brief.

**Two projects can share a folder of logs.** Claude Code names a folder after the path with every sign as
a dash, so `web-shop` and `web/shop` are one folder. One session used to speak for all of them, which
could hand over a session of a project that nobody had allowed. Now each log says where it ran.

**A quote that cannot be checked is a claim.** So each has its source in front of it, in the form that
`agentmon ask --open` takes: agent, the start of the session's id, day and time. What has no time of its
own, such as a to-do list, names the session alone. The place opens with the two things said before and
after it, and with what ran in that very minute, since a brief quotes commands too. A source takes about
seven tokens: 94 in a brief of 830 with 14 of them, and 390 of 1,923 in one made of 52 short quotes, the
most in any test. They come from the longest quotes. The year is only printed for a day more than 300 days
ago, since "14 Oct" can only be the last one.

**Nothing is called replaced.** A log shows that a question was asked and answered again in the same
words, or that another plan was agreed later. So the brief gives both, with both dates, says exactly that,
and leaves it to the reader what it means: "How should I go on?" can be about two things. Only spaces make
no difference. Signs, capitals and accents do, or "-1" would be the same question as "1".

**Another session's decision is only pointed at.** The brief was allowed for one session. So it says that an
answer or a plan came later, in which session and when, and not what it was. Newer sessions are looked at
for two seconds at most, and the brief says how many there was no time for or that could not be read. To
find them, a handoff looks at the first lines of every Codex log on the computer: 0.3 seconds more with
3,000 of them.

## Asking past sessions

**It reads the logs each time, and keeps nothing.** An index would be faster and would be a copy of
everything a person ever typed, in one file, for good. Measured before choosing: 200 sessions with 500 MB
take 1 to 2 seconds on an M2 and 1.5 GB in large sessions 2.3, with about 160 MB of memory in both cases.
Nearly all of a log is what commands printed, and a line of that is passed over without being decoded.

**Ordinary text search, not a model.** A model would cost tokens, need the network or a download, and
could answer with something nobody said. So an answer is a quote or nothing. Rare words count for more
than common ones, and a name such as `checkoutTotal` is found whole and by its parts. Word endings are
cut by rule. What the person typed or decided goes before what an agent wrote, and a later date only
settles a close call, by 4%.

**No weak guesses.** An answer needs at least half of what the question's words say, by how rare they
are, near each other. The best of nothing is nothing, and then the command says what it searched, so
that "it was never said" can be told from "its log is gone".

**A permission of its own.** A yes to handoffs was a yes to one session at a time, chosen by the person or
the last one. This reaches every session, as far back as the logs go. So the file has a second version
that says what was allowed, and the first version means handoffs alone. The question in the terminal is
still one question, because two in a row are answered without reading.

**A search must not confirm a secret.** Secrets go before anything is compared, so a search for one finds
the same as a search for one that never was: nothing. The counts of how rare a word is are made from the
cleaned text too, since they decide the order of answers. At first only messages that held a word of the
question were cleaned, which is faster. But then a search took 40 ms longer when a secret was there, which
is enough to guess it letter by letter. Now every message is cleaned first, whatever the question. That costs
about 50 ms per megabyte of conversation, and the times above include it. An answer is cleaned together with
the question before it, because "Database password:" is what says that the next word is one.

**Opening a place shows no more than its permission covers.** Of what ran, it shows what a brief can quote
and nothing else, whatever is allowed: the last run of each check with the lines where it adds up, and what
failed with the end of its output. A command that went well can have printed a customer list, and nobody
agreed to pass that on. With handoffs allowed alone, what the agent wrote along the way stays out too. A
place could otherwise be opened minute by minute until the whole session was out.

**What was said goes before what ran.** An answer names its place by what was said there. Commands are only
known once the whole log is read, which a search does not do. So when a minute comes on two days, the one
with words in it is meant. A source that names a day is of that day.

**"Said again" means the same words.** Nearly the same is not enough. In two decisions of forty words the
one word that differs can be Redis or Postgres.

**Quotation marks mean these very words.** Only capitals and the width of a space make no difference.

**Chinese, Japanese, Korean and Thai are searched by pairs of letters,** since spaces do not say where a
word begins. Node's own word breaker takes the question apart. Nothing is downloaded for it.

**A source is short enough to read and type.** `[codex 7f3a21, 14 Oct 16:20]` and `--open 7f3a21@16:20`.
The id is at least six characters and as long as it takes to be the only one in the project: Codex makes
ids out of the time, so two of the same day begin alike.

**The question is not in the address of the page,** unlike everything else in `agentmon web`. A browser
remembers addresses, and agentmon says that it keeps no question.

**What is not searched is said.** Commands, files and reasoning are left out because what they hold was
not said by anybody, and because they are where most of the secrets are.

## What is typed again and again

**The same words in the same order.** That is the whole rule, and it can be checked by anybody who reads the
wordings under a line. Put aside are capitals, punctuation, and words that change nothing such as please,
always and the. "Don't", "do not" and "never" become one word, which stays, so "use pnpm" and "don't use
pnpm" cannot meet. After a "not" the small words stay too: "don't push now" is not "don't push". A "no" at
the start goes only before a comma, "just" stays because it can mean "only", and so do a plural s, accents
and every sign that can be a part of a name: `_id`, `dist/*`, `!=`. The first version put some of these
aside, and then "no comments in the code" was the same as "comments in the code". Comparing meanings would
find more, and would sometimes put a rule next to its opposite.

**Made for English.** Questions, replies and ways to ask politely are told by English words. In other
languages the instructions are found too, but so are replies beyond the commonest. The command says so.

**Three sessions, not three times.** Somebody who says it three times in one hour had one bad hour. Both
numbers are shown.

**Only what a person typed.** Answers, slash commands, code, log lines, questions, short replies, and words
that point at the screen such as "fix this" are left out. So are messages over 1,500 characters, and long
ones that share three sentences or all their words with another long one: those were pasted, or are a
template. What a script sent is left out message by message, because `claude -p` can go on with a session that
was typed. Claude Code and Codex log this. OpenCode and Grok Build do not, so there it cannot be told. How
many messages were left out is said.

**A copy counts once.** A resumed or forked session begins with the lines of the one before it. The same words
at the same time are one message. Codex writes a fork's lines with new times, and says in the log that it is a
fork, so there the common beginning is counted in the older one. That is from Codex's source: there was no
forked session on the computer where this was written. Two sessions that only begin alike are two. With
`--since`, the copied part of a Codex fork counts when its parent is older than that day.

**It looks at the files first.** Telling somebody to write down what is written down already would be wrong
and annoying. Each agent reads other files, in another order, so the list knows which agent reads which, from
the documentation of Claude Code, Codex and OpenCode, read on 1 January 2027. A file has the line when one of
its sentences is that and nothing else, and no heading above it says "don't" or "when". When the words are a
part of a longer sentence, it may say the opposite. Then the list quotes the sentence, says no more than that
it has the same words, and offers the line. "You still repeat it" is only said when it was typed after the file
last changed. Each project's files speak for that project alone. Not looked at: the `instructions` in OpenCode's
settings, other file names in Codex's settings, and Codex's limit of 32 KB for all files together.

**agentmon writes to none of them.** They are the person's, often shared with a team, and a wrong line in
one changes how every agent works from then on. So there is a line to copy, and no option to add it.

**No tool for agents.** An agent that reads the list would act on it, and the point is that a person decides.

**Left out: a card.** "You said 'use pnpm' 41 times this year" would be the first card with a person's own
words on it. Whether enough people have such a line can only be seen in real sessions. Only projects with
the permission may be read, no project on the computer where this was written had it, and nobody's permission
was going to be assumed for a card. So it was not counted and not made.

## The local API

**One server.** `/api/v1` is answered by the server behind `agentmon web`. A second program would have
to read every log again and could give other totals. `/v1`, without `api`, is kept for answers from
models, because that is the address their client libraries expect.

**It only reads.** There is no way to write, start or stop anything, so the worst that a mistake in it
can do is to show something. What it would take to control a session is written down and not built.

**Every address in it takes a key, and the older ones still do not.** The checks on the address, the
host and the page that asks keep out other computers and other websites. They do not keep out another
account on the same computer, and that did not matter much while there were only counts. The pages that
were there before hold no more than they did, and people have bookmarks to them, so they stay open.

**The key is a file that only its owner can read,** and it stays the same, so that a script works
tomorrow. The page gets another one, for that run only. It comes after the `#` of the address that is
printed, which is not sent to any server, and the page takes it out at once. When agentmon opens the
browser itself, other accounts could read the address from the list of running programs, so that address
holds a code instead, which gets the key once.

**The key does not allow a handoff.** Permission is per project and is given in a terminal. Without it
the answer is 403 and says what to type. The page shows the same words and waits, and the brief appears
when the person is done. A button on the page would have been easier, and would have been a permission
that any program with the key can press.

**An option it does not know is an error.** `?agnet=codex` that quietly counts everything is a wrong
total that looks right.

**The description is checked against the answers.** `docs/openapi.json` is written by hand and served as
it is. Each test that asks for something also holds the answer to it, in both directions: nothing
missing and nothing that is not described.

**The brief on the page is the brief.** The page marks lines and covers secrets with style alone. Its
text is the same as what is copied, character for character, which was checked in Chrome.

## Answers for apps

**The official program answers each request.** `agentmon serve` starts `codex app-server`, `opencode acp`
or `claude -p` and speaks the protocol it documents. Calling a company's servers with the login of such a
program would be faster. It would also mean reading that login, and using an address that was never
offered to anyone else.

**No tools was not enough, so each program was tried with a file to steal.** The unmodified programs ran
against an invented model on this computer that asked for the file, in a home full of traps: instructions,
hooks, MCP servers and plugins that leave a mark when they run. This is what it took, in Codex 0.180,
Claude Code 2.1.355 and OpenCode 1.17.4:

- Codex in a read-only sandbox still has a shell to read with, and runs MCP servers and `notify`. Only a
  thread with `isolatedDynamicTools` and no environment has none of it. agentmon reads back that it got
  one, and asks nothing otherwise.
- Claude Code with `--tools ""` opens a file that the message names as `@path` by itself, before the model
  sees anything. Two settings each stop that, and both are set.
- OpenCode also reads `~/.opencode`, whatever its settings say, so it gets an empty home. Its sign-ins are
  kept elsewhere, and it reads those itself. Version 2 takes other settings and is left out until tried.

What a program says it does is watched too. One that starts with a tool, or uses one, is stopped.

**Claude Code has a switch, Antigravity has no route.** Anthropic forbids other developers to route
requests through plan logins, and does not say what it thinks of a local tool that runs its owner's own
`claude`. The owner decides, and the switch covers Claude models in OpenCode. Google's terms name this use
and forbid it. Grok Build could not be tried.

**A setting that would be ignored is refused.** An app that sets `temperature: 0` and gets no error
believes it. Settings that ask for what happens anyway, such as `n: 1`, are let through.

**An error keeps its status until there is text.** The headers of a stream go out with its first words, so
"signed out" is a 403 and not an empty answer. After that an error is an event in the stream, never a
normal end. Client libraries repeat what failed, which would spend a person's limit three times, so they
are told not to, except when the queue was full.

**Nothing is left running, even after `kill -9`.** A program runs in a process group next to a few lines of
shell that wait on a pipe from agentmon. When agentmon is gone, for whatever reason, the pipe closes and
the shell ends the group and removes the folder. Windows has nothing so simple, so it is left out there.

**What answers used is its own source.** It is written down when a request ends, and the programs save no
session, so nothing can be there twice. It counts in totals, by model and with a price. It has no part in
which agent person someone is, since an app that asks 500 things a day says nothing about how its owner works.

**Left out:** `/v1/messages`, which is a second format with its own streams and errors for the same three
programs, and `/v1/responses`. Both answer 404 and say what there is.

## Nine looks

**A look changes color, type, corners, the city's material and the picture, and nothing else.** Not the
order, not a word on a button and not a number. Otherwise nine looks would be nine sites, and a fault would
be fixed nine times. `test/themes.test.ts` holds each pair of colors that has to be read to its contrast, on
every surface it stands on.

**An old choice moves to the nearest new look.** Midnight, Nord and Mono became Dark; Paper, Solar and Rosé
became Model. Nobody who chose a dark page opens a light one.

**A look in an address is worn and not remembered.** A link sent from the City, the Creature or the Record
carries `?look=` and opens in the look of its card, and the list of what a link holds says so. It
is not the visitor's choice until they press it, and then the address lets go of it.

**A press during a change reaches the page.** While a browser plays a view transition it gives every press to
the page as a whole, and `pointer-events` does not help. So a press ends the change, and is passed on to what
is under it. The first check of this passed by luck, so it now counts what each press did.

**Two typefaces are fetched, not nine.** A page has the one for reading and the one of its look. Another is
fetched when its button is pointed at or reached with the keyboard. Each is cut down to the letters in use,
and its licence, the SIL Open Font License, is in `public/fonts` next to it. Stand-ins are measured to take
the same room, so that nothing jumps when the real one comes.

**The bar with the looks folds away.** It lay over the text all the way down. Now it folds into one button
in the corner, and on most screens that is there only while somebody goes back up. Opening it by key puts the
keyboard on the look that is worn, and it does not fold while it is in use.

**An animal is made only from what a link says too.** The site knows each model's part, every hour and every
token, and a link does not. For a while the site used all of that, so one person had two animals. Now its
stripes are all as high as each other, and its eyes and antennae come from days in 31 steps. Two
differences stay. A card counts models whose names are not public as one. And a browser cannot open OpenCode’s
database, so somebody who uses it gets the whole animal from the command.

**An answer never stands on the question.** In the looks without a city the camera had nothing to move, so
the answer about a day in May covered the buttons. There the days now move as a city does: the one that was
asked for comes to where there are no words.

**Dashboards stay calm.** There a look arrives with the same edge in 250 ms, and Hatch and Tune keep the ordinary charts. An
animal is a picture of a year and no help in finding an expensive Tuesday.

## The site, drawn from a year

**GSAP, for what follows the scroll, and CSS for the rest.** The owner approved it. Its licence is its own and
not an open one: it is free on any website, commercial ones too, and is not to be used in a tool for building
animations without code that competes with Webflow. agentmon is no such tool. The notice stays in the
file, and so does React's, which the build used to take out.
It is at https://gsap.com/community/standard-license. It is on the front page only and not in the npm package.

**The pictures are drawn by our own code on one canvas.** A city of 365 houses needs no 3D library: it is seen
from one side, so sorting from back to front is enough. The same code writes the SVG that is in the page before
any script runs, the cards and the pictures of a link. Shadows are drawn once and kept.

**The build fails when the front page gets heavy.** `scripts/build-web.mjs` weighs it: 60 KB of compressed
script before the first part can be used and 150 KB in all. A limit in a document is not one.

**A folder opened on the site is only counted.** Its text is not searched there, although it could be. The
command asks for permission in a terminal before it searches, and a page that did it at once would make that
promise worth nothing. The question on the page is an invented one and labelled.

**A link does not say at which hours.** So on Tune, where holes stand for hours, a shared year has more holes on
a busier day, and the page says that. A year sent along with a page lost the difference between "no hours" and
"not known" for a while, and its roll was empty.

**One guide for handing over, not three.** Claude Code to Codex, Codex to Claude Code and either to OpenCode
were asked for as pages. The brief is the same for all, so three pages would have said the same thing three
times. What does differ has a short part of its own for each pair. The other two are about asking and testing.

**What the guides show was printed by the command.** `cli/test/guides.test.ts` finds every command on the front
page and the guides, runs it in an invented home and compares what it prints with what is shown. A command on a
page that is not tried fails the test.

**New card kinds do not change a link.** A link still holds only the days, so an old link opens in the new looks
and a new link opens with an older agentmon.
