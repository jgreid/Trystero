# Changelog

Notable changes to Trystero, newest first. An entry is a short paragraph or a
few bullets: what changed, why, and the tests that cover it. Measurements and
design argument go in the pull request.

Older releases: [3.0.0](./docs/history/CHANGELOG-3.0.md) and
[2.4.0 and earlier](./docs/history/CHANGELOG-2.4-and-earlier.md).

## Unreleased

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

## 3.4.0 — 2026-12-10

The table reads at a glance: big cards and no vacant space on a wide screen,
an auction you can follow from the seats, a layout for every screen size, the
hand drawn as a picture, and then a pass that removed everything said twice.
Wire version unchanged (13).

### Before the 3.4.0 tag (2026-12-10)

Version 3.4.0 in both `package.json`s, the runbook, the protocol spec and the
tester kit. After merging, `git tag v3.4.0 && git push origin v3.4.0` deploys
production.

### Each thing once: a clutter pass over every screen (2026-12-10)

Playtest: "make sure we aren't cluttering the view with irrelevance". Every
screen was read at desktop, iPad and phone size in all four looks against one
test: does this element tell the player something they need now, that nothing
else on the screen is already telling them? What failed it is gone or is one
click away (`docs/DESIGN_ETHOS.md`, "Each thing once").

- **The turn, once.** The goal bar says whose turn it is and the seat is lit.
  The felt no longer repeats it ("Your turn" was printed over the previous
  trick), and the lit seat lost its pulsing diamond.
- **Trump, once.** The score column's "Trump ♠" header is gone (the goal bar
  has it); a turned card that differs from trump is still named.
- **Seats.** No cards-in-hand badge (the same number at every seat, and
  "trick 6 / 13" says it). Where partners count tricks together (Whist,
  Bridge, Five Hundred, Euchre) a seat no longer shows its own share. Bid-card
  buttons stand on the seats during the auction only. The dummy's label no
  longer repeats who declares.
- **The score column.** The contract panel is two rows (a side's tricks
  against what it needs); the contract, the declarer and vulnerability are
  left to the goal bar on a wide screen and kept on a phone's score sheet.
  The auction panel drops its "X to call" / "Contract: …" footer. Auction
  games get one "Score" line (it used to stand on each seat). The keyboard
  legend is now the header buttons' tooltips; the sandbag rule is a tooltip
  on "Bags"; the hand and bags lines lost their boxes.
- **Where the figures live, by look.** Parlor: bid and tricks at the seat,
  match score in the column. Ledger: one ruled table (bid, tricks, score) in
  the column, names alone on the page. Compass: every figure at its seat,
  the column keeps the auction and the tricks played. Theatre: the seats
  carry it all (it has no column). The trick marks added last pass are
  therefore drawn in Ledger, on a phone's score sheet and for partnership
  trick games, not beside a seat that already says "2 taken".
- **Home.** A tile is three lines of type: game, tagline, traits and era.
  The emblem cards are cut (they said nothing the name does not) and so is
  the "Learn" button on all twenty tiles (each game asks "new to this?" at
  its first deal, and the level is in Settings). The masthead drops the
  version (it is in Settings → Rules) and the "20 games" count.
- **Hand summary.** Each side's total is on its race bar, so the "match" row
  under it is drawn only where there are no bars; the bar's "+46" figure is
  left to the "hand" row. No ✦ and no post horn in the heading.
- **Goal bar.** The "4/4" figure is dropped where the sentence already gives
  the count ("bid 4 · have 4").
- **Nothing under the cards.** The post horn watermark on an empty felt, the
  horn in Theatre's cloth and Compass's page shapes are gone.
- Fix: "Take back" sat over the tricks-played list on a wide screen; it now
  keeps to the felt's left corner.

Tests: `tests/ui/tableShell.test.tsx` ("each number once"), and the contract
panel, home, bags and Five Hundred summary tests follow the new panels.

### Data drawn, not only printed (2026-12-10)

Playtest: "make sure that the screens are as fun and easy to engage with as
possible", then "avoid decoration for its own sake and focus on
data/information and how to communicate it most comfortably". So each change
here carries information; nothing moves or is drawn for show.

- **The hand as a picture** (`HandPicture`, in the summary's chunk). The
  summary opens with a ribbon of the hand's tricks in the order played, each
  marked with its winner's initial and filled for the ones your side won, and
  a race bar for each side (each player without partnerships) toward the
  match target, with this hand's gain drawn brighter; a loss is drawn red. It
  reads partnerships, the target and score direction from the `GameDef`,
  never a game id.
- **An emblem for every game.** Each home tile carries a small card that
  identifies the game at a glance (Hearts its heart, Euchre its bower,
  Ninety-Nine its number), so a game is found by sight, not by reading twenty
  titles. From tablet width up, "Learn" runs under the tile so the text keeps
  its width.
- **Tricks as marks.** The scores table draws one mark a trick beside each
  count, so the standing reads as bars.
- A won match is headed in larger type.
- **Fix: a saved table look no longer flashes in.** Its stylesheet now loads
  before the first render (`main.tsx`). Loaded after, the page was drawn as
  the standing table and then changed palette and type size, the seats easing
  to their new size over 300 ms. That easing is what made
  "Theatre on an iPad: pointing at Pass does not move it" fail now and then.
- Built and then cut as decoration: faces on the seats, suits raining on a
  win, tilted emblem cards, drop-in animations.
- The hand summary chunk's budget goes from 9 to 9.5 KB (9.0 used).

Tests: `fiveHundredSummary.test.tsx` (the race bars, the trick ribbon),
`home.test.tsx` (an emblem on every tile).

### A clear auction, and every screen size uses its space (2026-12-10)

Playtest: "it isn't very clear what the bids have been and who is bidding
next", and "improving readability and better use of screen space in all UI".

- **The auction on the table.** Through an auction each seat shows what it
  has called, latest call largest (it showed "0 tricks"), and the seat on turn
  says "bidding…" ("your bid" at your own seat). The goal bar names the bid
  that stands and who made it ("Auction · 1♠ by Etzel", "· doubled"); it said
  only "Auction". The three seats stay in one row for the whole auction, not
  only while you choose, so nothing moves between calls. The auction record in
  the log is set a size larger and marks the seat to call with "?".
- **An upright tablet** (768 to 1023 px wide, at least 900 tall) is one
  screen, as the wide table is: the felt takes the height that stood empty
  under the hand, the cards in play grow with it, the hand is two rows of big
  cards (61 × 85 px to 105 × 146 on an iPad), type is 112.5 %, the bid box is
  drawn 1.3 times larger, and the home screen has three columns of games.
- **A phone held upright** (at least 700 px tall): cards in play 62 × 86 px,
  from 44 × 62; the hand's cards as wide as seven in a row allow; the "… is
  playing" line on the felt, which the larger cards covered and the goal bar
  already says, is gone.
- **Tricks so far** (`TrickLog`, a lazy chunk): the log column lists the
  tricks played this hand, one row a trick and one column a seat, the lead
  underlined and the winner boxed. It fills the column's empty lower half
  with what a player looks for mid-hand; the same cards were already on each
  seat's card.
- Budgets: the stylesheet is 9.7 KB gzipped (budget 9.5 → 10) and the main
  chunk 66.2 KB (66 → 67).

Tests: `goalLine.test.ts` (the auction title), `tableShell.test.tsx` (the
trick log).

### Big cards and no vacant space on a wide screen (2026-12-09)

Playtest: "the cards on the board should be so much bigger", then "no wasted
vacant space, the ink where you want the eye" and "make everything easy to see
and read". On a wide screen (at least 1024 px), in every look:

- **The trick.** Cards on the felt take half the felt's height each (up to
  260 px tall) and stand as one tight group: 139 × 193 px at 1440 × 900, from
  92 × 128, and 173 × 241 at 1920 × 1080.
- **The hand** runs the full width of the window, under the table and the log
  (it did so only in Compass and Theatre): 102 × 141 px at 1440 × 900, from
  75 × 105. It no longer shrinks for a decision unless the window is under
  860 px tall, and a card never animates its size.
- **The page** uses a wide monitor to 1840 px (was 1500); the felt's middle
  column is only as wide as four cards need, so the seats stand by the trick.
- **Type.** Every size is in rem, so the root size steps up with the screen:
  112.5 % from 1280 × 860, 125 % from 1700 × 1000; the log column widens with
  it. A decision on the felt (the bid box, the Bridge auction) is drawn a
  quarter larger where the window is at least 860 px tall.

- **Dialogs** use a wide screen too (from 1100 px): the home screen is as
  wide as the window, with its masthead and the daily board on one row and
  the games four or five to a row (15 of 20 in view at 1440 × 900, from 6;
  all 20 at 1920 × 1080); Settings and the hand summary set their content in
  two columns (rules beside their history, the scores beside the whole hand),
  so neither scrolls for what fits the window; a game's intro is wider. Their
  widths are in rem, so they grow with the type.

The stylesheet budget goes from 9 to 9.5 KB (9.4 used). Covered by the
one-screen and hand-in-view tests in `e2e/bridge.spec.ts`, `e2e/smoke.spec.ts`
and `e2e/mobile.spec.ts`, which pass unchanged.

- **Bridge: 2♦ over a strong 2♣ is the negative reply (0–7 HCP).** It was a
  waiting bid of any strength, so the opener never learned whether partner
  held nothing or twelve, and the follow-ups explained themselves badly: a
  friend's 2♣ – 2♦ – 3♣ – 4♣ read "7+ HCP, slam interest" from a hand that
  had promised nothing, and did not say the raise was forcing. Now 8+ bids a
  five-card major (2♥ / 2♠), a long minor (3♣ / 3♦) or 2NT; the opener raises
  a positive suit with three, bids notrump when balanced (22–24 the cheapest,
  25+ a jump) or its longest suit. After the negative, a raise of opener's
  suit shows 4–7 and is forcing, a jump to game is a bust, a five-card suit is
  shown below 3NT, else 3NT; every later turn goes on to game, and the one
  stop below it is 2♣ – 2♦ – 2NT passed on 0–2 HCP. A pass below game in a
  2♣ auction is explained as stopping short of the force. Both systems (the
  Forcing 1♣ opens the same 2♣). The slam check no longer counts losers
  opposite a negative that has not shown a fit, and a 2♣ opener facing a
  positive reply goes on over a raise to game. The convention card has a
  section "Over partner's 2♣". Against the old bidder at double dummy, on
  boards where a hand holds 22+: +0.44 ± 0.22 IMPs a board (1,500 boards,
  `bench/bridge-dd-eval.ts --only=strong2c`, new). Tests:
  `tests/bridgeStrongTwoClubs.test.ts` (fixed hands; 3,000 dealt 2♣ auctions,
  each explained range and length held to the hand, none stopping below game
  but the 2NT stop).

## 3.3.0 — 2026-12-09

Pinochle, the twentieth game; three table looks that are three different
rooms (Ledger, Compass, Theatre), each with its own palette, type and
ornament, at every screen width; and the fixes tagged as v3.2.1 on the way
(that tag shipped with 3.2.0 still written in `package.json`, so the app has
not shown a 3.2.1).

### Before the 3.3.0 tag (2026-12-09)

Version 3.3.0 in both `package.json`s, the runbook, the protocol spec and the
tester kit; the roadmap's heading follows.

A last pass played every one of the twenty games to the end of a hand in each
of the four looks at a desktop, an iPhone and an iPad size (240 hands). What
it found:

- **Theatre on an iPad: a tap on Pass made no call.** Theatre sets type
  112.5 % larger and the auction picker's meaning column was 240 px whatever
  the type size, so a meaning wrapped to one line more than the picker
  reserves, the box grew and Pass moved 16 px out from under the finger. The
  column is sized in rem now (`AuctionBox.tsx`). `e2e/smoke.spec.ts` "Theatre
  on an iPad" fails without it.
- **The hand summary opens on the result.** The dialog's first button is at
  its foot, and focusing it scrolled the summary past its headline on a phone
  and an iPad; focus is now taken without scrolling (`useFocusTrap.ts`). On a
  phone "The whole hand" starts folded, so the result, the scores and "Next
  hand" are one screen; names in the score table's heading are cut with an
  ellipsis where they ran into each other. `tests/ui/dialogs.test.tsx`,
  `tests/ui/handRecap.test.tsx`.
- **The coverage job has a time limit it can meet.** It was cancelled at 15
  minutes on the last two pushes to main with every finished test green; the
  limit is 30 (`ci.yml`), and `CLAUDE.md` gives the real duration.

### The Network tab loads on its own (2026-12-09)

The staging deploy of the Pinochle merge failed its bundle check: the Settings
modal chunk came to 6.00 KB gzipped against a 6 KB budget in the deploy build
(which carries the lobby address; CI's build does not, so the pull request was
green). Settings → Network, the largest tab and the last one opened, is now a
lazy chunk of its own (2.4 KB); the modal is 4.7 KB. Covered by
`tests/ui/networkTab.test.tsx`, the mobile e2e that opens every Settings tab,
and `npm run bundle:check` on a build with `VITE_LOBBY_URL` set.

### Pinochle, the twentieth game (2026-12-09)

Jeff: "what would it take to implement pinochle", then "keep it, and make it
great". The four-player, single-deck partnership game as pagat.com gives it,
with the partner's pass in the default.

- **The game** (`games/pinochle.ts`, `modules/pinochle.ts`). 48 cards (two
  each of A 10 K Q J 9, the ten next below the ace; of two identical cards the
  first played wins), twelve each. Bids are points, from 250 in tens; a pass is
  final and the dealer is stuck at 250. The bidder names trumps, their partner
  passes four cards across and the bidder passes any four back; then all four
  hands show their meld (run 150, royal marriage 40, marriage 20, nine of
  trumps 10, pinochle 40, the arounds 100 / 80 / 60 / 40, and the doubles).
  Play is strict: follow suit, head the trick when you can, trump when you
  cannot follow. Aces, tens and kings count ten, the last trick ten: 250 a
  hand. The bidders score meld plus tricks if that reaches the bid and lose
  the bid if not; the defenders keep their meld only if they take a point
  (their nines of trumps always score); a bid out of reach of the meld and
  all 250 is scored unplayed ("not on the board"). To 1500, and the bidders go
  out first when both sides get there. House rules: no passing; only trumps
  must be beaten; the 11-10-4-3-2 count.
- **Engine seams**, none of which names the game: a bid's `Level` is any whole
  number; `PassingProtocol.again` (a pass in turns: the engine asks after each
  swap whether another is owed, and keeps every turn in `passLog`); a passing
  phase after the declarer's naming step; `GameDef.meld` and `HandState.melds`
  (stamped when play starts, public); `GameDef.settledBeforePlay` (a hand
  scored without a card played); `mustFollowTrumpAndHead` in
  `modules/legalMoves.ts`; `AuctionProtocol.handNote` (a line about the
  caller's own cards for the bid picker); `determinize` keeps cards shown in
  meld in the hands that showed them.
- **Wire v13**: the `pinochle` game id, bid levels to 1000, `melds` on both
  hand views, and `passesToMe` on a seated view while an answering pass is
  owed. A pass between two seats is never told to a third or to a spectator.
- **Bots** (`bots/pinochleBot.ts`, a lazy kit). The bid comes from a linear
  model of the hand (meld in the best suit plus trick points with the
  exchange, fitted by `bench/pinochle-calibrate.ts` to 8,000 played hands);
  the partner passes trumps and aces, the bidder returns four that cost no
  meld. Arena: Tactician over Random +0.168 ± 0.108; Forecaster over Tactician
  +0.015 ± 0.014 (about 45 points a deal, 225 deals × 2 seatings), so the
  Forecaster is recommended. Lab (`lab/baselines/pinochle.json`): Random pair
  wins 13.8 % ± 4.4 of hands against Tacticians, 6.4 hands a match, the same
  side wins 92.5 % of replays of a deal (the meld is half the score, so the
  deal matters more than in the plain trick games), 28 % of matches are
  comebacks. Two rows in the weekly gate.
- **The table.** The bid picker shows the five lowest bids still open with
  steps up the ladder (not 76 buttons) and prices your own hand's meld in
  each suit; the trump picker shows the same line. The hand sorts the ten
  beside the ace. At the showing every seat's meld lies face up by its plate
  until the first trick is in; a score-column panel (`PinochleBoard`, lazy)
  keeps the bid, each side's meld, trick points and sum, and what each seat
  showed, for the rest of the hand. The goal bar says what the bidders still
  need from the tricks and calls "Made it" or "Set" the moment it is settled.
  The pass picker tells the bidder what their partner sent. The hand summary
  has a meld / tricks / scores table with the reason beside it. Dimmed cards
  now say why when a rule of heading or trumping holds them ("Must follow ♥
  and beat the trick", "No ♥: you must trump"), for every game with such a
  rule. The text seat (`npm run play -- new pinochle`) shows the meld and the
  first eight bids.
- **Budgets.** The observation panel, the bots' reasoning peek and the
  contract panel became lazy chunks, which keeps the main chunk at 65.9 of
  66 KB. The bot worker (32 → 36 KB) and the reference worker (40 → 43) grow
  with the largest rules module yet, and the sources panel 10 → 12.
- Tests: `tests/pinochle.test.ts` (the pack, the auction, the exchange, the
  meld table, the rule of play and its house rule, the count, every scoring
  case, the match rule, the bots, the wire and determinization) and
  `tests/ui/pinochle.test.tsx` (the picker's ladder and meld note, the sort,
  the goal bar, the panel, the pass picker, the summary, the hints). The
  schema test that refused a bid of 11 now checks that Five Hundred's own
  auction refuses it; the text-seat leak check allows for a doubled pack.

### The three table looks are three different rooms (2026-12-09)

Playtest verdict on Ledger, Compass and Theatre: "just slightly tweaked
layouts", too little colour and decoration, and Ledger not Tuftean. Each look
now owns a palette, a typeface and its ornament (`src/ui/styles/looks.css`,
still a lazy chunk; `docs/DESIGN_ETHOS.md` describes them):

- **Ledger** is a page: paper, ink and one red, a serif, no felt, frames or
  pills; the turn and trump are words, bids are figures, the hand a sparkline.
- **Compass** is Bauhaus: cream, black blocks, red, yellow and blue; a red disc
  for the table, a primary per seat, capitals, square corners.
- **Theatre** is the parlor: oxblood walls, baize in a brass rail with the post
  horn in the cloth, a marquee goal bar, brass seat plaques.

A look resets the theme tokens on `<html data-look>`, so dialogs, the home
screen and phones follow without further rules; Night and Light apply to
Parlor only. The over-bid badge reads `--t-red` so a look can recolour it. The
looks load EB Garamond and Jost from Google Fonts with the chunk. Covered by
the existing look tests in `e2e/smoke.spec.ts` and `tests/ui/look.test.ts`.

### The Worker's DDS loader has a test (2026-12-09)

The `coverage` job on `main` has failed since the Worker began seating the
Strategist at Bridge: `worker/src/ddsWasm.ts` ran only under workerd, so its
17 lines took `worker/src` to 92.6 % against a 93 % floor (the job runs on
`main` only, so no pull request showed it). `tests/worker/ddsWasm.test.ts` now
runs the loader in Node, with the `.wasm` import mocked by the extracted file
and the two globals workerd has stubbed: the solver it builds solves a board,
and `process.type` and `location` are put back, also when the load fails.
`worker/src` is at 95.0 % of lines; the floor is unchanged.

That test then failed the same job on a clean checkout: the runner reads the
loader's `.wasm` import when it loads the module, and the gitignored file was
there only if `tests/ddsWasmExtract.test.ts` had run first. `tests/globalSetup.ts`
now writes it before any test file loads.

### Table looks show at every width (2026-12-09)

Jeff, on desktop: "the different skin options don't seem to work". Every rule
of a look sat behind the wide-screen media query (≥ 1024 px), so in a narrower
desktop window, on an upright tablet or on a phone, choosing Ledger, Compass or
Theatre changed nothing; and at any width nothing changed while the Settings
dialog was open, because the dialog covers the table. `looks.css` is now in two
parts: a look's style (frames, type, the sparkline, Compass's round table)
applies at every width and to every dialog, so the Settings dialog itself
changes as a look is picked; its layout (the full-width hand, Theatre's drawer
and larger type) stays on wide screens. Test: `e2e/smoke.spec.ts` (a look shows
in a 900 px window, and on the Settings dialog).

## 3.2.0 — 2026-12-09

Bridge bots that play their cards far better, at a table with friends as well
as alone; a wide table that fits one screen, in four looks; and the phone
problems the 3.1.0 smoke test left open.

### Before the 3.2.0 tag: the phone's take-back and auction, and loose ends (2026-12-09)

The items the 3.1.0 smoke test recorded as open, and what the two entries
below left undone.

- **One take-back slip, in one place.** There were two buttons: a gold pill
  fixed to the top of the window for the second and a half after a move, and
  an outlined button in the page above the hand on a solo player's turn. On a
  phone the pill covered the goal bar (and the trick, with the phone on its
  side), and the second button took a row of its own above the hand every turn. Both
  are now one slip that hangs on the top edge of the dock, over the corner of
  the felt nearest the hand (`TakeBackButton`, `ActionDock`'s `slip`): it
  takes no room, so nothing moves as it comes and goes. A table with friends
  uses the same slip (`RemoteTakeBack`).
- **The auction picker leaves the table in view on a phone** (Bridge, Five
  Hundred, Bid Whist). Below 1024 px it shows the three lowest rows that still
  hold a legal bid; "Higher" brings the rest. Rows with nothing left to bid
  are not drawn there, and a touch screen no longer keeps four empty lines
  for a meaning that only a pointer can ask for. At Bridge the picker took
  nearly the whole of an iPhone's screen above the hand; it now takes under
  half, and the seats and their bid cards show above it. A wide screen shows every row, as before.
- **A hand of seventeen in one row** (Black Maria) on a desktop: the hand and
  the pass picker size their cards by how many there are (`--t-fan-n`), and
  the pass picker draws its cards at the hand's size rather than a fixed
  60 px, so a phone passes from cards the size of the ones it plays.
  An iPad on its side still takes two rows at the 46 px floor (ROADMAP).
- **Bots at a table with friends have names.** The wire names no bot, so the
  table read "Seat 2" and "Seat 3"; a bot's seat now takes one of the house
  names, drawn from the room's address so every screen at the table reads the
  same one (`botNamesFor`, `remoteSeatNames`).
- **"Bridge (Teams)" is now "Duplicate Bridge (IMPs)"** in the game list and
  everywhere a player reads it (Jeff, 2026-12-09); the game's id, `bridgeImps`,
  and saved matches are unchanged.
- **Small things:** the feedback page says "1 vote"; a second post of the
  same day to a friends board is answered 204, not 409 (the first result
  still stands; the 409 printed an error in the player's console on every
  revisit; the page still accepts a 409 from an older Worker).
- Version 3.2.0 in both `package.json`s, the runbook and the tester kit.
- Tests: `e2e/mobile.spec.ts` (the slip clears the goal bar and the trick and
  is out of the flow; the Bridge picker is under half the screen with the
  north seat above it, and 7NT is one tap away), `tests/ui/bidWhist.test.tsx`
  (which rows a small screen shows), `tests/ui/remoteView.test.ts` (a bot's
  name is the same from every seat), `tests/worker/dailyLeague.test.ts` (the
  repeat post).

### The wide table fits one screen, in four looks (2026-12-09)

Asked: a desktop or an iPad on its side wasted its width, a Bridge auction
did not fit one screen at 100 %, and the dead space made the type small.

- **One screen.** At 1024 px and wider the page is the height of the window:
  the felt takes what the header, the goal bar and the hand leave, and only
  the log column scrolls. Seats are compact pods beside the trick (a count
  replaces the face-down stack), the trick's cards grow with the felt, and a
  decision takes the felt with the three seats in a row above it; the auction
  box lies on its side.
- **`docs/DESIGN_ETHOS.md`:** what the table must say and ten rules for laying
  it out (Tufte, Bauhaus, Pynchon).
- **Table looks** (Settings → Visual → Table look, saved as `settings.look`):
  Parlor (the standing table), Ledger (frameless, with a sparkline of the
  score), Compass (flat, a round table, the hand full width) and Theatre (no
  log column, larger type, the log in a drawer). `looks.css` loads the first
  time a look other than Parlor is chosen. The looks restyle the wide table
  only; modals, the home screen and phones are in the ROADMAP.
- Tests: `e2e/bridge.spec.ts` (the auction fits one screen),
  `e2e/smoke.spec.ts` (choosing a look), `tests/ui/look.test.ts`.

### Bridge card play: an audit, more layouts, a trick in hand (2026-12-08)

Asked: are the Bridge bots playing to the best of their ability? They were
seen losing tricks that a higher card would have taken.

- **A card-by-card audit** (`bench/bridge-play-audit.ts`). It plays whole
  deals and grades each card against the double-dummy value of the real
  layout (`ddsMoveValues` in `modules/ddsSolver.ts`: every card's own value in
  one solve), by role and by seat of the trick, and counts the case a player
  sees at once: a seat that could beat the cards on the table played under
  them and it cost a trick. Tricks given away a board, all four seats:
  the Strategist (alone and on the daily board) 1.19 ± 0.16 over 360 boards;
  the Forecaster 3.7 ± 0.9 (60 boards); the Tactician, which is what a remote
  table seats, 6.4 ± 0.6 (200 boards). A double-dummy loss is not always a
  mistake (a finesse right on the odds loses to an offside king), so these
  are ceilings on error, comparable with each other.
- **Sixty layouts a decision, not twenty** (`DEFAULT_PIMC_CONFIG.maxWorlds`),
  inside the same half-second budget: 0.17 ± 0.12 fewer tricks given away a
  board (paired on the same 360 boards). In the production bundle in Chromium
  a card takes a median 58 ms and averages 57 layouts. Tables that run without
  a clock (`BotContext.deterministic`: the daily field, the Teams other table,
  the bench gate) stay at twenty (`DETERMINISTIC_PIMC_WORLDS`), so the field
  takes no longer and is still the same on every device.
- **A trick in hand** (`PimcConfig.sureTrickSlack`, 0.3). Following to a trick
  the other side holds, a card that takes it for certain (no layout drawn
  gives a later opponent a card to beat it) is preferred to a card that was
  optimal in up to 30 % more layouts. Double dummy sees no hurry to take a
  trick it can take later; at the table the trick ducked is often the trick
  lost (North, last to play with A K 5 2 of trumps over dummy's jack, played
  the five). Costly ducks 6 → 2 in 180 boards; tricks given away −0.06 ± 0.13,
  no detectable difference by itself. Partner's trick is never overtaken.
- **Both together**, the shipped settings: 1.04 ± 0.13 tricks a board against
  1.19 ± 0.16, paired difference −0.14 ± 0.13 (360 boards); costly ducks 10 → 6.
  What is left is mostly judgement that double dummy rates equal or better in
  the layouts drawn: second hand low holding the ace, a finesse declined.
- **Which engine played is no longer invisible.** If the DDS chunk fails to
  load, the Strategist plays the rules until seven cards are left and gives
  away 3.5 ± 0.6 tricks a board (60 boards, `--no-dds`), and nothing said so.
  Its reasoning now carries `engine` (`dds`, `in-house`, `rules`) and the
  layouts solved, and "copy diagnostics" has a line for the table:
  `bridge play: dds 41 (avg 57 layouts), rules 2`.
- Tried and not kept: choosing the card with the most tricks on average over
  the layouts instead of the card most often optimal (−0.03 ± 0.11 tricks a
  board at three times the time). Not a cause: the bots reading a person's
  off-book bids as book bids (+0.06 ± 0.20).
- **A remote Bridge table gets the same bots.** The Worker seated the
  Tactician at every game; at Bridge it now seats the Strategist
  (`src/server/serverBots.ts`, chosen by `botHints.useDoubleDummy`, never by
  game id), as bot fill and as an absent player's stand-in. It decides without
  a clock (20 layouts a card): a Worker's clock does not advance while it
  computes, so a time budget there would never end the search. DDS could not
  load in a Worker as published (`bridge-dds` compiles its WebAssembly from
  bytes, which Workers refuse), so `bin/extract-dds-wasm.mjs` writes the
  binary to `worker/src/dds.wasm` before every `wrangler dev` / `deploy`
  (`[build]` in `wrangler.toml`) and `worker/src/ddsWasm.ts` hands the
  package's own glue an instance of the imported module
  (`modules/ddsSolver.ts` `setDdsFactory`). The Worker bundle goes from
  133 KiB gzipped to 444. Checked against `wrangler dev`: a probe seat
  at a `bots=3` Bridge room saw the room log `bot-engine … "engine":"dds"`
  and a bot card arrive 656 ms (median) after the last, 650 of it the pacing
  delay. **CPU:** a bot card costs 20–250 ms, more than a Workers Free
  invocation is allowed; `BOT_SEARCH=0` seats the Tactician again
  (docs/RUNBOOK.md "Bridge bots and CPU"). Other games' remote bots are
  still the Tactician where the game alone recommends the Forecaster
  (ROADMAP).
- Tests: `tests/ddsSolver.test.ts` (each card's value agrees with the
  in-house solver; last to play takes a trick the other side holds; the
  Strategist reports its engine and layout count),
  `tests/doubleDummyTable.test.ts` (the fallback card reports `rules`),
  `tests/server/serverBots.test.ts` (which bot a server seats; four server
  Strategists bid and play three tricks through the wire over DDS with the
  fixed layout count) and `tests/ddsWasmExtract.test.ts` (the extracted file
  is the solver's WebAssembly).

## 3.1.0 — 2026-12-08

The first public release. Since 3.0.0 the cardroom grew from ten games to
nineteen, the table was redesigned, and Bridge became a game worth coming back
to every day.

- **Nine new games:** Knockout Whist, Ninety-Nine and Black Maria (three
  players), Five Hundred, Romanian Whist, Contract Whist, Pitch, Bid Whist, and
  classic partnership Whist (the old four-handed game stays as Cutthroat
  Whist). Every game's default now follows its published rules, with the
  popular variants as house rules and its history and sources on the Rules tab.
- **A redesigned table** (called "4.0" while it was being built, which is the
  name the entries below use): readable type, a goal bar that says what you are
  trying to do, decisions on the felt, a phone-first layout, Learn / Play /
  Expert help levels, seat cards, take-backs, rivals who remember you, and a
  one-line story of each hand.
- **Bridge:** Teams scoring against a field of nine bot tables, a WebAssembly
  double-dummy solver, bidding that reaches its games and slams, explanations
  and a bid card for every seat, the Forcing 1♣ as a second system, card play
  that reads the auction, and a daily board with a streak and friends boards.
- **Play with friends** from the first screen, with a waiting room and one
  invite link; a thumbs up or down after each hand for playtest feedback.
- **Tools for designing games:** the Playtest Lab (`npm run lab`), the Bot
  Arena (`npm run arena`) and the text seat (`npm run play`).

### Smoke-test fixes before the 3.1.0 tag (2026-12-08)

One hand of each of the 19 games at six screen sizes, remote play, the daily
board with a friends board, feedback and the rules tabs, on the 3.1.0 build
against a local Worker. What it turned up:

- **A tapped bid could miss (phones, upright tablets).** A bid's meaning grew
  the call picker by a line as it appeared; the dock grows upward, so the
  buttons moved under the finger and the tap landed between two of them, or
  on the bid above. The meaning's height is now reserved (`AuctionBox`):
  three lines, four where a game words its own bids (Pitch, Bid Whist).
- **The daily field was not the same for everyone.** The field's Strategists
  searched under the interactive 500 ms budget, so a slower or busier device
  sampled fewer layouts and played different cards: two friends with the
  identical result were scored against different fields (−9 and −7.3 IMPs).
  `BotContext.deterministic` drops every wall-clock budget, and
  `otherTableResult` sets it for each table (about 15 to 25 s for nine tables
  on a laptop, in the worker, while the player plays).
- **"Full rules" on a game's intro** opened Settings on the Game tab of the
  game at the table. It opens the Rules tab for the game picked, and closing
  it returns to that game's intro.
- **Bridge's dummy at a side seat** overran the felt's fixed middle row: the
  clubs were clipped and the cards sat on the seat's trick count. That row now
  grows to hold it (`.t-felt-side-dummy`).
- **The trick result was under the north card.** "{name} takes the trick ·
  TRUMP" ran across the top of the felt, where the north card covered its
  middle in every four-player game. It is now the winning card's label ("Wins
  · trump", "Wins · high card"); the goal bar's turn pill names the winner as
  the next to lead. "{name} is playing…" steps aside from the tablet layout up
  once your own card, which covered it, is down.
- **Laptop-height screens** (the 236 px felt row): two 100 px cards and their
  labels did not stack, so the north card's label ran under the south card.
  Cards in play are a size down there (58 × 80).
- A remote table of any game showed a "Vulnerable: None" box (the wire always
  carries the field); only a game with vulnerability shows it. A friends-board
  invite read "where Jeff play".
- **`npm run dev` in `worker/`** failed to start on current workerd, which
  reads every named export of the entry module as a handler ("Incorrect type
  for map entry 'CREATE_MATCH_LIMIT'"). The Worker's code moved to
  `worker/src/app.ts`; `index.ts` exports only the handler and the Durable
  Object classes. Deploys were not affected.

Tests: `e2e/mobile.spec.ts` (the call buttons hold still while a meaning
shows, and a tapped bid is made), `e2e/bridge.spec.ts` (a side-seat dummy fits
its panel), `e2e/games.spec.ts` (full rules shows the game picked and returns
to its intro), `tests/bridgeField.test.ts` (the field asks every bot for a
deterministic decision; a deterministic Strategist never reads the clock),
`tests/ui/tableShell.test.tsx` (the result label, no vulnerability box
outside Bridge), `tests/ui/friendsBoard.test.tsx`.

### Clarity pass: larger type, trump on the goal bar, the hand in one row (2026-12-08)

Jeff's playtest note: the fonts are too small and the important things are
hard to pick out; it has to be right on a desktop and easy on an iPhone and an
iPad.

- **Type scale one step up.** `text-xs` is 14 px (was 13), `text-sm` 16,
  `text-base` 18, and the headings follow (`theme.css` `@theme`); the stray
  `text-[13px]` / `0.8rem` sizes join the scale.
- **What matters is biggest.** The goal bar's title and turn pill are larger,
  and trump leaves the facts line for a badge of its own with a coloured suit:
  a phone hides the facts line, and used to hide trump with it. Seat names and
  each seat's one number are larger; "Your turn" on the felt and the "Must
  follow ♥" reason over the hand are large and gold; bid buttons carry an
  18 px number; Begin is the one filled button on the intro.
- **The hand.** From 768 px up the cards size themselves so thirteen sit in
  one row (no orphan card on a second line) and grow with the window up to
  92 px. The hand docks to the bottom edge at every size, not only on phones,
  and a short, wide screen (an iPad on its side) trims the felt to fit above it.
- **Less to decode.** The tricks board is a small table with Tricks and Score
  headings instead of "0 tricks 0"; the sandbag line reads "10 bags cost 100
  points"; the match line is sentence case. The page is capped at 1500 px and
  West's and East's trick cards sit near the centre, so a wide monitor shows
  one trick, not cards at opposite walls. The "New to this game?" banner is
  one line on a phone.
- The stylesheet budget goes from 8 to 9 KB gz (8.2 measured).

Tests: `e2e/mobile.spec.ts` gains the iPad-on-its-side case (one row, in view,
trick above the hand, trump on the goal bar); `tests/ui/components.test.tsx`
and `tableShell.test.tsx` follow the sandbag wording.

### Housekeeping for the public release (2026-12-08)

A review of the whole tree before the repository opens. No rule, bot or wire
change; `WIRE_VERSION` stays 12.

- **Removed, code:** the wire migrations stub (`src/wire/migrations/`, never
  called in eleven version bumps, every one of which reloads the page); the
  adoption of a pre-3.0 `sessionStorage` player id (no such tab can still be
  open); five exports nothing used (`loadAllBotKits`, `isBigJoker`,
  `nameableSuits`, `turnedCard`, `PynchonName`); and the `--t-text-dim` /
  `-fade` / `-fader` colour tokens, which had all become aliases of
  `--t-text-muted` (127 uses renamed, no visual change).
- **Names that collided with the release number.** Comments said "v3.0" for
  the single-file prototype and "4.0" for the table redesign, next to a package
  at 3.1.0. They now say "the Stage 1 artifact" and "the 3.1 redesign".
- **Documents.** README rewritten for a first-time reader (what it is, the
  games, how to play, then the architecture). `ROADMAP.md` is now the short
  list of what is open; the plan it replaced is
  [`docs/history/ROADMAP-3.0.md`](./docs/history/ROADMAP-3.0.md), and "ROADMAP
  5 / 6 / 7" in code comments name its items. The 3.0.0 changelog moved to
  `docs/history/`. `STAGE3_PROTOCOL.md` said `WIRE_VERSION = 8`; it is 12.
  The runbook and tester kit name the current release. `CONTRIBUTING.md` is
  new. `artifact/build.js` had another machine's absolute paths and now builds
  in place.
- **Dependencies** refreshed within their ranges (typescript-eslint, wrangler,
  workers-types). `typescript` 6 stays beside TypeScript 7 because
  typescript-eslint 8.75 still requires `<6.1`.

Covered by the existing suite: `tests/barrel.test.ts` pins the public
exports, `tests/ui/identity.test.ts` the per-room player id, and the axe e2e
pass the text contrast.

### Third-party notices (2026-12-08)

`THIRD_PARTY_NOTICES.md` credits what is not ours ahead of the repository going
public: the Apache-2.0 DDS solver the Bridge chunk ships, the runtime
libraries, the fonts, and the designers and sources of the games (Wizard's
trademark, Parlett's Ninety-Nine, Peter Schell's Sloppy Seconds). README's
License section links it. Docs only; no test.

### Bid Whist: uptown, downtown, no trump (2026-12-07)

A new game, the nineteenth: partnership whist with an auction, two jokers and
a kitty, by the rules pagat.com sets out. Four players, 54 cards, twelve each
and six face down. One round of bidding from the dealer's left: 3 to 7 books
over six, played uptown (high cards win), downtown (low cards win, the ace
still on top) or at no trump. A higher number wins, no trump beats a trump
bid of the same number, uptown and downtown are equal; the dealer must bid
when the other three pass. The high bidder names the trump suit (after a
no-trump bid: the direction), takes the kitty and discards six, which count
as its side's first book, and leads. With a trump suit the big and little
joker are the two top trumps; at no trump they are dead cards that never win,
go only when their holder cannot follow, and when led leave the next card to
set the suit. The bidders score their books over six, or lose the bid;
no trump counts double; the other side scores nothing. First to 7 wins (11
and 21 offered) and a side at −7 loses.

- **House rules** (Settings → Game, local play): no bids of three, downtown
  outranks uptown at the same number, and the defenders score their books
  over six.
- **Engine seams**, none of which changes another game:
  - A bid may carry a `direction` (`up` / `down`), and
    `AuctionProtocol.declarerNames` has the engine ask the auction's winner
    for what the bid left open, in the `trumpSelection` phase: a suit (the
    Knockout Whist `namer`), or a new `direction` trump call after a
    no-trump bid (`names: 'direction'`). The kitty exchange follows
    (`kittyNext`). `Contract.direction` and `Contract.trumpToName` record it.
  - `GameDef.rankingFor(hand)`: a ranking chosen by the hand, read through
    `rankingOf(def, hand)` at every site that used `def.ranking` (engine,
    table memory, determinizer, the Tactician, the UI's play hints and seat
    cards, the text seat).
  - `CardRanking.nullSuit`: a suit of dead cards. `effectiveLeadSuit`,
    `nextLeadSuit` and `mustFollowLeadWith` leave the lead open after one is
    led, and the table memory reads no void from it.
  - Two specials of one suit get distinct ids (`joker-1`, `joker-2`); Five
    Hundred's single joker keeps its id.
  - Shared with Pitch, same code: `isLegalCall` is handed the
    hand's house rules, `AuctionProtocol.bidLabel` prints a game's own bids,
    a pass may be illegal (the fallbacks then make the first legal call),
    `HandState.standing` is projected on the wire beside the house rules
    Black Maria put there. New here: `contractLabel` ("4♥ downtown") and `declarerWord`
    ("bidder").
  - `botHints.randomBidsLow`: the Random bot passes or makes one of the
    lowest bids on offer. With uniform calls it bid 7 no trump most hands
    and lost every match on the first deal.
- **Bots.** The bidder (`bots/bidWhistBot.ts`, a lazy kit) values the hand
  for each trump suit and direction and for no trump with a linear model of
  books fitted to 12,000 played hands (`bench/bid-whist-calibrate.ts`), bids
  when it is within half a book of the bid, bids the least that wins the
  auction as dealer and up to what the hand carries before that. It names
  its best suit or direction and discards to keep trumps and top cards
  (the jokers go first at no trump). Card play is the shared trick
  maximizer through the hand's ranking. Novice = Random, normal = Tactician,
  expert = Forecaster (recommended).
- **Evidence** (lab/bot-experiments.md has the tuning runs):
  - Bench gate rows, 1,500 hands each: Tactician pair vs Random pair wins
    92.7 % of hands [91.3, 94.0]; Forecaster pair vs Tactician pair 59.1 %
    [56.6, 61.6].
  - Arena: Forecaster vs Tactician keep, +0.057 ± 0.052 (350 deals); with
    its tie band set for one-point books it beats a Tactician pair by 1.26 ±
    0.23 points a hand (1,600 hands).
  - Lab (60 matches, lab/baselines/bidWhist.json): Random 8.3 % / Tactician
    51.7 % / Forecaster 60.4 % hand-win share; biggest seat edge 1.5 %;
    same winner on every replay 54 %; 3.2 hands a match at 7, with 23 %
    comebacks. At 11 a match is about 6 hands, at 21 about 16 (300 matches
    each). Bids: 3 no trump 47 % of hands, 3 uptown 25 %, 3 downtown 19 %,
    fours 9 %; trump bids are made 70 to 77 % of the time, 3 no trump 50 %.
- **Table.** The bid picker has a row for each number (uptown, downtown,
  no trump); the trump picker asks the bidder for a suit or a direction and
  then for six discards; the goal bar, ledger and text seat print the
  contract as "4♥ downtown"; the jokers read BJ and LJ (the little one
  black); the summary shows the books each side took with the kitty counted,
  and MADE / SET / BOSTON. Rules tab, intro and History and sources entry.
- Wire **v12** (STAGE3_PROTOCOL.md).
- Tests: tests/bidWhist.test.ts (the pack, auction, naming and kitty,
  rankings, dead jokers, scoring, match rule, wire, bots) and
  tests/ui/bidWhist.test.tsx (picker rows, naming step, goal bar, joker
  labels, summary); Bid Whist joins the bot-kit, trajectory, push-size,
  e2e and bench lists.


### Pitch (Setback): High, Low, Jack and Game (2026-12-07)

A new game, the eighteenth: the American descendant of All Fours, in the
partnership form pagat.com sets out. Four players, six cards each from a full
pack. One round of bidding from the dealer's left: 2, 3, 4 or Smudge, each
higher than the last; the dealer speaks last, may steal the bid by matching
it, and must bid 2 when the other three pass. The high bidder leads, and the
suit of that first card (the pitch) is trump. Play is follow suit or trump: a
player holding the suit led may trump instead. Four points a hand: High (the
side dealt the top trump in play), Low (the side that wins the lowest trump
in a trick), Jack (the side that wins the jack of trumps, if it was dealt)
and Game (ace 4, king 3, queen 2, jack 1, ten 10; a tie goes to nobody). The
pitchers score what they won if it covers the bid, else they are set back by
the bid; the other side always scores its own. Smudge is all six tricks and
all four points, for 5. First to 21 (11 and 15 offered), and a side goes out
only on a hand where it made its own bid.

- **House rules** (Settings → Game, local play): Low goes to whoever was
  dealt it (the older rule), and the dealer cannot steal the bid.
- **Engine seams**, none of which changes another game:
  - `AuctionProtocol.isLegalCall` is handed the hand's house rules, and
    `bidLabel` lets a game print bids that name no suit ("3", "Smudge").
  - A pass need not be legal (the stuck dealer): `fallbackMove` and the bot
    kits' fallback then make the lowest legal call.
  - `FinalizeMatchResult.winners` may be `null`: "not over, whatever the
    scores say". A side at 21 on the other side's pitch plays on.
  - `followLeadOrTrump` (modules/legalMoves.ts), and
    `CardRanking.mayTrumpInstead`, so the table memory does not read a trump
    on a side-suit lead as a void (the bots' sampled deals depend on it).
  - A def may put the match scores on the hand (`HandState.standing`, public
    and projected on both views), beside the house rules Black Maria put
    there. Wire v11.
- **Bots.** A lazy kit (`bots/pitchBot.ts`): the bid from an estimate of the
  four points in the hand's best suit, with thresholds read off 12,000 played
  hands (`bench/pitch-calibrate.ts`) and checked by duplicate self-play
  (`bench/pitch-tune.ts`); the card play brings the jack and the tens home,
  draws trumps with the boss, feeds a trick partner has safely won, and gives
  a losing trick as little as it can. The Forecaster (recommended) also
  chooses its bid by playing the hand out on sampled deals
  (`botHints.searchCalls`), compares cards on a band that fits a four-point
  game (`botHints.rewardTieBand`; the default half-point band was wider than
  most decisions here), and counts going out in its reward.
  Arena, reward units a hand: Tactician over Random +0.32 ± 0.12 (50 deals);
  Forecaster over Tactician +0.026 ± 0.024 (375 deals; about 0.8 of a point
  a hand), where a Forecaster with the shared heuristic bid and the wide band
  measured +0.00 ± 0.02. Playing to the score: the Forecaster wins 56.8 % ±
  4.9 of 400 matches (independent deals, both seatings) against itself with
  the match scores hidden. The same
  idea in the heuristic bidder (stretching for a bid that goes out) made no
  difference over 800 matches and was left out.
- **Table.** The bid picker shows suitless bids in one row; the goal bar says
  who bid what, what your side must do, trump, the running Game count and who
  holds the jack; the summary lists the four points, the cards behind High
  and Low, and who won each, under a MADE / SET BACK badge; near the end the
  race line says which side can go out on a made bid. Games that explain
  their own bids no longer show Bridge's convention-card chips on the seats.

Tests: `tests/pitch.test.ts` (new: the auction with the steal, the stuck
dealer and the house rule; the pitch naming trump; follow suit or trump; the
void inference; each point and both house rules; made, set back and Smudge;
going out only on a made bid; the bidder; bot matches at every level),
`tests/ui/pitch.test.tsx` (new: the picker, goal bar, summary and story), new
rows in `tests/botTrajectory.test.ts` (every existing row unchanged),
`tests/wire/pushSize.test.ts` and `tests/botKits.test.ts`, the e2e games
spec, two bench gate rows and `lab/baselines/pitch.json`.


### Romanian Whist and Contract Whist: two new games (2026-12-07)

Two exact-bidding games that reuse what Oh Hell's series brought (a match
counted in hands, the hook, a turned trump). Sixteen games in all.

- **Romanian Whist** (`src/games/romanianWhist.ts`), as pagat.com gives it
  for four: 32 cards (ace to seven); 24 hands, four of one card each, then
  two to seven, four of eight, and back down; a turned trump, and none on
  the eight-card hands, which deal the pack out; the hook; a player who
  cannot follow suit must trump (`mustFollowLeadOrTrump`); an exact bid
  scores 5 plus the bid, a miss loses a point a trick over or under. Match
  lengths: 24 hands, or 15 (one hand of each size). House rule, off: "Eights
  first", the 8-1-8 order pagat lists as reducing luck.
- **Contract Whist** (`src/games/contractWhist.ts`), the British game after
  Arnold's Chambers Card Games: 13 hands, seven cards down to one and back,
  a turned trump, the hook, a point a trick plus 10 for the exact bid. By
  the book that is Oh Hell's seven-card series under its British name, so
  the two things British tables do differently are house rules, both off:
  "Trumps in rotation" (hearts, clubs, diamonds, spades, no card turned) and
  "Only exact bids score" (10 + the bid or nothing). Match lengths: 13 hands
  or 7 (down only).
- Seams: `BiddingProtocol.payoff` takes the hand's house rules, so the
  Forecaster's bid chooser prices a bid under the scoring actually in force;
  `CardRanking.mustTrumpWhenVoid` lets card memory (and so every
  determinizing bot) read a plain discard as "no trumps either"; the match
  runner's `MatchOptions.houseRules`. `Table` asks the def whether a game
  has bids instead of listing game ids.
- Measured (Lab, 60 matches, four Tacticians, 95% intervals; baselines
  recorded). Romanian Whist: Random 14.4% ± 3.9%, Tactician 24.8% ± 4.7%,
  Forecaster 32.4% ± 5.2% of hands; 4.3 ± 0.8 lead changes a match; the
  dealer wins 21.3% of hands against 27.6% for the best seat (the hook),
  evened out by 24 rotating deals. The Lab samples a match's opening hands,
  which here are one card each, so its skill spread (18%) and replay luck
  (100%) describe those hands only: with "Eights first" the same measures
  read 31.7% and 17.5%. Contract Whist: Random 13.3% ± 3.7%, Tactician 28.1%
  ± 4.9%, Forecaster 42.0% ± 5.4%; seat edge 0.6%; 2.7 ± 0.5 lead changes.
  Bots hit their bid on 54% (Tactician) and 65% (Forecaster) of Romanian
  Whist hands, 51% and 61% in Contract Whist (40 to 200 matches). The
  Forecaster is the recommended opponent in Romanian Whist. The Tactician's
  dedicated exact-bid style was tried for Romanian Whist and not kept (hit
  rate 53.0% vs 54.1%, 200 matches).
- Bench gate: four new rows (Romanian and Contract, Tactician vs Random and
  Forecaster vs Tactician), 33 in all; the CI matrix runs them. The Spades,
  Knockout, Five Hundred and Sloppy Seconds rows were re-run after this
  review's rule changes and all sit inside their recorded baselines.
- Bundle budgets: the reference-table worker 30 → 33 KB gz (31.4 now; it
  carries the engine and every game, and went over with Five Hundred's
  misère) and the Rules tab's sources chunk 8 → 10 (8.1 now). Both are lazy
  and off the first-paint path; the main chunk is unchanged at 93%.
- Tests: `tests/romanianContractWhist.test.ts` (20): both series and their
  short forms, the trump rules, the duty to trump, card memory, both
  scorings, both house rules, whole matches by every bot, the wire.

### Five Hundred: misère, open misère, and the joker's lead at no-trumps (2026-12-07)

Canonical-rules review, against pagat.com's Australian four-player rules.

- **Misère**: a bid to lose every trick at no-trumps, playing alone. Worth
  250; it outranks every bid of seven and is outranked by every eight, and
  may be bid only after someone has bid seven. **Open misère**: the same
  with the bidder's hand face up after the first trick; worth 500, ranked
  between 10♦ and 10♥, biddable at any time. Made by taking no tricks, lost
  by taking any; the defenders score nothing either way. Rank and value now
  differ, so the auction compares `callRank` and scores `callValue`.
- **The partner sits out.** `AuctionProtocol.sitsOut` names the seat; the
  engine sets its cards aside when the auction closes and marks it out of
  the hand (`seatsInPlay`), so the hand is played three-handed like a
  Knockout Whist hand with a seat gone. Scoring counts tricks from the
  tricks themselves (they are three cards each). `exposedAfterFirstTrick`
  turns an open misère face up (`exposedSeat`, as Ninety-Nine's reveal).
- **The joker at no-trumps.** Led, it names the suit the others must follow,
  one not led before (`GameDef.namedLead`; the play move takes `named`, and
  a move that names nothing gets the def's first choice, so rollouts and
  fallbacks never need to know). Once all four suits have been led it may
  be led only to the last trick. In a misère a player with none of the suit
  led must play it. The dock asks the leader which suit.
- **Bots.** They count a hand's dangerous cards (`misereDanger`: the i-th
  lowest card of a suit is safe at about 6 + 2i) and bid misère when the
  measured chance is 60% or better, open misère only on a hand with nothing
  to attack; they throw the joker and the worst cards into the kitty, play
  the contract to lose, and defend it as they defend a Spades nil.
  `bench/five-hundred-misere.ts` (3,000 forced misères, Tactician): made
  with 0 dangerous cards 13 of 13, 1: 78% ± 13%, 2: 73% ± 8%, 3: 53% ± 6%,
  6 or more: 21% ± 2%; the Forecaster's 500 agree. In 300 Tactician
  matches a misère was played on 6.6% of hands (172 of 2,596; 26 open) and
  made 71%. An earlier bar let the bots open an open misère on a fifth of
  all hands.
- Lab (60 matches): Five Hundred matches its baseline (6.8 ± 0.9 hands a
  match, skill spread 58.8%).
- Not done: the contractor naming the joker's suit before the first lead,
  and ending a beaten misère early; both are on the Rules tab.
- Wire v9: `misere` on a bid call, the standing bid and the contract,
  `named` on the play move.
- Tests: `tests/fiveHundredMisere.test.ts` (ranking and when each may be
  bid, the three-handed play, exposure, scoring, the joker rules, the bots,
  the schema).

### Spades: blind nil as a house rule, and bots that attack a nil (2026-12-07)

Canonical-rules review. pagat.com: "Some players allow a bid of Blind nil",
"usually ... only by a player whose side is losing by at least 100 points",
±200, the bidder and partner exchange two cards.

- **House rule "Blind nil"**, off by default (Settings → Game). When a side
  is at least 100 behind as the hand is dealt, each of its seats may bid nil
  before looking: `HandState.blind` marks who is offered it (`open`), who
  bid it (`declared`) and how far behind each side is. A seat still offered
  it is shown no cards (`projectHandFor` sends an empty hand; `HandFan`
  keeps them face down in local play) and answers with a bid move carrying
  `blind: 'declare'` or `'look'`; looking is a move, so a remote client
  cannot peek first, and keeps the seat on turn. A blind bid is recorded as
  the protocol's blind bid (`BiddingProtocol.blind`, 0 here).
- **The exchange** is a passing phase after the bidding that only the blind
  nil bidder and their partner take part in (`PassingProtocol.passers`;
  `direction` now sees the hand, and is `'none'` when nobody bid blind, so
  every other hand goes straight to play). Both choose their two cards at
  once: a simplification of "the bidder passes, partner answers", said so
  on the Rules tab.
- **Why it is off by default.** With the exchange, four Tacticians made a
  blind nil 75% of the time (399 of 534). Now that they attack a nil it is
  62% (425 of 682), still a strong catch-up rule rather than a long shot:
  a side bidding it whenever 100 behind beat a side that never does in 242
  of 300 matches (177 of 300 with neither bidding it). Bots bid it only
  when 200 or more behind (`botHints.blindBidWhenBehind`), where it is
  about neutral (194 of 300).
- **Bots attack an opponent's nil** (`trickMaximizeChoose`, through
  `PartnershipStatus.opponentNilAlive`): lead low in a suit the nil bidder
  holds, stay under a trick they are winning, go low when they are still to
  play. 400 matches against the old play, sides swapped: 57.0% ± 4.9%.
  Logged in `lab/bot-experiments.md`, with the low-trump lead that was
  tried and reverted.
- The driver answers a blind offer for every bot (`blindAnswer`), the
  fallback move looks, rollouts look, and a def may suggest a pass
  (`PassingProtocol.suggest`: the nil bidder sheds its top spades, the
  partner gives its lowest side cards). `DealContext` carries the match's
  scores and target. The bid move's schema takes `blind`; wire v9.
- Lab: Spades matches its baseline (the rule is off by default).
- Tests: `tests/spadesBlindNil.test.ts` (offer, hidden hand, bid, look,
  exchange, score, bots, schema).

### Knockout Whist and Sloppy Seconds follow their published rules (2026-12-07)

Canonical-rules review. Both keep the old rule as a house rule (Settings →
Game; local play only, as with every house rule).

- **Knockout Whist: one dog's life for the table.** The standard game
  (pagat.com) gives a dog's life only to the first player to take no tricks,
  or to each of them if several blank on that hand; after that a blank is
  out. Ours gave every player their own. `KnockoutAux.dogGiven` records that
  the table's has gone. House rule **"A dog's life for everyone"** is the
  old game. Lab, 60 matches each: 5.97 ± 0.25 hands a match (6.22 ± 0.21
  with the house rule), skill spread 11.6% (12.9%); nothing else moves
  outside its interval. The tie rule (trump turned, the tied player who won
  a trick last leads) stays: the standard cut for it handed one seat the
  last hand 85% of the time (balance pass, 2026-12-05).
- **Sloppy Seconds: every hand scores at least 5.** The published rule gives
  anyone under five points a score of five, a blank hand included; ours left
  a blank hand at 0. `minimumFloor(floor, rule)` takes the house rule that
  keeps a blank at 0 (**"A blank hand scores nothing"**), and the
  lookahead bot's potential reads the same rule. Lab, 60 matches: 8.07 ±
  0.34 hands a match (8.37 ± 0.16 before), skill spread 18.5% (24.4%
  before: the floor hands the weakest seat five points on its worst hands),
  comebacks 8.3% ± 7.1% (1.7% ± 1.7%).
- Tests: `tests/knockoutWhist.test.ts` (a later first blank is out; a shared
  first blank; the house rule), `tests/scoring.test.ts` (the floor with and
  without the rule).

### Hearts: the shooter's choice, and the jack of diamonds as an option (2026-12-07)

Canonical-rules review. The standard rule (pagat.com) lets a player who takes
all 26 either add 26 to each opponent or take 26 off their own score; ours
always added.

- **The choice is made for the shooter.** Adding is the better play every
  time but one: when it would end the match with the shooter not on the
  lowest score. Then 26 comes off the shooter instead and the match goes on
  (`heartsMoonChoice`, a `finalizeMatch` hook; the hand it happened in is on
  `match.aux.moonOffOwn`). No extra tap, and nobody loses a match by shooting
  the moon. The hand summary's ribbon and "hand" row say which happened.
- **House rule "Jack of diamonds −10"** (Omnibus Hearts, off by default):
  the J♦ takes 10 off whoever wins it; a moon is still the 13 hearts and
  the Q♠. Settings → Game.
- **A hand knows its house rules.** `HandState.houseRules` is stamped at the
  deal when any rule is on (absent otherwise, so nothing changes for a
  default match), which is how a scoring stage reads one. It is projected on
  the seat and spectator views and restored by reconstruction: **wire v9**
  (also the new `cutthroatWhist` game id).
- "No points on the first trick" stays the default: Pagat lists it as a
  variant, but it is what nearly every computer Hearts plays.
- Lab (60 matches): Hearts matches its baseline, since the choice only
  bites on a match's last hand.
- Tests: `tests/hearts.test.ts` (the three moon cases, the rule's scoring,
  the hand's rules on views and through reconstruction).

### Oh Hell and Wizard are series of hands of changing size (2026-12-07)

Canonical-rules review (Jeff: "make the full changing-hand-size series the
default, with a short game clearly offered up front, and keep the 7-card
game as a quick variant").

- **Oh Hell** plays the standard four-player series: ten cards each, down one
  a hand to a single card, and back up to ten (19 hands). Scoring is the most
  widespread one (pagat.com): a point a trick, made or not, plus 10 for
  taking exactly your bid (it was 10 × bid + 10, nothing for a miss). The
  hook stays; it is standard. The highest total after the last hand wins.
  Match lengths: 19, 13 (seven cards down to one and back) and 10 (ten down
  to one).
- **Wizard** plays the published game: fifteen rounds of 1 to 15 cards. A
  Wizard turned for trump now lets **the dealer choose the suit** (it was
  picked for them: their longest suit) in the engine's trump-selection phase
  with the dealer as namer, and the bidding follows; a Jester turned, or the
  last round's empty stock, means no trump. Match lengths: 15, and a short
  game of 8 (every other round: 1, 3, … 15 cards).
- **"Seven cards every hand"** is a house rule in both games (Settings →
  Game): the old deal, for however many hands the match length says.
- **The short game is offered up front.** A game that describes its lengths
  (`GameDef.describeMatchLength`) shows "How long? Short / Medium / Full
  game" on its intro, with a line saying what the choice deals; Settings →
  Game shows the same line under the length buttons.
- **Engine seams**, none of them keyed on a game id: `GameDef.handSize` takes
  the match's shape (`MatchShape`: its length and house rules), so a series
  can depend on the length chosen; a namer's trump call goes on to the
  bidding in a game that bids (`def.bidding`), and to play otherwise;
  `matchHands` keeps a points target left in a saved or remote match from
  before the change (100, 200) from becoming a hundred-hand match (it plays
  the default length). Both games now set `matchLength: 'hands'`.
- **"Board" is Bridge's word.** A match that counts hands reads "hand 3 of
  19" outside Bridge (`handNoun`): the badge, the goal bar's last-hands
  line, the Continue card and Settings.
- **The hand summary loads lazily** in local play: it was on the main chunk,
  which this work pushed 0.1 KB over its 66 KB budget; split out, the main
  chunk is 60 KB and the summary 6 KB (new budget line).
- **Lab** (60 matches, four Tacticians; ± is the 95 % interval). Oh Hell: a
  match is 19 hands and 100 tricks (was 8.8 hands of seven, 62 tricks), so
  it moves from "quick" to "medium"; Random beside three Tacticians wins
  14.3 % ± 4.0 % of hands (fair 25 %), the Forecaster 43.1 % ± 5.7 %; the
  same seat wins every replay of a deal 28.3 % ± 8.1 % of the time; seat
  edge 2.1 %; 4.4 ± 0.8 lead changes a match. Wizard: 15 rounds and 120
  tricks (was 16.9 hands of seven: the old race to 200 often ran to the hand
  cap, every seat driven negative by misses); Random 11.8 % ± 3.6 %, the
  Forecaster 43.4 % ± 5.7 %; seat edge 1.4 %; 4.7 ± 0.5 lead changes. Both
  baselines re-recorded on purpose.
- **Bench gate.** The six Oh Hell and Wizard rows now draw the hand number
  over the whole series (`handCycle`) and were re-recorded at the gate's own
  settings (500 hands × 3 seeds): Oh Hell Tactician vs Random 44.4 % (was
  25.3 on seven-card hands under the old scoring), Forecaster vs Tactician
  39.0 %, Strategist vs Tactician 36.9 %; Wizard 43.8 %, 47.1 %, 43.5 %.
- Tests: `tests/seriesGames.test.ts` (the series each length names, the
  seven-card rule, a match ending after its last hand, the scoring, Wizard's
  turned card and the dealer's choice through bots and the wire, the stale
  target guard), `tests/ui/introLength.test.tsx` (the chooser on the intro),
  and the Oh Hell cases in `tests/scoring.test.ts`, `tests/engine.test.ts`,
  `tests/botMove.test.ts`, `tests/engineHardening.test.ts`; the Oh Hell and
  Wizard rows of `tests/botTrajectory.test.ts` re-recorded.

### Whist is the classic partnership game; the old game stays as Cutthroat Whist (2026-12-07)

Canonical-rules review, first default change (Jeff: "make partnership Whist
the default and keep today's game as a renamed variant").

- **Whist** (`whist`) is now what the books call Whist: two fixed
  partnerships, the dealer's last card turned for trump, and the side with
  more than six tricks scoring a point for each trick over six
  (`whistOddTricks`). Game is 7, the American custom, with 5 (English short
  whist) and 10 (long whist) as presets. Honours are not scored. The search
  bots are paid their side's trick count (`whistSeatReward`), not the
  odd-trick score, which is 0 for anything up to six tricks; the Tactician
  already plays for a partner wherever `partnerships` is declared.
- **Cutthroat Whist** (`cutthroatWhist`, a new game id) is the game `whist`
  used to be, rule for rule: no partners, a point a trick, first to 30. Its
  bot trajectories match the old `whist` rows hash for hash, the four bench
  gate "Whist:" rows now measure it against their unchanged baselines, and
  engine tests that used Whist as "the plainest game" use it.
- **A saved or remote `whist` match made before this change** is a
  partnership match from its next hand on; a friend's room for `whist` plays
  the partnership game.
- **Lab** (60 matches, four Tacticians; ± is the 95 % interval). Whist to 7:
  5.6 ± 0.4 hands a match (was 8.1 to 30 tricks), so it moves to "quick" on
  the home filters; Random beside three Tacticians wins 28.7 % ± 5.7 % of
  hands against a fair 50 %, the Forecaster 50.0 % ± 6.3 % (no better than
  the Tactician's 52.5 % ± 6.3 %, so the Tactician stays the recommended
  bot); the dealer's side wins 60.6 % of hands (it holds the turned trump),
  which the rotating deal evens out over a match; 25 % ± 11 % of matches are
  won from behind at halfway. Baselines recorded for both games
  (`lab/baselines/whist.json` re-recorded on purpose, `cutthroatWhist.json`
  new).
- **UI.** The goal bar counts a side's tricks toward seven and says when it
  is scoring; the hand story names the card that took a side past six. New
  catalog and Rules-tab entries for both games; the "Where this table
  differs" list for Whist is down to honours and the rubber.
- Tests: `tests/whist.test.ts` (odd tricks, the match, the reward, Cutthroat
  Whist), the Whist cases in `tests/ui/moments.test.ts`, re-recorded rows in
  `tests/botTrajectory.test.ts`, `tests/wire/pushSize.test.ts`, and the e2e
  game list.
### Black Maria: the British Hearts for three (2026-12-07)

A new game. Three players, 51 cards (no 2♣), seventeen each; everyone passes
three cards to the right; the player on the dealer's left leads anything, and
hearts may be led at once. Each heart costs 1, the A♠ 7, the K♠ 10 and the Q♠
13 (43 a hand); when someone reaches 100 the lowest score wins. The rules are
Hubert Phillips's, as first printed in 1939; the Rules tab's history section
says where our table differs (a score target instead of an agreed number of
deals).

- **House rules** (Settings → Game, local play): only the queen counts (26 a
  hand, the American scoring), pass to the left, and shooting the moon (take
  every penalty card and the total comes off your score).
- **Engine.** It sits on Ninety-Nine's empty fourth chair (`seatCount: 3`).
  Three small seams, none of which changes another game: a `left` / `right`
  pass steps over a seat that holds no cards; a match's winners are picked
  among the seats that play (the empty chair's 0 would otherwise win a
  low-score game); and a def may put the match's house rules on the hand
  (`HandState.houseRules`, projected on both views) for rules read after the
  deal. `DeckConfig.omit` leaves a card out of the pack. Wire v9.
- **Bots.** A game may name its own penalty cards (`botHints.cardPenalty`);
  the Tactician then passes and plays by them (`bots/penaltyAvoidance.ts`):
  unguarded spade honours go in the pass, a penalty spade goes under a higher
  one, a void unloads the dearest card, and a hand with no spade honour leads
  low spades to smoke them out. The Forecaster (recommended) plays its
  rollouts with that policy. Arena: Tactician over Random +0.43 ± 0.08,
  Forecaster over Tactician +0.09 ± 0.08 reward units a hand (about 4 points).
- **Table.** The goal bar says which scoring spades are still out, the seat
  plates and the side board count penalty points, the summary lists hearts and
  spades taken, and its story names who took Black Maria and what the trick
  cost.
- **Bundle.** The hand summary and every game's score breakdown moved off the
  first-paint path into their own chunk, fetched while the first hand is
  played: the main chunk drops from 65.3 to about 60 KB gz.
- The bench gate's per-hand winner now ignores the empty chair in a
  low-score game (it had no three-handed low-score game to get wrong before).

Tests: `tests/blackMaria.test.ts` (new: the pack and deal, the pass in both
directions and its UI twin, scoring and each house rule, the match winner, the
rules on the wire, the Tactician's pass and play, bot matches, a match through
the server), new rows in `tests/botTrajectory.test.ts` (every existing row
unchanged) and `tests/wire/pushSize.test.ts`, the e2e games spec, two bench
gate rows and `lab/baselines/blackMaria.json`.

### History and sources on every Rules tab (2026-12-07)

First step of a review of every game against its standard rules (Jeff: "the
most common, canonical version of each game as the default ... citations and
reference information in the rules tab"). No rule changes here; those follow
game by game.

- **Rules tab.** Under the rules and concept cards, each game now has a
  "History and sources" section: where the game comes from, the standard game
  our default is measured against, where our table still differs from it,
  the popular variants, and links to read further (pagat.com, Wikipedia,
  David Parlett's own page for Ninety-Nine, the publisher's FAQ for Wizard,
  Bicycle). The text is `src/ui/data/gameSources.ts`, rendered by
  `GameSourcesPanel` in its own lazy chunk (budget line added) so the
  Settings modal stays inside its 6 KB.
- **What the review found** (listed per game under "Where this table
  differs", and to be fixed in the PRs that follow): Whist is not a
  partnership game here; Oh Hell and Wizard deal seven cards every hand
  instead of a series of changing size, and Wizard picks trump for the dealer
  when a Wizard is turned; Euchre has no going alone; Spades no blind nil;
  Five Hundred no misère; Hearts gives a moon shooter no choice; Knockout
  Whist gives every player a dog's life where the standard gives one to the
  table; Sloppy Seconds leaves a blank hand at 0 where the published rule
  floors it at 5.
- **Sloppy Seconds** is dated c. 1998 in the catalog (was 1996) and its
  published rules (pagat.com's invented games, credited to Peter Schell) are
  linked. Hearts is dated 1880s (was 1850s) and Ninety-Nine 1968, the year
  Parlett devised it (was 1974), to match the sources.
- Tests: `tests/ui/gameSources.test.tsx` (an entry for every registered game,
  https sources listed once each, the section and its links on the Rules tab).

### Five Hundred: the goal bar, the hand story and the capped hand row (2026-12-07)

A check of Five Hundred's end of hand found the scoring itself right (300 bot
matches against an independent recount: Avondale values, the 250 slam, 10 a
trick to the defenders, the 490 cap, −500 out the back door; no mismatches),
but three things the player reads were wrong:

- **Tricks needed.** The goal bar and the summary's one-line story counted
  Bridge's book of six on top of the bid, so 6♠ showed "need 12" and the
  defenders "set it with 2", and the "Set" chip and "set 6♠" story fired after
  the defenders' second trick. `AuctionProtocol.contractTricks` (Five Hundred:
  the level itself, of 10) and the `contractTricks` helper now give both the
  target and the setting count; Bridge keeps its default.
- **The 490 cap in the summary.** The "hand" row showed the defenders' full
  trick points while the match row had been capped, so the two did not add up.
  `fiveHundredFinalize` now records what the cap held back (`aux.capped`, for
  the last hand only); the hand row shows what was added, and a note says why.

Tests: `tests/ui/fiveHundredSummary.test.tsx` (new: set, capped and
already-at-490 summaries), Five Hundred cases in `tests/ui/moments.test.ts`,
and the `aux.capped` lifecycle in `tests/fiveHundred.test.ts`.

### A sweep of the games for one game's rules leaking into another (2026-12-07)

The two Five Hundred bugs above came from Bridge's assumptions in shared UI.
A sweep of the thirteen games of the time (the games added since were
checked against the fixes when the branch caught up), played end to end in
the browser with the human in each seat (and as the bidder's partner where there is one), plus a read of the
shared table code, found no more hangs, but these leaks:

- **Bridge bid cards on a Five Hundred table.** Every seat showed an "SA card"
  button, and Settings offered a Bridge partnership system, because both were
  gated on `def.auction`. New `usesBiddingSystems(def)` (an auction with no
  `describeBid` of its own, the seam the call explainer already used) gates
  the bid cards, the Settings system picker and the playtest context.
- **Five Hundred's score column was empty.** The contract panel was gated on
  Bridge's vulnerability and the tricks board on having no auction, so Five
  Hundred (and later Bid Whist) got neither. The contract panel now shows for
  every trick-contract auction game (not Pitch, whose bid is in points),
  counts tricks through `contractTricks` (it had its own 6 + level), uses the
  game's `contractLabel`, reads a misère as "take no tricks", and drops the
  vulnerability line where there is none.
- **"Your call" for a discard.** Five Hundred's kitty and Euchre's dealer
  discard said "Your call" / "Ann to choose"; they now say "Your discard" /
  "Ann to discard".
- **"Nil" outside Spades.** A bid of 0 in Oh Hell, Wizard and Ninety-Nine read
  "0 of nil" on the seat and "Bid nil" on the seat card; it is "0" there now.
- **Knockout Whist's dog's life.** The hand story said a seat with no tricks
  "is out" even on its first blank, which only costs the dog's life, and the
  goal bar said "Take a trick or go out". The story now reads the finalized
  match ("is on a dog's life" / "is out"), and the goal bar says "Take a trick
  to stay in".
- **Picker cards said "Play".** Cards in the Hearts pass picker and the
  Ninety-Nine bid-by-discard picker were announced as "Play 7♣"; they are
  "Pass 7♣" and "Bid with 7♣" (`PlayingCard`'s new `verb`).

Tests: `tests/ui/crossGameLeaks.test.tsx` (new: one case per leak, Bridge
kept as the control); the Oh Hell zero-bid case in `tests/ui/goalLine.test.ts`
now expects "0 of 0".
### Daily board: a streak and friends boards (2026-12-07)

A reason to come back to the daily Bridge board, without nagging, and a way
to play it with friends.

- **Streak.** Days in a row you've played, worked out from the results the
  page already keeps (`data/dailyStreak.ts`), so there is no second record.
  Playing counts, not winning. Every 7 days in a row bank a rest day (up to
  2) that covers a missed day instead of ending the streak, and today never
  counts against you until it's over. It shows on the result card (with the
  last seven days as small squares), on the home screen's daily tile ("🔥 6
  days in a row. Today's deal is waiting."), and at the end of the share line
  from two days on. Nothing counts missed days or sends reminders.
- **Friends boards.** "Start a friends board" on the result card gives an
  invite link (`?daily&friends=CODE`); a friend who opens it sees who plays
  there and joins with a name. Above the table, one line says who on your
  boards has played today; on the result card, today's results best first,
  the Monday-to-Sunday IMP table with each player's streak, and who is still
  to play. Until you have played today, the board sends names only, never
  scores, and the week leaves today out, so it can't spoil the deal. Only the
  day's first, scored play is posted (never a replay), and the board keeps the
  first result per player per day; joining mid-week brings the week's stored
  results along.
- **Worker.** One `DailyLeague` Durable Object per board (migration `v3`,
  bound in both environments) behind `POST /api/daily/leagues`, `POST
  …/:code/results` and `GET …/:code?day=&me=`: origin allowlist, a per-IP
  limit, bodies capped and validated by the shared `src/wire/dailyLeague.ts`,
  a board exists only once started (a guessed code is `404`), 50 players and
  35 days of results per board. `docs/RUNBOOK.md` "Daily friends boards".
- The board UI is its own lazy chunk (`FriendsBoard`, 2.6 KB gz), loaded only
  when the build has a Worker. Budgets: main chunk 65 → 66 KB (the streak on
  the home tile, +0.7), DailyApp 6 → 8 KB.

Tests: `tests/ui/dailyStreak.test.ts` (streak, rest days, the week strip,
day keys across DST, the home tile, the share line),
`tests/worker/dailyLeague.test.ts` (the routes and the Durable Object:
first result counts, no spoilers, the weekly table, member cap, pruning,
limits, validators), `tests/ui/friendsBoard.test.tsx` (start, join from an
invite, the peek line without scores, no double posts, against the real
Worker routes).

### Five Hundred: the human can play when their partner declares (2026-12-07)

A player reported Five Hundred hanging on the second deal: the legal cards lit
up but clicking them did nothing. Five Hundred's contract names the
declarer's partner in `dummy` (with `noDummy: true`), and the local and remote
play handlers read `contract.dummy` directly, so whenever the human's partner
won the auction their turn was handed to the declarer and every click was
dropped, while the bot driver (correctly) waited for the human. Both handlers
now ask `def.controllerForSeat`, as `useMatch` and the server already do, and
the seat card no longer labels a Five Hundred partner "Dummy".
`tests/ui/fiveHundredPartnerDeclares.test.tsx` restores a hand with the
partner declaring and plays a card through `<App/>` (it fails on the old code).

### Bridge bots bid and play like the best programs (2026-12-07)

The three practices the research review found in GIB / GIBBO and missing here
(doc: "Trystero Bridge bots vs the state of the art"), each measured
duplicate against main:

- **Re-bid check.** Of the layouts that fit the auction's ranges, only 18 %
  would have been bid the same way by our bidder. PIMC now keeps, of up to 40
  range-fitting layouts, the one the plain bidder would most nearly have bid
  identically (`bridgeInference.ts drawRebidLayout`, GIB's filter, ~80 % exact,
  ~1 ms a layout). Soft, so a human's own style costs precision, never a stall.
- **Play inferences.** Each layout is weighted by what the play says:
  restricted choice (a player who played one of equal honours held the other
  1/k as often) and defenders' signals (a layout where a defender's first spot
  card in a suit is not the signal they would give is weighted 0.3).
- **Signals.** Defenders signal with free spot cards: attitude on partner's
  lead (high with the A, K or Q), count on declarer's lead (high with an even
  number). Together with the two above: **+0.29 ± 0.19 IMPs a board** over 1,200
  boards against auction-aware play (`tsx bench/bridge-play-ab.ts 150
  --features=rebid,infer,signal`, 8 seeds), at about the same time a card.
- **Bidding by simulation** (`bridgeSimulate.ts`, the Strategist only): before a
  final placement (pass partner's partscore or raise it to game; a game, the
  other game or the slam; a slam, game or the grand), 16 deals that fit the
  auction are drawn with the same sampler, each candidate is scored double
  dummy (DDS, `ddsDeclarerTricks`) in IMPs, and the bidder changes its call when
  another wins by 0.3 IMPs (0.2 Dasher, 0.4 Anchor). **+0.26 ± 0.13 IMPs a
  board** over 1,500 fresh deals against the bidder at main (`tsx
  bench/bridge-dd-eval.ts 1500 --seed=3 --simulate --baseline=<main>`). The
  field's tables and the samplers' re-bid checks use the plain bidder, so they
  cost no solver time.
- The Bridge bot kit budget goes from 16 to 18 KB gz (the simulation and the
  sampler ride in it); `bench/bridge-play-ab.ts` bids with the plain bidder so
  both tables always share the auction.
- Tests: `tests/bridgeInference.test.ts` (re-bid check: the real deal always
  re-bids identically, the check halves mismatches; restricted choice; signals),
  `tests/bridgeSimulate.test.ts` (a grand on ordinary values scores below game,
  determinism, the simulating bidder only changes placements and stays legal).

### Bridge card play reads the auction (2026-12-06)

The Strategist's card play (PIMC over the DDS solver) imagined the hands it
cannot see knowing only hand sizes and shown-out suits, so it would seat the
1NT opener's 15–17 with the opening leader. Blind layouts fit the bidding on
about 5 % of auctions. `bots/bridgeInference.ts` now turns every hidden
seat's calls into constraints (the HCP range and suit lengths `shownBy`
reads from the explanations) and PIMC keeps only layouts that fit: it draws
four, keeps the closest, and repairs it with up to 300 card swaps between
hidden hands (never into a known void), which fits the bidding on 100 % of
sampled boards. Soft scoring keeps an off-system human bid from stalling the
search. Head to head, same deals and auctions, DDS on both sides: **+0.48 ±
0.26 IMPs a board** over 600 boards, at the same ~47 ms a decision
(`tsx bench/bridge-play-ab.ts 150 --auction --seed=1|1001|2001|3001`).
Completing a Jacoby transfer now explains itself as showing 2+ cards (it
counted three, which the real deal broke on 2 % of boards).
Tests: `tests/bridgeInference.test.ts` (the real deal always fits the bots'
own auction, 1NT reads 15–17, sampled layouts fit the bidding).

### Bridge bidding: slams, competition, three real styles (2026-12-06)

Jeff asked for bidding that is better, more competitive, more diverse across
the bot styles, and able to bid and make slams. Measured at double dummy on
1,500 fresh deals (seed 3; tuned on seed 2) against the bidder at main:
**+0.45 ± 0.18 IMPs a board** for Standard (+0.68 Dasher, +0.39 Anchor);
small slams bid on 5.8 % → 11.7 % of the deals where one makes, and 77 % of
the slams bid make (55 % before). Games reached 56 % → 57 % even though the
opponents now compete far more.

- **Slams.** The bidder reads its partner the way a human does, from the
  explanations: `shownBy` (bridgeExplain.ts) folds every call a seat made
  into an HCP range and suit lengths, and `slamTry` adds its own hand (with
  shortness, length, and wasted honours opposite a shown singleton) to
  partner's estimate. 31+ points with a fit, or 13 tricks by Losing-Trick
  Count (12 with 29+), asks for aces; 33+ HCP between two notrump hands
  bids 6NT, 37+ 7NT, and a quantitative 4NT invites in between. It runs at
  every turn after the first response, once per side.
- **Blackwood stays plain** (Jeff's choice): 4NT asks for aces (5♣ 0 or 4,
  5♦ 1, 5♥ 2, 5♠ 3) and 5NT, with all four aces, for kings. What 4NT asks is
  now decided from the public calls only (`blackwoodTrump`): aces for an
  agreed suit, quantitative when partner bid notrump and no suit is agreed.
  Roman Key Card (1430, with a queen ask) was built and measured first: at
  double dummy it made no difference (+0.01 ± 0.04 IMPs a board, 8 of 1,500
  boards differ), so the simpler convention people know stays.
- **Strong raises.** Jacoby 2NT (4+ trumps, 13+, game forcing; opener shows a
  singleton or void, else 18+ / 15–17 / minimum) and splinters (double jump,
  10–15 with a singleton or void). 1M–4M is now the raise with no slam
  interest.
- **Strong hands get described.** Opener shows a second suit (up the line at
  the one level, a lower suit at two, a reverse with 16–18) and jump shifts
  with 19+; responder with game values starts with a five-card suit rather
  than 3NT, and with 16+ and no fit bids a forcing new suit. A minor fit
  that 4NT cannot agree is agreed with four of the minor (partner signs off
  in five or asks).
- **Competition.** Overcalls need five cards (8+ at the one level, 10+ at two);
  weak jump overcalls; a 1NT overcall (15–18, stopper); negative doubles and
  responder's follow-up; three points lighter in the pass-out seat;
  preemptive jump raises of partner's overcall; penalty doubles at the three
  level and up when we hold 22+ and the trumps.
- **Styles.** Personas gain three dials: preempts (Dasher preempts on 4–11
  and on six-card suits at the three level not vulnerable; Anchor needs two
  top honours), Losing-Trick-Count slams (not for Anchor) and sacrifices
  (Dasher bids five over their game with a nine-card fit at favourable
  vulnerability). Anchor now opens like Standard. Persona against persona at
  double dummy: Dasher v Standard +0.16 ± 0.16, Anchor v Standard −0.17 ±
  0.13, Dasher v Anchor +0.27 ± 0.19 IMPs a board; they reach different
  contracts on 15–45 % of boards, and no style dominates.
- **Explanations and the bid card** say all of this (Blackwood answers,
  Jacoby answers, splinters, jump shifts, reverses, overcalls,
  negative doubles, balancing); `CallMeaning.maxLength` carries a splinter's
  singleton and the explanation test holds it to the hand too.
- **Bench.** `bench/bridge-dd-eval.ts` splits the IMPs lost against par by
  kind (missed slam / game, went down, …), counts slams bid and made, lists
  stopped-short slams (`--kind=slam`, `slam33`), A/Bs persona against
  persona (`--baseline-persona`) and prints differing boards (`DUPLIST=1`).
- `npm run arena -- bridge --candidate=tactician --baseline-ref=main` still
  reports no difference in about a second, too fast to exercise the bidder;
  most likely its worktree baseline never installs that commit's Bridge bot
  kit (unverified; follow-up on ROADMAP).
- Tests: `tests/bridgeSlamCheck.test.ts` (new: splinters, Jacoby answers, the
  slam check on whole auctions, plain Blackwood, quantitative 4NT, negative
  doubles, overcalls, balancing, persona preempts and sacrifices); Blackwood with an agreed suit in `bridgeConventions` / `bridgeSlamConventions` /
  `bridgeExplain`; `bridgePersona`. The fifteen bridge rows of
  `botTrajectory` re-recorded on purpose.

### 4.0 moments: rivals with names, the trick you steal (2026-12-06)

- **Rivals.** The bots keep their names from visit to visit (saved in this
  browser), so the table has regulars, and each keeps a record against you
  per game: a win when you finished ahead of it, a loss when it finished
  ahead of you (a bot partner shares your result and is left out; hot-seat
  matches are not counted). The seat card shows "Against you in this game:
  3 wins, 2 losses" and a portrait, the bot's initial on a disc in a colour
  of its own. `ui/data/rivals.ts`.
- **The trick you steal.** When a trick resolves the winning card pops,
  and near the end of the 1.4 s hold the trick slides toward the winner's
  seat. Reduced motion makes both instant. The CSS stays inside its 8 KB
  budget by sharing one pop keyframe with the goal bar's moment chip.
- Tests: `tests/ui/rivals.test.ts`; the seat card test covers the record.

### 4.0 moments: made it, the race, the story of the hand (2026-12-06)

- **Made it / Set!** The goal bar shows the outcome the moment the deciding
  trick lands, not at the summary: "Made it", "Set it!", "They made it",
  "Euchred them!", "Bid made", "Exactly", "Over" (gold when it is good for
  you, red when not), with a short pop that reduced motion turns off.
- **The race.** Once the leader is three quarters of the way to the target,
  the goal bar adds "You need 12 · West needs 5" (sides in partnership
  games), "Ends at 100 · West has 80" when low score wins, or "2 boards
  left" in a match of so many boards.
- **The story of the hand.** The hand summary leads with one sentence about
  the turning point: "West's 9♠ on trick 6 set 2♥", "Halfcourt's A♠ on
  trick 5 took the makers' third trick", "West took the Q♠ on trick 2,
  dropped by you", "You made your bid of 2 exactly" (`ui/data/handStory.ts`,
  public facts only).
- Tests: `tests/ui/moments.test.ts`.

### 4.0 home screen (2026-12-06)

- **The first screen is a home screen.** A Continue card returns to the
  match in progress ("Continue Whist · Hand 3 · your score 12"), then
  Today's Bridge board, bots or friends, and the game library.
- **Library filters**: Partners / No partners, Bidding / No bidding,
  Quick, Three players (AND; opposite chips exclude each other; Clear).
  Each tile adds a trait line ("4 players · partners · bidding · long").
  Players, partners and bidding are read from the GameDef; length comes
  from the Lab baselines' tricks per match (`ui/data/gameFilters.ts`).
- **Learn** on each tile starts that game in Learn mode (on the game in
  progress it switches the table to Learn and keeps the match).
- A compact masthead and sentence case on the home screen.
- Tests: `tests/ui/home.test.tsx`; the friends-picker test reads the new
  heading.

### 4.0 seat cards (2026-12-06)

- **Seat cards.** Tap a seat's name at the table to open its card: who
  sits there and how that bot plays, the partner, this hand's roles
  (dealer, declarer, dummy, made trump), its calls or bid, the cards it has
  played, and the suits it has shown out of, with its match score. Bridge
  seats link on to their bid card. Everything is public: a secret bid
  (Ninety-Nine) stays hidden. `ui/data/seatCard.ts` builds the facts;
  `SeatCardModal` is lazy.
- **Sentence case on the table.** The trick labels, pickers, pass and
  bid badges, the dummy's panel and the bid-card button drop forced capitals
  ("Your call", "Commit", "Led", "Previous trick").
- Tests: `tests/ui/seatCard.test.tsx`; label tests updated.

### 4.0 table help: Learn / Play / Expert and card play (2026-12-06)

- **Table help per game.** Settings → Visual → "Table help (this game)":
  Learn shows why a card can't be played ("Must follow ♥", "Hearts aren't
  broken yet") and marks the card winning the trick; Play keeps the dim
  reason only; Expert drops both, trims the goal bar to the trick counter
  and shortens the misclick window to 0.5 s. Stored per game
  (`settings.density`); separate from bot level.
- **"New to this game?"** The first time a game is played with a human
  seated, a banner asks once ("I'm new" → Learn, "I know it" → Play).
- **Playing a card.** Settings → Visual → "Playing a card": Auto (tap,
  then confirm on touch screens; one click with a mouse), "Tap, then
  confirm", or "One tap". Confirm raises the card first ("Tap it again to
  play"), the cure for the fat-finger card on a phone.
- Light theme: text on bright gold uses the background colour (contrast).
- Tests: `tests/ui/playHints.test.ts`, `tests/ui/tableHelp.test.tsx`;
  `e2e/mobile.spec.ts` plays with tap-then-confirm.

### 4.0 take-backs with friends: ask the table (wire v8) (2026-12-06)

- **Remote take-backs.** A seated player asks to take back their last move
  this hand (`takeBackRequest`); every other connected human gets "Ann asks
  to take back their last move" with Allow / No and 15 s to answer
  (`takeBackAnswer`); bots, empty seats and away players accept, so at a
  table of bots it applies at once. One no, the timeout or any move closes
  it. Granted, the server rewinds to before the asker's newest move (moves
  since go too) at a new `stateVersion`, four asks a player a hand, never
  across a hand. The recent hands are server-only (kept in the snapshot); a
  public `takeBack` status on `state` / `welcome` says who can ask, how many
  are left and who has still to answer.
- **Wire v8**: the two client messages, the status, the
  `take-back-unavailable` error. A v7 client reloads. STAGE3_PROTOCOL.md
  documents it.
- UI: `RemoteTakeBack` above the hand (your ask with the count, "Asking the
  table…", or the Allow / No prompt); `useRemoteMatch` exposes `takeBack`,
  `requestTakeBack`, `answerTakeBack`.
- Tests: tests/server/takeBack.test.ts (consent, refusal, timeout, a move
  closing it, nobody to ask, the four-ask limit, no reach into an earlier
  hand, snapshot round trip), tests/ui/remoteTakeBack.test.tsx, and the v8
  messages in tests/wire/schema.test.ts.

### 4.0 take-backs: four a hand when you play solo (2026-12-06)

Jeff: undo "only needs to be within the last 4 plays but people will want it,
especially from the inevitable fat finger bid".

- One human against bots (`useMatch({ takeBack: 'solo' })`, chosen by the
  local table when exactly one seat is human): on your turn, "Take back · N
  left" above your hand rewinds to before your last move, bots' replies
  included, one move per take-back, four a hand. The misclick window stays
  free and on top. Never across a hand boundary. Hot-seat tables keep the
  window only, so nobody undoes a friend's turn; the daily board keeps the
  window only, because it is scored.
- `TakeBackButton` has two looks: the gold pill for the misclick window, a
  quiet button with the count for a solo rewind.
- Tests: tests/ui/takeBack.test.tsx (rewind past bot moves, four a hand,
  the window free, only the last four moves remembered).

### 4.0 interface, step 3: decisions on the table, the log in a sheet, portrait first (2026-12-06)

- **Decision tray.** The bid, call and trump pickers sit where the decision
  is made: in the middle of the felt on a wide screen (no trick is in play
  while one is open; the felt's middle row grows to fit), directly above the
  hand below lg. They used to sit in a left column on desktop, away from both
  the table and the cards. `Table` takes a `decision` node; the apps choose
  with `useMediaQuery(WIDE_QUERY)` so only one copy is mounted.
- **The log.** One shared `TableLayout` for the local, daily and remote
  tables: felt and hand in one column, the log (contract, auction, scores,
  stats, match) in a 280 px column beside it. Below lg the log folds into a
  bottom sheet ("Scores and history") opened from a "Scores" button in the
  header, so nothing stacks under a phone's hand. The left column is gone.
- **Phone header in one row.** Smaller title, the game name hidden (the goal
  bar says what is going on), sentence-case header buttons with short phone
  labels ("Games", "Local"). The keyboard legend is hidden on phones.
- **Portrait first** (Jeff's call). A touch screen held sideways and shorter
  than 520 px gets "Turn your phone upright", with "Play sideways anyway"
  remembered for the session (`RotatePrompt`).
- Tests: e2e/mobile.spec.ts (the sheet opens over the table, fits and closes;
  the sideways prompt shows and can be dismissed before the sideways layout
  checks); the whole e2e suite (48) and `npm run check`.

### 4.0 interface, steps 1 and 2: readable type and a goal bar (2026-12-06)

Jeff's ask for 4.0: every stat stays available for a deep dive, but the main
table is informative and economical with space. The review found 81 uses of
9 to 12 px text and tricks or points shown up to three times per seat.

- **Type and tokens.** No text below 13 px: `text-xs` is now 13 px in the
  theme and every `text-[9-12px]`, small `fontSize` and wide letter-spacing
  in `src/ui` moved onto it. Muted text is lighter on night (#b8ac90) and
  darker on light so it passes contrast. The shortcuts hint is sentence case.
- **Goal bar** (`components/GoalBar.tsx`, words from `data/goalLine.ts`). One
  line above the felt says what you are trying to do this hand ("3NT by you ·
  need 9", "Avoid points · you have 4", "Bid 2 · have 1 · need 1 more"), shows
  pips toward a trick target, the trick number and facts (trump, Q♠ out,
  hearts broken, vulnerability), and a turn chip ("Your bid", "West to play").
  It replaces the contract line by your name, the your-turn pulse, the corner
  trick counter and the trump strip in the trick area.
- **One number per seat.** Each seat panel shows one stat (`seatStat`: tricks,
  points in Hearts, taken-of-bid in bidding games, or the bid badge in
  auction games) instead of tricks, card count, strategy chip and bid badge
  stacked. The bot's strategy moved to the name's tooltip. On phones the stat
  takes the score's place, the goal bar drops to its title and turn, and the
  south strip hides when it holds no control.
- Tests: tests/ui/goalLine.test.ts (goal and turn wording across the games);
  the e2e suite (trick counter, phone fit at 390 × 664 and 844 × 390).

### Bridge: bots that bid their games, a bid card on every seat, a clearer table (2026-12-06)

First friend-playtest feedback: "the robot seriously underbids", "playing
against robots, I need to know their bidding system", and "the UI is hard to
read: both too much information and not enough".

- **Underbidding, measured.** `bench/bridge-dd-eval.ts` bids deals with the
  production bidder and grades them against DDS (games and slams a side could
  make, contracts that fail, IMPs vs par), and A/Bs two bidders in duplicate
  at double dummy (`--baseline=`). On 1,200 fresh deals the old bidder reached
  51.5 % of makeable games and passed out 4.3 % of hands with a game in them.
- **Bidder fixes** (bots/bridgeBidder.ts): open 12+ HCP or 10–11 by the Rule
  of 20 (was a flat 13); five-card majors, as the system always claimed (a
  longest four-card major used to be opened); Losing-Trick Count for raises
  and opener's reply to a raise; responder never passes a partscore with game
  values (13+, or 8+ opposite a jump rebid); the 1NT opener accepts 2NT and
  3♥/3♠ invitations with 16–17 (it accepted every 2NT and declined every 3M);
  4NT/6NT over 1NT and after Stayman with 16+/18+; opener rebids a six-card
  suit when the opponents compete; an overcaller or takeout doubler bids game
  opposite partner's raise or jump; game with 13+ opposite a takeout double;
  game in our own six-card major over partner's weak two; Blackwood when
  partner raises straight to game and opener has slam values. Result on the
  same 1,200 deals: 58.1 % of games, 0.1 % passed out, **+0.49 ± 0.21 IMPs a
  board** against the old bidder (duplicate at DD). The explanations
  (bridgeExplain.ts, bridgeExplainForcingClub.ts) follow every change;
  tests/bridgeExplain.test.ts still holds every explained range to the hand
  that bid it, and tests/bridgePersona.test.ts covers the new opening rules.
  The fourteen bridge/bridgeImps rows of tests/botTrajectory.test.ts are
  re-recorded on purpose.
- **A bid card on every seat** (components/BidCardModal.tsx, data/bidCard.ts,
  data/bidCardSeats.ts): each bot's seat has an "SA card" (or "1♣ card")
  button showing its system as a convention card, line by line, with a link to
  where each convention is described and a "Where these explanations come
  from" note. Your own seat's "Your card" starts from your partnership's
  system and you can fill it in; it is saved in this browser
  (`trystero:bidcard`). The bots don't read it. Lazy chunk.
  tests/ui/bidCard.test.tsx.
- **Table.** A contract panel heads the Bridge score column (components/
  ContractBoard.tsx): the contract, who declares and the tricks needed, then
  each side's tricks against its target and its vulnerability; it replaces the
  per-seat tricks list and the separate vulnerability badge. The contract also
  sits on the felt beside your name. The call picker shows the auction so far
  and what the last bid showed. On a phone (below `lg`) the pickers move into
  the sticky dock above your hand; the hand used to cover bid levels 1–4 (new
  e2e check in e2e/mobile.spec.ts). The empty "stats appear after one hand"
  panel is gone until there are stats.

### Added — take back a slip (2026-12-06)

The first slice of the Trystero 4.0 take-backs plan. Right after your own
bid, call, pass or card at a local table (and on the daily board), a
**Take back** button shows at the top of the screen, and the next bot waits
at least 1.5 s (`TAKE_BACK_WINDOW_MS`) before answering, so a fat-fingered
bid can be undone before anyone has replied. The window closes as soon as
the next player moves, and a move that ends the hand is final; this is the
spirit of Bridge's Law 25A (a mechanical slip may be corrected until the
next call). It is the whole policy for the daily board; solo tables get up
to four take-backs and remote tables a consent vote in a later step.
`useMatch` gains `canTakeBack` / `takeBack()` and a `takeBack` option
(default on). Covered by `tests/ui/takeBack.test.tsx` (the window holds a
fast bot, the restore is exact, it closes after the next move, never across
the end of a hand, and switches off).

### Changed — shorter bidding buttons (2026-12-05)

The bid buttons were tall enough to dominate the side panel. Bridge and Five
Hundred's bidding box, the number bids (Oh Hell, Wizard, Spades) and the
trump-call buttons (Euchre, Knockout Whist, Five Hundred's kitty) are about
40 % shorter with a mouse (Bridge 43 → 26 px, the others 34 → 20 px). On a
touch screen they keep 28 px (`pointer-coarse`), the floor for an easy tap.
The e2e suite (mobile layout included) passes unchanged.

### Balance pass before the friends playtest (2026-12-05)

- **House rules.** A game can declare rules a table switches per match
  (`GameDef.houseRules`: id, label, description, default). `makeMatch`
  resolves them once (unknown ids and non-boolean values dropped) onto
  `MatchState.houseRules`, the deal hands them to the def's hooks
  (`DealContext.houseRules`), and the public match view carries them
  (additive, still wire v7). Settings → Game shows a switch per rule for
  local tables (saved per game; it starts with the next new match); remote
  rooms play the defaults. The Lab and Arena take `--rule=<id>` and
  `--rule=<id>=off` (`withHouseRules`). Tests: `tests/houseRules.test.ts`,
  `tests/ui/houseRules.test.tsx`.
- **Knockout Whist: the last trick is a showdown.** Whoever named trump for
  the one-card hand won it, and the match, 85 % of the time. That hand only
  follows a 1–1 split of the two-card hand (a sweep wins outright), so the
  namer was always the tie-break seat: the first tied seat from the dealer's
  left. A tie for most tricks now names nobody: trump is turned from the
  stock, as on the first hand (the tie rule pagat.com gives beside cutting),
  and the tied seat that won a trick last leads. The leader wins the last
  trick 66 %, and match wins by seat even out (25 / 26 / 25 / 24 % over
  2,000 Tactician matches, from 30 / 20 / 24 / 26 %). The Lab's per-hand
  "dealer" share falls from 41 % to 33 % (the old tie-break seat was the next
  dealer), which is why the baseline is re-recorded. Rules text and catalog
  updated; tests in `tests/knockoutWhist.test.ts`.
- **Diminishing Whist: trump is turned from the stock.** The dealer's own
  last card used to be trump, and in one- to three-card hands a guaranteed
  trump is most of a trick: the dealer won 44.5 % of hands (fair share 25 %).
  Trump is now the top undealt card, which nobody holds (dealer 24.8 % in
  the Lab); the Whist rule stays as the house rule "Dealer keeps the trump
  card". The eleven Diminishing Whist golden trajectories and the Lab
  baseline are re-recorded, and so are the bench gate's two rows (they passed either way). Tests in
  `tests/diminishingWhist.test.ts` (the determinize test keeps the
  dealer-held path through the house rule).
- **Euchre: "Dealer's partner can't order up"** (house rule, off by
  default). The dealing side takes about 64 % of hands with or without our
  bots (online play puts 62 % of trump calls with the dealing side), and the
  deal alternates, so the default stays the real game; the rule brings it to
  about 60 %. The Tactician's round-one call now checks the legal set, so it
  never orders up when the rule forbids it. Tests in `tests/euchre.test.ts`.
- **A Sloppy Seconds Tactician worth playing.** The old per-card heuristic
  barely beat Random (each took 22 % of hands against three Tacticians), and
  online tables fill empty seats with the Tactician. It now plays each legal
  card on sampled deals, finishes the trick, and scores the expected
  end-of-hand second places (`bots/ssLookahead.ts`, ~3 ms a decision); the
  Forecaster keeps the old heuristic as its rollout policy
  (`tacticianPlayoutCard`). Arena: +0.59 ± 0.33 over the old Tactician; the
  Forecaster still beats it by +0.32 ± 0.24 (both in
  `lab/bot-experiments.md`). The seven Sloppy Seconds golden trajectories
  that seat a Tactician are re-recorded and the Lab baseline with them.
  Tests: `tests/ssLookahead.test.ts`.

### Changed — each game's bot code loads when the game is picked (2026-12-05)

The bot worker, the reference-table worker and the main thread each carried
every game's bidder, so every new game raised their size budgets (the bot
worker went 28 → 29 → 33 KB in a day). Bridge's bidder (systems, conventions,
personas), Five Hundred's bidder and kitty discard, and Ninety-Nine's
bid-by-discard are now **bot kits** (`src/bots/botKits.ts`): dynamic imports a
bot's `prepare(def)` loads for a game that needs one, read from the def's shape
(an auction, `botHints.auctionStyle`, `passing.bidOf`), never its id.

- Bot worker 30.8 → 24.3 KB gz (budget 33 → 29), reference worker 31.7 → 25.7
  (budget 34 → 30); the main thread's first-paint code shrinks ~4.5 KB gz.
  Each kit is a 2-4 KB chunk with its own 6 KB budget row. Hearts fetches no
  kit; Bridge fetches only Bridge's (checked in a production build).
- Every driver that can wait already awaits `prepare` (the worker, the UI
  loop, the tournament and reference runners, `LocalClient`, Lab, Arena, the
  text seat). A caller that cannot wait gets a legal fallback for that one
  decision (pass, a random discard, the Tactician's card) and starts the load.
  A crashed bot worker's orphaned requests now load what they need too.
- The server installs every kit statically (`src/bots/allBotKits.ts`): it
  plays a Bridge (Teams) board's other table synchronously when it deals. The
  bench scripts and the test setup (`tests/setupBotKits.ts`) do the same.
- Play is unchanged: the golden trajectories and the bench gate's rows
  reproduce bit for bit. `tests/botKits.test.ts` covers the lazy path in a
  fresh module graph: which kits each def asks for, `prepare`, legal play
  before a kit arrives, and identical play once it has.

### Added — bench gate rows for Knockout Whist, Ninety-Nine and Five Hundred (2026-12-05)

The weekly gate measured nine games. It now has a Tactician-vs-Random and a
Forecaster-vs-Tactician row for each of the three newest (29 rows, three more
CI jobs), recorded at the weekly configuration. Ninety-Nine draws its dealer
from the three playing seats. The Euchre rows are re-recorded after the
order-up change (Forecaster 44.3 → 46.9 %, inside tolerance). The gate ran on
main first with all 23 existing rows on their baselines.

### Fixed — CI's coverage job on main (2026-12-05)

Since Five Hundred merged, `src/games/**` branch coverage sat at 86.89 %
against its 87 % floor, so the coverage job failed on every push to main. Two
tests in `tests/fiveHundred.test.ts` cover the deal's kitty guard and the
opening leader with and without a contract.

### Added — "How was that hand?" playtest feedback (2026-12-05)

Every balance number so far came from bots; this asks the people. The hand
summary (and the match-over card and the daily board's result) carries one
quiet line, **How was that hand? 👍 👎**. A tap sends at once; an optional
one-line note follows and updates the same entry. Nothing blocks Next Hand,
and ignoring it is the default. It shows only where there is a Worker to send
to (a deployed build's lobby, or a remote table's own Worker) and only to
someone who played (not a bots-only table, not a spectator).

- **What is captured** (`src/wire/feedback.ts`, shared by the UI and the
  Worker): the game, hand or match or daily, the verdict and note, who sat
  where (`human` or the bot strategy per seat; a remote table's bot count),
  the target score and Bridge system, the hand number, this hand's and the
  match's scores, the tester's seat, an anonymous per-browser tester id, the
  display name if they set one, and the build. Every field is bounded.
- **Where it goes:** `POST /api/feedback` on the Worker (allowlisted origins
  only, 20 a minute per IP, 4 KB body, validated), stored by a new
  `FeedbackLog` Durable Object (one instance, capped at 20,000 entries;
  migration `v2` in `wrangler.toml`, applied by the next deploy).
- **Reading it:** `GET /admin/feedback` (Bearer `ADMIN_TOKEN`, like purge)
  returns thumbs per game and per table make-up plus every entry, or
  `?format=csv`; `DELETE` clears it. The UI's `?feedback` page does that read
  with the token typed once per tab: totals, the two tables, the notes newest
  first, a CSV download and clear (`docs/RUNBOOK.md` "Playtest feedback").
- Tests: `tests/wire/feedback.test.ts` (validation, summary, CSV quoting and
  formula defusing), `tests/worker/feedback.test.ts` (the Durable Object and
  both routes: origin, rate limit, size, auth, CSV, clear),
  `tests/ui/feedbackPrompt.test.tsx` (tap, note, change of mind, the summary
  shows it only with an endpoint); the CORS preflight assertion in
  `fetchHandler.test.ts` now lists POST, DELETE and Authorization.

### Added — Ninety-Nine, the twelfth game and the first for three players (2026-12-05)

David Parlett's 1974 game: 36 cards (6 to ace), twelve each; you lay three
cards aside and their suits are your bid (♦ 0, ♠ 1, ♥ 2, ♣ 3, so 0 to 9),
then try to take exactly that many of the nine tricks. A point a trick, a
bonus of 30 / 20 / 10 to each player who makes their bid when one / two /
three do, and the next hand's trump follows how many made it (0 ♦, 1 ♠,
2 ♥, 3 ♣; the first hand has none). A confident player can **declare** (bid
shown, ±30) or **reveal** (bid shown and hand played face up, ±60); a failed
premium pays each opponent. First to 100.

- **Three seats without the N-seat refactor.** `GameDef.seatCount: 3` plays
  at the four-seat table with seat 3 as a permanently empty chair, dealt
  nothing, so Knockout Whist's rules for a seat with no cards already give
  three-card tricks. `playingSeats(def)` lists the chairs in play: the server
  seats, readies and bot-fills only those; the Lab and Arena count fair share,
  seat position and opponents over them; the UI lays out south / west / east
  and hides the empty chair in the bots, friends, waiting-room, stats,
  tournament and replay views. Every other game is byte-identical (golden
  trajectories unchanged).
- **Bid by discard** is a passing phase with a new `discard` direction:
  `PassingProtocol.bidOf` turns the cards into the bid and `premiums` lets the
  `passSelect` move carry a declare or reveal (chosen together with the
  discard; a reveal beats a declaration, then the seat nearest the dealer's
  left). Bids stay secret (`HandState.hiddenBids`, `discards`, `premium`;
  wire v6 shows them only to their owner until scoring), a revealer's hand is
  exposed like Bridge's dummy, and determinization resamples the hidden
  discards from the unseen cards.
- **Bots.** `bots/bidByDiscard.ts`: trick chances per card measured over
  3,000 deals, a discard that minimises the expected miss, and exact-bid card
  play (Tactician style `exactBid`: duck once the bid is made, win cheaply
  while short). Forecaster and Strategist choose the discard by simulating
  the hand; the Forecaster is the recommended bot (Arena keep over the
  Tactician, +0.050 ± 0.042, 50 deals × 3 seatings).
- The text seat, the hand summary (bid with, bid, took, bonus, premium) and
  the discard picker (the bid it makes, the trump, declare / reveal) all
  speak Ninety-Nine.

First Lab reading (`lab/baselines/ninetyNine.json`): seat edge 0.5 %; skill
spread 32.8 % and luck 27.5 %, close to Oh Hell and Wizard, its exact-bid
relatives; 6.0 hands a match. A 200-point target doubles the length but does
not make comebacks likelier (11 % vs 13 % over 300 matches), so 100 stays the
default, with 200 and 300 as presets.

Tests: `tests/ninetyNine.test.ts` (the three-seat deal, bid by discard,
premiums and their resolution, the wire projection of hidden bids, scoring,
the trump sequence, determinization, whole matches per bot), a three-seat
server match in `tests/server/botFill.test.ts`, new golden trajectories,
`pushSize`, the barrel, and the e2e game smoke.

### Changed — Bridge: IMPs against a field of bot tables (2026-12-05)

- **Every Bridge (Teams) board and the daily board are now scored against a
  field**, not one other table (Teams) or par alone (daily). Jeff asked for
  it: "score IMPs based on multiple simulated plays of the hand, that's a
  more realistic and accurate way". The deal is played at **nine** bot tables
  and your N-S result is **cross-IMPed** against each (`crossImps` in
  `modules/scoring.ts`: whole IMPs per table, averaged, to one decimal), so a
  board reads in tenths, as on BBO. Cross-IMPs rather than Butler (IMPs
  against the field's average score) because one wild table, a bot going for
  1100, can move a cross-IMP score by at most 24/9 IMPs, but drags a Butler
  average for everyone.
- **A field that actually varies.** Identical bots on one deal reach the
  same contract nearly every time, and the auction is where most IMPs are.
  So each table seats its pairs with one of the three Bridge personas
  (`bots/fieldStyles.ts`): Standard, Dasher (light openings, thin games) and
  Anchor (sound values), every N-S style against every E-W style once. Nine
  is that grid exactly, so the field leans neither way. A persona replaces
  only the auction policy (`chooseCall`). Table 0 is the old other table
  exactly: the same seed and the same lineup.
- **Why nine.** A Strategist table costs about 3.3 s in Node (DDS play). Nine
  tables are about 30 s on the other-table worker, hidden behind the minutes
  a person spends bidding and playing a board, and they cut the noise of one
  other table to a third (1/√9). Tactician fields (the server and the sim
  runner) cost about 15 ms in all.
- **Engine seam.** `GameDef.referenceTable.fieldSize` (Bridge (Teams): 9,
  `BRIDGE_FIELD_SIZE`); `ReferenceResult.field` holds every table, the first
  also at the top level, so an old save with one table still scores against
  that table (`comparedWith: 'table'`). `core/reference.ts` adds
  `playReferenceField`, `fieldResult` and `fieldSeed` (table 0 keeps
  `referenceSeed`); `sim/runner.ts`'s `otherTableResult` plays the whole
  field, so every driver (useMatch's worker, InProcessServer, the Worker's
  MatchRoom, the sim runner) gets it with no change of its own.
- **What you see.** The hand summary lists the field's results, the same
  result counted once ("4♠ by S, 10 tricks, +620 N-S ×4"), and the IMPs
  against the field. The daily card's headline is IMPs against the field,
  with the field's results and par (and IMPs against par) beneath; the share
  line says "vs a 9-table field". The field is the same for everyone: its
  streams come from the deal. A result saved before today still reads
  against par. Rules text and the game catalog say "nine other tables".
- **Lab (Bridge (Teams), four Tacticians, 60 matches): before, every board
  was flat.** Identical Tacticians at the one other table bid and played
  exactly as the table did, so the baseline read 0 lead changes, 0 winning
  margin and 100 % "comebacks" (every match a tie). Against the styled field:
  1.90 ± 0.28 lead changes a match, a 26.6 % ± 5.3 % winning margin, 33 % ±
  12 % comebacks, and consequential plays up from 11.0 % to 14.3 % ± 0.7 % (an
  overtrick now moves IMPs against some table). `lab/baselines/bridgeImps.json`
  is re-recorded for that. The lab for this game now takes ~12 min (the
  Forecaster plays nine extra tables a deal); the weekly job's note says so.
- **Measured on 40 deals with four Strategists** (nine-table field, plus one
  more Strategist table as "you"): the field reached more than one result on
  38 of 40 deals (3.2 different results on average). Against one other table
  23 of the 40 boards were flat; the IMPs you would score against one table
  versus another of the field differ by 2.2 IMPs on average (SD per deal), and
  on 4 deals one table and the field disagreed on who won the board. A field
  of nine takes 26.5 s on average (54 s at most) per deal on one core.
- The eight `bridgeImps` rows of `tests/botTrajectory.test.ts` were
  re-recorded on purpose: the moves are unchanged, the hand scores are not.

- `tests/smoke.test.ts` holds the number of TABLES a Teams config plays at its old
  50 (5 deals × 10 tables, not 25 × 2): every table is still a whole hand, and
  Teams × Forecaster stays inside the slow project's budget (28 s, was 134 s).

Covered by `tests/bridgeField.test.ts` (cross-IMPs, the style grid, field
seeds, the runner playing nine tables with the head table unchanged, field
scoring and the one-table fallback, grouping, the daily field score and share
line) and the updated `tests/bridgeTeams.test.ts`,
`tests/server/inProcessServer.test.ts` and `tests/ui/otherTable.test.tsx`.

### Added — Five Hundred, the thirteenth game (2026-12-05)

- **Five Hundred** (`games/fiveHundred.ts`, `modules/fiveHundred.ts`): the
  four-player partnership game with Avondale scoring. 43 cards (5 to ace, the
  two red 4s, one joker), ten each and a three-card kitty. One round of bidding
  from 6♠ (40) to 10NT (520): each bid must be worth more than the last, a pass
  is final, the last bidder declares. The declarer takes the kitty and discards
  three, the joker and both bowers rank above trumps as in Euchre, and at
  notrump the joker is the one trump (it may follow any suit, only when void).
  Make the contract and score its value (250 for all ten if that is more);
  fail and lose it. Defenders score 10 a trick but cannot win on them: they
  stop at 490. First to 500 by making a bid wins; −500 loses. A hand all four
  pass is thrown in. Not in v1 (named in the header and ROADMAP): misère, the
  joker leader naming a suit at notrump, redeals.
- **Why it plays well.** Lab (Tactician seats): 0.6 % seat edge (Euchre 7.6 %),
  a Random seat wins 1.9 % against Tacticians and a Forecaster 57.5 %; 60 % of
  replayed matches keep their winner (Bridge 59 %, Euchre 85 %). Matches are
  short and swingy (~7 hands, one lead change on average), which is the game:
  one failed 9-level bid swings 640. Over 100 Tactician matches 4.8 % of hands
  were thrown in, 70 % of contracts made and 10 % of auctions competitive.
- **A bidder that counts.** `bots/fiveHundredBidder.ts` estimates the tricks
  a hand takes in each strain from a linear model fitted on simulated play
  (`bots/fiveHundredModel.ts`, refit by `bench/five-hundred-calibrate.ts`),
  reads partner's and the opponents' bids, and makes the call with the best
  expected score difference against passing (a normal model of the trick
  count). It discards keeping the joker, trumps, aces and guarded kings.
  Recommended bot: the **Forecaster** (Arena +0.087 ± 0.068 over the
  Tactician; the Strategist is no better than it); Random and the Tactician
  are the novice and normal levels.
- **Engine seams, none game-specific.** `AuctionProtocol.calls` (a fixed call
  list), `nextCaller` (pass is final) and `describeBid` (the preview line in
  the bidding box); `Contract.noDummy`; a `trumpSelection` phase with
  `discards` (the kitty exchange, kept server-only on `HandState.kitty`);
  `CardRanking.trumpWhenNoTrump`; `SpecialSuit` `'joker'` and `deck` extras;
  `FinalizeMatchContext` gains `cumulative` and `targetScore`; levels go to
  10. `protocolLegalCalls` lets Random, the text seat and the bot fallback
  call in any auction. Bot memory and determinization now infer voids by a
  card's effective suit (bowers, joker); Euchre's goldens are unchanged.
- **Wire v7**: the joker suit and 10-level calls in the schema. Old clients
  get the usual reload.
- Bundle budgets: the bot worker 29 → 33 KB gz and the reference-table worker
  gets its own 34 KB line; with Ninety-Nine and Five Hundred both in, they
  were ~1.8 KB over.
- UI: the bidding box lays out any call list and previews a bid's worth; the
  auction ledger follows the actual order of play, so a seat that passed out
  leaves a gap; the trump picker counts the discards; a Five Hundred hand
  summary; the joker is drawn as a red ★; "A and B win" for a partnership.

Covered by `tests/fiveHundred.test.ts` (deck, ranking at trumps and notrump,
auction legality and ending, kitty exchange, scoring and the 490 cap, match
end, bidder sanity), `tests/ui/auctionLedger.test.ts` (the ledger grid),
eleven new goldens in `tests/botTrajectory.test.ts`, `tests/wire/pushSize.test.ts`,
`lab/baselines/fiveHundred.json` and the games e2e spec.

### Added — Bridge: the daily board (2026-12-05)

- **Today's Bridge board** (`?daily`, linked at the top of the game picker):
  one deal a day, the same for everyone, played from South with three
  Strategist bots and scored in IMPs against **par**, the score perfect
  double-dummy bidding and play would reach (DDS `DealerPar`, worked out in
  the background and shown only once the hand is over). The day walks the
  16-board cycle, so the dealer and vulnerability change from day to day; the
  bots' streams come from the day's seed, so the same calls and cards play out
  the same way for everyone. The result card gives the contract and result,
  par, the IMPs and a one-word verdict, and a line to share that names no card.
  The card also shows the whole hand as dealt. A hand in progress survives a reload, and the day's first play is the one
  stored; after it, a replay is offered, not scored. Jeff chose this shape
  (solo, scored vs par) over a leaderboard first.
- `ui/DailyApp.tsx` (lazy, budget 6 KB gz) plays it; `ui/data/dailyBoard.ts`
  is the pure half: the date's key and seed, the board, the result and par in
  scorecard words, IMPs against par with the sign kept, the share line.

Covered by `tests/ui/dailyBoard.test.ts` (one deal per date, the cycle, signed
IMPs, par contracts in words, a share line with no cards) and
`e2e/daily.spec.ts` (the picker link, a call surviving a reload, a played day
opening on its result and an unscored replay).

### Added — Bridge: the DDS double-dummy solver, and par (2026-12-05)

- **Stronger card play.** The Strategist's Bridge play (PIMC) now solves each
  sampled layout with DDS, the standard double-dummy solver, compiled to
  WebAssembly (npm `bridge-dds`, Apache-2.0), wrapped in
  `modules/ddsSolver.ts`. A full 13-card deal solves in ~20 ms, so the bot
  searches from the opening lead instead of playing the Tactician's card until
  seven cards are left. Measured with `bench/bridge-play-ab.ts`: **+2.31 ± 0.51
  IMPs a board** (300 boards duplicate, 20 worlds a decision, 218 swung) for
  PIMC+DDS over PIMC with the in-house endgame solver, at 78 ms a decision
  against 39. The in-house solver (`modules/doubleDummy.ts`) stays as the
  fallback when the wasm cannot load, and is what Node-side code uses.
- **Par and the double-dummy table** (`ddsPar`, `ddsTable`): what each side
  makes in each strain, and the par score for the dealer and vulnerability.
  Nothing shows them yet; they are for the daily board.
- The wasm loads with the bot's Bridge play chunk (`bridgePlayLoader.ts`), in
  its own lazy `dds-*` chunk (~176 KB gz, budget 185) in the page and the bot
  worker (`worker.format: 'es'` so the worker can split it). Off the first-paint
  path; nothing loads until a Bridge bot plays a card.

Covered by `tests/ddsSolver.test.ts`: DDS agrees with the in-house solver on
60 random endings (values and the set of best cards, notrump and trumps, 0–3
cards on the trick); the table's seat and strain mapping; par the same
whoever deals, and a fixed deal's par; PIMC searches at the opening lead.
### Added — the whole hand, after every hand (2026-12-05)

- The hand summary now ends with **"The whole hand"**: all four hands as they
  were dealt, round the compass from your seat, one row per suit, with Bridge's
  declarer and dummy marked (asked for from play: "a chance to see the whole
  hand after play is over"). Every game, local and online: each seat's cards
  are rebuilt from what it played (`ui/data/handRecap.ts`), since played cards
  are public; it is left out where a seat's cards are still hidden (a remote
  viewer's opponents on a passed-out board). Hearts shows the hands after the
  pass. Covered by `tests/ui/handRecap.test.tsx` (a played-out deal rebuilt
  exactly, Hearts' 52 cards, hidden cards left out, the compass and the
  declarer/dummy labels).

### Changed — Bridge: the dummy sits in its own seat (2026-12-05)

- Once the opening lead is made, the dummy's cards are drawn face-up inside
  the dummy's seat on the felt (north when you declare, west or east when you
  defend), in place of its face-down stack, laid out like a bridge diagram:
  one row per suit, spades first, high cards first. It used to sit in the dock
  above your own hand, where it read as a second hand of yours (Jeff, from
  play). The declarer plays it there on the dummy's turn; the legal cards are
  outlined in gold. It fits the narrow side columns and the phone layout.
  `Table` takes a `dummyPlay` prop in both apps; `BotPanel` an `exposed` hand.
  Covered by `tests/ui/tableShell.test.tsx` (which seat holds the dummy, the
  declarer plays it, a defender cannot, the dock no longer shows it) and the
  Bridge e2e specs.
### Fixed — the deploy of 2026-12-05 failed its bundle budget

- The Settings modal budget is 6 KB gz (was 5). A deployed build inlines
  `VITE_LOBBY_URL`, which put the chunk 0.01 KB over in the Deploy workflow
  while CI, built without it, passed; so the bid explanations and the
  Forcing 1♣ never reached the live site. Covered by `npm run bundle:check`.

### Added — Bridge: what every call means, and the Forcing 1♣ (2026-12-05)

- **Call explanations.** Hover or tap a call in the auction record and its
  meaning shows under the grid ("Stayman: asks for a 4-card major; shows a
  4-card major and 8+ HCP"); with nothing chosen, the latest call is explained
  as it is made, and the contract's bid once the auction ends. The call picker
  explains the call under the pointer before you make it. Artificial calls
  (Stayman, transfers, the strong 2♣ and its 2♦, Blackwood and its answers,
  the forcing 1♣ and its negative 1♦) are alerted: amber, with a "!".
  `bots/bridgeExplain.ts` reads only the calls and the agreements, and follows
  the bidder's own sequences, so a bot's call reads as what it holds.
- **Forcing 1♣ (balanced club)**, a selectable system for your partnership
  (Settings → Game; East-West stay on Standard American, which stays the
  default). 1♣ is forcing: balanced 12–16 with no 5-card major (with 15–16
  only when two suits are unstopped, else 1NT), balanced 18–19, 5+ clubs, or
  4-4-1-4; 1♦ in reply is the negative (0–7); 1♦ opens on 5+ diamonds or four
  in a 4-4-4-1. The holes in the system as first described (long clubs,
  18–19 balanced, 4-4-1-4) are filled the way the Polish Club fills them.
  The bots bid it (`bots/bridgeForcingClub.ts`); the system travels as public
  `BiddingAgreements` on the bot context and the worker request.
- `bench/bridge-systems.ts`: two systems head to head as a duplicate teams
  match, IMPs a board with a 95 % interval.

Covered by `tests/bridgeExplain.test.ts`: 4,500 bot-bid deals (Standard
American, Forcing 1♣, and the two against each other) with every explained
HCP range and suit length checked against the hand that made the call; the
alerts; the Forcing 1♣ on fixed hands.

### Changed — "Play with friends" on the first screen (2026-12-05)

The host had to pick a game before seeing **Play with friends**, and could
not find it. A build with a lobby now shows **Play the bots** / **Play with
friends** above the game grid; choosing friends relabels the grid "pick a
game to play with friends" and the picked game's intro opens with its
friends box already showing. RUNBOOK step 7 adds the dashboard route for the
`ADMIN_TOKEN` secret. Covered by `tests/ui/localUx.test.tsx` (the first-screen
choice, and its absence without a lobby).

### Changed — starting a table with friends, from both ends (2026-12-05)

The first production test called hosting "fussy and confusing", and a walk
through it as a host and as a friend agreed: **Play online** sat below
**Begin** at the foot of the rules (off screen on a phone); the waiting panel
showed two raw URLs with the watch link as loud as the invite, "Seat 1 · 3 of
4 seated", and a second name box; and a friend who opened the invite landed
mid-pass as "Seat 2", never asked their name or told who asked them.

- **Intro:** with a lobby, two equal buttons, **Play the bots** and **Play
  with friends**; the second opens the friends box (how many, your name,
  **create table**) and scrolls it into view. Without a lobby it still reads
  **Begin**.
- **Waiting room:** a headline that counts what is missing ("Waiting for one
  friend to join"), one **send the invite** button (share sheet, else copy),
  and a seat list (you, bots, "Waiting for a friend…", names as they
  arrive). The raw invite and watch links fold under "more"; a set name
  folds into **change your name**.
- **Join card:** a seat invite now carries the host's name (`from`,
  sanitized like a seat name) and opens a card, "Jeff invited you to Hearts",
  with a name field and **join the table** (or **just watch** / **not
  now**). A watch link, or an invite to the table this browser already sits
  at (a second tab), still goes straight in.
- **Settings → Network:** on a deployed build the server, room and mode
  controls fold under "Advanced", under a line saying how to play with
  friends; a local build shows them open as before.

Covered by `tests/ui/localUx.test.tsx` (the two buttons, the friends box),
`tests/ui/seatNames.test.tsx` (headline, seat list, change your name),
`tests/ui/robustness.test.tsx` (join card: join with a name, not now, watch
link skips it), `tests/ui/inviteLink.test.ts` (`from` round-trip and
sanitizing) and the e2e remote and phone specs (which now join through the
card).

### Fixed — Remote mode with no table read "This table isn't reachable" forever (2026-12-05)

Found in the first production test: Settings → Network → Match mode →
**Remote**, pressed before any table existed, switched to remote play with
an empty room URL. The page then tried to connect to nothing and after a few
attempts said the table "isn't reachable", which sent the host looking for a
server fault. Now the Remote button is disabled (with a line saying a table
is needed) until a room URL is set, App stays on the local table while the
room URL is empty, and a saved remote mode with no room loads as local, which
also repairs a browser already stuck there. Diagnostics now carry `page:`
(the page's origin, which the Worker's origin check depends on) and say
`room: (none)` instead of leaving the line out. Covered by
`tests/ui/localUx.test.tsx` (no room: stays local, no socket),
`tests/ui/networkTab.test.tsx` ("Remote needs a room") and
`tests/ui/remoteAppUx.test.tsx` (`page:` line).

### Changed — "report a problem" can go to the host instead of GitHub (2026-12-04)

The first deploy for friends exposed that the repository is private: the
public site's **report a problem** and its tester-guide link opened a GitHub
404 for everyone but the owner. A new build setting, `VITE_REPORT_TO`
(the Deploy workflow passes the environment's `REPORT_TO` variable, `host`
when it is unset), chooses where the report goes: `host` makes the control a
button that copies the report (the issue template with the diagnostics) for
the tester to send to whoever invited them; an email address opens a
pre-filled email and copies the full report too; unset or `github` keeps the
GitHub issue link, and only then does the welcome screen link the tester
guide. Local and test builds are unchanged. Covered by
`tests/ui/reportProblem.test.ts` (`reportTarget`, `plainReport`,
`mailtoUrl`) and the new `tests/ui/reportButton.test.tsx` (each mode).

### Changed — Bridge (Teams) replaces swing IMPs (Bridge plan step 1, 2026-12-04)

Bridge (IMPs) scored every board against zero, so a cold game made counted
the same as a hard one, and the deal decided as much as in raw Bridge. Now
each board is also played at an other table, by bots, with the same cards,
and IMPs go on the difference between the two N-S results (the duplicate
teams game). The variant is renamed **Bridge (Teams)** (id unchanged) and a
match is a fixed number of boards (8 / 16 / 24) rather than a race to a score.

- Engine: `GameDef.referenceTable` (the raw sibling def that plays the other
  table plus a one-line describer), `HandState.reference` (server-only, never
  projected; clients see it only in the scored breakdown), and
  `GameDef.matchLength: 'hands'` (the target counts boards; the leader wins).
  `src/core/reference.ts` plays the other table, seeds its bots from the deal
  (`referenceSeed`), and checks a re-made deal (`isDealOf`).
- Scoring: `bridgeTeamsScoring` (whole IMPs on the N-S difference; with no
  reference it falls back to IMPs against zero and marks the board so).
- Drivers: `InProcessServer` (and so the Worker) plays the other table with
  the Tactician; the sim runner and the Lab rotate the lineup one seat;
  `useMatch` plays it on its own Web Worker (`ReferenceRunner`) while the
  player plays, holds the hand summary until it is in, then re-scores. A
  human's seat at the other table is played by partner's bot.
- UI: the hand summary shows the other table's contract and result and the
  IMPs it was worth; the badge reads "board N of M".
- Lab: `lab/baselines/bridgeImps.json` re-recorded on purpose. Forecaster vs
  Tacticians rose (75.8% to 89.8%: the comparison removes deal luck); match
  shape with four Tacticians is now flat by construction (identical bots at
  both tables tie every board), so those rows read zero. The eight
  `bridgeImps` golden rows (fixtures and tournament) were re-recorded
  (fixed-length matches).
- Tests: `tests/bridgeTeams.test.ts`, `tests/ui/otherTable.test.tsx`, and a
  server test that the reference never crosses the wire. `describeBridgeResult` got its own
  cases after main's coverage job fell below the `src/games` branch floor
  (85.98% vs 87%).

### Changed — Sloppy Seconds seats the Forecaster by default (2026-12-04)

Sloppy Seconds is the only game where the Tactician barely beats Random. In
the Lab, against three Tacticians, a Random seat and a Tactician seat each
take 22% of hands, while the Forecaster takes 47%. In the Arena (duplicate
deals, one seat against three) the Forecaster beats the Tactician by +0.76 ±
0.35 reward units a hand, over 50 deals; the Tactician beats Random by only
+0.14 ± 0.14, over 275 deals. A player who picked the reference game was
facing opponents who play close to at random. The Forecaster costs about 9 ms
a decision (worst 100 ms) in the bot worker. Switching to Sloppy Seconds now
upgrades seats still on the Tactician to the Forecaster, the same way Bridge
picks the Strategist; humans and deliberate picks are left alone. Remote
bot-fill is unchanged (the Tactician, for server CPU). A greedy "maximise
second-place credit now" rewrite of the Tactician's play was tried and lost
to the current heuristic (Arena: revert, −0.12 ± 0.12), so the Tactician
itself is unchanged. Tests: `persistence` (the switch both ways).

### Changed — Euchre bots order up by seat (2026-12-04)

The deep dive flagged the dealer's team winning 68% of hands. Most of that
edge is the rules: the dealer gets the turned card, and a stronger caller
still leaves it at 65% (the Lab, re-recorded). Over a match the deal
alternates, so it is per-hand texture, not a match imbalance. Tracing it
turned up a real bot fault, though. Every seat ordered up at the same 2.5
("two trumps and an off-ace"), and the dealer's partner also credited the
turned card to "our side". So the partner was the maker on 53% of hands, and
round two was reached on 1% of hands. A real table (worldofcardgames.com,
129,164 hands) has those at about 15% and 48%. The new thresholds:

- the dealer counts the card (+1) and picks it up at 3;
- the dealer's partner gets no credit for the card and orders it up at 3;
- the dealer's opponents order up only at 3.5, because ordering up hands the dealer a trump.

Every bot shares the call. Results: +0.128 ± 0.017 points per hand over 3,200
duplicate-paired hands against the old thresholds; the Arena against main
says **keep** (+0.09 ± 0.08, 75 deals), logged in `lab/bot-experiments.md`.
Round two is now reached on 41% of hands. The bench gate's Euchre rows are
within tolerance (68.1% and 46.4%). Tests: `euchre` (a new per-seat order-up
case; the strong-hand case now holds an off-ace). The eight Euchre golden
trajectories that move are re-recorded on purpose (`botTrajectory`), as is
`lab/baselines/euchre.json`.

### Added — skip to the result when you are knocked out (2026-12-04)

A player knocked out of Knockout Whist (in the Lab, seat 0 is out before the
end in 44% of matches) used to watch the bots play every remaining hand at
bot speed and click Continue after each one. A banner now offers "skip to
result": the bots play the rest out with no delay and no per-hand summary,
and the table stops on the final hand's game-over summary. It applies only
while every human seat is out (`humansAllOut`), lasts for that match, and
mutes bot chatter while it runs. `useMatch` gains a `fastForward` option for
it. Tests: `tests/ui/skipToResult.test.tsx` (the predicate, the hook's pace
and stop, the ignored request while a human is in, and the banner through to
the game-over summary).

### Added — Knockout Whist, the eleventh game (W6 Phase 1, 2026-12-04)

Seven cards, then six, down to one; the first trump turned from the stock,
then named by whoever took the most tricks, who also leads; a blank hand
puts you on a dog's life (one card next hand; a trick puts you back in), a
second blank knocks you out; sweep a hand or outlast everyone to win, and the
one-card hand decides it otherwise. Dog's life is on by default (Jeff's call:
a knocked-out human otherwise just watches bots).

The engine seam is small and leaves every other game byte-identical (every
golden trajectory unchanged): `GameDef.dealSizes` deals unequal hands, a seat
holding no cards is passed in turn order and tricks complete without it, the
dealer and the opening lead skip a seat that sits out, `DealContext` carries
the match `aux` and the count dealt, `FirstLeaderContext` the maker, the
trump-selection phase an optional `namer` (must name, any suit), and
`FinalizeMatchResult.winners` ends a match by elimination. Wire v5 (the game
id, `seatsInPlay` on both views, `namer`). UI: a knocked-out seat is dimmed
with an "out" chip; a game with no target presets shows "last one standing"
and hides the target setting. The Tactician names its longest suit.

First Lab reading (`lab/baselines/knockoutWhist.json`): luck 64% (Whist-like),
skill spread 17.7% with Forecaster no better than Tactician, and a large
per-hand edge for the last seat to play (41.5%), which the one-card hands
drive. Over 400 Tactician matches: half end on a sweep before the last hand;
the namer wins the one-card finale 85% of the time (they name their card's
suit); a dog's life is saved 23% of the time; seat 0 is knocked out before
the end in 44% of matches, so a "skip to the result" control for a knocked-out
human is the obvious next UI step.

Tests: `tests/knockoutWhist.test.ts` (the seam on a three-handed Whist; the
deal, turned trump and namer; dog's life, elimination, sweep, last-hand and
tie-break rules; 120 whole matches each end with one winner by hand 7), new
golden trajectories, `pushSize`, the catalog test now requires an entry for
every registered game, and the e2e game smoke.

### Docs — the N-seat plan (W6, 2026-12-04)

`docs/N_SEAT_PLAN.md`: where four seats are baked in (measured per layer),
Phase 1 (a seat can sit a hand out; Knockout Whist at four, dog's life on by
default) and Phase 2 (3–7 seats, proved by Oh Hell and Wizard player counts).
ROADMAP item 8 points to it.

### Docs — a documentation diet (W5, 2026-12-04)

Finished plans and audits moved to `docs/history/` (links re-pointed), the
Windows quickstart to `docs/`, and changelog entries for 2.4.0 and earlier to
`docs/history/CHANGELOG-2.4-and-earlier.md`. The README's hand-kept test list,
test count and bot-strength table are gone (they drifted with every PR); every
test file now opens with a comment saying what it covers, and the bot-strength
numbers sit in `tests/botStrength.test.ts`'s header. CLAUDE.md gains a map of
where each kind of fact lives and an **Evidence** section (arena for bot
changes, Lab for rule changes, the text seat to see a game); the PR template
asks for that evidence. Root-level Markdown: about 540 KB down to about 220 KB.

### Added — the text seat (W4, 2026-12-04)

- `npm run play` (`src/sim/textSeat.ts`, `bin/play.ts`): one seat of any of
  the ten games against bots, in plain text, one decision per command, the
  session kept as JSON. Prompts are rendered from `projectHandFor`, the
  wire's player view, so the seat sees what a player sees: bot moves since
  the last decision, trick winners, the cards received in a pass, the table,
  the hand, numbered legal choices (by number or by name: `qs`, `bid 4`,
  `1nt`, `order up`), and a hand summary (tricks, bids made, hand scores).
  Bridge's declarer is prompted for the dummy; Euchre's left bower is marked
  with the suit it plays as (`J♣(=♠)`), and partnership games count tricks
  as us / them. `--explain` with the
  Strategist shows its search share and average outcome per candidate card.
  Bots draw from a per-decision PRNG of (seed, hand, decision), so a session
  plays the same in one process or one process per move. This is what lets
  an agent playtest a game as a player rather than only through the Lab's
  aggregates.
- Tests: `tests/textSeat.test.ts` (every game plays two hands through text
  and no prompt names a card the seat cannot see; parsing and rejection;
  legal bids; the Bridge declarer plays the dummy; identical replay through a
  JSON round trip; the left-bower mark; team trick counts).

### Added — the Bot Arena (W3, 2026-12-04)

- `npm run arena -- <game> --candidate=<bot> --baseline=<bot>`
  (`src/sim/arena.ts`, `bin/arena.ts`): a duplicate-format A/B. Each deal is
  played with the candidate in a seat (a pair of seats in a partnership game)
  against baseline opponents, and again with the baseline in that seat on the
  same cards and RNG streams; the per-seat paired difference in relative hand
  score is the measurement. Sequential stopping at 3 SE (stricter than 95 %
  because it looks after every batch of 25 deals), 50–1,000 deals, verdict
  keep / revert / no-difference, exit 1 on revert. Measured on 300 deals with
  a 15 %-noisy Tactician as the candidate, pairing shrinks the standard error
  2.2–3.8× (Spades 2.2, Hearts 2.4, Oh Hell 2.6, Whist 3.8): 5–15× fewer deals
  for the same confidence.
- `--baseline-ref=<git ref>` loads the baseline bot from another commit
  through a temporary `git worktree`, so a bot change can be A/B'd against
  itself before the change. `--log` appends to the new append-only
  `lab/bot-experiments.md`, seeded with the three dead ends from the 2.x
  decisions log.
- First readings: in Sloppy Seconds the Specialist is indistinguishable from
  the Tactician over 1,000 deals (+0.017 ± 0.055), though both clearly beat
  Random; the Specialist's two-suit commitment, its only difference, is not
  yet earning its place. A Tactician that plays a random card 15 % of the
  time is not detectably weaker in Spades or Oh Hell over 300 deals (it is
  in Whist and Hearts). The Lab's large Random-to-Tactician gap in those two
  games is then probably mostly bidding, since Random also bids at random;
  unconfirmed.
- Tests: `tests/arena.test.ts` (relative score for plain, low-score and
  partnership games; a bot against itself is exactly zero; revert and keep
  verdicts; two seatings per deal in Euchre; determinism).

### Added — the Playtest Lab (W2, 2026-12-04)

- **`npm run lab`** measures game health per game with bots as players
  (`src/sim/lab.ts`, `bin/lab.ts`): skill (Random, Tactician, Forecaster,
  optionally the Strategist, each against three Tacticians, seat rotated),
  luck (do noisy replays of one deal go to the same seat), seat edge by
  position from the dealer, forced and consequential plays, and match shape
  (length, lead changes, comebacks, wire-to-wire, margin). Each number has
  its n and standard error. Baselines for all ten games in `lab/baselines/`;
  `--check` fails on a move beyond 3 combined SEs and runs weekly in CI
  beside the bench gate (`lab-check`, reported by `bench-gate-report`).
- **What the first run says** (field: four Tacticians): in Sloppy Seconds
  the Tactician wins no more hands than Random (22.1% vs 21.7%; the
  Forecaster 46.9%); in Diminishing Whist the skill spread is 4.3 points and
  65.8% of deals go to the same seat on every replay; Euchre's dealer side
  wins 68% of hands, 44% of its plays are forced and 8.9% consequential, and
  a Forecaster pair wins 45.8% against Tacticians; Wizard matches end with a
  49%-of-target margin. Recorded, not yet acted on.
- Tests: `tests/lab.test.ts` (14).

### Changed — one headless game loop (W1, 2026-12-04)

- **`src/sim/runner.ts` is the one place bots play each other.** `actorOf`,
  `standardRngPool`, `playHand` and `playMatch` replace the separate loops in
  the bench, the test fixtures and the in-app tournament. The bench moved
  over bit for bit (the legacy N=100 table and a Bridge gate run are
  identical before and after), so no baseline moved.
- **Matches are real matches.** The fixtures' `playMatch` and the in-app
  tournament dealt every hand as hand 1 of a fresh match: seat 0 always sat
  left of the dealer, Hearts always passed left and Diminishing Whist only
  dealt 7 cards (GAME_RULES_AUDIT note 31, ROADMAP 7). Now the dealer
  rotates and the hand number advances; a tournament run is a sequence of
  real matches, its stats still per hand. The old numbers flattered some
  bots: Diminishing Whist Tactician vs Random fell from 90% to 43% of matches,
  Whist from 87% to 77%, the Whist Forecaster vs Random from 70% to 53%
  (0.40–0.63 over four seeds), so that bar moves from 45% to 35%, under every
  observed value. The Strategist (80 iterations) vs three Tacticians in Whist
  was "~100%" of matches; over real matches it is 0.40–0.53 (30 matches, five
  seeds), so that test plays 30 matches, not 8 (which spread 0.25–0.50), with
  a 35% bar. The `botStrength` comments and README table carry the new
  measurements.
- **Golden trajectories re-recorded on purpose:** the forty `tournament …`
  rows (real match order and the standard RNG pool); every other row is
  unchanged. Tests: `tests/runner.test.ts` (new: whose turn, the pool's
  seeding, dealer rotation, Hearts' pass rotation and the 7→1 cycle in order,
  the target, determinism, the hand cap), `botTrajectory`, `botStrength`.

### Security — dependency refresh (2026-12-04)

- **`npm audit` is clean again** in the root and in `worker/`. Advisories
  published since 3.0.0 (high: `zod` <4.6.6, `ws` <8.22.3, `undici` 8.x,
  `vite` 8.3.0–8.3.2, `source-map-js`, `sharp`; critical: `cross-spawn` on
  Windows) had turned the PR `audit` job red, Dependabot's grouped PR
  included. Lockfiles only (`npm update` within the declared ranges, then
  `npm dedupe`, re-done on top of the Dependabot groups merged the same
  day, which left `undici` and `cross-spawn` behind); no `package.json`
  range moved. Runtime: React 19.3.1,
  zod 4.6.7, ws 8.23.1, Vite 8.4.1, Vitest 5.1.2. Tests: the whole suite and
  every e2e spec.

### Fixed — signals that were quietly off (W0, 2026-12-04)

- **The weekly bench gate reports every run that does not pass.** As one
  job it took 22–32 min on a hosted runner and hit its 45-minute timeout on
  5 of 9 weekly runs (2026-10-03 to 11-21); a cancelled job skipped the
  `if: failure()` issue step, so nothing was reported. The gate now runs as
  one job per game (`--only=<Game>:`, slowest ~10 min) and a
  `bench-gate-report` job that runs after all of them and opens or updates
  the tracking issue on any failure, timeout, cancellation or missing
  result. CLAUDE.md and README no longer quote a single ~10 min figure for CI.
- **Diminishing Whist and Euchre are measured.** Neither had a bench row or
  a strength test, so a bot change could weaken them unnoticed. Four gate
  rows (Tactician vs Random, Forecaster vs Tactician per game; Euchre's as
  partnership rows), recorded 2026-12-04 at the gate's configuration;
  Diminishing Whist deals hand numbers uniformly over its 7→1 cycle (new
  `handCycle` row option; every other row is bit-for-bit unchanged). The
  baselines record two weaknesses as they stand: a Euchre Forecaster pair
  wins 44.3% against a Tactician pair, and the Diminishing Whist Forecaster
  is level with the Tactician (25.9%). Tests: two `botStrength` cases.
- **Bots wait while the welcome modal is open.** They used to play the
  opening cards behind it, so a first-time visitor who picked a game was
  warned "your current match will be discarded" and offered "Switch to …".
  Test: `e2e/smoke.spec.ts` (fails on the old build).
- **The picker's "coming next" no longer lists Euchre.** The teaser is now
  `COMING_NEXT` in `gameCatalog.tsx`, and `tests/ui/gameCatalog.test.ts`
  fails if it names a shipped game.

## Earlier releases

- 3.0.0 (2026-10-02): [`docs/history/CHANGELOG-3.0.md`](./docs/history/CHANGELOG-3.0.md)
- 2.4.0 and earlier: [`docs/history/CHANGELOG-2.4-and-earlier.md`](./docs/history/CHANGELOG-2.4-and-earlier.md)
