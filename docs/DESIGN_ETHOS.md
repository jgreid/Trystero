# Design ethos: the table

Written 2026-12-09 for the wide-screen pass (desktop and iPad landscape) after
Jeff's brief: the table must fit one screen at 100 %, the design language must
get more compact, "Bauhaus meets Pynchon in a card parlor", and it should learn
from Edward Tufte. Three takes on this ethos are built as table looks
(`src/ui/styles/looks.css`), chosen in Settings → Visual; Jeff decided to keep
all three as options beside the standing table.

## What the table has to say

A player glancing at the table needs seven things, in this order:

1. My cards, and which of them I may play.
2. The trick: who played what, who led, who is winning.
3. Whose turn it is.
4. What I am trying to do this hand, and how it is going.
5. Trump.
6. Each seat's one number (its bid or its tricks).
7. Everything else (the auction, the score sheet, statistics, rules), on
   demand.

Items 1 to 6 are the table. Item 7 is the deep dive. The test of a layout is
how much of the screen items 1 and 2 get, and whether 3 to 6 can be read
without hunting.

## What we take from Tufte

Sources are listed at the end. The principles, and what each one means at a
card table:

- **Above all else, show the data. Maximise the data-ink ratio.** The data
  here is cards, names and a handful of numbers. A frame around a seat, a frame
  around the frame, a shadow under both: none of it is data. Every border,
  fill and shadow has to earn its place or go.
- **Chartjunk.** Thirteen stacked slivers to say "13 cards" is a duck: a
  picture pretending to be a number. And the number itself is the same at every
  seat and already in "trick 6 / 13", so it is not drawn at all.
- **1 + 1 = 3.** Two boxes side by side make a third thing, the gap between
  them, and the eye reads it. A screen of boxed panels is mostly gaps. Separate
  with whitespace and, where that is not enough, one hairline.
- **The smallest effective difference.** Mark a difference with the least
  change that still reads. The seat to play needs one gold rule, not a glow, a
  border, a tint and a pulsing diamond together.
- **Layering and separation.** Quiet ground, loud figure. The felt, rules and
  labels sit back in muted tones; cards and the one live element (your turn,
  the winning card) come forward. Gold means "live" and nothing else.
- **Micro / macro.** The table should read at a glance (who is ahead, whose
  turn) and reward a closer look (the exact count, the auction) without a mode
  switch.
- **Sparklines: "data-intense, design-simple, word-sized graphics".** The hand
  so far is a row of ticks, one a trick, up where your side took it and down
  where it did not. It sits in the sentence that states the goal and carries
  the tempo of the hand, which a count alone does not.
- **Tables beat pictures for small sets of numbers.** Four players and two
  columns is a table, set in plain type with hairlines, not four widgets.
- **Each number once.** A number shown in three places is one number and two
  pieces of noise, and the reader must check they agree.
- **Administrative debris.** Tufte on interfaces: the content is the
  interface; chrome that "hogs the screen" is debris; prefer "tight words" to
  roomy icons; put material "adjacent in space rather than stacked in time".
  The header, banners and hints are debris and get one slim line. The deep
  dive stays beside the table where there is room, because a drawer stacks it
  in time.
- **"Clutter and confusion are failures of design, not attributes of
  information."** The answer to a crowded table is better arrangement, not
  less information. "To clarify, add detail."

## What we take from the Bauhaus

- Form follows function: a control looks like what it does and is as big as
  its importance.
- Geometry and the grid: rectangles on a shared grid, flat planes, square or
  barely rounded corners, no gradients-as-decoration, no drop shadows.
- A small set of elements, repeated exactly: one rule weight, one accent
  colour, one sans (Outfit, a geometric face already in the app).
- Economy: nothing is there because there was room for it.

## What we take from Pynchon, and the card parlor

Trystero is the secret postal system of *The Crying of Lot 49*; the muted
post horn is its mark. The voice is conspiratorial, dry and a little
baroque, and it belongs in the words, not in ornament:

- The serif italic (Cormorant Garamond) is the parlor's handwriting. It is
  used for names and for the one sentence that says what the hand is about.
- Bot names, bot remarks and the hand story carry the humour. They are
  content, so they stay.
- The palette is the room at night: dark navy, a pool of green light on the
  felt, brass. The post horn is the only emblem.

The Bauhaus sets the structure and Pynchon sets the voice. Where they pull
apart, structure wins on the table and voice wins in the words.

## The looks are cities (2026-12-12)

The player picks a look by its city: **Paris** (the Parlor, Art Nouveau
turning Deco, by night), **New York** (the Ledger, a drafting sheet), **Berlin**
(the Compass, Bauhaus), **London** (the Theatre, baize and brass), **Shanghai**
(Shanghai Deco: lacquer, jade and cinnabar) and **Tokyo** (ink on paper). The
older names are the ids a save holds (`parlor`, `ledger`, `compass`, `theatre`)
and the names this document and the stylesheets use for them; Shanghai and
Tokyo were cities from the start (`shanghai`, `tokyo`).

Paris and Shanghai are the same decade seen from two ports, and are kept apart
on purpose: Paris is the curve (arches, a leaf, a swash letter), Shanghai is
the step and the lattice (square frames, stepped plaques, condensed capitals).

## The rules

1. One screen. On a wide screen the table never scrolls. The felt takes
   whatever height the header, the goal line and the hand leave. A dialog
   fits the window too: lay it out in columns or turn it into pages before
   letting it scroll.
   A dialog is fitted by rule, not cut by hand for each game
   (`hooks/useFit.ts`): where it would scroll it first moves a block to
   the column with room and closes up its lines, and only then is set
   smaller, never below four fifths; one that still scrolls keeps its size.
2. The cards are the biggest things on the screen. The cards in play are a
   size up from the hand, about a quarter larger (2026-12-14): the trick is
   what everyone at the table is looking at, but at twice the hand's size it
   stopped belonging to the same table. Freed space goes to the cards and to
   type size, not to padding, and no further than that proportion.
3. The seats stand in one row over the trick, and the trick is one row under
   them in the same order, each card toward its seat: the far seats' a step
   up, the player's own the same step down, the side seats' between.
   Seats either side of the trick took two thirds of the felt's width and
   left the cards a third. A hand laid open (Bridge's dummy) is cards too,
   and lies where it lies at a table: a row of fans along the top when it
   is across from the player, columns of overlapping cards down its side of
   the felt when it is at the left or the right. The seats and the trick
   do not change their grammar for it.
4. A decision (a bid, a call, naming trump) takes the stage: it sits where the
   trick would be, as wide and as short as it can be. Whatever is being
   decided gets the space (a pass or a discard is chosen from large cards, a
   bid from large buttons), and what has been chosen is unmistakable: lifted
   clear, ringed, and named in words. What is not on offer is struck out.
5. No box inside a box. At most one frame around any piece of information, and
   prefer none.
6. Gold is for what is live: your turn, the seat to play, a legal card, the
   winning card.
7. Each number once on the table.
8. Body type is never below 16 px on the table; a seat's name and number are
   larger than that.
9. Chrome gets one line. A first-run prompt gets one line and then leaves.
10. The deep dive is always one glance or one click away, and never on top of
    the cards.
11. Use all the space, but never make a view to have somewhere to put
    something. Spare room goes to bigger cards and bigger type. If an idea
    needs a new panel to live in, the idea goes.
12. Cards read as cards: card red and black on a card-white face, in every
    look. A look may change the table, never the pack.
13. The players are mostly older, with tired eyes, playing many hands against
    bots: type is heavy (500 for text, 700 to 800 for figures) and as large as
    the screen allows. When type and a panel compete, the panel folds.
14. Some scrolling is fine at the edges (a long rules page, a very short
    window); a standard game on a standard screen has none.

## What moves, and the one sound (2026-12-11)

Motion says where something went. It never decorates, and there are four
movements only (`styles/play.css`, `HandFan`, `Table`):

- a card arrives from the seat that played it, so who played it is read from
  where it came from;
- the hand closes the gap the card left, so the eye keeps its place in the
  hand;
- the turn mark, one frame, slides to the seat that is up (at your own turn it
  lies along the felt's edge over your hand, which lights);
- a finished trick goes to the seat that won it.

Each is under 300 ms and all are instant under reduced motion. Nothing is
dealt in a sweep, no score bar grows, no seat pulses. The table makes two
sounds, and only if the player turns sound on (Settings → Visual): a soft tick
when the turn comes to you, and three rising notes when you win a match.

## How a hand and a match end (2026-12-12)

The result is said from the player's chair, once. A hand's summary is headed
by which hand it was and the sentence that tells its turning point; nothing
says "the hand is scored" over a sentence that says how. A match names who
won, in gold only when that is the viewer's side (rule 6: gold is for what is
live and yours), with the hands it took, the turning point and the player's
record at that game.

## The hand summary, and what every screen takes from it (2026-12-14)

The summary had grown three unrelated blocks: a chart with bars under it, a
table of figures with the seats' names shrunk to fit as column heads, and the
four hands in a box where a suit broke over two lines, with a third of the
dialog empty between them. It is now one layout for every game, look and
size (`HandSummaryModal.tsx`, `styles/summary.css`):

1. The heading: which hand, and the sentence that tells its turning point.
2. The score, as one sheet: a player a line (a partnership a line where the
   sides are pairs), and a figure a column: the game's own figures (hearts and
   the queen, bid and took, meld and tricks), the bar to the target, the sum
   this hand made of the score ("37 + 10 =") and the total, the largest figure.
3. The hand trick by trick, under the score.
4. The four hands as dealt, beside them (under them on a tablet, folded on a
   phone), each holding on one line. Beside the score they are a compass three
   hands tall that fills its column, in type the size of the sheet's: the two
   halves of the dialog are in proportion, neither set large beside a small one.
5. The way on, with the playtest thumbs in its row.

The rules it was rebuilt by hold for every screen and dialog:

15. One table for one set of things. If two blocks have the same rows (the
    players), they are one table with more columns, and each name is set once.
16. People run down the side, figures run across. A name is as long as it
    is; as the head of a narrow column it is shrunk or broken, in a column of
    names it is whole and large at any table size.
17. A line that is read along its length is never broken: a suit's holding,
    a row of choices (six looks, three ways to play a card), a call's meaning.
    Give it the width (fewer columns, a narrower label) before it wraps.
18. One face for figures: Outfit with tabular figures. Monospace is for what
    is typed or copied (an address, an error), never for a score or a label.
19. A label is a word or two. What a setting does is the line under it.
20. A column that stands empty is a layout that is wrong: let the block that
    needs width take what it needs and the other take the rest, and give
    spare height to type and to the chart, not to a gap.
21. The target of a race is said once, at the head of the bars, not after
    every total.

## A phone held sideways (2026-12-11)

Rule 1 holds there too: one screen, no scrolling. A sideways phone has about
390 px of height, so every row is spent once. The page header gives up its row
(its buttons stand at the right end of the goal line, with a standing place
for the take-back slip beside them); the seats flank the trick, each on one
line; the hand is one row along the bottom, sized to fit; a decision that is
not the hand itself is laid over the middle of the felt, where the trick is
not yet.

## Each thing once (the 2026-12-10 clutter pass)

Rule 7 was applied to every screen. What it settled:

- **The turn** is said by the goal bar and shown by the lit seat. The felt
  does not say it again, and the lit seat has no second mark.
- **Trump** is the goal bar's. The score column names only a turned card.
- **The score column does not scroll.** The trick list folds its earliest
  rows first; then a tight column (`data-tight`) drops the parts tagged
  `t-tight-hide`, each of which the table says elsewhere, with one link to
  bring them back. A new panel either fits or carries the tag.
- **A seat** carries its name, the dealer's mark and its one number. Not the
  cards it holds (the same at every seat), and not its own share of tricks
  where partners count together (the side's count is on the goal bar).
- **A bid card** is offered on the seats while calls are being made;
  afterwards it is on the seat's own card.
- **The contract, the declarer and vulnerability** are the goal bar's on a
  wide screen; the column keeps the two sides' tricks. A phone's score sheet
  still shows them all, since the sheet covers the bar.
- **The match score** has one home on a wide screen, and which one is the
  look's choice (below).
- **A rule** that does not change (ten bags cost 100, a keyboard shortcut) is
  a tooltip, not a standing sentence.
- **The home screen** is type: a tile is the game, its tagline and its
  traits. No emblem (it said nothing the name does not) and no "Learn" on
  every tile (each game asks once, at its first deal). On a wide window the
  tiles become one ruled index: a row a game, its traits in columns that line
  up, and your own record at that game in the last one.
- **The hand summary** gives each total once, on its race bar.
- Nothing is drawn under the cards: no watermark on the felt in any look.

## What a player reasons with (the 2026-12-10 data deep dive)

The table said the state of the hand; a player also carries three things in
their head, and the table now carries them too:

- **The pack**: every card, and whether it is yours, face up, played or still
  unseen. One small table, a row a suit; the unseen cards are the loud ones.
- **Who has shown out of what**: said at the seat, in two words.
- **How far each side is from the trick that settles it**: the tug bar, one
  cell a trick, the two sides filling toward the marked cell.

These are memory aids. The pack map and the suits shown out of are for
beginners: the Beginner level shows them; Normal (the default), Expert and the
scored daily board do not.

**Played cards are not open information** (2026-12-11: "you should only track
it when the player is asking for the additional help (not 'normal')"). At a
real table a player may see the trick in front of them and ask to see the
last one; everything before that is theirs to remember. So only the Beginner
level tracks cards: the pack map, the suits a seat has shown out of, the list
of every trick played, on a seat's card the cards it has played, Sloppy
Seconds' count of the points still to come in each suit, and the goal bar's
note of whether the Q♠ is still out (a seat's running points are the score,
and stay). At
Normal and Expert, and on the daily board, the column shows the last trick
alone and a seat's card lists no cards. Anything new that would let a player
read back what has been played belongs to Beginner, wherever on the screen it
is put.

## The Data view (2026-12-11)

What a player studies rather than plays from is not on the table: it waits
behind the header's **Data** button ("add some of the data elements and views
to a data tab at the top, that way we can keep the default UI uncluttered").
The score column keeps what the hand in play needs (the scoreboard, the
auction, the last trick); the Data view holds the look back:
the match as a line a side, and the stats or the partnership score sheet. A
new view of the data goes here first, and earns a place on the table only if
a hand cannot be played well without it. One kind of data does not go here:
anything that tracks the cards played. Played cards are not open information
("you should only track it when the player is asking for the additional
help"), so the pack map stays with the Beginner level and is not one press
away at Normal. Where the log is itself a sheet (a phone, the Theatre look) there is one
button, Scores, and the same panels follow the scores in it.

## The three takes

All three share the one-screen layout and the compact seats, and each answers
"where do the figures live" its own way: Parlor puts this hand's number at
the seat and the match score in the column; Ledger puts every figure in one
ruled table and leaves names and cards on the page; Compass stands every
figure at its seat and keeps the column for the auction and the tricks
played; Theatre has no column, so the seats carry it all. Each is a room of
its own: a look owns its palette (it resets the theme tokens, so the Night and
Light themes apply to Parlor only), its typeface and its ornament.

- **Ledger** (the drafting sheet; New York). Graph paper: a nearly white ground ruled in
  non-photo blue, a fine square to the em and a heavier line every fifth
  (2026-12-12: "even more washed out ... a subtle graph paper ... clearer
  where to look for what"). The ruling lies under the drawing, the table and
  the hand; the schedule beside it (scores, auction, tricks) and every dialog
  are on plain paper, so the paper says which part is the plan and which the
  figures. Navy line work, mimeograph purple for what is live and
  red only for hearts and diamonds; a condensed technical sans in small
  tracked capitals (the brief: "an architect's drafted letters", "blueprint,
  but chic", "non-photo blue, lighter on the eye", The Designers Republic's
  Warp sleeves of 1991; then "make full use of the concept and reference to
  architectural draftsmanship"). No felt, no frames, no pills. Each drafting
  convention is used for what it says on a drawing, on parts the table
  already had (no panel exists to carry one):
  - *Title block.* The header is a ruled strip of captioned cells: project,
    drawing (the game), sheet (hand or board), target, dealt by. The column's
    own "Hand 3 · target 500" line stands down.
  - *Line weights.* Heavy for the seat to play and your own mark, medium for a
    seat and a card, hairline for a table's rules, dashed (a hidden line) for
    a card that cannot be played.
  - *Grid bubbles.* A seat is its compass letter in a circle; the seat to
    play is filled.
  - *Dimension lines.* A seat's tricks stand on a line as long as its bid,
    ticked at both ends; the hand's top rule is lettered with the cards left.
  - *Revision cloud.* The trick just entered in the list is clouded, and the
    cloud fades.
  - *North arrow.* On a pass the needle points at the seat the cards go to.
  - *Section marks.* The column's panels are lettered A, B, C in the gutter.
  - *Lettering.* Names (players, project, drawing) in hand-lettered capitals;
    anything with a figure stays in the single-stroke face (a lettered 1 reads
    as an I).
  The goal is a sentence with a sparkline of the hand; the turn and the trump
  are words; bids and counts are figures, not badges; the log is a ruled
  column of tables and match scores appear once, there.
- **Compass** (Bauhaus). Cream paper, black blocks and the three primaries,
  every corner square (cards included) and a geometric sans in capitals. Each
  seat carries one of the three primary forms in its primary colour: West a
  yellow triangle, North a red square, East a blue circle, the viewer a black
  diamond with the name in black (no bot's colour). The table is a red disc
  ringed in black, with no drop shadows anywhere; each seat is a black block with its own primary
  and turns yellow on its turn; the goal is a black bar in capitals; a decision
  is a paper block with a blue shadow. The hand runs the full width of the
  window on a wide screen.
- **Theatre** (the card parlor after hours). Oxblood walls with a damask and a
  lamp, green baize in a brass and mahogany rail, a marquee of bulbs round the goal, brass plaques for the seats
  (the one to act is lit) and the hand on the rail. On a wide screen the log
  waits behind a "Scores" button as a drawer; each
  seat keeps its match score, since the log is not in view.

- **Shanghai** (Shanghai Deco, the Bund about 1930). Black lacquer, a jade
  table and cinnabar rules, ivory and gold for the words. Its devices: a
  lattice of nested squares woven into the jade (a window screen; it is the
  table's texture and sits under no figure); a stepped plaque for whose turn
  it is and for a verdict, cinnabar when the turn is yours; condensed poster
  capitals (Big Shoulders Display) for names and headings; and a seat's letter
  as a wind tile, ivory with a jade edge, carrying the seat's wind (北 東 南 西)
  under its Latin letter. The tile is the seat chip every look has, so it adds
  no part; a table of five or six, whose seats are not winds, and a phone,
  where the tile would be too small to read, keep the plain letter. Layout is
  the standing table's.
- **Tokyo** (ink on paper). The fewest devices of any look. Washi for a
  ground, its fibre the only texture; sumi ink for every word and line; one
  vermilion. No felt, no frames, no capitals, no italics, one typeface (Zen
  Kaku Gothic New): regions are told apart by the space between them and,
  where space is not enough, a hairline. The vermilion is the seal: whose
  turn it is when it is yours, a verdict, a stroke under the seat to play,
  your side's line on a chart, and the red suits. Nothing else is coloured,
  so the eye has one place to go. Layout is the standing table's.

**Parlor** is the default: a card room of about 1930, after midnight. Black
lacquer, a claret felt lit from its centre and candle gold ("luxurious and
sinister"), in Art Deco dress since 2026-12-11 (`styles/parlor.css`). The
dress adds no part to the table; each device is the period's way of drawing
a part that was already there:

- every frame (goal bar, felt, panel, dialog) is square with one gold rule;
  only a playing card keeps round corners. A second rule inside the first
  was tried and cut: it carried nothing;
- the felt and a dialog are arched at the head and square at the foot, the
  Métro entrance's doorway (2026-12-12, "bend towards art nouveau into deco",
  so that Paris is the curved city and Shanghai the stepped one);
- names, headings and buttons are lettered in geometric capitals (Josefin
  Sans, bold, tracked), and the name over the door is in a swash poster
  letter (Elsie Swash Caps; it was the marquee face Limelight). A sentence
  is read, not announced, so prose, the bots' remarks and the hand story keep
  the serif italic;
- whose turn it is, and a verdict, sit on a leaf (two opposite corners
  rounded; it was a lozenge); a seat's letter is an octagonal stud.

On a phone the header's buttons keep their plain face and the wordmark is
smaller, so the header and the goal bar stay one row each.

**Type scale.** Every size is in rem and one figure (`--t-type` in
`theme.css`) sets the root by screen: 20 px on a tablet or small laptop, 21
or 22 on a laptop by its height, 24 to 32 on a large monitor (24 in a 1080p browser window, 26 full screen, 32 at 1440p), 22 on an upright
tablet, 18 on a phone 700 px tall or more (16 under that, so the bid tray
leaves the seats in view). A decision tray on the felt is sized to its room
and does not follow the scale. Widths that hold
text (the log column, the side seats) are in rem too, so they grow with it.

Ornament is allowed where it carries the room and never where it carries a
number: a look may dress the table, the frames and the type, and may not add a
mark that looks like data.

A look has two parts. Its style (palette, type, frames, the sparkline, the
table) applies at every width, on phones and in every dialog and the home
screen. Its layout (the full-width hand, Compass's grid, Theatre's drawer)
needs a wide screen.

## Sources

- Edward Tufte, *The Visual Display of Quantitative Information* (data-ink,
  chartjunk, small multiples), *Envisioning Information* (layering and
  separation, 1 + 1 = 3, micro/macro, "to clarify, add detail"), *Visual
  Explanations* (the smallest effective difference), *Beautiful Evidence*
  (sparklines).
- Tufte on interface design, "iPhone interface design":
  https://www.edwardtufte.com/?p=182
- Course notes summarising the principles:
  https://websites.umich.edu/~mmmc/516/notes/TuftePrinciples.pdf and
  https://staff.washington.edu/larryg/Classes/R560/zz-tufte.html
