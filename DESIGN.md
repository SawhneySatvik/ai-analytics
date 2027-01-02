# Design

Token Year is drawn from the person's own days. If a picture could belong to
someone else, it is decoration and does not go in.

## The idea

A big word or number is **bent by the data that made it**, and every single day
stands on top of it as a bar. The lettering is wide, blunt and drawn in
`src/lib/cards/lettering.ts`: each letter is a row of slices, so its strokes keep
their weight while its height follows a smooth line through the days.

- Bars and lettering share one scale. The tallest bar is the busiest day, and only
  that day reaches full height. The rest are in proportion to their tokens.
- A light day in a busy stretch keeps a stub, so no active day vanishes.
- Big years stand a little taller than small ones, by the logarithm of the total.
- The figure is always repeated in plain type underneath. Bent lettering is a
  picture first; nobody should have to decode it.

| Card | Bent by | Lettering |
|---|---|---|
| Poster | days | total tokens |
| Type | hours of the day | the type's name |
| Receipt | days | list price; the barcode is the same days again |
| Plot twist | nothing | a sentence, standing on the bars that prove it |
| Roast | nothing | one joke set large, and the mascot looking at it |
| Versus | nothing | the two scores, with two years meeting on one calendar, one color to a person |

## Colour

The agent type picks the palette, so colour is measured too: people who work by
day get light paper, people who work at night get deep paper. Each palette has one
paper, one ink and two bar colours, `day` and `night`, which always mean before
and after 8pm, except on Versus, where a person has one colour. A third, `gone`, is a grey
from between paper and ink, for days whose logs are gone: they have a height but no hours. Ink is at least 7:1 on paper and bars at least 3:1
(`test/cards.test.ts` checks all eight). No gradients, glows or shadows.

## Type

- **Bricolage Grotesque**, 700 for messages and 500 for facts.
- **Martian Mono** for commands and the receipt. A receipt is a column of sums, and
  monospaced figures are what lets the eye check it.
- Both are open fonts, converted to outlines by `npm run gen:type`. Cards contain no
  text elements, so they look the same in a terminal, a browser and a server, and
  need no installed fonts.

## Layout

Three sizes: 1200 × 675 for X (and, with wider sides, 1200 × 630 for link previews), 1080 × 1350 for LinkedIn and
Instagram, 1080 × 1920 for stories, which keeps clear of the app's own controls.
Every card ends in the same strip, in the same place: the message in plain type
starting with whose it is, which tools and dates were counted, what the bar colours mean,
and the one command that makes them all. The wide Poster keeps its colour key up by the bars, in the
corner away from the mascot. The command is 36 px on a 1200 px card and small print at least 22 px,
because most people meet a card at a third of its size.

## The page behind a link

The Poster without its frame: the paper runs to the edges, the drawing spans the page,
and what the card says becomes real text under it. One button, with the line it copies in
view below it. On a match the two years
stand on one line, the winner's days up and the other's down, with the rounds below.
On a phone the first button sends the page to a computer, where the coding agent is, and
the line to paste comes second.

One moment moves: the days arrive from left to right, the letters swell under them and
the mascot is lifted by its day, in about two seconds. The number can be read from the
first frame. A tap, key or scroll finishes it; reduced motion starts finished.

## The front page

A card, not a pitch: an invented person's Poster beside the line that makes yours. The whole
page takes the paper and ink of whoever is chosen, so changing the person changes the page,
which shows better than any sentence that no two years look alike. The six cards are an
ordinary scrolling strip and the people are radio buttons, so it plays by swipe, keyboard or
link and needs no script. Below it are the four things someone asks before running a stranger's
command, in plain sentences. No feature grid, no logos, no testimonials.

## The terminal

The same picture opens the dashboard, at two pixels to a character: the letters, the days and the
mascot, in the palette of the agent type. Everything else is the terminal's own text. Blue marks what
is chosen and which key does something, yellow what to know before trusting a number, and grey what
can be skipped. Lines are for scrollbars and for the edge between a list and its detail; nothing is
in a box. Without color the picture gives way to a chart of the same days.

## The dashboard in a browser

A tool someone uses, so it is quiet: one typeface for text and the wide one only for the name and the
figure a page is about. One accent marks what is chosen and what can be followed. Everything else is
ink, one grey and hairlines, and nothing is in a card or a box. Six looks share the same structure,
and `test/themes.test.ts` holds every pair that has to be readable: text at 4.5:1 on both surfaces,
bars and the edges of fields at 3:1.

- A page says its main figure first, then shows the days, then the list, and next to the list whatever
  row is chosen. On a phone the chosen row becomes a page of its own.
- The mascot stands on the bar the words next to it are about. Point at another and it walks there.
- A chart is drawn at its real size or not at all, so nothing slides into place while a page opens.
- A bar that is mostly Claude Code's own count is striped in the color it would have had, and the key
  says so. Stripes always mean that and nothing else. In a calendar the same days are dashed outlines.
- What a total is made of stands right by it, in grey, in one line.
- Models have no colors. The chosen one is accent, the rest are grey, and the name is on the row.

## The page that asks for a folder

A Poster nobody has made yet: a bare line with its months, and the mascot waiting at the end. While a
folder is read, each day stands up on that line as it is counted, the total swells under them, and the
mascot walks to the busiest day so far. Nothing on it is made up to fill the time.

One button opens the folder. The keys to press come before the window does, as keys, for the computer
the page is open on, and the page says which button copies the path. The command stands beside it as the
easier way, never above it. "Nothing is uploaded" comes with a link to the source, and the one way in
that a browser calls an upload says so before the browser does. What a try came to
is said right under the button, in the words of what was found; only something that went wrong is
outlined in the warning color.

## Handing a session over

The brief is a sheet of paper, set in the typeface of a receipt because every character counts, and it
is the largest thing there. What was quoted is ink, what agentmon worked out is grey, and what was taken
out is a black bar with its name on it, as on a page someone has gone over with a marker. What to
know before passing it on comes first: how long it is, how many bars there are, and that there may be
secrets nobody recognized. On a phone the sheet itself comes before the button too. Pressing the number of bars walks from one to the
next. Under the sheet it says how many lines are still out of sight.

The mascot stands at the agent that has the session, holding the sheet. When the brief is copied it sets
off and waits halfway, because the brief is in the person's hands then and nobody has been sent
anything. That is the only thing that moves, and it moves because something happened.

## The mascot

One drawing, from `src/lib/cards/frame.ts`. It stands on whatever the card is about:
the busiest day, the busiest hour, the gap where someone vanished, the winner.

## Words

Short sentences that are true of this person. A total that holds two kinds of figure says which figure
it is about: "The 2.18B tokens include 1.50B reported by Claude Code". Somebody's own name for a folder
is quoted, since it can be any word. No percentiles or rankings, since we
hold no data about anyone else. The roast is about habits, never skill, money or
sleep. Dollars are always "at API list prices" and never "spent".
