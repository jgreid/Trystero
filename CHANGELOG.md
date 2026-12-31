# Changelog

Notable changes to Trystero, newest first. An entry is a short paragraph or a
few bullets: what changed, why, and the tests that cover it. Measurements and
design argument go in the pull request.

Older releases: [4.0.0 to 4.10.0](./docs/history/CHANGELOG-4.0-to-4.10.md),
[3.5.0 and 3.6.0](./docs/history/CHANGELOG-3.5-to-3.6.md),
[3.1.0 to 3.4.0](./docs/history/CHANGELOG-3.1-to-3.4.md),
[3.0.0](./docs/history/CHANGELOG-3.0.md) and
[2.4.0 and earlier](./docs/history/CHANGELOG-2.4-and-earlier.md).

## 5.3.1 — 2026-12-31

A fix release before the playtest widens: one layout bug on small laptops and iPads, and the review of the
documents and the code that followed 5.3.0. Still wire v20 and no Durable Object migration; the Worker's
code was tidied (the feedback and error-report routes share their gates), so it deploys with the app as
every tag does.

- **In a Bridge auction on a small laptop or an iPad, your own seat strip no longer slides under your hand.**
  The strip (your seat, the dealer mark, the button to your bid card) stood half hidden in two cases. *A long
  name:* the regulars are seated at random, and one with eleven or twelve letters (16 of the 559) broke
  mid-word in its seat at 1024 px ("Frothingha / m"); the taller row pushed the strip 9 px under the cards.
  About one table in forty, in every browser: it is what the browser test "the auction fits one screen at
  1024 × 700" had been failing on, on a retry-and-pass, since 2026-12-29, and it was taken for a Firefox
  flake. *A taller head:* in New York and London the strip stood 11 to 23 px under the hand at 1024 × 700,
  1024 × 768 and 1080 × 740 (an iPad on its side) whatever the names, on a first hand (the "new to this
  game?" line takes a row). Now a name in the row of seats keeps to one line, in every game
  (a long one steps down a size, and is cut short only if that is not enough: `play.css`), and a decision
  taller than the felt has room for is set a step smaller until the felt holds it (`Table.tsx`, `--q`).
  Spades, Euchre and Pinochle were measured at the same sizes: their strips did not move, and their long
  names no longer break either. Tests:
  `e2e/bridge.spec.ts` seats the three longest names at 1024 × 700 in each of the three looks.

- **The Worker's tooling no longer installs a `ws` with open advisories.** Four denial-of-service advisories
  against `ws` 8.0.0 to 8.23.3 reached `npm audit` between 2026-12-30 (clean on main) and 2026-12-31. The table server itself does not use the package
  (a Worker's sockets are the platform's, and `npm audit --omit=dev` in `worker/` was clean); it reached
  `worker/` through Wrangler's local simulator, which pins 8.23.1, and the newest Wrangler still does. An
  `overrides` entry in `worker/package.json` holds it at 8.23.4 or later until Wrangler moves; drop it then.
  The root project already had 8.23.4. Checked: `npm audit` clean in both, the Worker typechecks, and both
  dry-run bundles build.

- **A review of the documents and the code, after 5.3.0.** Nothing a player can see changes.
  - *One of each.* Nine files each had their own guarded way to `localStorage` (and three their own JSON
    read and write): all go through `src/ui/data/browserStore.ts`. Pinochle and Rook had the same auction
    twice, and Five Hundred, Pitch and Bid Whist their own copies of "the last bid is the contract":
    `pointsAuction`, `lastBidContract`, `passedSeats` and `nextCallerStillIn` in `src/modules/auction.ts`
    (the recorded bot trajectories are unchanged). The Worker's feedback and error-report routes share
    their gates (`gatedPost`, `gatedAdmin`), and the two daily pages their end-of-hand beat
    (`hooks/useHandOver.ts`).
  - *A list that had drifted.* The server's Strategist listed a bot's decisions by hand and left three out
    (a claim, a postcard, a call of a sealed bid). Only Bridge seats it, so nothing played differently,
    but a co-operative or sealed-bid game that recommended the Strategist would have fallen to the
    drivers' defaults on a server. `withContext` (`src/bots/types.ts`) is now the one place that lists
    them; `withTemperament` and the server's Strategist are built on it, and `tests/server/serverBots.test.ts`
    holds the two to the same decisions.
  - *Gone.* `plainBridgeBidder` (a second name for `bridgeBidder`), `skatHouseRules`, `skatGameOf`, Skat's
    re-export of `isSuitGame`, and three unused test fixtures.
  - *Documents.* This file keeps 5.x; 4.0.0 to 4.10.0 moved to `docs/history/CHANGELOG-4.0-to-4.10.md`.
    README: the bots paragraph no longer counts eighteen games, the map gains `houseRulesText.ts`,
    `tempo.ts` and `errorReport.ts`, `check` lists `version:check`, a stray comment went back to its
    command, and `bump`, `feedback` and `voices` are listed. The tester kit no longer speaks of `v3.1.x`
    tags, the runbook no longer waits for a way to carry saved progress (Settings → Save is that way),
    the Windows guide points at the README's script list instead of keeping a copy, the UI's map names
    the looks as players know them, the notices name the file the sounds are in, the roadmap no longer
    counts six looks, and the protocol's log table gains `error-report`, `error-admin` and
    `fill-open-chairs`.

- **The coverage job on main stops failing on a slow runner.** It failed on five of the seven pushes to main
  from 2026-12-26 to 2026-12-27, each time on the same tests timing out, never on a coverage floor: the bot
  trajectory record (`tests/botTrajectory.test.ts`) and the two "no bot reads a sealed bid" cases of
  `tests/underTheRoseTable.test.ts`. They take 3 to 5 s plain, but instrumented they took 12 to 21 s on the
  runs that passed (about 15 minutes for the suite) and went past the default 30 s on the runs that failed
  (about 27 minutes: the same image on a host half as quick). The three now carry `budget(30_000)`, the
  helper the other long tests use (four times the figure under coverage), so a slow host no longer fails
  a test that passes. No test was loosened and no floor changed. Not a required check, and it gates no
  deploy.

## 5.3.0 — 2026-12-27

The day's puzzles lead the home screen and a friends' table can play house rules. The Bridge board and
The Muted Horn's lot stand as two large cards with one streak for the set (the daily hands of Hearts and
Spades are now reached from each game's opening page), and the table a player creates plays that player's
house rules, named to everyone at it. Still wire v20; the table server changed (`create-match` takes
`rules`), so the Worker deploys with the app (the `v5.3.0` tag does both). No Durable Object migration.

- **The home screen puts the day's puzzles up front, as one set.** Jeff: "How can we highlight the 'daily
  puzzle'". The "Today" row was a word and four small buttons, and said nothing of what was played. It is now a
  band of two large cards, the Bridge board and The Muted Horn's lot (Under the Rose joins when its beta rules
  settle): a card is filled while its puzzle waits ("Play now") and an outline with the result once played
  ("+3.2 IMPs", "In 2 tries", "Returned"), so what is left to do is the brightest thing on the screen. One
  streak stands beside them, for the set: a day counts when either puzzle was played (`todaysPuzzles` in
  `src/ui/data/today.ts`, read from the results the daily pages already keep; each page's own streak is
  unchanged). No count of puzzles played: the fills say it. The band is a chunk and a stylesheet of its own
  (`TodayBand.tsx`, `styles/today.css`), since the main chunk and the main stylesheet are at their budgets;
  its row keeps its height while it arrives (the main chunk is 0.2 KB lighter for it).
  The daily hands of Hearts and Spades keep their pages, their fields and their friends' boards; their door
  moved from the home screen to each game's own opening page ("Today's hand", `DAILY_HAND` in `IntroStage`),
  and the help page says so. Checked in a browser at 320 to 1920 px wide, each state: the home screen still
  fits wherever it did. Tests: `tests/ui/today.test.ts` (new), `e2e/dailyHand.spec.ts` (the Spades page's door),
  `e2e/daily.spec.ts` and `e2e/hornDaily.spec.ts` (the band's links, unchanged names).
- **A friends' table plays house rules.** A house rule (Under the Rose's
  "A made bid is worth 5" and "A right call pays double", Euchre's dealer's
  partner, The Muted Horn's levels, any game's) only ever reached a table
  against bots: a room's server made its match with none, so a group could
  not try a rule together. Now the table a player creates plays that
  player's house rules for the game (Settings → Game), and says so: the
  friends box names them before the table is made, the waiting table names
  them to everyone who opens the invite, and the score column names them
  through the match (a line that is absent at a table playing the game as
  shipped). Two places that said
  nothing of a rule in play now do, at any table: the game's intro card,
  whose words are the game as shipped ("for 10 and a point a trick"), adds
  what each rule that is on changes, and the hand summary names the rules
  its figures follow. `create-match` takes
  `rules` (only the rules that differ from the game's own, an unknown id
  dropped), the room's issued marker holds them, and the room URL carries
  them, so "Play again" keeps them; a room's address cannot change the
  rules of a room already issued. No wire version change (the match view
  has carried `houseRules` since v7), but the Worker must be deployed with
  the app: an older Worker ignores `rules` and deals the game as shipped
  (its URL then names no rules, so no screen claims otherwise). Two size
  budgets rise by 0.1 KB, both chunks having been at their limits before
  this: the main chunk 74.9 to 75 and the hand summary 12.7 to 12.8. Tests:
  `tests/houseRulesText.test.ts`, `tests/server/houseRulesTable.test.ts`
  (a made bid scores 5 at a served table), the house-rules cases in
  `tests/worker/matchRoom.test.ts`, `fetchHandler.test.ts` and
  `routing.test.ts`, `tests/ui/lobby.test.ts`,
  `tests/ui/houseRulesShown.test.tsx`, and a two-browser case in
  `e2e/remote.spec.ts`.

## 5.2.1 — 2026-12-27

A small release for the tables already playing 5.2.0: Under the Rose gets a second rule on trial ("A made
bid is worth 5", Settings → Game), a take-back no longer gives a free look, a Muted Horn game survives a
reload during its briefing, the Muted Horn's table is tidied, and a regular no longer says you kept clear
of the queen of spades in a match where you took her to shoot the moon. Still wire v20; the table server
changed (a move that shows its player something is final), so the Worker deploys with the app (the
`v5.2.1` tag does both). No Durable Object migration.

- **The match line a regular is given says how often the queen of spades cost the player points.** It said
  "you took the queen of spades in N of M hands", and a hand where the player shot the moon (written "shot the
  moon" on its hand line) was not in N, so a regular could say the player kept clear of the queen when they had
  taken her to shoot. Jeff: "maybe 'never got points from taking the queen'". The line now reads "the queen of
  spades cost you points in N of M hands" and names a moon apart, as the queen taken at no cost (`matchSummary`
  in `src/ui/data/regularsTalk.ts`). Found while checking that a real greeting's claim came from counted facts
  (it did). No prompt changed. Test: `tests/ui/regularsTalk.test.ts`.

- **The Muted Horn's table says each thing once, and the trick has its
  room back.** On a laptop the player's seat carried their own orders and
  the whole table's, a sentence each, which took the trick's row: the led
  card lay over the orders, and the score column listed every order a
  second time and scrolled. Now the felt is the couriers (each seat its
  orders and postcard, the player's own in a sentence) and the trick; the
  column says what the felt does not: what everyone carries, in running
  sentences with the card in the line, and the lot's rule. Its list of
  couriers, its title and its count of lots (all three on the felt or the
  goal bar already) are left to the sheets with no felt beside them (a
  phone's Scores, the hand summary, the daily page). The goal bar says
  "1 of 6 orders met" and the pips, not "1/6" as well; the header drops
  "Target 7" for a sitting (the goal bar counts the lots to go). The
  player's turn mark starts clear of Take back (every game: in the New York
  look on a laptop the two met end to end). An upright tablet takes the
  phone's felt, a row a courier, and a smaller hand (three seats abreast lay
  over one another, and two rows of large cards left no trick in sight).
  Over a phone's hand the table's orders are one short line ("An Ace or a
  2 must win · 7♣ thrown away"), not four, and "Tap it again to play" no
  longer lies over them; in the New York look the offer beside Take back
  says "Send postcard". Tests in `tests/ui/mutedHornTable.test.tsx`: the
  column's sentences and what it marks for hiding, the seat's one line,
  the board with nothing of its own to say, and the goal bar's count said
  without the figure.

- **A take-back is for a slip, not for a look.** Found by an adversarial
  review of the whole tree. A move that showed its player something could be
  taken back and made again: at Under the Rose a call could be made, its
  answer read, and the call taken back to name another number, for free and
  without limit; at Bridge a defender could lead, see the dummy, and take
  the lead back, on the scored daily board too; the same for a kitty picked
  up (Skat, Bid Whist), cards passed to you, and a blind hand looked
  at. A friends' table with nobody else to ask granted the same. Now such a
  move is final, by the free moment after a play, by a solo rewind and by a
  friends' table's ask alike, and it closes the moves before it.
  `toldMover` (src/wire/view.ts) reads it off the seat's own view of the
  hand before and after (a card named that was not, or a call answered), so
  whatever a later game shows a seat is covered without a list. Help and
  STAGE3_PROTOCOL.md say so. Tests: tests/ui/takeBack.test.tsx (a call at
  Under the Rose, the dummy at Bridge), tests/server/takeBack.test.ts.
- **A Muted Horn game reloaded during its briefing is kept.** The saved-game
  check listed the phases a hand can be in by hand and never learned the
  briefing (4.4), so a reload or a closed tab while taking orders or
  signalling dealt a fresh hand. The list is gone (the phase check itself
  refuses what it does not know), and tests/persistence.test.ts now reloads
  every state of every game at every table size.
- Tidying from the same review: an unused helper left `src/modules/mutedHorn.ts`,
  and Under the Rose's header comments say the face-down card. The review
  also played 1.25 million crafted moves against every game (the engine
  refused each with an `InvalidMoveError`, never a crash), checked every
  seat's and spectator's view at every step for another seat's hidden card
  or sealed bid (none), and replayed every game through a save and restore
  at every move (identical); nothing to fix there.

- **Under the Rose: "A made bid is worth 5", a second rule on trial**
  (Settings, house rules; off as shipped). Taking exactly your bid scores
  5 and a point a trick, not 10, so an odd bid gives up less. Chosen from
  the rule experiment (`lab/rule-experiments.md`, 2026-12-25): of
  eighteen test rules it is the one that had more bluffs caught (0.40 to
  0.59 a hand, and 0.37 to 0.52 on fresh deals) with honest bids caught no
  more often than now; "two calls a seat" catches as many bluffs but more
  honest bids too. What the bots cannot say is whether a table still cares
  about making its bid at that price, which is what the trial is for. The
  bots weigh the rule (the bid's worth reaches them through
  `bidding.payoff`'s house rules and the def's scoring). Tests in
  `tests/underTheRoseTable.test.ts`: off by default, 5 and a point a
  trick when on, and played by the bots bid for bid and card for card as
  the test rule the experiment measured.

- **The other fifteen Under the Rose rules, and an Oh Hell control, on the
  rule experiment** (`lab/rule-experiments.md`; `bench/experiments/oh-hell-control.ts`).
  Fifteen rules against the shipped game, 100 deals on each of two seeds,
  35,200 hands: one rule is supported on every hope, **a made bid worth 5
  instead of 10** (bluffs caught 0.40 to 0.59 a hand, +0.19 ± 0.08;
  callers fooled 0.16 to 0.27, +0.12 ± 0.05; honest bids caught unchanged
  at 42 %; odd bids up from 34 % to 50 % of bids). A dearer wrong call
  (two or three stakes) is contradicted: calls fall from 2.05 a hand to
  0.92 and 0.58 and bluffs caught halve. Half stakes, a flat stake of 3 and
  the two "points kept" rules are played card for card as shipped. The
  shipped habits stay settled under all fifteen. The Oh Hell control
  (seven cards, with and without "the bids may not add up", bids the bots
  search): at 400 deals nothing clears the bar; at 4,000 deals (16,000
  hands) the familiar answer is there among Experts, bids made 58.4 % to
  59.7 % (+1.2 ± 0.4) and the dealer's 56.2 % to 59.4 % (+3.2 ± 1.0),
  verdict "the bots support it". The Standard bots do not react at all.
  No test: specs are data.

- **Controls for the rule experiment: Hearts and Spades**
  (`npm run experiment -- hearts-control`, `-- spades-control`;
  `bench/experiments/`): two games people have loved for generations, each
  with a rule change whose effect at the table is familiar, read by the
  same instrument a new game's rules are. Hearts with the jack of diamonds
  (400 deals): the bots play differently on every deal, hands where one
  seat takes 20 or more fall from 36.5 % to 25.3 % (−11.2 ± 6.1) among
  Experts, the moon is unmoved, and the spread of a hand's scores rises
  only among Standard bots (+1.98 ± 0.78). Spades without the sandbag
  penalty (200 deals): overtricks do not move at all (4.02 a hand either
  way), because the bots bid exactly as before and with both contracts
  made the overtricks are whatever was left unbid; the play changed on
  99 % of deals, so the "did the bots notice" line did not flag it. The
  control found a limit of the bots (their bids do not weigh bags), not of
  the rule. So the experiment now **reads the bids apart from the cards**:
  each table reports the share of deals bid exactly as shipped beside the
  share played as shipped, and a variant a spec marks `movesBids` (a rule
  meant to change the bidding) whose bids did not move ends in a fourth
  verdict, "cannot judge yet", instead of a finding. The Spades control
  run again says exactly that. All entries are in
  `lab/rule-experiments.md`; `tests/experiment.test.ts` covers the bid
  share and the new verdict with hand-made rows.

- **Under the Rose's test rules on the rule experiment**
  (`npm run experiment -- under-the-rose-rules --only=right2,calls2`,
  `bench/experiments/under-the-rose-rules.ts`): the eighteen rules of
  `bench/under-the-rose-rules.ts` as variants of one spec, with the counts
  that bench kept by hand (bluffs caught, callers fooled, honest bids
  caught, calls and how often they are right, points the calls move) and
  the Expert's own dials as the habits to settle (never bluffing, bluffing
  often, calling at even money, calling only when sure). Why: those runs
  were not paired deal by deal and their settling was read off by hand; the
  core does both and says when a rule's numbers are only its arithmetic. A
  verdict now reads hopes met on one count and missed on another as a trade
  for people to weigh, not as the bots speaking against the rule. The first
  run is in `lab/rule-experiments.md`.

## 5.2.0 — 2026-12-25

Under the Rose becomes a beta that asks its players one question a hand, the dailies give a result worth
texting and a link to the same deal, and the front page is the nine games played most. Wire v20 (Under the
Rose's face-down card), so the Worker must deploy with the app (the `v5.2.0` tag does both). No Durable
Object migration.

- **Rule experiments** (`npm run experiment -- <spec>`, `src/sim/experiment.ts`,
  `bin/experiment.ts`): one shared way to ask whether a rule change changes
  the game, in place of a bench file per question. A spec
  (`bench/experiments/`) names the hunch, the variants (each a whole
  `GameDef`), the tables, the things to count in a finished hand and what the
  hunch hopes to see. Variants play the same deals with the same random
  streams and are compared deal by deal on two seeds, across every core; a
  rate is the ratio of the sums with a ratio's interval. Why the rest: bots
  tuned for the shipped rules can make a rule look like something it is not
  (a doubled stake at Under the Rose was called exactly as the shipped one),
  so the report says on what share of deals the bots played a variant card
  for card as before, lets the habits a spec offers settle under each rule
  (a lone seat tries each against the table, the Arena's pairing; the table
  takes up what gains; regret is reported; two starts on request) and counts
  again at the settled table, and ends each variant as supported,
  contradicted or "the bots cannot say: try it with people". A table is
  settled only among the habits offered, and the report says that too.
  `--log` appends to `lab/rule-experiments.md`. Two specs: Euchre's
  "dealer's partner can't order up" and Black Maria's moon.
  Tests: `tests/experiment.test.ts` (exact zero for an unchanged variant,
  the Euchre edge on both seeds, results independent of how work is cut,
  ratio counts, settling from one start and from two, the two-seed rule).

- **Under the Rose: a house rule on trial, "A right call pays double"** (off
  by default; Settings → Game). A right call wins twice the stake from the
  player read; a wrong one still costs the stake once. Why: the simulations
  below say it doubles the bluffs caught and the callers fooled, at the price
  of calls deciding about half the hands, and only players can say whether
  that is the game or noise. A friends' table plays the default rules, as
  with every house rule. `ChallengeProtocol.odds` is now asked of the hand,
  the engine stamps what a call moved on its record where that is not the
  stake (`Challenge.pays`, absent as shipped; `challengePays`), and the call
  picker, the goal bar, the summary and the text seat show that sum. The
  bots call from a third sure under it. Tests:
  `tests/underTheRoseTable.test.ts` (off as shipped, pays two and costs one,
  a bot calls sooner), `tests/ui/callPicker.test.tsx` (the wording).
- **Under the Rose: the Expert bluffs a hand in three.** It seals an odd bid
  wherever that gives up under three points of the hand's expected score
  (was one): about one hand in three, where it was one in five. Why: the
  simulations below put the rate where bluffing stops paying near 40 % of
  bids, and at the old rate a bluff was caught about once a match, so there
  was little for a player to catch. Against three Standard bots on the same
  deals the new habit scores +0.06 ± 0.13 points a hand over the old (3,360
  hands), so its strength is unchanged (`lab/bot-experiments.md`,
  `rose-bluff-a-third`). The Lab baselines' one Expert row was recorded
  under the old habit and is inside that interval. Tests:
  `tests/underTheRoseTable.test.ts` ("the Expert bluffs where it is cheap").
- **Under the Rose: test rules played by the real game** (nothing a player
  can reach changes). `bench/under-the-rose-rules.ts` plays the game under a
  named test rule with the engine and the bots of the table: what a call
  wins and loses, the stake's size, calls a seat, the first lead a call may
  come at, what a made bid pays, a bonus for a bid never caught, the hand's
  size. `underTheRoseWith(rules)` (`src/games/underTheRose.ts`) builds the
  game with other numbers; `ChallengeProtocol.odds` says what a challenge
  wins and loses when it is not one for one, and the Rose bots read it, and
  what a made bid pays, from the def. Why: Jeff asked for more detailed
  simulations under different rules while the game is out as a beta. What
  they found is in `lab/under-the-rose.md`, "Test rules, played by the real
  game": the bluff settles near 40 % of bids as shipped, a right call that
  wins two stakes makes the most of the catch, and a costlier wrong call
  ends it. Tests: `tests/underTheRoseTable.test.ts` (a test-rule game stakes
  and scores as told, the shipped game carries no odds, a bot calls less
  when a wrong call costs more).

- **Beta games, and Under the Rose is the first.** A game listed in
  `src/ui/data/beta.ts` wears a "beta" tag on its home tile and its intro
  and, where the build has somewhere to send feedback, asks one question
  after each hand with two or three answers to tap (Under the Rose: could
  you tell what the others bid, was your call a read or a guess, does a bid
  called right feel read or like a toll, did the hidden card matter, how
  does catching a bid out feel, have you bid oddly to set a trap, could you
  tell when a bot was bluffing, is an early call worth its risk, is seven
  hands the right length; at the end of a match, would you play it again).
  A question is asked until it is answered, then the next hand asks the
  next (the place is kept in the browser, `trystero:beta:<game>`). Why: the bench cannot say whether catching a
  bluff is fun, only players can, and a thumb does not say why. The question
  leads the summary's foot in the text's own colour, the thumbs beside it
  (on a phone it stands in for them), and never holds up Next hand. An
  answer is sent at once, with the name of the rules in play
  (`options.rules`: the shipped game's, plus each house rule switched on
  at that table), as `answers` on the feedback entry (`src/wire/feedback.ts`;
  verdict `'none'` when no thumb was tapped, which is not counted as a
  vote); the `?feedback` page and `npm run feedback` count each question's
  answers, and the CSV has them. A second game goes into beta by adding an
  entry, and leaves by deleting it. Fixed on the way: feedback from a table
  of five or six was refused (seats and scores were capped at four), so
  Under the Rose, Oh Hell, Maxwell's Demon and Hearts at those sizes sent
  nothing. The Worker deploys with the app. Tests: `tests/ui/beta.test.tsx`
  (the registry against the catalog and the wire's limits, the turn of the
  questions, the tag on the home screen), `tests/ui/feedbackPrompt.test.tsx`
  (an answer without a thumb, then a thumb and a note on the same entry),
  `tests/wire/feedback.test.ts` (six seats, the answers' bounds and their
  count on the digest). `docs/TESTING.md` has the note to send to testers.

- **A daily result worth texting, and one regular at every daily table.** Two things for friends who play the
  same deal. (1) The text the share button copies was one long line, and the Bridge board's named the
  contract and the score, which tells the next player what to bid. It is now a few short lines with no
  contract, declarer, score or card in them: the standing (IMPs against the field; tables beaten), the tricks
  as a row of squares (Bridge and Spades: green your side's, white theirs; Hearts: white a trick that cost
  nothing, red one with hearts, black the queen's) and a link, "Same deal:", that names the day by its number
  (`?daily&n=19`). Opened on a later day the link deals that day's hand, unscored and unstored, under a
  banner that says which day it is and links to today's; a number that is today's or not a day yet is
  today's deal as ever, so nobody plays tomorrow's hand early. The squares are stored with the result
  (`tricks`, in this browser only; nothing new reaches a server), so results from before have none.
  (2) The names at a daily table were already the same for everyone (drawn from the day's deal); now the
  seat on your left at Bridge, Hearts and Spades is the same regular every day, Vibe, a needler by
  temperament (Jeff: the shared villain is the Needler; the name is a first choice and one constant,
  `DAILY_VILLAIN`). In name only so far: daily seats all play the same even game so the field stays a fair
  comparison. The Muted Horn's dispatch seats partners and has no villain. `src/ui/data/dailyLink.ts`,
  `dailyNames` in `names.ts`. Tests: `tests/ui/dailyLink.test.ts` (new), the share-line cases in
  `dailyBoard`, `dailyHand`, `dailyStreak` and `hornDaily`, and `e2e/daily.spec.ts` (a friend's link).

**Nine games up front, and Bridge opens against a field.** Twelve tiles were a lot to face cold, and the front
page was in the order a stranger might know the games, not the order this table plays them.

- **The front page is nine games** (`FRONT_PAGE` in `gameCatalog.tsx`), the ones played most here, in that
  order: Hearts, Bridge, The Muted Horn, Under the Rose, Maxwell's Demon, Pinochle, Spades, Euchre and Sloppy
  Seconds. Under the Rose comes up from the back room; Oh Hell, Whist, Five Hundred and Skat go behind its
  door ("The back room · 14 more games"). Nobody loses a game: the door stands open for anyone with a record
  at a game behind it, and a filter still searches every game.
- **Bridge's tile opens on scoring against a field (IMPs)**, the scoring the daily board already uses; total
  points is still one choice away on the same page. A player who has used one keeps it (`openingVariant`):
  the tile opens on the Bridge at the table when there is one, else on the only scoring they have finished a
  match of. The tile's "won 2 of 5" now counts matches scored either way.
- Tests: `tests/ui/home.test.tsx` (the nine and their order, the four behind the door, Bridge's opening
  scoring and the rule for a returning player). The Playwright specs that start a game of Whist open the back
  room first (`e2e/backRoom.ts`). The 5.2 note on the home screen says both (`whatsNew.ts`).

- **Under the Rose: one card of your choice face down** (wire v20; the Worker
  deploys with the app). Before the bidding each player looks at their own
  seven cards and turns one face down; only then are the other six of every
  hand laid open. The card stays in the hand and is known to its owner alone
  until it is played. Why: with every card shown a plain bid was caught by a
  call two hands in three, a toll on bidding what you hold; a card hidden by
  the deal ended the toll but made the odd bid a losing one, which leaves no
  bluff to catch; a card the player chooses keeps bids as makeable as before
  (63 %), catches a plain bid 39 % and an odd one 30 % of the time, and keeps
  the player who reads the play 1.2 points a hand ahead of one who only
  counts cards (16 mixes, 300 deals each: `lab/under-the-rose.md`, "The mix
  of hidden cards and hidden bids"). Built as a pass of a new direction,
  `'hide'` (`PassDirection`, `performHide` in the engine): the selection
  becomes `HandState.faceDown`, and `openHands` is stamped then, not at the
  deal. Views leave each other seat's face-down card out of `hands` and say
  only that it is held (`faceDown`; `ownFaceDown` to its owner); a state
  rebuilt from a view, or masked for a bot (`sealedFor`), holds a card back
  in its place. The bots turn down their strongest card three hands in four
  and read the table over four guesses at the cards they cannot see
  (`roseBot.ts`). On screen: the pass picker asks for the card, each other
  seat shows a card back beside its six cards, and your own hidden card is
  marked. Tests: `tests/underTheRoseTable.test.ts` (the step, what each seat
  and a spectator is sent, the card turned up by its play, no bot level
  choosing differently when the other seats' hidden cards change), eight
  `botTrajectory` rows re-recorded on purpose.
- **Under the Rose: a third paper test, of the call and of a penalty suit**
  (`bench/under-the-rose-thorn.ts`, numbers in `lab/under-the-rose.md`; bench
  only, the game at the table is unchanged). Without the call the same seat
  wins 74 % of replays of a deal, with it 44 %: the call is the game. But it
  is made 2.9 times a hand and is right 81 % of the time, and neither a
  dearer wrong call nor one call a table makes it a real guess. A penalty
  suit can be played for (a seat that counts it pays 21 % against 30 %) but
  is mild and leaves the call as it was. A fourth, of how many cards to
  hide and who picks them, measured for the catch, led to the rule above.
- **Under the Rose: the Expert bluffs where it is cheap.** With a card hidden
  the old Expert's odd bids (two hands in five, whatever they cost) lost it
  as much as its calls won: 27.0 % ± 6.2 of 200 matches against three
  Standard bots, where 25 % is even. It now seals an odd bid only where that
  gives up under a point of the hand's expected score, about one hand in
  five: 31.6 % ± 3.2 of 800 matches. That is a lead, and a modest one: among
  bots that search, the edges at this table are fractions of a point on
  hands worth seven, and five other ideas (a more careful call, no odd bids,
  playing to break bids, deeper search, a sharper read) moved nothing
  (`lab/bot-experiments.md`, `rose-cheap-bluff`). Test: the Expert's bid is
  the Standard bot's or one beside it, odd in some hands and not most.
- **The regulars are not equally good at every game.** Jeff asked whether they play equally well whatever the
  game, and then for a cast that does not: each kind of regular (the six the voices already use, drawn from
  the name) has a game or two that does not suit it, and there it plays one level below the table's: an Expert
  seat plays Standard, a Standard seat plays Beginner (`src/bots/form.ts`). The Gambler at Bridge, the Needler
  at Whist and Bid Whist, the Philosopher at Euchre, the Bookkeeper at Hearts and Black Maria, the Quiet One at
  Five Hundred and Bid Whist; the Host is steady everywhere. It is fixed by name and game and reads no score
  or record, so it is not an adjustment to the player; nobody plays above the level chosen; Settings → Bots
  says once that it happens, not who or which. Spared: a bot that partners a person (your partner always plays
  the level you pick), the player's Coach, and every table where the regulars play even (a seeded table, a
  guided hand, the daily boards). The same at a friends' table, where the server's fill bots carry the bot
  below their own (`LocalClient` `lower`), with no change to the wire. Two pairings from the plan were left
  off because one of the two steps did not show in the Arena (the Gambler at Ninety-Nine, the Philosopher at
  Pitch): `lab/bot-experiments.md`, 2026-12-24. Tests: `tests/form.test.ts`, `tests/server/form.test.ts`,
  `tests/ui/form.test.tsx`.
- **A regular's closing line is one thought, not a form.** The first real lines read "stilted and formulaic":
  the Coach was asked for praise, a correction and a challenge in three short sentences every match, and every
  regular for "short sentences, plain words". Now the code picks what tonight's line is about (`closingBeat` in
  `src/wire/regulars.ts`: for the Coach only the correction, or only praise, or the night as a whole, and a
  correction only when the hand lines state something to mend; for the others one hand, the record, the finish
  or a habit), a different subject as the matches go by, and the model is asked for the way a person talks
  across a card table. The line said last time is kept with the notebook (in the browser) and sent back so the
  next does not open or run the same way. The Worker must deploy with the app. Unheard from a real model as
  yet. Tests: `tests/wire/regulars.test.ts`, `tests/ui/regularsTalk.test.ts`.

## 5.1.0 — 2026-12-24

A friend's play of the daily Bridge board beside yours, and Claude at the table behind two switches that are
off. The Worker must deploy with the app (the `v5.1.0` tag does both, and applies Durable Object migration
`v4`). No wire change to the game protocol.

**The post-mortem: a friend's play of the daily Bridge board, beside yours.** The first thing built from the
community proposal (a parlor for groups of friends): the same deal gives friends something specific to argue
about only if they can see how each other played it. The Worker's friends boards keep one more field and must
deploy with the app. No wire change to the game protocol.

- **Choose a friend's name on the board.** Once you have played today's board, each friend's name on a friends
  board is a button, and it opens one dialog (`components/HandCompare.tsx`, a lazy chunk): what the board was
  worth between the two of you in whole IMPs, as at a teams match ("You gained 13 IMPs on Riva"); where the two
  tables parted, in a sentence each ("Trick 1: you led ♥4 where Riva led ♠Q", "You bid 3NT where Riva passed");
  the auction (once when both tables bid alike, else each table's); and both tables' tricks side by side, a row
  a trick, the card led underlined, the winner boxed, and the call and card where the tables part ringed at
  both. Thirteen tricks at two tables stand on one screen of a 1280 by 800 laptop; a phone reads them one table
  after the other.
- **What is kept, and who is sent it.** A Bridge result now carries how the board was bid and played (`play`:
  the calls, then the cards, about 125 characters; `src/wire/handRecord.ts`), in this browser's stored result
  (so Settings → Save carries it) and on the board. The board hands a play back only on today's rows, which it
  has always withheld from anyone who has not played the day's board, so nothing here can spoil a deal. The
  Worker checks the record's shape and stores it; it never plays it. The browser plays it back through the
  engine against the day's deal (`replayRecord`, every call and card through `validateMove`) and refuses one
  that does not fit. Plays are dropped with their results after 35 days.
- **Older results and older apps.** A result stored before this has no play: that friend's name stays plain,
  and when it is your own that is missing, their table is shown alone and the dialog says why. The daily hands
  of Hearts and Spades do not keep a play yet.
- `docs/PRIVACY.md` and Settings → Save's note say the board is sent how you played; `docs/RUNBOOK.md` has the
  deploy note. Tests: `tests/wire/handRecord.test.ts`, `tests/ui/handCompare.test.tsx`, and new cases in
  `tests/worker/dailyLeague.test.ts`, `tests/ui/friendsBoard.test.tsx` and `e2e/daily.spec.ts`.

Claude at the table, behind two switches that are off. The Worker gains two routes and a Durable Object
(migration `v4`) and must deploy with the app; neither route answers until the deployment is given an
Anthropic API key. No wire change.

- **Regulars who remember you (Settings → Bots, off by default; Hearts and Spades against the bots).** When a
  match ends, one regular has the last word on the summary, written by Claude from that match's hands and
  scores, and keeps a notebook about the player: at most ten short lines. The same answer carries the greeting
  that regular gives at the player's next visit, so the greeting is said from the browser's own storage, in the
  speech bubble at the first trick, with no request and no wait. The notebook is kept in this browser only
  (`trystero:regulars:v1`, so Settings → Save carries it), is shown on that seat's card, and each line or the
  whole of it has a Forget button. The server keeps nothing about a player.
- **The cast.** A regular talks in one of six roles read off the same hidden dials as its play (`roleOf` in
  `src/wire/regulars.ts`: needler, gambler, host, quiet one, bookkeeper, philosopher), never named on screen.
  One regular is the player's **Coach**: the first to sit in the Coach's chair (the partner at Spades, the
  regular across the table at Hearts), then that same regular at every game, wherever it sits; the name is kept
  in this browser with the notebooks. The Coach has the last word after every match the player did not win and
  after about half of those they did (the best of the beaten regulars has the rest), and is told what the
  player did well and what the cards show they could have done otherwise. Those plays are counted by the app
  from the tricks, never judged by the model (`misplays` in `src/ui/data/regularsTalk.ts`): at Hearts a point
  trick taken while holding a card that ducked it, at Spades a trick trumped from a partner who was winning it
  with a side card in hand. What he may praise is counted the same way (`goodPlays`: a point trick ducked, the
  queen of spades given away, an opponent's trick trumped), and the match is added up for him in one line
  (`matchSummary`). His character is written kind first, then authoritative, correcting and challenging: he
  holds all the knowledge at the table, so he is considerate to a fault, a courtly and openly fond old gentleman, and the correction stays exact.
  Specific praise, one correction with its fix, and one thing set for the next match.
- **A Claude seat at Hearts (a novelty, off by default).** The player on your left is named Claude and Claude
  chooses its cards: the app sends that seat's own hand, the legal cards and the tricks played, built field by
  field (`seatRequest`), and plays the answer if it is a legal card. The seat's bot has already chosen, so a
  slow, missing or illegal answer costs nothing but the novelty. Its seat card says what plays it.
- **What a deployment spends is capped.** The browser sends facts, never a prompt; the Worker writes the
  prompt (`src/wire/regulars.ts`), holds the key as a secret and meters every call in a `SpendMeter` Durable
  Object: the worst case is reserved before the call and settled after it, one address may use half a day's
  allowance, and past **$1 a day** (`REGULARS_DAILY_USD`) the routes answer 204 and the table goes on with the
  bots' own lines. The regulars speak on Claude Opus 5.6 until the blind test below has chosen, the seat plays
  on Claude Haiku 5.5 (a call a card).
- **`npm run voices`: a blind test of the voices.** The same finished matches (real ones, played by the
  bots) are put to each model and written out as `voices/blind.md` with the models' names hidden and
  `voices/key.json` beside it. `--dry` prints a prompt and the worst cost and calls nothing.
- Settings → Save's privacy note and `docs/PRIVACY.md` say what the two switches send; `docs/RUNBOOK.md` has
  the setup. Tests: `tests/wire/regulars.test.ts`, `tests/worker/regulars.test.ts`,
  `tests/ui/regularsTalk.test.ts`, `tests/ui/seatCard.test.tsx`, `tests/voiceTest.test.ts`.

**A production deploy that landed no longer reads as failed.** The deploy's last step asked the Worker's
`/healthz` at `VITE_LOBBY_URL` only. Since production moved to its own domain, that zone turns a GitHub
runner's `curl` away with 403 though players reach it, so the 5.0.0 and 5.0.1 deploys ran red after the
Worker and the app were both live. The step (`.github/workflows/deploy.yml`) now also asks the Worker's
`workers.dev` address, read from what `wrangler deploy` printed, and passes only when an answer carries the
commit just deployed, so a stale Worker fails it where any answer used to pass.

## 5.0.1 — 2026-12-22

Two tidy-ups after 5.0.0. No wire change.

- **The two testing switches on Settings → Bots sit under a fold.** "Show bot reasoning" and "Show all hands"
  reveal hidden cards and are for testing; an ordinary player met them, marked "(debug)", in the list beside
  bot speed. They are now under "Advanced: for testing", closed unless one of them is on (so a table showing
  every hand still shows why). The fold is the Network tab's own, moved to `SettingsModal/primitives.tsx` and
  shared. The line that warned a hot-seat table about "Show all hands" went with the move: the switch says
  what it does, and the Settings chunk is at its 6 KB budget. Covered by `tests/ui/botLevels.test.tsx`.
- **The daily hand's table has no empty column.** On a wide screen the column beside the felt stood empty on
  the daily Hearts and Spades pages: the seats already carry the hand's figures and one hand has no match
  score, so nothing was left to put there until the first trick. The page now lays out as London does in
  every look (`TableLayout`'s `solo`): the felt takes the width, and the last trick waits behind the header's
  "Scores" button. Covered by `tests/ui/dataView.test.tsx`.

## 5.0.0 — 2026-12-21

Three table looks, each with a job (Paris, New York, London), every dialog fitted to its window by one rule, and
a design review of every screen: each thing said once, at the size it matters. The public address is
`trystero.tearsinrain.ai`. No wire change since 4.10.0; the Worker's dependencies were updated.

- **Dialogs are fitted to the window by one rule.** The hand summary had been cut to each game by hand, and a
  game with a line more than the cut allowed ran under the fold: Under the Rose (a call a line), The Muted Horn
  from lot 30 or so, Pitch, Bid Whist, Duplicate Bridge's field, Skat, and every table of five or six, on a
  1280 × 800 laptop and on tablets. `hooks/useFit.ts` now steps a dialog that scrolls through its own
  `data-fit` levels and only then sets it smaller, to four fifths at most (nine tenths on a phone); a dialog
  that still scrolls there keeps its full size and scrolls. The summary's levels (`styles/summary.css`): lines,
  gaps and chart close up; then the trick chart, now a block of its own, goes under the four hands when the
  score's column is still the long one; and a phone held sideways, which used to scroll for every game, sets the
  score beside the hands and lets the chart go. A phone's "Next hand" stays in reach under a long summary. The
  same hook fits a game's intro (Skat's way in was 56 px under a laptop's screen and 294 px under an upright
  tablet's; the steps now fold for any game they would push the way in off, and the buttons stay in reach
  where a phone's page scrolls) and Settings (Bots, Visual and Save ran a few lines over). Spades' fourteen
  bids on an upright tablet share their frame's width (0 and 13 were cut off at its edges). Measured in the
  three looks at eleven window sizes for all 24 games. With "Less motion" on, Firefox and Safari eased `zoom` over the
  thousandth of a millisecond every element is given, so the fitter read the old size and gave up; it now
  measures with transitions off (found by CI's Firefox and WebKit jobs, whose failures print the boxes).
  Tests: `tests/ui/useFit.test.tsx`, `e2e/fit.spec.ts`.
- **The hand summary says each thing once, at the size it matters.** A review of every game's summary on a
  1280 × 800 laptop for where the space goes against what the player needs. The Muted Horn's orders were the
  smallest thing on its summary and the point of it: each is now one line (the card, a size up and never
  faded; its courier; what was asked; met or lost), the word "wins" is no longer said five times, the trick
  chart is gone (a lot is its orders, not who took how many) and so is "Hand 1" over a lot's name. "Next hand"
  is a button at the right, not a bar across the dialog (a phone keeps the bar under the thumb). Ninety-Nine's
  "bid with" column repeated the whole hand beside it and pushed names into the bids: removed, and the bar
  gives way before a name does. A need at the chart's top is written under its line (it ran into the heading),
  and two needs a line apart (Skat's 61 and 60) are said together (one was printed on the other). Past
  thirteen tricks, or in a narrow chart, a trick's pip is rank over suit (Black Maria's seventeen ran
  together). The moon's note no longer repeats the heading's "shot the moon". Skat's working is set left like
  the sheet above it. Covered by the summary tests in `tests/ui` and `e2e/fit.spec.ts`.
- **The same review, the other screens.** The daily board's line under the header no longer says the dealer
  (marked at the seat) or who is vulnerable (the goal bar says it). The Muted Horn's side board leaves the
  lot's rule to the briefing while the briefing is on the felt, and says it once the briefing has gone. A
  game's pitch on its intro is a size up from a tablet's width (it was the smallest type on the page and the
  reason to play). Settings' hints are set in the face the rest of Settings uses, upright and a size up, not
  small italic serif: the players are mostly older. Hearts' intro and rules no longer shout "ALL" and "LOSES".
- **Three table looks, not six: Paris, New York and London.** A review of all
  six looks on the same hand (desktop and phone) found five of them to be one
  layout in different paint. A look now has to do a job no other look does:
  Paris is the house table (by night or by day), New York the pale drafting sheet,
  London the wide table with no score column.
  - *Shanghai, Berlin and Tokyo are retired.* Shanghai was Paris in other
    colours; Berlin and Tokyo were dark ink on cream paper on the standing
    layout, which Paris by day already is. A save that holds Shanghai opens as
    Paris, and one that holds Berlin or Tokyo opens as Paris with the light
    theme (`sanitizeSettings`). The looks' stylesheet is half its size
    (49 KB to 24 KB before compression) and three web fonts are no longer
    fetched (Big Shoulders Display, Jost, Zen Kaku Gothic New).
  - *A card you may not play stays readable on a light table.* It was drawn at
    35 % strength in every look; on New York and Paris by day it all but
    vanished into the paper and the hand could not be read. There its face is
    now greyed and its rank and suit keep their ink (`data-dimmed` on the
    card; `looks.css`, `parlor.css`). Dark tables are unchanged.
  - *One choice for the table.* Settings → Visual had a Theme (Night, Light)
    and a Table look; the theme changed Paris alone, so beside the other looks
    it was a switch that did nothing. Now one row offers Paris by night, Paris
    by day, New York and London, and a line under it says what the chosen
    table is for. The saved settings keep their shape (`theme`, `look`).
  - *New York: a seat says its bid and tricks.* They were in a ruled table in
    the column, a hand's width from the trick; the seats carry them now, as in
    the other looks, and the column keeps the score.
  - *London: bid and tricks on an ivory inlay.* Dark red on the brass plaque
    was the weakest figure of any look (under 3:1 at the plaque's dark end),
    and "over" and "made" were two shades of wine. On ivory, red is over the
    bid and baize green is on it.
  - *The trick list's columns follow the names.* In four equal columns "You"
    had room to spare beside "Vande…"; a column is now as wide as its name is
    long (`TrickLog.tsx`), and the cut stays only for a name that still does
    not fit.
  - *Take back keeps clear of the player's own seat* as it does of the other
    seats: the slip's placement now counts the viewer's name and bid
    (`TakeBackButton.tsx`).
  - *The hand summary.* A long pair of names turns onto a second line; on one
    it ran under the bid figure beside it.
  Tests: `tests/ui/look.test.ts` (the three looks; a retired look opens as the
  standing table, Berlin and Tokyo by day), `tests/ui/playingCardDimmed.test.tsx`
  (a dimmed card carries the mark the light tables grey it by),
  `tests/ui/comfort.test.tsx` (the table as one choice, each change in one call);
  `e2e/smoke.spec.ts` tells a look by New York's ink and sheet;
  `e2e/mobile.spec.ts` runs its look loops over Paris, New York and London;
  `e2e/a11y.spec.ts` checks New York.

- **The public address is `trystero.tearsinrain.ai`.** Production moved to a
  domain of its own (the Worker answers at `waste.tearsinrain.ai`); the
  `pages.dev` address keeps working beside it. No code changed: links are
  built from the page's own address and the Worker's allowed origins come
  from the deploy's `APP_ORIGIN`. `docs/TESTING.md` and `docs/RUNBOOK.md`
  name the new address. Docs only, no tests.
