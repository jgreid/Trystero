# Changelog

Notable changes to Trystero, newest first. An entry is a short paragraph or a
few bullets: what changed, why, and the tests that cover it. Measurements and
design argument go in the pull request.

Older releases: [3.1.0 to 3.4.0](./docs/history/CHANGELOG-3.1-to-3.4.md),
[3.0.0](./docs/history/CHANGELOG-3.0.md) and
[2.4.0 and earlier](./docs/history/CHANGELOG-2.4-and-earlier.md).

## Unreleased

## 4.0.0 — 2026-12-11

Four new things a player can do: be walked through a first hand of any of the
twenty games, play bots whose expert level beats the standard one everywhere
(and meet the same bots at a table with friends), choose a seat and a
partner at that table, and play Oh Hell, Wizard and Hearts with three, five
or six. Version 4.0.0 in both `package.json`s, the runbook, the
protocol spec and the tester kit. The wire version moved to 14, so the Worker
and the app go out together: after merging, `git tag v4.0.0 && git push origin
v4.0.0` deploys both to production.

### Tables of three to six

Oh Hell, Wizard and Hearts are no longer four-player games only.

- **How many?** A game's intro asks, where the game has an answer: 3, 4, 5 or
  6. The choice is remembered per game, the length line under it follows the
  size, and "Play with friends" makes a table of that size (one to five
  friends). A guided hand is always the usual four.
- **The rules at each size.** Oh Hell starts at ten cards for three to five
  players and eight for six, and the hook still binds the dealer. Wizard's 60
  cards make 20, 15, 12 or 10 rounds. Hearts sets aside low cards so the pack
  deals out (2♦ for three; 2♦ 2♣ for five; 2♦ 2♣ 3♦ 3♣ for six), the lowest
  club dealt leads, and an odd table passes left, right, then holds. Each
  size has its own rules text.
- **The table.** With five or six the far side holds two or three seats in
  playing order; the trick spreads so no card covers another; the hand
  summary, the whole-hand recap, the trick log and the friends' seat chooser
  draw as many columns or chairs as there are players. On a phone three far
  seats put the bid over the tricks so the names stay readable.
- **How it is built.** A size is a def of the same id: `GameDef.seatOptions`
  and `forSeats(n)`, read through `atSeats(def, n)`. Three players reuse the
  empty fourth chair; five and six carry per-seat arrays of that length and
  the engine reads the table's size from the state. `SeatIndex` and
  `SeatTuple` keep their four-seat declarations (ROADMAP: widen them
  honestly). Wire v14 carries it: seat indexes to 5, tuples of four to six,
  `seats` on create-match and the room URL, `bots` up to five. Nothing
  changes at a table of four: the golden hands are byte-identical.
- **Evidence.** Arena, Forecaster against Tactician at 3, 5 and 6 seats in
  each game: keep in all nine (`lab/bot-experiments.md`). The Lab at each
  size (`lab/baselines/<game>-<N>p.json`, `npm run lab -- <game> --seats=N`):
  the biggest edge by position from the dealer is 3.3 % (Hearts at three, 60
  matches), inside its interval everywhere. Hearts to 100 takes 8.4 ± 0.4
  hands at three, 12.7 ± 0.6 at five and 13.9 ± 0.8 at six. At six the
  expert's edge is thin: it scores better but does not win more hands
  (Wizard 14.2 % ± 3.7 against a fair 16.7 %).
- **Budgets.** The seat helpers and sized rules are first-paint code: the
  index chunk's budget goes 67 → 68.5 KB (67.9 used) and the bot worker's
  36 → 37 (36.1).
- Tests: `tests/tableSizes.test.ts` (deal, dealer and turn order, whole
  matches with both bots, determinization, the wire round trip and a server
  match at every size), `tests/ui/tableSizes.test.tsx` (seat positions, the
  picker, the remembered size, the seat chooser and names at six, the recap)
  and `e2e/local.spec.ts` "a table of six".

### The coach says why it passes

In a guided hand the coach gave no reason for the cards it passed, for a pass
in an auction, or for a kitty discard beyond "the card you need least". It
now says what the pass does (the Q♠ is costly to be caught with; with no
clubs left you can throw a bad card when clubs are led; high cards win
tricks, and here tricks carry the points; trumps and aces for a partner),
what a laid-aside bid adds up to in Ninety-Nine, why it will not bid higher,
and why a discard goes (your only card of a suit, so you can trump it). On an
upright phone a guided hand gives the header's room to the coach, and while
the lesson line is being read it stands in for the goal bar and the other
seats, so the opening of a guided Hearts hand fits one screen (it scrolled
by 467 px). Bidding games still scroll a little at their first lesson line.

### The Take back slip clears the trick on a small phone

On an upright phone the slip above the hand covered the foot of East's card
when it was your turn and the dock carried its "Must follow" line. The side
cards of the trick now sit a line higher. The phone test that guards this
(`e2e/mobile.spec.ts`, "take back") measured the slip and the cards across a
scroll in progress and passed or failed by timing; it now measures at the top
of the page, at rest.

### Choose your seat at a table with friends

Before the first deal a table with friends is now a table you arrange.

- **Change chairs until the cards are out.** The waiting room draws the table
  as it will be played, you at the bottom. In a partnership game each
  opponent's chair says **Be partners** (you take the chair opposite them);
  in a game without sides a chair says **Sit here**. An open chair is taken,
  a held one is swapped, with a bot or a person, and anyone moved can move
  back. Before, the host and the first friend to join were always opponents.
- **The cards wait for someone to deal.** A table two or more people share
  is no longer dealt the moment the last one arrives, so the last to arrive
  can still choose: anyone presses **Deal the cards**. A table with one
  person and bots is dealt at once, as before.
- **Deal now, with bots in the open chairs.** If a friend is not coming, any
  player can start: the room seats a bot in each open chair.
- Wire v14 (`sit`, `start`, `seating` on `welcome` and `state`, a second
  `welcome` when a chair changes; STAGE3_PROTOCOL.md). The server side is
  `ServerOptions.seating` and `onStartRequested`; the Worker's rooms turn
  both on, and the chairs are in the room record. A deployment must update
  the Worker and the app together (a v13 client reloads).
- Tests: `tests/server/seating.test.ts` (12: taking, swapping, the held deal,
  dealing with bots, refusals, a three-player table, a snapshot, a match
  played out from changed chairs), three in `tests/worker/matchRoom.test.ts`,
  `tests/wire/schema.test.ts`, `tests/ui/seatChooser.test.tsx`, and a
  two-browser test in `e2e/remote.spec.ts`.

### Expert bots, and the same bots at every table

The bot that searches now beats the bot that follows rules in every game, and
a table with friends seats the same bot as a table alone.

- **The Forecaster is anchored on the Tactician's card.** It still plays every
  legal card out on sampled deals, but it starts from the card the Tactician
  would play and leaves it only for a card that did better on those same
  deals by more than half a standard error of the paired differences
  (`bots/forecaster.ts`). Before, the choice among near-equal cards was
  sampling noise, and in the games where most cards are near-equal it gave
  back more than it won: a Forecaster pair took 35.5 % ± 3.8 of 600 Euchre
  matches from a Tactician pair. Anchored it takes 69.7 % ± 3.7, and 31.8 %
  ± 2.6 of 1,200 Knockout Whist matches against three Tacticians where it
  took 23.1 % ± 2.4 (even is 25 %; `bench/match-ab.ts`, new, counts whole
  matches). In the Arena it now beats the Tactician on hand scores in the
  other seventeen games it plays, Whist and Diminishing Whist among them
  (a tie and a loss before); the figures are in `lab/bot-experiments.md`.
  `botHints.rewardTieBand`, the earlier per-game answer to the same noise, is
  gone.
- **Every game but Bridge now seats the Forecaster** (`botHints.recommended`
  in ten more games: Whist, Cutthroat Whist, Oh Hell, Hearts, Wizard,
  Diminishing Whist, Spades, Euchre, Knockout Whist, Contract Whist). A
  decision costs a median of 1–17 ms. A save from before 4.0 has its
  Tactician seats moved up once on load (`SettingsSnapshot.bots`); a player
  who then picks the Tactician in Settings keeps it. The guided hands' deals
  were chosen again for the stronger coach.
- **A remote table seats the bot a player meets alone**, in every game
  (`server/serverBots.ts` reads `recommendedBot(def)`; before, the Worker
  sat the Tactician everywhere but Bridge). `BOT_SEARCH=0` still seats the
  Tactician everywhere for a host on Workers Free (docs/RUNBOOK.md, "Bots
  and CPU").
- Tests: `tests/forecasterAnchor.test.ts` (with nothing to gain it plays the
  Tactician's card at every decision of a hand; it still takes a certain
  gain), `tests/botStrength.test.ts` (a Forecaster pair beats a Tactician
  pair at Euchre, both ways round), `tests/server/serverBots.test.ts` (all
  twenty games), `tests/persistence.test.ts` (the one-time move). The
  `fixtures whist forecaster` trajectory was re-recorded on purpose.

Lab baselines re-recorded for Whist and Cutthroat Whist, where the stronger
Forecaster moved its own skill row on purpose (hand-win share 0.500 → 0.658
and 0.275 → 0.399); no other metric of either game moved.

### A guided first hand in every game

Answer "I'm new" to a game's first question, or press **Guided hand** on its
intro, and a coach takes the first hand with you (three hands of Wizard, five
of Romanian Whist, whose first hands are a card or two).

- **At each of your decisions the coach names a move and says why**, on a
  button just above your cards that makes the move; a card it would play is
  raised and ruled in the hand. You are never held to it: the hand and the
  pickers work as always. The move is the game's recommended bot's, asked
  where the bots think (`useMatch.consult`). The words (`data/coach.ts`) say
  only what the table shows (who is winning the trick, what you are out of,
  whether anything left beats a card, how you stand against your bid), so a
  sentence is true whatever the bot was thinking. Between your turns it says
  why the last trick went where it did.
- **A line over the table says what the hand is for**: the game's aim, then
  what this part of the hand asks of you (the pass, the bid, the auction, the
  play), from `data/lessons.ts`, one lesson per game. It stays until your
  first move in that part and then goes, so the table has its whole height
  for the rest of the hand. The hand's summary adds a sentence on how it was
  scored. "End lesson", beside the coach, ends it at once.
- **The lesson is played on a chosen deal** (`data/lessonDeals.ts`, found by
  `bin/find-lesson-deals.ts`): one where following the coach goes well and
  the advice meets several different situations. Hands after it are dealt as
  usual.
- **A game's recommended bot is the game's own** (`botHints.recommended`,
  read through `recommendedBot(def)`); the interface's table of them is now
  derived from the twenty `GameDef`s.
- The card an invited friend lands on and the pass-the-device screen are
  loaded when needed, which pays for the lesson's wiring in the main chunk.

Tests: `tests/ui/coach.test.ts` plays every game on six deals with the coach
in a seat and checks each sentence against the position it is said in (a card
said to take the trick takes it, one said to be unbeatable is not beaten in
its suit, "the only card" is the only card), that every game's lesson speaks
at each kind of decision the game has, and that a lesson survives a reload;
`tests/ui/coachPanel.test.tsx` covers the coach's button, the marked card, an
illegal answer from the bot, and the lesson line; `e2e/local.spec.ts` plays the
start of a guided Hearts hand in a browser.

## 3.6.0 — 2026-12-11

Decisions get the space, the side column holds still, Ledger speaks in a
draughtsman's conventions, the table moves only to say where something went,
and a phone held sideways is one screen. Version 3.6.0 in both
`package.json`s, the runbook, the protocol spec and the tester kit. After
merging, `git tag v3.6.0 && git push origin v3.6.0` deploys production.

### Motion that says where things went, one sound, and a sideways phone

Jeff: "do all 3", of the last three open items, and "make sure that we're
making it the best we can". From the trimmed delight plan ("keep the user
focused on what matters, minimal distraction and adornment"; "sound off by
default"):

- **Three movements.** A card just played arrives from the seat that played
  it (`TrickArea` `.t-play-in`; the card that completes a trick arrives too).
  The hand closes the gap a played card leaves: each card that stays slides
  from where it was (`HandFan`, first-last-invert-play on `[data-card]`). The
  turn mark is one frame on the felt that slides to the seat that is up, and
  lies along the felt's edge over your hand at your own turn (`Table`
  `.t-turn`). All under 300 ms, all instant under reduced motion (the system
  setting or Settings → Visual; `data/motion.ts` for the scripted ones).
- **One sound.** A soft tick when the turn comes to you (`data/tick.ts`, Web
  Audio, fetched only when wanted). Off by default; the switch is in Settings
  → Visual and plays the tick once when turned on. Saved as `sound: true`;
  anything else stored there loads as off.
- **A phone held sideways is one screen.** It used to be asked to turn upright
  (`RotatePrompt`, removed) and scrolled if it carried on. Now the header's
  buttons share the goal bar's line, the seats flank the trick on one line
  each, the hand is one row sized to the phone (seventeen cards too), a bid or
  call is laid over the middle of the felt, and the hand summary fits with its
  buttons in reach. 844 × 390, 932 × 430 and 667 × 375, all four looks. On
  the smallest the goal sentence takes two short lines in the same bar and the
  chip and bar that repeat it stand down.
- All of it lives in `styles/play.css`, fetched with the first table and not
  with the first paint, together with the trick's existing moments.

Tests: `tests/ui/tableMotion.test.tsx` (a card's direction of arrival per
seat, only the last card of a resolved trick, the slip, the tick's setting and
switch); `e2e/mobile.spec.ts` "a phone held sideways is one screen".

### The take-back slip stands clear; the last column scrolls go

- **Take back.** With a mouse the slip is as low as the south seat's line it
  sits beside (34 px, it was 50), so it no longer crowds the bid box in a
  Bridge auction. On a phone it reads "Take back" (the count stays in its
  accessible name): the full slip lay over the player's own card just played.
  Sideways it has a standing place in the top line.
- **Side column.** A tight column may now fold every trick away, down to the
  one "Tricks 1 to n: show" line, before it scrolls (it kept two rows, which
  left Spades in Ledger and Sloppy Seconds 11 to 23 px over on a 1440 × 765
  window). Pinochle's bid-and-meld panel gives way whole in a tight column:
  the goal bar states the bid, both melds and the tricks. Over the viewer's
  own decision the seats' quote lines stand down (`.t-quote`), which keeps the
  south seat's line above the hand in Pinochle's auction on that window. Measured over two
  hands at 1440 × 765 with the first-run strip showing: Pinochle (both looks),
  Spades and Sloppy Seconds 0 px over in play; Hearts and Oh Hell in Ledger 2
  to 3 px.
- **Housekeeping.** The hand summary's and the bid card's layout rules moved
  out of the entry stylesheet into sheets fetched with those dialogs
  (`styles/summary.css`, `styles/bidcard.css`): the entry stylesheet is 10.2 of
  10.5 KB (it was at 10.50). Rules that lay the upright table out stay in the
  entry sheet: two that were moved shifted the bid tray as the late sheet
  arrived (`e2e/mobile.spec.ts` "every call button is on screen" caught it). `WIDE_QUERY` now needs 520 px of height, as the stylesheet's wide
  layout always did.

### Ledger: the draughtsman's conventions

Jeff: "review the blueprint style to make sure we've made full use of the
concept and reference to architectural draftsmanship", "go deep and make it
really great and interesting", then, to a list of eight devices, "do it
all"; and "use all the space, but don't create views to give yourself a reason
to show something". So every device sits on a part the table already had, and
each is used for what it says on a drawing (`styles/looks.css`,
DESIGN_ETHOS "The three takes"):

- **Title block.** On a wide screen the header is a ruled strip of captioned
  cells: project, drawing (the game), sheet ("Hand 3", "Board 3 of 16"),
  target and dealt by (`Header`'s new `sheet` prop, local play). The column's
  "Hand 3 · target 500" line stands down there, which gives the column a row.
- **Line weights.** Heavy for the seat to play and your own mark, medium for a
  seat and a card, hairline for the tables' rules, dashed for a card you may
  not play. Cards are flat (no shadows); pills are ruled boxes.
- **Grid bubbles.** Each seat's compass letter stands in a circle; the seat to
  play is filled, yours is drawn heavy.
- **Dimension lines.** In the tricks table a seat's tricks stand on a line as
  long as its bid, ticked at both ends, so short, made and over read as
  lengths (a hidden bid draws none). The hand's top rule is a dimension line
  lettered "10 to play".
- **Revision cloud.** The trick just entered in the list is clouded and the
  cloud fades after a few seconds.
- **North arrow.** On a pass, a needle in a circle points at the seat the
  cards go to.
- **Section marks.** The column's panels are lettered A, B, C in the gutter.
- **Lettering.** Players' names, the project and the drawing are in
  hand-lettered capitals (Architects Daughter). Everything with a figure in it
  keeps the single-stroke face: a hand-lettered 1 read as an I.
- **Grid.** A faint drafting grid, one square to the em, under the sheet.

A fix found while measuring it: the column's fit used two measures that could
disagree by a few pixels, and a fold could then trade places with an unfold
until React stopped the page (error 185), early in a second hand. Room to
unfold is now counted short, and one move may take a bounded number of steps.

Tests: `e2e/local.spec.ts` "the Ledger look: the column fits through a second
hand"; `tests/ui/ledgerDrafting.test.tsx` (the header's cells; the dimension
hook keeps a hidden bid hidden; the north arrow's direction); the Ledger case
of `e2e/a11y.spec.ts`.

### Bridge auction: each thing once, and the column fits

Jeff, on a Bridge auction (Ledger, 1920x1200): "another needless scroll bar".
The meaning of the last call was on screen three times and the column
scrolled.

- On your own turn the bid box on the felt explains the latest call, so the
  column's record no longer explains it too (point at any call there to read
  it, as before). With one call made, the box no longer repeats that call on a
  line of its own above its meaning.
- The systems line reads "We: Forcing 1♣ · They: Standard American", and a
  tight column drops it (the seats name their systems).
- Your own bid-card button reads "Card" (it read "Your card").

Tests: `tests/ui/components.test.tsx` (the systems line).

### The side column holds still for Stats; Ledger in purple; card red and black

Jeff, on a Black Maria screenshot (Ledger, 1920x1200, trick 13, Stats opened):
"why do we need the right pane to scroll?"; then "make a more rational
colorway for the blueprint style... the burgandy is weird", "what about
mimeograph purple", and "the cards should read as card red and black".

- **Stats opened takes the column.** While the Stats panel is open the rest
  of the column stands down (`styles/stats.css`, loaded with the panel), and
  the column measures itself again when a panel is opened or shut, so opening
  the look back no longer brings a scroll bar. A fix with it: a resize reset
  the column's tightening after the new measure had asked for it, which could
  leave a scroll bar until the next card.
- **The score chart goes first.** "Score after each hand" is the first thing a
  tight column drops (the hand summary draws the same line); the tricks stay.
  The partnership games' score sheet, which grows a row a hand, gives way too.
  So does the Stats panel's own line while it is shut: from the second hand it
  cost Oh Hell, Knockout, Diminishing and Contract Whist 47 px of scroll at
  1440x765 (measured in all 20 games over two hands, both looks; Pinochle
  still scrolls 40 to 70 px there and Sloppy Seconds 13).
- **Totals are labelled.** The Hearts family's row of match totals says
  "Match", so it no longer reads as the hand's points a second time. In Ledger
  the total closes each seat's own row (one ruled table: hand, match) and the
  separate totals row is gone.
- **Ledger's colours.** The accent (what is live: your turn, headings, the
  chosen card's ring) is mimeograph purple `#5a2d91` in place of the dark red;
  red is kept for hearts and diamonds (`#b00020` on the blue ground).
- **Card faces, every look.** Red suits are card red `#c8102e` and black suits
  near black `#111` (they were a dark maroon `#8b1a1a` and `#1a1a1a`).

Tests: `e2e/local.spec.ts` "Stats opened: the column does not scroll" (shut, open,
shut again);
`e2e/a11y.spec.ts` Ledger case (contrast of the new colours).

### The decision gets the space, and the choice is unmistakable

Jeff, on a Black Maria pass at 1920x1200: "why are the cards so small and the
selected cards so slightly different... there's acres of space...", then
"where can we apply that thinking in other places" and, to the list that came
back, "do it all great". The rule (DESIGN_ETHOS rule 4): whatever you are
deciding gets the space, and what you have chosen is unmistakable.

- **Passing.** A hand over thirteen cards takes two rows of large cards on a
  wide screen instead of one row of small ones. A chosen card rises by a
  quarter of its height with a thick ring (it rose 6 px before); once the pass
  is full the other cards stand back, and the count line names the choice
  ("3 of 3 chosen: K♠ Q♠ Q♣"). Pinochle's exchange and Ninety-Nine's bid by
  discard use the same picker and get the same.
- **Bidding.** The number buttons are about twice the size, and the dealer's
  forbidden bid is struck out as well as faded.
- **Trump, kitty and discard.** The four suits are large square buttons; a
  call that is not on offer is struck out. A discard (Euchre, Five Hundred,
  Bid Whist) is chosen from the cards themselves, drawn large, in two rows
  past seven, where it was a row of small text buttons.
- **Bridge.** The bidding box's figures and the dummy's cards are set larger.
  The box's buttons keep their height on laptops: taller ones pushed the
  auction off one screen at 1440x900 and below (e2e "the auction fits one
  screen").
- **Meld and shown cards** at a seat are drawn about 40% larger and follow the
  type scale.
- **Side column.** The Hearts family's panel no longer shows a row of match
  totals that are all zero under a row of hand points that are all zero; in a
  tight column a finished Bridge auction drops its row of names (the seats
  carry them).

Dimming the cards you may not play was already in place. The trump picker is
now its own lazy chunk (1.8 KB), which keeps the main chunk inside its budget.
Tests: `tests/ui/decisionStage.test.tsx` (chosen cards pressed, lifted and
named; the rest stand back; forbidden bid struck out),
`tests/ui/columnFit.test.tsx` (no row of zero totals).

### Compass: the player is a black diamond; less ornament

Jeff: "What icon and color should be associated with the player themselves?"
then "do it -- also bring more minimalism, if you think it worthy". In the
Compass look the bots hold the three primaries on a triangle, a square and a
circle; the player's mark is now ink black on a diamond and the name is black
(it was red, North's colour). Ornament that said nothing is gone from
Compass: the yellow disc behind the table, the offset colour shadows under
dialogs and decision trays, and the red and blue rules that cycled through
the score column's panels (all black now). In every look a seat that has not
bid yet shows nothing instead of "Bidding…": the goal bar and the lit seat
already say whose bid it is. Covered by the Compass case in
`e2e/a11y.spec.ts`; checked by eye at 1440×765.

### A seat's bid reads "Bid: 0"

Jeff, bidding in Oh Hell: "how do I tell what the previous bids are?" and
"I'd prefer Bid: 0 ... bid 1 could be interpreted as the first bid". Every
seat, the seat card and the goal line now say "Bid: 1 · 0 taken" (`BidBadge`,
`seatCard.ts`, `goalLine.ts`); the buttons that make a bid keep "Bid 1", an
action. The bid picker adds the one figure no seat carries, "Bids so far add
up to 2 of 4 tricks" (`BidPicker` prop `spoken`; left out while any bid is
secret). Tests: `tests/ui/goalLine.test.ts`, `seatCard.test.tsx`,
`packMap.test.tsx` (wording), `tests/ui/tableShell.test.tsx` (the total).

### Heavier, larger type

Jeff: "choose heavier weight fonts that are easier to read, and bump fonts up
as far as you can justify. Mostly old people with bad eyes are likely to play
lots of card games against bots."

- **Every weight one step heavier.** Body text is 500 (was 400), and
  Tailwind's `font-normal / medium / semibold / bold` are 500 / 600 / 700 /
  800 (`@theme` in `theme.css`). Names and titles in Cormorant Garamond,
  whose hairlines are the first thing weak eyes lose, are 600.
- **The heavy weights are real.** The font link loaded Outfit to 600 and
  JetBrains Mono to 500, so every "bold" was the browser smearing a lighter
  cut. It now loads Outfit 500–800, Cormorant 500–700 (upright and italic)
  and JetBrains Mono 500 and 700; Ledger's Barlow Semi Condensed and
  Compass's Jost load 500–800.
- **Larger type where there is room.** A 1080p monitor is 24 px in a Chrome
  window (was 22) and 26 full screen (was 24); a 1440p monitor is 32 (was
  24). Laptops, tablets and phones keep their sizes: the 3.5.0 bump took
  them as far as the table fits. The bid card's page budget follows the
  type size, so its pages still fit.

Measured with the new type: no column scroll late in a hand in 18 games at
1440×765, 1920×945, 1920×1080 and 2560×1305; home, intro, hand summary,
Settings, the daily result and the bid card fit at 1920×945, 1920×1080,
2560×1305 and 2560×1440, and at laptop and tablet sizes as before. Not
re-measured: phones (sizes unchanged, weights heavier; the phone e2e specs
pass) and the three other looks beyond their a11y specs.

Tests: no new file; `npm run check` and `npm run test:e2e` (68) pass.

### The side column fits without a scroll bar

Jeff, on a Hearts table: "a slight layout change and there would be no need
for the right hand scroll bar on the panel." The column beside the felt had
grown panel by panel until, late in a hand, it scrolled in a Chrome window in
most games (Hearts by 130–280 px at 1440×765, Pinochle by about 840).

- **Each thing once.** Hearts' "points this hand" rows repeated the figure
  on every seat: in the wide column they are gone (`t-all-at-seat`) and the
  match totals stay. A phone's score sheet, and Ledger, whose seats carry no
  figures, keep the rows.
- **Stats are a fold.** The per-seat stats panel is a `<details>`, shut until
  asked for; its label column is wide enough that "Win" no longer runs into
  the figures.
- **The trick list gives way first.** `TrickLog` measures its column and
  folds the earliest tricks into one row ("Tricks 1 to 8: show") so the
  latest three stay in view; with room it shows all thirteen.
- **Then a tight column drops what the table already says.** If folding is
  not enough, the column is marked `data-tight` for the hand and parts tagged
  `t-tight-hide` stand down: a finished auction (the goal bar states the
  contract; Bridge keeps its calls, which are evidence for the play, and
  drops only the notes under them), each seat's share of the tricks where
  partners count together, the plain "Hand 1 · target 7" line (the score pad names the
  target), the trick list's legend, Sloppy Seconds' suit pulse and Pinochle's
  bid line and meld list. One link, "Show the whole column", brings it all
  back for the hand, with a scroll bar.
- **Smaller panels.** The tricks table's rows are a line each and the turned
  card shares the headings' line (276 → 147 px with four seats); Sloppy
  Seconds' match totals are one row on the standings' own grid.

Measured late in a hand (two cards left), Parlor, Normal help, every game but
the two Bridges (unchanged, and they fitted before): no column scroll at
1440×765 or 1920×945 in all 18. Left: in a 1366×633 window
only Sloppy Seconds (32 px) and Pinochle (50 px) still scroll. Bridge in a
tight column was not measured late in a hand.

Tests: `tests/ui/columnFit.test.tsx` (the mark-up that makes room; outside the
wide column the list shows every trick); `e2e/local.spec.ts` "a laptop
window" now also asserts the log column does not scroll at trick 12 and that
the fold row is there.

### The page holds still during play (2026-12-10)

Late in a hand the table ran past a desktop Chrome window (Hearts by 19 px at
1920x1080 with the browser's toolbars, 159 px at 1440x900, more with every
trick; every game with a trick list). The trick list's screen-reader labels
are absolutely placed, and the log column that scrolls them did not contain
them, so each row scrolled out of the column lengthened the page instead.
The column, the table and the phone score sheet now contain their own
(`position: relative`), and the trick list is set smaller so thirteen rows
take less of the column. Test: `e2e/local.spec.ts` "the page does not grow as
tricks pile up" (449 px over without the fix).

### Ledger in non-photo blue (2026-12-10)

Ledger's dark blueprint blue gives way to non-photo blue (`#a4dded`), the
draughtsman's pencil a camera does not see: lighter on the eye, with navy
line work and one red for what is live and for the red suits. Test: the
Ledger case in `e2e/a11y.spec.ts` (axe contrast on four screens). A bot's
spoken line no longer fades in: mid-fade it was below contrast, which that
test caught one run in five.

### The card count is for beginners (2026-12-10)

The pack map (the cards played and still out) and the suits a seat has shown
out of were on at the Learn and Play levels, so every player got them by
default. They now show at the first help level only, and the levels are
renamed to say what they are: Beginner / Normal / Expert (were Learn / Play /
Expert; saved choices carry over, the stored values are unchanged). Normal,
the default, and Expert do not count cards for you. Settings → Visual → Table
help says what Beginner adds.
Tests: `tests/ui/tableAids.test.tsx`.

### Every dialog on one page (2026-12-10)

The hand summary, the home page, the game intros, Settings, the rules and the
bid card needed a scroll bar on nearly every screen (the home page ran 500 to
680 px past a laptop's height, the Bridge bid card 3000 px). Each is laid out
again so it fits at 100 % on a full screen.

- **Hand summary**: the heading and the story share a line; the race is one
  line a side; from 1100 px the picture, the figures and all four hands stand
  in three columns (two, with the hands in a row beneath, on an upright
  tablet). Hearts shows its points row only when a jack or a moon makes it
  differ from the hand row; Pinochle's reason sits under the side's name.
  All 20 games fit on laptops, desktops and tablets; phones are within 145 px.
- **Home**: the ruled index from 700 px (three columns; two on an upright
  tablet), without the From column; Players and Bidding from 1700 px, Won from
  1100 px. Phone tiles carry the game's name only. Masthead and daily board
  share a row; the footer is one small line.
- **Game intro**: header on one line, the steps as ruled rows in two columns;
  on a phone they fold under "How it plays, in N steps".
- **Settings**: title, tabs and close in one row; a label and its control
  share a row; a strategy is described once. **Rules** is five short pages
  (In brief, Full rules, History, Variants, Sources) set in columns.
- **Bid card**: pages of sections sized to the window, with Back and Next.
- **A deployed build** (it has a lobby, which a local build does not): the
  bots-or-friends choice and the Continue card stand in the masthead row
  instead of adding two rows; the **Play online** box is one row and the
  steps fold while it is open.
- **Daily board**: the result card was a 460 px column over 1000 px too tall
  on every screen; now the result, the friends board and the whole hand stand
  side by side. The side column drops the match score and hand count, which
  say nothing on a one-deal board (`oneBoard` on `Sidebar`).
- **Phones**: the hand summary gives up its small label and some margin, so
  all 20 games fit; the Settings tabs take one row and a label shares a line
  with its control where both fit.
- **Compass**: the intro's paragraph is sentence case at reading weight.

Tests: `tests/ui/home.test.tsx`, `gameSources.test.tsx`, `bidCard.test.tsx`
and `pinochle.test.tsx` follow the new layouts; the Playwright suite passes
unchanged. The HandSummaryModal chunk budget rises from 10.5 to 11 KB.

## 3.5.0 — 2026-12-10

The table as data: a map of the pack, the auction drawn as a climb, the hand
as a race, a score pad, a phone layout that holds together and a home index
with your own record; the score shown adding up; the Forcing 1♣ as your
pair's default; three looks with characters of their own; and type two steps
larger. Wire version unchanged (13).

### Before the 3.5.0 tag (2026-12-10)

Version 3.5.0 in both `package.json`s, the runbook, the protocol spec and the
tester kit. After merging, `git tag v3.5.0 && git push origin v3.5.0` deploys
production.

### The cleanup (2026-12-10)

A last review before the tag: what nothing uses is gone, and the documents say
what the code does. No behaviour changes; the tests that covered removed
helpers now cover what they wrapped.

- **Dead code.** `playReferenceTableAsync` and `attachReferenceTable`
  (`core/reference.ts`; every driver goes through `withOtherTable`); three
  options no caller ever set (`InProcessServer`'s `referenceBot`,
  `LocalClient`'s `onAct`, `WsClient`'s `onMatchOver`); three props `TrickArea`
  took and never read; `auctionRows`, `newRivals` and `canShare`, which only
  their tests called (`tests/ui/auctionLedger.test.ts` now checks
  `auctionGrid`); seven class names with no rule; three felt variables per
  theme that nothing read; one font weight that nothing set.
- **The prototype.** `artifact/` (the single-file React prototype, 832 KB,
  built and tested by nothing) left the tree; `git show
  v3.4.0:artifact/trystero.jsx` has it. Comments that cited its line numbers
  now just say "the Stage 1 artifact".
- **Documents.** The protocol spec said wire version 12 (it is 13). The README
  no longer keeps a second copy of the UI's file list, and `src/ui/README.md`
  is a map by folder instead of a list that had fallen 37 files behind; the
  Windows guide's hand-kept test table (it still counted ten games and nine
  specs) is a pointer to the files' own header comments; the solo checklist is
  40 minutes in both places that say so. The 3.1.0 to 3.4.0 entries moved to
  `docs/history/CHANGELOG-3.1-to-3.4.md`.
- **Rules text.** Seven partnership games said "seats (0,2) vs (1,3)"; they
  now say the partners sit opposite. Spades' payoff reads as a sentence, not
  as `10 × teamBid`.

### The space pass (2026-12-10)

"Focus the review on making the use of space efficient." All twenty games
were played at a phone, an iPad both ways, a laptop and a large monitor, in
every look, and the screens were measured for empty areas, cramped spots and
wraps. What changed:

- **You are dummy.** A bot declarer's cards used to be a second full hand
  above your own, which left the felt a strip with the trick's cards on top of
  each other. They now lie face up in the declarer's own seat, drawn as the
  dummy is drawn for a declarer (`DummyHand` with a title; `DeclarerPeek` is
  gone). Local tables only, and never a human declarer's cards.
- **A phone is one screen.** The felt takes the height the hand leaves, so
  there is no empty band under the cards, the cards in play grow into it, and
  a hand of seven or fewer is one row of larger cards (Euchre's five are half
  as large again).
- **The goal bar.** Trump never has a row to itself on a phone; the bar of
  tricks shares its row with "Bid made" and trump; a bot's turn is its name
  ("Tchitcherine", not "Tchitcherine to play"), which gives the sentence the
  width a long declarer's name needs. An upright tablet's bar runs on as a
  wide screen's does and is about half as tall.
- **A decision.** The tray on the felt grows with a large monitor instead of
  staying laptop-sized in an empty felt; an auction box that words its bids
  at length (Five Hundred, Pinochle, Bid Whist) stays inside a laptop's felt;
  the climb gives its place up where it does not fit, so the box is centred;
  the bid numbers sit in even rows (never a lone 13); Euchre's turned card is
  a card, not two characters; the pass is two even rows on a phone and an
  upright tablet and one row in every look on a wide screen; Ninety-Nine's
  "3 of 3 chosen" no longer wraps beside its buttons.
- **An upright tablet.** The seats give width to the trick, so its cards are
  about a third larger; a hand laid open at north takes one row.
- **The column.** The pack map is as wide as its longest suit (Five Hundred's
  red suits and joker clipped its counts); a long call ("3 downtown") no
  longer runs over the next cell of the auction record.
- **The looks.** Theatre's "Dummy" label is ink on brass; Compass's seats
  have the width for a name.
- **Home.** On a laptop a game's name stays on one line (the era column
  stands down under 1600 px).
- The trick's "Wins · high card" has its own ground where it crosses a card.

The stylesheet budget goes 10 → 10.5 KB for the phone and tablet layouts.
Covered by `tests/ui/tableShell.test.tsx` (the declarer's cards in the
declarer's seat, bot declarers only, nothing extra in the dock) and the
existing e2e geometry specs.

### Type up again (2026-12-10)

"Bump up fonts even more." Every tier of the type scale (`--t-type`,
`theme.css`) goes up: a tablet or small laptop 18 → 20 px, a laptop 19/20 →
21/22 by its height, a large monitor 22 → 24, an upright tablet 20 → 22, a
phone 17 → 18 where it is 700 px tall or more. What had to give so each
screen is still one screen:

- The decision tray on the felt (the bid box) was already sized to fill its
  room, so it keeps its size (`zoom` 0.9, or 1.13 from 860 px tall; the
  upright tablet's dock tray likewise).
- The hand's row width and the side-seat columns are reckoned in rem, so 13
  cards stay on one row (and 7 + 6 on an upright tablet) at any type size.
- On a phone the goal sentence keeps its 17 px so it still shares a row with
  whose turn it is; a dummy says "Dummy" alone (the seat above it has the
  name); a compact bid badge loses its letter-spacing so "Bid 0 · 0 taken"
  fits a half-width seat.

Covered by the e2e layout tests (`bridge.spec.ts` "the auction fits one
screen" at three sizes, `mobile.spec.ts`), unchanged.

### The score, shown adding up (2026-12-10)

Playtest, Five Hundred: "it was round to round... it seemed to reset and go
negative". The scoring was right (re-checked against the Avondale schedule
and a hand-by-hand recount), but the screen showed only totals: a side set on
7♠ stood at -140, made the same bid next hand, and read **0**, with nothing
saying how it got there.

- The hand summary's race bars write the sum out beside each total
  ("-140 + 140 = **0** / 500"), using the points as they reached the match
  (Five Hundred's 490 cap, Hearts' moon: `HandSummaryModal/handRow.ts`). A
  side below nothing gets a scale that runs below it, a mark where nothing
  is, and a red fill; before, every score under zero drew the same empty bar.
- In a partnership game the column's stats panel is the match's score sheet:
  a row a hand, each side's change and running total, the way the game is
  scored on paper. The per-seat wins / average / total it replaces counted no
  wins (partners always tie) and summed points the cap had held back; other
  games keep it. The panel is a lazy chunk now (nothing to draw before a hand
  is scored), which keeps the main chunk in budget.
- Five Hundred's summary drops its four seat columns and "hand" row: two
  sides score, and the bars and the contract line already say the points.

Tests: `tests/ui/fiveHundredSummary.test.tsx` (the sums, the climb back to
nothing, the cap, the below-zero scale), `tests/ui/scoreSheet.test.tsx`.

### The table as data, screen 6: home as an index (2026-12-10)

- From 1100 px wide the home screen lists every game on one ruled index in
  place of a wall of tiles (`WelcomeModal/GameIndex.tsx`, lazy): a row a game,
  read down two columns, with players, bidding, length and era in cells that
  line up, so "which games have partners" is one look down a column. A cell
  that does not apply is blank. Tiles stay below 1100 px, where the columns
  would not fit. Why: on a wide screen the tiles repeated "4 players · no
  partners · no bidding" twenty times and none of it could be compared.
- The last column is new data: your own record at each game ("3 of 4" matches
  won), blank until you finish one. `data/rivals.ts` keeps it beside the
  rivals' records (`mine` in `trystero:rivals:v1`, `ownRecord`), counted where
  those are: a finished match with exactly one human.
- Fix: the bid box now waits for the auction climb's chunk (one Suspense in
  `Table.tsx`; a failed fetch shows the box alone). On a slow connection the
  climb arrived after the box and pushed Pass sideways or down, which is what
  the e2e "Theatre on an iPad: pointing at Pass does not move it" caught in CI.
- Tests: `tests/ui/home.test.tsx` (the index: order, cells, record, select),
  `tests/ui/rivals.test.ts` (won, lost, tied, partner's win, hot-seat ignored).

### The table as data, screen 5: the phone (2026-12-10)

- The phone's goal bar is two rows: the sentence with whose turn it is,
  then the bar of tricks, the moment and trump (the bordered suit alone). It ran
  to four rows in Spades, which is why phone type had been held back.
- So phone type steps up too, 16 → 17 px, where the window is 700 px tall
  or more. Under that (an iPhone 13 in Safari is 664) it stays at 16: at 17
  the bid tray covered the seats in a Bridge auction, which
  `e2e/mobile.spec.ts` caught. The header keeps to one row.
- A hand in two rows is two even rows (a phone upright, an upright tablet):
  eight cards are four and four, never seven and one left over. The phone's
  card width is in rem so seven still fit a row at the larger type.
- Not done: the pack map as a strip on the phone table. It is the first
  thing in the Scores sheet; the table has no room for it above the hand.
- Tests: the Playwright phone specs (`e2e/mobile.spec.ts`).

### The table as data, screen 4: the score pad (2026-12-10)

A partnership game's score was said three ways in the column: Spades listed
four players for two scores, the auction games had a line of running text,
and the sandbags were a second line that wrapped. `ScorePad.tsx` is one
ruled row a side: who, the bags as a figure in a column of their own (red
within two of the penalty, the rule on the heading's tooltip as before),
the score, and a rule under the name for how far that is to the target.

- `ScoreLine.tsx` (lazy) draws the score after each hand as a line a side
  once two hands are in, for every game. A local match keeps those scores
  (`useMatch`'s log); a remote table has none and draws none.
- The tricks panel drops its Score column in a partnership game, and stands
  down in the column where the seats already carry its bid and tricks
  (Spades in Parlor); Ledger keeps it as its one table.
- `BagsBadge.tsx` is gone (the pad has its column).
- Tests: `tests/ui/components.test.tsx` (ScorePad, ScoreLine),
  `tests/ui/tableShell.test.tsx` (the Sidebar's rows for Spades and Bridge).

### The table as data, screen 3: the hand story (2026-12-10)

The summary's trick ribbon said who won each trick (by an initial two bots
could share) and nothing about when the hand was decided. It is now a race:
each side's running count of tricks as a stepped line, a dashed line at the
number each side needed (the contract and what sets it, a side's bids), a
dot where the first side got there, and under each trick the card that won
it. Hearts and Black Maria race in penalty points taken, a line a player.

- `src/ui/data/trickRace.ts` (pure; completed tricks, the contract and the
  bids only, never the game id). A need is drawn only where the contract
  counts this hand's tricks, so Pitch's points and Pinochle's are left out;
  with a line a player only the viewer's own bid is ruled.
- On a wide screen the summary is a two-column grid (the picture, then the
  figures) in place of balanced CSS columns, which split the score table
  once the picture grew.
- The `HandSummaryModal` chunk budget goes 9.5 → 10.5 KB (10.1 used): the
  chart is the first thing in the dialog, so it is not a chunk of its own.
- Not done: the score as a receipt with one total a side, and the "against
  perfect play" line for Bridge.
- Tests: `tests/ui/trickRace.test.tsx`.

### Bigger type, and the looks' characters (2026-12-10)

"The font may still be too small generally." Every size is in rem, so one
figure (`--t-type`) now sets the root by screen: a tablet or small laptop
16 → 18 px, a laptop 16 or 18 → 19 or 20 (most laptop browser windows are
under 860 px tall and were getting no step at all), a large monitor 20 → 22,
an upright tablet 18 → 20. (A phone waited for its goal bar: see screen 5.)

- So the cards in play keep their size: the log column and the side seats
  are sized in rem, the goal line and the top seat's name stop at their old
  pixel size, and Theatre's own 112.5 % is dropped (the base passed it). The
  trick cards are 5 to 8 % smaller than before at the same window.
- The hand summary's buttons stay in reach (sticky) when the summary scrolls.
- **Ledger** is a blueprint: a flat blue ground, pale line work, one yellow,
  a condensed technical sans in tracked capitals (Barlow Semi Condensed, in
  place of EB Garamond). **Compass** is more geometric: every corner square,
  cards included, and each seat one of the primary forms in its colour.
  **Parlor** (the default night palette) is black lacquer and a claret felt
  in place of navy. `docs/DESIGN_ETHOS.md` says each.
- A filled button's hover text was a fixed navy and vanished in Ledger; it
  is the page colour now.
- Tests: the Playwright suite (layout at every size, contrast in the default
  and light themes).

### The table as data, screen 2: the auction as a climb (2026-12-10)

The felt was blank while the bots bid, and the calls sat in a grid that
shows their order but not how high each one went. The auction is now drawn
on the felt as a climb: a column per call in turn order, a point per bid at
its height (level, plus a fifth per step of strain), the viewer's side in
gold and named above its points, the other side named below, a pass as a
tick on the floor, a double on the bid it doubles, and a ring where the next
call will land. A jump, a fight and who pushed whom can be seen at a glance.

- `src/ui/data/auctionClimb.ts` is the layout (pure; reads calls only, never
  the game id); `AuctionClimb.tsx` draws it, lazily, at its measured width
  and height so the type keeps its size beside the bid box. With too little
  room (an upright tablet or a phone while the bid tray is up, a very long
  auction) it stands down and the tray's one-line recap says the auction;
  where the climb is drawn that recap is hidden, so the auction is said once
  on the felt.
- Not done here: the bid box is unchanged (the mock-up's strains-as-rows box
  was dropped: the current box already fits beside the climb), and seats
  still carry their own calls beside it.
- Tests: `tests/ui/auctionClimb.test.tsx` (heights follow bidding order, a
  double sits on its bid, the framing, no drawing before a bid, the label).

### The table as data, screen 1: the table in play (2026-12-10)

First of six screens from the data-presentation deep dive ("let's make it
super cool"; the standing rule is information, not decoration). The table
showed the state of the hand but not what a player reasons with: which cards
are still out, who has shown out of what, and how far each side is from the
trick that settles it.

- **The pack map** (`PackMap`, `data/packMap.ts`): the whole deck as a small
  table at the top of the log column, a row a suit and a column a rank. A
  card is yours (filled), face up (boxed: the dummy, a turned card), played
  (struck) or unseen (bright), and each row counts its unseen cards. It reads
  the game's own deck (Euchre's 24, Pinochle's two copies, Wizard's specials)
  and public cards only. It is a memory aid, so the Expert density and the
  scored daily board leave it out; a hand that deals under half the pack has
  none. The tricks-played list stays below it.
- **The tug bar** in the goal line, where two sides share the tricks: one
  cell a trick, your side filling from the left and the other from the
  right, with the cell your side needs last marked. Whoever takes that cell
  has made or set the contract (or the bid, or the odd trick). With both
  sides' tricks there, a wide screen's column drops the contract panel that
  repeated them (a phone's score sheet keeps it).
- **Shown out**: a seat that failed to follow a suit says "no ♦" beside its
  name, from the bots' own inference (`computeTableMemory`, so a left bower
  or a joker played to a trump lead is not a void). Same aid, same rule.
- **The hand is grouped by suit** on a wide screen: one more gap where the
  suit changes.
- **One wording for a seat's bid**: the side seats said "2 / 3" where the top
  seat said "Bid 3 · 2 taken". All seats now say the second, and "(zero)"
  beside "Bid 0" is gone.
- Theatre: the dummy's label and suit marks were gold on brass and could not
  be read; they are ink now.

Tests: `tests/ui/packMap.test.tsx` (public cards only, the dummy, Pinochle,
Euchre, short hands, voids, the tug bar's label, the bid wording).

- **Bridge: your partnership plays the Forcing 1♣ unless Settings says
  otherwise, and the auction says who plays what.** The system was a Settings
  choice that started on Standard American, with nothing on the table naming
  it: a friend opened 1♣ expecting it to be forcing and partner passed on 5
  HCP. A table with no saved choice now plays the Forcing 1♣ for South-North
  (a saved Standard American stays; East-West, remote tables and the daily
  board play Standard American as before), and the auction panel carries a
  line under its heading, "You and partner: Forcing 1♣ · Opponents: Standard
  American". Tests: `tests/ui/components.test.tsx` (the line, from either
  side; the default).
