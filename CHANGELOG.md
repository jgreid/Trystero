# Changelog

Notable changes to Trystero, newest first. An entry is a short paragraph or a
few bullets: what changed, why, and the tests that cover it. Measurements and
design argument go in the pull request.

Older releases: [3.5.0 and 3.6.0](./docs/history/CHANGELOG-3.5-to-3.6.md),
[3.1.0 to 3.4.0](./docs/history/CHANGELOG-3.1-to-3.4.md),
[3.0.0](./docs/history/CHANGELOG-3.0.md) and
[2.4.0 and earlier](./docs/history/CHANGELOG-2.4-and-earlier.md).

## Unreleased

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

## 4.10.0 — 2026-12-20

A help page in plain words, a short "new since your last visit" note on the home screen, the last two
front-page games fitted to a small phone, and suit signs that follow the four-colour pack. No wire or Worker
change since 4.9.0.

- **"New since your last visit" on the home screen.** A player who comes back
  after an update had no way to learn what had been added short of reading
  this file. The home screen now shows a returning player one short note
  (three or four things, a line each) until they press OK or pick a game; a
  first visit shows nothing. The notes are written by hand in
  `src/ui/data/whatsNew.ts`, newest first, and are tied to the note's own id
  rather than the version number, so a release without a new note shows
  nothing and none can be blocked by a missing one. One new saved value,
  `trystero:news-seen`, in the browser only. Covered by
  `tests/ui/whatsNew.test.tsx`.
- **Bridge opponents bid in styles of their own.** The three bidding styles
  (Standard, the aggressive Dasher, the cautious Anchor: `bots/bridgePersona.ts`)
  sat only at the field's tables; at the player's own table every bot bid
  Standard, so every pair of opponents was the same pair. Now a pair of bots
  bids in the styles its regulars' names draw (`bots/tableStyles.ts`: a bold
  name dashes, a cautious one anchors, an even one is Standard), so the same
  regular bids the same way at every visit and the two opponents may differ. A
  bot that partners a person stays Standard, on the system the player chose.
  Styles move ranges, and Bridge's ranges are disclosed: each call is
  explained with its caller's ranges (`bridgeExplain.ts` reads the same dials
  the bidder does: the opening minimum, preempts, overcalls and doubles, game
  and slam thresholds, sacrifices), and a styled bot's bid card leads with
  where it differs from its system. The seat itself says nothing new. A
  friends' table does the same without a wire change: the server's bots and
  each screen work the styles out from the seat names and which seats are
  bots (`LocalClient`, `RemoteApp`). The daily board, seeded tables and guided
  hands stay Standard. `bench/bridge-bid-audit.ts --style=` and four new
  tables in `tests/bridgeBiddingAudit.test.ts` hold every styled call to its
  explanation; `tests/bridgeTableStyles.test.ts`, `tests/server/tableStyles.test.ts`
  and `tests/ui/bidCard.test.tsx` cover who gets a style, the server's bots
  and the card; `bench/bridge-table-styles.ts` measures what facing each
  pair is worth.
- **A help page in plain words (`?help`).** A new player, and one not at home
  with apps, had the rules of each game but nothing that said how the
  cardroom itself works. Twelve questions with short answers (starting a
  game, playing a card, taking one back, larger text and contrast, the rules,
  table help and bot levels, friends, the daily deals, saved progress, no
  internet, something going wrong, privacy), each naming a control by the
  words on its button. Linked from the home screen ("Help: how it works") and
  from Settings → Save; a lazy chunk (`src/ui/HelpPage.tsx`).
  `tests/ui/helpPage.test.tsx` checks the names it gives against the Settings
  tabs' own words; `e2e/smoke.spec.ts` follows the link there and back.
- **Oh Hell's bidding as dealer and Five Hundred's auction fit a small phone.**
  They were the last two front-page games to run past a 375 × 667 screen (6 to
  36 px and 9 to 46 px, more at the larger text sizes). The dealer's note is one
  line ("Bids add up to 4 of 10, so you may not bid 6"), and a ten-card hand's
  eleven bids stand six to a row, two rows for three (`BidPicker`). In Five
  Hundred misère, open misère, Higher and Pass share one line on an upright
  phone of 360 px and wider, and the call box is padded 8 px (`play.css`).
  Measured with the real fonts: all eleven games 0 px over at Standard, Large
  and Largest. Covered by `tests/ui/tableShell.test.tsx` and a new
  `e2e/mobile.spec.ts` case.
- **With the four-colour pack, a suit's sign off the cards follows the cards.**
  The trump badge and the suits in a bid picker have always had four colours
  of their own: diamonds amber, spades blue. Beside a pack whose diamonds are
  blue (Settings → Visual, four-colour cards) a blue spade on the trump badge
  read as a diamond. With that pack on, diamonds take the blue (each look's
  own) and spades the colour of the text around them; clubs stay green and
  hearts red. In the comfort rules (`COMFORT_CSS`), so nothing changes for a
  player on the red-and-black pack. Stronger contrast and the four-colour
  pack were also looked at in the other five looks (New York, Berlin, London,
  Shanghai, Tokyo) on a desktop and a phone, where before only Paris had
  been: nothing else needed changing. What is left is in ROADMAP.
  `tests/ui/comfort.test.tsx`.

## 4.9.1 — 2026-12-19

The sound set (a tap for a card, a note for a trick either way, two notes for a lost match; sound stays off
by default), and larger text that fits a small phone's table. No wire or Worker change.

- **Larger text fits a small phone's table.** With Largest on a 375 × 667
  phone the table scrolled during the bidding in six of the eleven front-page
  games (Spades by 131 px, Bridge 117, Oh Hell 103, Five Hundred 87, Whist 56,
  Pinochle 38). Three causes, each fixed in the comfort rules that only a
  larger text size loads (`COMFORT_CSS`, `src/ui/data/persistence.ts`; the
  first-paint stylesheet is untouched): the hand took three rows, because the
  row's margins are in rem and grew while the card's width did not shrink
  (the fan is now measured as it is: margins, padding, gaps); the goal bar's
  chip ("YOUR BID") grew onto a line of its own (it keeps its standard size,
  already the largest type on a phone); and the gaps round the hand grew with
  the type. And at every size the exact-bid games' bidding title is "Bid your
  exact tricks" (it was "Bid the exact number of tricks you will take", three
  lines on a phone, 42 px over in Oh Hell at standard size). Measured after:
  nine of the eleven fit at Standard, Large and Largest on 375 × 667, and all
  eleven on 390 × 844; what is left is in ROADMAP. `tests/ui/comfort.test.tsx`.
- **The sound set.** Sound was a tick at your turn and three notes for a won
  match. With sound on (Settings → Visual; still off by default) the table now
  says four things, each one something you would otherwise have to look for: a
  low tap when any card lands, two rising notes when a trick goes to you or
  your side, one low note when it goes against you, and the tick when the turn
  comes to you (a trick you win is the rise and then the tick: yours, and you
  lead). A lost match has two falling notes to go with the win's three. One
  change at the table makes one of tap, rise or low note, never two; a
  take-back and a new deal make none; The Muted Horn, where the table is one
  side, has taps only. Every sound is a few sine or triangle notes made in the
  browser (`src/ui/data/sounds.ts`, fetched only when sound is on; no
  recording is shipped, so nothing to credit), none louder than the tick and
  none in play longer than a third of a second. Which sounds a change calls
  for is a pure function (`src/ui/data/tableSounds.ts`). `data/tick.ts` is
  now `data/sounds.ts`. `tests/ui/sounds.test.ts`.
## 4.9.0 — 2026-12-19

Comfort and reasons to come back: a text size, stronger contrast and a four-colour pack; a second tap before a
call on a touch screen; a privacy note; a daily hand of Hearts and of Spades scored against a field of eight
tables, on the same friends boards as the Bridge board; and Under the Rose, the twenty-fourth game and our own.
Remote play is wire version 19 and the friends boards take a hand's result: the Worker deploys with the app.

- **Rivalries with the regulars.** The three bots who come back every visit
  already kept a count of matches against you; a count is not a story. Each
  record now keeps its run (matches in a row one way; a tie ends it), and
  three places say what it means. A regular's seat card reads "Pig Bodine
  leads 5–2 · you lost the last 3" in place of "2 wins, 5 losses". The end of
  a match adds the one thing it changed between you and a regular: a first
  win ("after 3 losses"), a run ended, the scores drawn level, the lead
  changing hands, three or more in a row; a first meeting is not news, and
  only one line is ever said. And the home page puts the one score there is
  to settle on that game's line in place of its sentence: the regular who has
  beaten you most often in a row (two or more), else the longest series
  standing level. Records kept before this have no run and start one at the
  next match. This browser only, as before; nothing new is stored elsewhere.
  `src/ui/data/rivals.ts` (`rivalryWords`, `rivalryMoment`, `scoreToSettle`);
  `tests/ui/rivals.test.ts`, `tests/ui/matchEnd.test.tsx`.

- **Friends boards for the daily hands.** A friends board was the Bridge
  board's alone; the daily hand of Hearts and of Spades now post to the same
  boards (the same friends, the same link, nothing to set up again), each game
  with a table of its own: today's results once you have played that game's
  hand, the week, and who is still to play. A hand's figure is the field
  tables it beat, a tie counting half, and the Worker works it out from the
  standing it is sent, never from a figure the browser claims. Each game keeps
  its own first-play-of-the-day rule, its own streak and its own waiting list
  (someone who only plays Bridge is not "still to play" Hearts). A result
  carries an optional `game` (`src/wire/dailyLeague.ts`; absent, it is the
  Bridge board's, as every stored result is), kept under its own key in the
  `DailyLeague` object, and `GET …/:code` takes `&game=`. Not the game
  protocol: no wire version change. **The Worker must be deployed with the
  app**: an older Worker refuses a hand's post and answers a hand's page with
  the Bridge table, which the page sets aside (the card says it could not
  reach the board). On a wide
  window the hand's result card stands in columns: the result, the boards, the
  whole hand. `tests/worker/dailyLeague.test.ts`,
  `tests/ui/friendsBoard.test.tsx`.
- **Under the Rose, the twenty-fourth game, and our own.** Every hand lies
  face up and every bid is sealed. Seven cards each, a turned trump, and
  you score 10 and a point a trick for taking exactly your bid, nothing for
  a miss. Because the cards are open, a bid can be worked out from the play,
  and that is the game: once a hand, a player about to lead to any trick
  after the first may **call** another player's bid. The stake is the tricks
  still to play (6 down to 1). Right, the player called pays the caller and
  their bid lies face up; wrong, the caller pays them, and that number is
  struck. So an honest bid is easy to make and easy to read, an odd one is a
  trap for callers and hard to make, and you need the lead to call at all.
  Three to six play; a match is seven hands. It is in the back room (eleven
  games there now), with a rules page, a guided first hand and the text seat
  (`npm run play -- new underTheRose`). Two paper tests came first
  (`lab/under-the-rose.md`): they set the stake and moved a right call's
  payment from the bank to the player read.
  - **Three engine seams, none of them about this game:**
    `BiddingProtocol.sealed` (bids stamped `hiddenBids` from the deal),
    `GameDef.openHands`, and `GameDef.challenge` with the `challenge` move
    (`applyChallenge` in `src/core/engine.ts`; `challengeOpen` and
    `struckBid` in `src/core/types.ts` answer what the table may ask).
  - **Wire version 19** (the Worker deploys with the app): `hands` and
    `challenges` on both views, the `challenge` move, and a sealed bid is
    `null` to everyone but its owner, in `bids` and in the bidding phase's
    own copy, which used to be projected whole. `STAGE3_PROTOCOL.md` also
    gains the v18 note it lacked.
  - **Bots cannot peek.** A driver that holds the whole hand gives a bot
    `sealedFor(state, seat)` (`src/core/botMove.ts`), and the bots
    (`src/bots/roseBot.ts`) work from a public belief about each bid,
    replayed from the cards. Beginner bids its hopes and never calls;
    Standard bids the natural number, reads and calls; Expert also seals odd
    bids and minds what its cards give away. Whole matches at a table of
    four: Standard beats three Beginners 90.3 % ± 4.1 of 200 (even 25 %),
    Expert beats three Standards 38.6 % ± 4.8 of 400
    (`lab/bot-experiments.md`). The Lab's first reading is in
    `lab/baselines/underTheRose*.json` and `lab/under-the-rose.md`.
  - **At the table:** every seat's cards under its name, "Bid: ?" until a
    bid is called or the hand ends, a call offer over your hand when you
    lead ("Call a bid for 4"), the call's result in the goal bar, and a
    summary with bid, tricks and call points a player and one line a call.
    The trick chart in the Data view no longer draws a sealed bid's target.
  - **The guided hand's coach may ask a plainer bot** (`BotHints.coach`,
    read through `coachBot`): here the Standard level, because the Expert
    seals a misleading bid four hands in ten and a first hand should not
    start there. The Rules tab's history budget goes from 13 to 13.5 KB for
    the new entry (13.24).
  - Tests: `tests/underTheRoseTable.test.ts` (the deal, what each viewer is
    told and when, the call's legality and its points, `sealedFor`, no level
    choosing differently when the other bids change, whole matches at three
    to six seats with every bot), `tests/ui/callPicker.test.tsx`, eleven new
    rows in `tests/botTrajectory.test.ts`, and the every-game checks
    (catalog, sources, coach, push size, `e2e/games.spec.ts`).

- **A daily hand of Hearts and a daily hand of Spades.** The first piece of
  the 5.0 plan's return-visit milestone: a reason to open the app on a day
  with no time for a match. The home page's top row now reads "Today" with
  four short buttons (Bridge, Hearts, Spades, Muted Horn), where two long ones
  stood. A daily hand (`?daily=hearts`, `?daily=spades`,
  `src/ui/DailyHandApp.tsx`) is one deal, the same for everyone, played from
  South with three Expert bots; Hearts' pass goes left, right, across and
  nowhere in turn through the week. One hand of Hearts means little as points,
  so the day is scored the way a club scores a board: eight bot tables play
  the same cards with a bot in your chair (two Beginners, three Standards,
  three Experts), and the headline is how many of the eight you beat ("Beat 5
  of 8 tables"). The card shows where that came from: every table's score in
  one row, best first, yours boxed in its place. It keeps a streak, shares a
  line with no card in it, holds a hand in progress across a reload (a look
  and a reload is not a second go) and offers an unscored replay. The field
  is played on the other-table worker while you play (`chairFieldResult`,
  `src/sim/runner.ts`; a `chairs` list on the worker's request), seeded from
  the deal so everyone's field is the same; eight tables take about 15
  seconds on a laptop. Settings → Save counts the daily hands in what it
  saves. `tests/ui/dailyHand.test.ts`, `e2e/dailyHand.spec.ts` (one Spades
  hand is played to its result through the real worker).
- **Comfort: a text size, stronger contrast and a four-colour pack.** Most of
  the people who play are older, and the 5.0 plan's fourth milestone is that
  the table is comfortable for them. Settings → Visual opens with three new
  settings. **Text size** (Standard, Large, Largest) is a step up on the size
  the window already chose: 12 and 25 % on a tablet or wider, 7 and 14 % on a
  phone. The decision pickers and the side column keep their size, because
  they are fitted to the felt (at Largest the bid numbers otherwise ran off
  both edges of a phone); the cards are sized from the window and do not
  change. **Contrast** draws the quiet text tones and the thin rules at full
  strength, in every look, and is on by itself where the device asks for more
  contrast. **Four-colour cards** prints clubs green and diamonds blue.
  The three are written on `<html>` by `applyComfort`
  (`src/ui/data/persistence.ts`) as data attributes and one small `<style>`
  element, before the first paint: nothing was added to the first-paint
  stylesheet, which is at its budget. So that the Visual tab still fits a
  phone's screen, its four switches (Contrast, 4 colours, Less motion,
  Sound) stand two by two as one button each, its rows stand a little closer,
  and the one-line note describing the chosen look is gone. `tests/ui/comfort.test.tsx`.
- **On a touch screen, the first tap on a call says what it would mean.** The
  auction picker explained a call when it was pointed at, and a finger cannot
  point: a phone never saw the meanings (ROADMAP, "What a call would mean, on a
  touch screen"). Where a tap raises a card and a second plays it (the
  default on a touch screen; Settings → Visual → Playing a card), a tap on a
  call now rings it and says what it would mean, with "Tap it again to make
  the call"; a tap on another call moves the ring. On a phone or an upright
  tablet the meaning is a notice over the top of the screen, so the box does
  not grow and the button stays under the finger. With a mouse nothing
  changes. Bridge, Five Hundred, Skat, Pinochle, Rook, Bid Whist and Pitch.
  `tests/ui/comfort.test.tsx`; the phone specs in `e2e/` tap twice.
- **A privacy note.** `docs/PRIVACY.md` says in plain words what stays in the
  browser, what reaches a server and when (a friends' table, a daily friends
  board, a note a player chooses to send, an error report), and who else sees
  a request (Cloudflare, Google Fonts). Settings → Save carries the short
  form and a link.
- **Under the Rose: the second paper test, of what a call should cost.**
  Still not a game at the table. The first test found the proposed call close
  to free money, so nobody would seal an odd bid. `bench/under-the-rose-price.ts`
  makes the calls real (`RoseCallRule` in `src/bots/roseReader.ts`: a right
  call breaks the seal, a wrong one strikes the number, the points move) and
  asks, rule by rule, how often a table would stray if straying were left to
  pay for itself. With the bank paying a right call nobody strays; when the
  seat that was read pays it, the table settles near 45 % odd bids and a call
  is right about four times in five. The proposal's rule changes to that: the
  stake passes between the two players. Numbers in `lab/under-the-rose.md`;
  `tests/underTheRose.test.ts` covers a live call's effects and where its
  points go.
- **Under the Rose: a paper test of a proposed game.** Not a game at the
  table: no `GameDef`, nothing in the engine, the wire or the UI, and new
  games stay frozen until 5.0. Under the Rose would be an exact-bid trick game
  with every hand face up and every bid sealed, where a player on lead may
  call another's bid for a stake that shrinks each trick. Before building it
  the one question was whether a sealed bid can be read from open play at
  about the right rate. `bench/under-the-rose.ts` plays it with a play-out
  search in every chair (`src/bots/rosePlay.ts`) while a public reader
  watches (`src/bots/roseReader.ts`); the rules are
  `src/modules/underTheRose.ts`. The answer, in `lab/under-the-rose.md`: bids
  can be read, but the call as proposed is close to free money and the odd
  bid does not pay, so the call is to be retuned on paper before anything is
  built. `tests/underTheRose.test.ts` holds the fast trick play to
  `modules/trickWinner.ts`, and shows a seat's play does not change with the
  other seats' sealed bids.

## 4.7.0 — 2026-12-17

Every game finished to one standard: twelve games up front and ten in the back room, bots in three levels by
name (Beginner, Standard, Expert) with a real step between them, Euchre's lone hand, seats that say only what
their game is about, and The Muted Horn reviewed as a player (levels, the circuits on its intro, more postcards
for a lot that keeps failing). Remote play is wire version 18: the Worker deploys with the app.

- **Euchre: going alone** (4.7; the one canonical rule the game lacked). Whoever makes trump, by ordering
  up or by naming, may go alone: their partner's cards are set aside unseen and that seat sits the hand out
  (`seatsInPlay`, as a Five Hundred misère's partner does), and all five tricks alone score 4 (three or
  four still 1; euchred still 2 to the defenders). When the dealer's partner orders up alone the dealer
  sits out and the turned card is not picked up. At the table the trump picker has a "Go alone?" switch;
  the goal bar says "You go alone · take 3, all 5 score 4" (or who does, and that you sit out); a seat
  that sits out says "out" once (it said it twice, in every game with such a seat). The Tactician, and the
  Forecaster through it, goes alone with the right bower and the strength of three trumps and a side ace,
  and a lone maker draws trumps from the top: a pair that goes alone beat the same pair that never does in
  59.5 % ± 1.5 of 4,000 matches (alone in 10 % of hands; 44 % marched, 4 % euchred; sweep in
  `lab/bot-experiments.md`). Matches are shorter for it: 12.4 → 10.5 hands (`lab/baselines/euchre.json`
  re-recorded for that one metric). **Wire version 18**: `alone` on the `orderUp` and `name` calls,
  `loners` / `alone` on the trump-selection phase; deploy the Worker with the app. Re-recorded on purpose:
  five Euchre rows of `tests/botTrajectory.test.ts` and the gate's `Euchre: Tactician vs Random` (68.1 →
  76.3 %). Tests: `tests/euchre.test.ts` ("going alone"), `tests/ui/goingAlone.test.tsx`,
  `tests/ui/goalLine.test.ts`. Rules text, the intro's fifth step and the sources page say it.

- **The Standard bot at Maxwell's Demon beats the Beginner** (4.7, the bot ladder). It won 33.5 % ± 4.6 of
  400 matches against three Beginners and now wins 83.1 % ± 3.7 (even = 25 %); the Expert still beats it
  (92.5 % ± 8.2 of 40). Two causes: the Tactician went on taking tricks after its bid was made, and it bid
  2.3 tricks on thirteen to fifteen cards where it took 4.1. It now ducks once its own bid is made (Oh Hell,
  Romanian and Contract Whist gain a little by the same rule: 71 %, 81 %, 60 %), and in Maxwell's Demon bids
  a trick for every five or six cards held. The Arena had read the old bot as worse than the Beginner
  because it dealt the last round of a series (fifteen cards, no trump) in 97 deals of 112: a fixed series
  is now cycled over its own length (`priorFor` in `src/sim/arena.ts`). Re-recorded on purpose: nineteen
  `tests/botTrajectory.test.ts` rows (Oh Hell, Contract Whist, Wizard with a Tactician) and four weekly-gate
  baselines in `bench/empirical-ladder.ts` (three Wizard rows, `OhHell: Strategist vs Tactician`: the
  opponent got stronger). Lab baselines for the four games still match. Numbers in `lab/bot-experiments.md`.
  The rest of the ladder was then counted in whole matches, with no code change: the Standard bot is a
  step above the Beginner in Ninety-Nine (46.5 % ± 4.9 of 400, even 33 %) and Diminishing Whist (43.2 %,
  even 25 %), and the Expert above the Standard in Pitch (76.5 % ± 5.9 of 200) and Pinochle (57.5 % ± 6.9).
- **The Muted Horn's intro asks the level** (the play-test review: Jeff chose "A level choice on the intro"). Beginner (two
  postcards each) and Expert (two for the table, a letter more) were two switches under Settings → Game, where a player
  stuck on a lot would not look. The intro now asks "Level?" with Beginner, Standard and Expert and says what the one in
  force changes; it sets the same two house rules, so Settings and the intro always agree. `GameDef.levels` names sets of
  house rules, easiest first; a game without it shows no such choice. A friends' table still plays the defaults. With a
  line more on the page, the five steps start folded where they would put Begin under the screen (measured before the
  first paint, this game only), a returning table's pitch gives way below a laptop's window, and the circuits take two,
  four or seven to a line by the window's width: Begin is on the page from 768×1024 up; a phone scrolls to it, as it did.
  Tests: `tests/ui/introCircuits.test.tsx`.
- **The Muted Horn's intro shows the seven circuits** (the play-test review: Jeff chose "show the circuits on the intro").
  "From?" offered the start, where the table stood and the furthest lot, and the circuits' names were seen nowhere but the
  daily dispatch. For a table that has cleared a lot it now lists the seven circuits by name with the lots cleared in each
  ("3 · Lying low, 5 of 7"); a circuit not reached is named and shut. A circuit starts where the table stands in it, else at
  its first lot, and one line under the list says which lot that is and offers the other. The list takes the room of the
  five steps, which stay folded under their line for a table that has played (on a phone the pitch gives way too, and
  only the circuits reached and the next are listed), so the way in is on the page at 1024×768 and up and within a
  thumb's scroll on a phone, as before. `GameDef.coop.stages` gains `groups` and `nameOf`; a game without groups keeps the
  three choices. The saved place can now say every lot is cleared (`reached` one past the last), so the last circuit reads
  seven of seven. Tests: `tests/ui/introCircuits.test.tsx`, `tests/ui/mutedHornTable.test.tsx`.
- **The Muted Horn: a lot that keeps failing is dealt with more postcards.** A lot was dealt again without end, and the late
  lots clear four or five deals in ten with bots, so runs of failures are ordinary and nothing offered a way on. After three
  failed deals of a lot (`RELIEF_AFTER`, counted by the sitting's `attempts`), it is dealt with one more postcard for each
  courier, two more where the table shares them, and one for the whole table on a lot that allows none, until it clears; the
  orders are the lot's own. The briefing says why ("Three deals of this lot have failed, so now each player may send two
  postcards"), the summary of the third failure says the next deal has more, and the button during play reads "Send another
  postcard" once one is on the table. `CoopState.relief` carries the fact to the table; the daily dispatch (three tries) never
  reaches it. On a phone the offer of a postcard no longer covers a seat when the seats' rows reach the hand: it shares the
  line Take back is on. The bots send a second postcard where a hand
  allows two (this, and the Beginner level): on their turn in the first trick, by the same list as the first, since the round
  before the lead asks each courier once. Forecaster tables, four players, 100 deals a lot: lots 28, 29, 47, 48, 49 clear
  61, 72, 34, 30, 36 as usual and 65, 79, 53, 36, 42 eased (+8 ± 6 points over the 500); the shared and silent lots 30 to 35
  go from 57 to 63 on average (`lab/muted-horn.md`). `bench/muted-horn.ts --attempts=3` measures a lot as it is then dealt. Tests: `tests/mutedHorn.test.ts`
  (allowance at each level, shared and silent lots, same orders, the count reset on a clear) and
  `tests/ui/mutedHornTable.test.tsx` (the summary line).
- **The Muted Horn, reviewed as a player (play, words and every screen size).** Driven through more than 30 hands at three, four
  and five players on phones, tablets and a desktop. What it found and fixed:
  - *Your own orders were under your hand on a phone.* A seat holds a courier's orders and postcard, and three or four
    of them in two columns stood taller than the felt on a 393×660 screen: the trick and the player's orders lay under
    the cards. On an upright phone each courier is now one row across the felt, in playing order; the player's orders
    ride on the hand (a copy in the dock, `.t-dock-orders`), as they do on an upright tablet, where the trick's cards
    lay on them; the offer of a postcard sits in the felt's corner instead of taking a line; a postcard in a phone's
    row says one word ("lowest"). On a 375 px felt beside the score column the orders keep clear of Take back.
  - *A numbered letter said more than it asks.* No. 1 must come before No. 2, not before every letter, but seats said
    "wins 7♠ first" beside a free letter (Carbon copies, The blackout, The procession, The ledger, The estate). Beside
    a free letter a numbered one now names the letter it is tied to ("before 7♣", "after 7♠"); with every letter
    numbered it says first, second, third, at the seats and in the player's own sentence alike (`markTurn`).
  - *Nothing said what a new kind of order asks on a touch screen* (the meaning was a hover title). The briefing now
    says each kind in a line the first time the player meets it, and again while that lot is being retried; the kinds
    they know wait behind "What the orders ask" (`orderKey`, `OrderKey`; the kinds met are kept under
    `trystero:orders-met`).
  - *Words.* A seat with a turned-up letter says "wins the first ♣ led"; a lost count, split shift or roll call names
    the couriers and the numbers; "Lot 49" is said once; "went to you" mid-sentence.
  - *Circuit 2 at five players.* Measured again on 200 deals a lot, Forecasters in every chair: 82, 70, 69, 62, 80,
    72 and 56 %. Its two troughs lose their extra order at five. Carbon copies (lot 11) is two letters, one First,
    under its card-alone postcards: 62 to 78 % [71, 83]. The chain letter (lot 14) set a First beside a turned-up
    letter, which the postmarks do not count; it is two letters, one First and two postcards for the table: 56 to
    75 % [69, 80]. A test keeps postmarks out of any lot with a turned-up letter or a bundle. Four-player deals are
    unchanged, so the daily dispatch's record stands (`bench/horn-daily.ts --verify`: 733 of 736 picks have a
    clearing line, none is without one, three unsettled).
  `tests/ui/mutedHornTable.test.tsx`, `tests/mutedHorn.test.ts`; the review and what is left are in the pull request.

- **Bots come in three levels by name: Beginner, Standard, Expert; Knockout Whist has one** (4.7, the report
  card: Jeff chose "Three levels by those names" and, for Knockout Whist, "One level, back room"). Settings →
  Bots listed seven engines by their internal names (Novice, Saboteur, Tactician, Specialist, Forecaster,
  Strategist), two of them test bots that lose on purpose, and the same name meant a different strength from
  game to game. A seat is now Human, Beginner (the Novice), Standard (the Tactician) or Expert (the game's
  own expert: the Forecaster, the Strategist at Bridge); the test bots are not offered, and a seat an old
  save left on one shows it under its own name until it is changed. A seat's card says "Expert bot", not
  "Forecaster bot" (`levelName` in `strategyMeta.ts`). At Knockout Whist the Arena found no step between the
  bots (400 deals), so the choice is Human or "Bot" (`oneBotLevel`): a saved seat keeps the engine it had,
  which plays no differently. No saved setting, wire value or engine changes. Tests:
  `tests/ui/botLevels.test.tsx`, `tests/ui/seatCard.test.tsx`.

- **The home screen opens on twelve games; the other ten are in the back room, one tap away** (4.7, the
  report card: Jeff chose "Twelve up front, as proposed"). Twenty-three tiles at once asked a new player to
  choose among games they had never heard of, in type the fit loop had shrunk to hold them. The front page is
  now Hearts, Spades, Euchre, Whist, Oh Hell, Bridge, Five Hundred, Pinochle, Maxwell's Demon, Skat, Sloppy
  Seconds and The Muted Horn (`FRONT_PAGE` in `gameCatalog.tsx`), set at full size; "The back room · 10 more
  games" opens the rest on the same screen (`BACK_ROOM`). A filter chip still searches every game, and the
  back room stands open for a player with a record at one of its games: nobody's own game is put behind a
  door. Duplicate Bridge (IMPs) is no longer a tile of its own: Bridge's page asks "Scored?" with "Total
  points" and "Against a field (IMPs)" (`VARIANT_OF`, `variantsOf`; `IntroStage`'s `onChangeGame`). No game
  id, saved match or remote table changes. Tests: `tests/ui/home.test.tsx` (twelve up front, every game
  reachable, the filter and the door, Bridge's two scorings); `e2e/games.spec.ts` reaches all 23 through the
  door.

- **The Muted Horn's briefing fits a phone, and the hand is drawn once.** On a 440×796 iPhone the postcard round
  ran up to 92 px under the screen: the choice of a postcard drew the hand a second time over the hand, and while
  another courier decided a panel repeated what the seats and the goal bar already said. The choice now is the hand
  (every card in its order, what the postcard would say under each, the Horns dimmed) and the fan under it is not
  drawn; the repeating panel is not drawn on a phone unless it holds an order for the whole table; in play the dock
  sits closer under the felt; Take back no longer lands on the viewer's own orders; and "No order of your own" is one
  line. Measured at 440×796 over five deals of lot 1: no scroll in four, 36 px in one while Take back takes a dock
  line beside a seat two lines tall. `tests/ui/mutedHornTable.test.tsx`.
- **A seat says only what its game is about (the 4.7 report card).** Pinochle's seats showed "meld 120" all hand:
  the meld is on the plate while it lies on the table and leaves it when the first trick is turned (the goal bar
  keeps both sides' meld). Rook's seats counted each player's own points, which nobody plays to in a partnership:
  the goal bar's two side totals stand alone until the hand is over. Sloppy Seconds' seats counted tricks, which
  score nothing there, and now say nothing.
- **Skat counts the card points for you at every level.** The running count ("you have 34 of the 61 you need",
  the defenders' total, each seat's points) was a Beginner aid; Pinochle and Rook already showed theirs to
  everyone, and Jeff chose the same for Skat: the game is in the play, not in adding to 120. The verdict chip
  ("Made it", "Set it!") follows the count. `tests/ui/skatGoal.test.ts`, `tests/ui/pinochle.test.tsx`,
  `tests/ui/rook.test.tsx`.

## 4.6.1 — 2026-12-16

The Muted Horn made plain: your own orders in sentences at your seat, a postcard that looks like one, guest
orders in the first two circuits, no two lots that come to the same thing, and a hand summary that fits its window.

- **The Muted Horn's first two circuits are not all letters.** Lots 1 to 14 asked for one kind of thing, "win this
  card", with postmarks from lot 8. Five of them now bring an easy form of a later order: a card to throw away
  (lot 3, Return to sender), a roll call (5, Payday), a letter nobody has seen (9, General delivery), an exact count
  (12, Piecework) and a courier who wins nothing (13, The decoy). Circuit 2 runs in the order of its measured clear
  rates; the slope at four is 98 % down to 71 % (lab/muted-horn.md, "Guest orders"). The daily dispatch's picks for
  those lots' dates from 2026-12-17 were recorded again (`bench/horn-daily.ts --lots=`).
- **Orders that come to the same thing are dealt as one thing.** With three letters, "first and last" and "No. 1,
  No. 2 and last" both mean first, second, third; with two, a First, a Last and No. 1, No. 2 all mean one before
  the other. Three lots of the old circuit 2 were one lot at four players, and five were at five. The dealer now
  writes a forced order in its plain form (`plainMarks`), The audit and Bookends are gone (the chain letter closes
  the circuit), and a test holds every circuit to seven different sets of orders at three, four and five. At five
  the marked lots carry two letters and a second order of another kind (three marked letters cleared 46 to 61 %).
- **A lot's postcard rule is said in plain words.** "Tonight a postcard says how many cards of its suit you hold,
  not where the card stands" is now "This lot, your postcard shows one card and how many of that suit you hold. It
  does not say whether the card is your highest or lowest"; the shared, doubled and no-postcard rules likewise
  (`postcardRuleText`; `tests/mutedHorn.test.ts`, `tests/ui/mutedHornTable.test.tsx`).
- **The Muted Horn's hand summary no longer scrolls.** The whole-hand panel set its type from the window's height
  for hands of a name and four suits; the horns are a fifth line, so at 1280×800 the dialog ran about thirty pixels
  over and showed a scroll bar with everything in view. `HandRecap` now tells the stylesheet the lines of the tallest
  hand (`--t-deal-lines`) and the type is set in proportion. In Berlin the viewer's orders keep clear of Take back,
  and a postcard in a seat's block drops "I hold" to fit. Covered by `tests/ui/handRecap.test.tsx`.
- **The Muted Horn says what each courier must do, and a postcard looks like
  one.** Jeff, playing it: it was not clear what each person, himself
  included, had to do in a round, and what a courier had told the table
  looked like an order. A player's own orders were "7♥ No. 1" in the facts
  line, which a phone does not show, so on a phone they were nowhere. Now the
  viewer's own seat writes them out on the felt at every width ("Win the
  trick with 7♥ as letter number 2", "No order of your own: help the
  others"), with what the whole table carries under them; the other seats
  and the column say "wins 7♦ second" where they said "7♦ No. 2"; and a
  postcard is cream paper with a stamp, tilted, in the sender's hand ("I
  hold 9♠ my highest"). The facts line no longer repeats the orders in play.
  A player holding more than one order can still push a phone's hand down
  by a line. `tests/ui/mutedHornTable.test.tsx`.
- **The goal bar's chip stays on one line.** Found by the 4.7 report card
  (every game played for a hand on a desktop and a phone): in Euchre at
  1280 × 800 the chip "They made it" broke into three lines over the trick
  bar, beside a long goal sentence. The no-wrap rule was in the phone block
  of `play.css` only; it now applies at every width, and the chip moves to
  the next row whole. `tests/ui/momentChip.test.ts`.

## 4.6.0 — 2026-12-16

Solid ground, the first step to 5.0: progress can be saved and restored, solo play works with no network, a page
that breaks says so, and the browser tests run on Firefox and Safari's engine. With it, what would have been 4.5:
Wizard is Maxwell's Demon, the Bridge IMPs field sheet and scorecard, six new orders in The Muted Horn, and the
version in one command.

- **A page that breaks says so, anonymously.** Nothing told us when the app
  broke in someone's kitchen: there was no `error` or `unhandledrejection`
  handler, and the crash screen's Report button needs the player to act. Now
  an uncaught error, an unhandled rejection or a render that threw is sent
  to the Worker (`POST /api/errors`): the message and the top ten frames,
  the build, local / remote / daily, the game, the user-agent and the window
  size. There is no field for a person: no id, no name, no IP stored;
  `scrub` reduces any URL to this site's file path or a bare host and blanks
  player ids, since a room address is an invitation and an id is a seat. A
  page sends at most five reports and never the same break twice; a browser
  extension's errors, "Script error.", layout chatter, cancelled requests and
  chunk-load failures are not sent. **Settings → Network → Error reports**
  turns it off; a build with no lobby sends nothing. The Worker keeps one
  row per distinct break with a count (a second instance of `FeedbackLog`:
  no new binding or migration), read on the `?feedback` page or `GET
  /admin/errors` with `ADMIN_TOKEN` (docs/RUNBOOK.md "Error reports"). The
  reporter loads on the first break, so the first paint pays two listeners.
  `src/wire/errorReport.ts`, `src/ui/data/errorReports.ts`;
  `tests/worker/errorReports.test.ts`, `tests/ui/errorReports.test.ts`.

- **Solo play works with no network, and an update waits to be taken.** The
  site was a manifest with no service worker: on a train or a plane it did
  not open, and after a deploy an open tab's lazy chunks were gone from the
  server. The build now writes `sw.js` (`src/ui/sw.js` under one generated
  line listing the bundle; `offlineWorker` in `vite.config.ts`, no new
  dependency). It keeps the page, the icons and every file under `assets/`
  (about 1 MB over the wire, fetched after the first paint; an update fetches
  only the files whose hashed names changed) and caches the web fonts as
  they are used. A new version does not take over an open page: a line at
  the foot of the screen says "A new version of Trystero is ready. Your
  match is kept." with **Update** and **Later** (`UpdatePrompt`), and the
  page reloads once the player takes it; a tab back in view checks for a
  new version at most once an hour (`src/ui/data/offline.ts`). Tables with
  friends, the lobby, friends boards and feedback still need the network
  and are not touched by the worker. `tests/ui/offline.test.tsx` (a first
  install is not an update; offer, take, one reload; the hourly check);
  `e2e/offline.spec.ts` (one visit, network off, reload: the site opens, a
  game is dealt, a card is played, a dialog never opened before opens).
  Every other Playwright spec blocks service workers.

- **Progress can be saved and restored.** Everything a player has earned
  lived in one browser's localStorage, under a dozen keys: a new phone, a
  cleared browser or Safari's seven-day eviction lost the lot. Settings →
  Save (a lazy tab) saves those keys as a file or as a code to paste
  (deflated where the browser can, base64url), reads either back, says what
  the save holds, and on **Restore it** replaces this browser's progress and
  reloads. Per-room player ids are left out: a seat is not progress, and a
  pasted id would hand a friend the seat. The save is written again as the
  page leaves, because a bot's next card would otherwise save the old match
  back over it (found by the browser test). The app also asks the browser
  to keep its storage (`navigator.storage.persist`): silently where the
  browser decides by itself, behind a button in Firefox, which asks the
  player. `src/ui/data/backup.ts`; `tests/ui/backup.test.tsx` (what a backup
  carries and never carries, file and code round trips, refusals, the tab's
  flow) and `e2e/persistence.spec.ts` (a file saved mid-match restores the
  match in a browser that has never seen the site).

- **The rules text left `GameDef`.** Every game's rules in prose (21 KB, read
  by one page of one dialog) rode in the def, so it was bundled into the
  first paint and into both workers. It is now `src/games/rulesText.ts`,
  keyed by game id (a game without an entry does not compile) and a function
  of the table size where the size changes the words; the Rules page loads
  it as its own chunk (`RulesProse`, 8 KB). Gzipped: the bot worker 53.40 →
  45.54 KB (it was at 100 % of its budget), the reference-table worker
  61.44 → 53.56, the games chunk on the first paint 21.77 → 14.90; the
  Cloudflare Worker loses the same text. Budgets unchanged: the room is the
  point. No wording changed. `tests/rulesText.test.ts`: every game has its
  text at every size it plays, sized games say what the size changes.
- **A game's intro copy is off the first paint.** The pitch and the numbered
  steps of all twenty-three games (20 KB) rode in the main chunk with the
  catalog, though the home index shows only a name and a tagline and a saved
  table shows neither. They are now `src/ui/data/gameCopy.tsx`, loaded with
  the intro page (itself a lazy chunk, fetched as soon as the home index is
  up) and the Rules tab. The main chunk: 74.80 → 65.43 KB gzipped, of a
  74.9 KB budget it had filled. No wording changed. The intro tests wait
  for the page (`findByRole`), as a player's browser does.
- **A Bridge board's IMPs show their working.** A friend's report came down to
  "how the result is displayed and explained": the summary of a Duplicate
  Bridge (IMPs) board said "0.2 IMPs to N-S against the field" under a
  contract three down, listed the other tables with nothing to say which
  result was yours or what each was worth, and one line gave those IMPs "to
  defenders" when the declaring side had earned them (a field board fell
  through to the wording for a board scored against zero). The summary and
  the daily card now carry a field sheet (`FieldTable`, `fieldSheet` in
  `ui/data/fieldResults.ts`): one line a result, best for you first, your own
  line among them, with the number of tables, the score and the IMPs that
  comparison makes, and their average at the foot, which is the board's
  figure. It is read from the viewer's side, so an East-West seat at a
  friends' table sees its own scores. The score sheet and the side column say
  how the sides stand against the field, signed ("+0.2", "−5.7"), where they
  showed each side's gains as two running sums ("0.2" against "5.9", which
  read as points the opposing pair had made); the engine's scores are
  unchanged. The sheet's column reads "board", not "hand". The rules, the
  intro card and the daily card's note say what an IMP is in plain words
  ("your score less each table's"), drop "IMPed" and "teams match", and say
  that a contract going down can still gain. Tests: `tests/ui/fieldSheet.test.tsx`.
- **A scorecard for a match scored in IMPs.** Asked for with the above ("an
  improved scoring report for bridge IMPs"): the Data view's score sheet for
  Duplicate Bridge (IMPs) was two columns of running sums. It is now the card
  a player keeps at a duplicate (`ImpScorecard`, `ui/data/impScorecard.ts`): a
  line a board with who was vulnerable (you, them, both, none), the contract
  and how it went, your score in points, the IMPs against the field and the
  running total, and the same card closes the match-complete summary in place
  of the last board's trick chart. The hand log keeps each scored hand's
  breakdown for it, and the Data view's score line draws the standing against
  the field. A local match only: a friends' table keeps no hand log yet. To
  keep the size budgets, the Bridge breakdown and the partnership score pad
  load as chunks of their own. Tests: `tests/ui/fieldSheet.test.tsx`.
- **A card played in the moment a friends' table restarts is no longer lost.**
  The first run on Safari's engine found it: after the server restarts, Safari
  can take seconds to report the closed socket, the table still reads "live",
  and a card played then went into a dead socket. Nothing answered it, so the
  seat waited five seconds and the player had to play again. On the reconnect
  the table now sends an unanswered move again when the server's state shows
  it never arrived (the same check the queued move already used); one the
  server did apply is not repeated. Covered by two cases in
  `tests/ui/remoteMatchReconnect.test.tsx` and by a new browser test in
  `e2e/remote.spec.ts` that delays the close by 1.5 s in every engine.
- **The browser tests run on Firefox and on Safari's engine too.** Every
  Playwright spec ran on Chromium alone, and the people who play are mostly
  on iPhones and iPads. `playwright.config.ts` gains `firefox`, `webkit`
  (desktop Safari) and `mobile-safari` (iPhone 13 metrics on WebKit, running
  `e2e/mobile.spec.ts`), and CI runs one e2e job per engine so a Safari-only
  failure is named as one. The nightly flake census stays on Chromium.
  WebKit on a Linux runner is Safari's engine, not Safari on a phone:
  `docs/TESTING.md` still asks for reports from real devices.
- **The Muted Horn: six new kinds of order, three old ones made to bite, and
  the 49 lots laid out again.** Asked for after the review: the choices put to
  Jeff one at a time (the Postmaster barred from the first trick and the
  last; Horn I must carry a letter; a blind lot's lie low to a courier with
  no Horn; the turned-up letter built and the sealed order dropped; the
  whistle and the bundle; a slope from about 90 % down to 35 %; one more
  letter at three), and then "add even more types of tasks and make
  interesting challenges at the right level of difficulty".
  - **New orders** (`src/modules/mutedHorn.ts`, each judged a second time by
    the solver). *The whistle*: every letter delivered within N tricks. *The
    bundle*: two cards of one suit in two hands, and one courier must win the
    one trick that holds both. *The turned-up letter*: it names a suit, the
    first card LED in that suit is the letter, and its courier must win that
    trick, so nobody leads the suit carelessly and nothing is hidden from
    anyone. *The dead drop*: a named card of 6 or more must be thrown away on
    a trick led in another suit. *The split shift*: taken by two couriers,
    who must end level on tricks and not on none. *The roll call*: every
    courier wins at least one trick. `Task` gains `also` (a second card) and
    `suit`; both ride in the public co-op state, so the wire version stands.
  - **Three orders that asked almost nothing.** The first trick failed 3 % of
    the time because the Postmaster, who leads it holding Horn IV, took the
    order: the Postmaster may no longer claim the first trick or the last
    (unless every other courier lies low). Horn I "must win a trick" also
    failed 3 %: it must now win a trick that holds a letter, and the letter
    must still reach its courier, so Horn I's holder has to take a letter in
    a suit they can run out of. The errand is dealt in the open to the
    courier who holds Horn I (`Task.held`; the bots' sampled deals seat the
    card there), one letter always lies in another hand, and the last letter
    unclaimed is kept for that courier: without that, a quarter of the deals
    at four and three in five at five left Horn I's courier no letter and
    could not be won (`bench/muted-horn-ceiling.ts` found it). Lost property
    left 8 deals in 100 with no line: a blind lot now deals its lie low too, to a courier with no Horn
    (failing that, the one whose best Horn is lowest).
  - **The lots.** Still 49 in seven circuits; the circuits keep their names.
    Five lots left (The summons, The smudge, Power of attorney, Stakeout, The
    last tail) and five came in (Roll call, The hollow tree, String and brown
    paper, Poste restante, The night desk); several moved within their
    circuit so each circuit runs downhill. With the search in every chair
    at four (100 deals a lot) the circuits clear 88, 81, 73, 65, 59, 47 and
    40 %, against an aim of 88, 80, 72, 63, 55, 47 and 38; Lot 49 clears 38 %
    [29, 48]. Five players were brought to the same slope lot by lot
    (`lettersAt`, `extrasAt`, `whistleAt`); three stays easy (76 % over the
    campaign) although 38 lots carry more letters there. Rates by lot and
    size, and the check that no lot deals a hand that cannot be won, in
    `lab/muted-horn.md` ("The second layout").
  - **The bots** read the new orders by rule (`mutedHornBot.ts`): who must
    win a trick led in a suit still to turn up, when a bundle card may go,
    Horn I kept for its holder's own letter, a dead drop thrown at the first
    chance, a split shift kept level. The whistle is left to the search.
  - Tests: `tests/mutedHorn.test.ts` judges each new order on tricks written
    out by hand and checks the deal (a bundle from two hands, a split shift
    to two couriers, the blind lie low, the Postmaster's bar, Horn I's
    errand dealt to its courier with a letter left for them, and the sampled
    deals seating Horn I there);
    `tests/mutedHornSolver.test.ts` now picks one lot for every kind of order
    in the campaign, so the solver's copy of a new rule is held to the
    engine's as soon as a lot uses it. The tests name lots, not numbers.
  - **The daily dispatch's record of vetted deals** (`PICKS`,
    `src/ui/data/hornDaily.ts`) was made for the lots as they were, so it is
    recorded again for all 736 dates (`bench/horn-daily.ts`: the picks were
    cleared 4,434 times of 5,888 by tables of Forecasters; `--verify` finds
    no pick without a clearing line and three unsettled). Days already played
    keep their stored results.
  - Size budgets raised (`bin/check-bundle-size.ts`), for a ruling: the bot
    worker 51.9 to 53.6 KB and the reference worker 59.9 to 61.6 (dealing
    and judging six more orders, and their rules text), The Muted Horn's bot
    kit 6 to 6.4 on a line of its own, and the main chunk 74.7 to 74.9 (the
    goal bar's few words for each new order; the catalog line was shortened
    and the words tabled first, which was not enough).

- **The version, in one command.** `npm run bump -- minor` (or `patch`,
  `major`, or a number) sets the version in every place that states it: both
  `package.json`s, both lockfiles at both entries, the deploy commands in
  the protocol spec, the runbook, the tester kit and the roadmap's first
  line, and turns this file's Unreleased into the dated release. It was a
  hand-kept list of a dozen edits, and 4.3.1 shipped with a lockfile one
  release behind. `npm run version:check` holds every one of those places to
  `package.json` and is now a step of `npm run check`; after a bump the
  script also names any tracked file that still carries the old number, so
  a place nobody listed is seen at the next release. It writes files only:
  the tag, which is the production deploy, stays a person's.
  `tests/bumpVersion.test.ts` bumps a copy of the repository's own files and
  runs the check over the tree as it is.
- **The playtest feedback can be read as a page.** The thumbs and notes
  testers send were readable only as tables in a browser tab or as CSV. The
  `?feedback` page has **copy summary**, and `npm run feedback --
  --host=https://<worker>` prints the same thing from a shell: the totals, a
  row per game and per build (was that thumbs-down before the fix?), then
  every note with its table, score and settings, thumbs-down first
  (`feedbackDigest`, `src/wire/feedback.ts`). The shell reader takes the
  admin token from the environment only, refuses to send it over plain http
  to another machine, and only reads. A tester's note is kept to one line
  with its markup defused, and the per-browser ids are left out.
  `tests/wire/feedback.test.ts`, `tests/feedbackCli.test.ts`.
- **Wizard is Maxwell's Demon.** "Wizard" is its publisher's trademark, and a
  public table should not trade under it. The game keeps its rules and takes
  a name from this table's own book: Maxwell's Demon, after the sorting
  demon of the Nefastis Machine, and its four cards that always win are
  Demons (a **D** in the corner; Jesters stay Jesters). The Rules tab still
  says whose game it is and links the publisher. Nothing a browser has saved
  is lost: the game's id and the cards on the wire are unchanged, so
  matches in progress, records and friends' tables carry over.
  `tests/ui/maxwellsDemon.test.ts` reads every player-facing text of the game
  for the old name.
- **The runbook says how to cut a release and how to move to a custom
  domain** (`docs/RUNBOOK.md`), including what does not follow a player to a
  new address: everything their browser has saved.

- **The tests' coverage budgets take effect.** 4.4.2 made every fixed test
  budget four times as long under coverage, and the coverage job on main
  still failed on the same test at the same 60 s: `budget()` looked for
  `--coverage` in `process.argv`, and a test runs in a worker whose argv does
  not carry it (so `botStrength`'s factor in 4.4.1 never applied either).
  `vitest.config.ts`, which runs in the main process and does see the flag,
  now sets `TRYSTERO_COVERAGE=1`, and `budget()` reads that. Checked with a
  probe test: `budget(1)` is 4 under `vitest run --coverage` and 1 without,
  where `process.argv.includes('--coverage')` is false in both.

## 4.4.2 — 2026-12-15

The daily dispatch, a lot of The Muted Horn a day; its bots and lots after a review from the other side of the
table, and the coverage job green on main again.

- **A test's time budget is four times as long under coverage, in one place.**
  The coverage job (pushes to main only) went red again on the merge of the
  Muted Horn review: "the rules clear the first circuit far more often than
  chance" took 113 s instrumented on the CI runner against a fixed 60 s (23 s
  plain). It is the second of its kind in a day (Euchre's pairs, 4.4.1), so
  every fixed budget in the engine's tests now goes through `budget()` in
  `tests/fixtures.ts`, which multiplies it by four under `--coverage`
  (`botStrength`'s own factor of two is gone). No assertion changes: a budget
  catches a hang, it does not time the code.
- **The daily dispatch: one lot of The Muted Horn a day** (`?daily=horn`,
  "Today's Muted Horn lot" on the home screen, beside the Bridge board). The
  same lot, cards and orders for everyone, at a table of four with three
  Forecaster couriers. A co-operative hand has no score to set against a
  field, so the day is scored like a crossword, by the tries it took: the
  table has three at the same deal, and the result is "delivered at the first
  (second, third) try" or "returned to sender". A failed try shows which order
  was lost and deals the same cards again; the other hands stay hidden until
  the day is settled, when the whole hand is shown. The week has a shape: the
  weekday picks the circuit (Monday the first, Sunday the seventh) and the
  week picks the lot in it, so seven weeks walk all forty-nine lots. A hand in progress survives a reload and a failed try is counted
  the moment it fails, so neither a peek nor a reload is a free try. The
  result card has the streak (days played, the Bridge board's rule), a share
  line that names the lot and the tries and no card, and an unscored replay.
  **Every day's deal was vetted.** Dealt blind, a deal is too often a dead
  one: of the first 49 dates' first deals, a table of four Forecasters
  cleared 8 in none of eight plays (210 of 392 plays cleared in all, 54 %).
  `bench/horn-daily.ts` plays each date's deals in turn, eight times each,
  and records the first that the table cleared often enough for its weekday
  (6 of 8 on a Monday down to 2 of 8 on a Sunday); the record (`PICKS` in
  `src/ui/data/hornDaily.ts`, 736 days to 2028-12-18) is read, never worked
  out on the page, so a change to the bots cannot change a day's deal. On the
  picked deals the bots cleared 4,232 of 5,888 plays (72 %); every date met
  its weekday's ask, 515 of 736 with its first deal. `--verify` then solves
  each pick with the hands open (the review's solver): 735 have a clearing
  line and one was not settled inside the budget (a deal the bots cleared). Both daily pages now sit
  behind one small lazy door (`DailyRoute`), which with two redundant spans
  cut from the home screen's footer pays for the new link in the main chunk
  (74.69 KB before, 74.61 after, budget 74.7). Tests:
  `tests/ui/hornDaily.test.ts` (the weekday's circuit, the seven-week walk,
  the recorded pick, the words, the share line, the streak's days) and
  `e2e/hornDaily.spec.ts` (the home link, an order surviving a reload, a
  failed try counted, a settled day's result and replay).
- **The Muted Horn, reviewed from the other side of the table.** Asked for: "a
  focused adversarial review ... validate that the play balance is good and
  the bot performance is at least comparable to a capable human". The
  measurements are in `lab/muted-horn.md` ("The review"); what changed:
  - **Lost property could not be cleared on three deals in ten.** The lot
    deals its letters blind and leaves one courier free, who must take the lie
    low; when that was the Postmaster the hand was lost at the deal, since
    Horn IV takes the trick it is played in. The blind deal starts at the
    Postmaster when a lie low is on the table (`dealOrders`): 29 impossible
    deals in 100 become 8 (`tests/mutedHornSolver.test.ts`).
  - **The search bots ask whether a hand can still be cleared, not only
    whether their rules clear it.** The Forecaster and the Strategist play
    each choice out on sampled deals with the orders' rules in every chair;
    those rules, shown all four hands, clear three deals in four of those that
    can be cleared. A play-out that fails now asks an open-hands solver
    (`src/bots/mutedHornSolver.ts`) if any line is left, and a card that keeps
    one scores half a clear. A table of Forecasters clears 67.4 % of 1,920
    deals against 58.2 % on the same deals (+9.2 ± 2.3). A hand takes about
    half a second of thought where it took a fifth.
  - **Quiet Horns says what it means.** "No trick may be won by a Horn" left
    the reader to work out that a Horn always takes its trick, so nobody may
    play one, and that the lot is cleared by finishing before somebody must.
    The rules, the order card and the line that explains a loss say so.
  - **A ceiling for every lot.** `bench/muted-horn-ceiling.ts` solves each deal
    with the hands open: the share with a clearing line, the deals with none,
    and (`--blunders`) the move after which a bot table had none left. 99 % of
    deals at three, four and five players have a line.
  - The solver keeps its own copy of the orders' rules, on bit masks;
    `tests/mutedHornSolver.test.ts` replays its lines on the engine and checks
    its verdicts against an exhaustive search on the engine's reducer.

- **The coverage job's floor for the game definitions is met again.** With
  its timeout fixed in 4.4.1 the job ran to the end and failed on what the
  timeout had hidden: branch coverage of `src/games/**` was 86.59 % against a
  floor of 87 %, since the three new games arrived. The suites that play
  hands never reach a definition's edges, so `tests/gameDefEdges.test.ts`
  reads them: a deal handed a pack too short for its nest, kitty or turned
  card says so (Rook, Bid Whist, Euchre); the seat on the dealer's left leads
  when no contract stands (Pitch, Pinochle, Bid Whist); Skat's race in card
  points for each undertaking (61, 90 with schneider announced, none in a
  null or with every trick undertaken) and its session in words; The Muted
  Horn's hand size at each table, its match lengths in words, the lot a
  campaign starts from clamped to one that exists, and what a postcard says
  under each rule. On the fast tests alone the figure goes from 85.9 % to
  90.1 %. No floor was lowered.

## 4.4.1 — 2026-12-15

- **Secret and provenance screening, now that the repository is public.**
  Asked for: "implement whatever secret and copyright screening are best
  practices".
  - **Secrets.** A `screen` job in CI runs gitleaks over every commit on every
    branch and tag, on each pull request and push (`.gitleaks.toml`; built at
    a pinned version from the Go module proxy and cached, so no third-party
    action runs). The whole history, all branches and every pull request's
    head were scanned before it went in: 399 commits with a diff, no secret
    (the two matches were RFC 6455's sample WebSocket key in the runbook,
    now allowlisted). `.pre-commit-config.yaml` offers the same scan before a
    commit; `SECURITY.md` lists what guards the repository and what to do,
    in order, if a secret is ever committed.
  - **Licences and credits.** `npm run provenance:check`
    (`bin/check-provenance.ts`, part of `npm run check` and of the `screen`
    job) reads both lockfiles and fails on a dependency whose licence we
    cannot ship (shipped code must be permissive; a build tool may also be
    MPL or LGPL), on a shipped package, image, sound or font file that
    `THIRD_PARTY_NOTICES.md` does not name, and on a Google Fonts family it
    does not credit. Its first run found the notices three looks behind:
    seven of the ten web fonts were not credited.
  - **Notices.** `THIRD_PARTY_NOTICES.md` now lists all ten fonts, the icon
    files and the synthesised sounds, says what The Muted Horn does and does
    not owe to The Crew, that only names are borrowed from Pynchon, and whom
    to tell if something here is yours. `CONTRIBUTING.md` says what a new
    game, asset or dependency owes it.
  - Tests: `tests/checkProvenance.test.ts` (the licence rules, SPDX `OR` /
    `AND`, uncredited assets and fonts, and this repository's own lockfiles).

- **The hand summary's two halves are in proportion: the deal a compass three hands tall, the sheet a size
  down.** From play, over a Hearts summary in New York: "the whole hand use of space is quite poor,
  especially with the huge font in the panel to the left". Beside the score the four hands stood two tall in
  17 px type at the top of a column whose lower half was empty, next to names of 24 px and totals of 35.
  The two columns now share the width nearly evenly (1.12 to 1); the deal is partner over, you under and the
  others at the sides, filling the column's height, in type as large as the width and the window allow
  (`HandRecap` gives the columns' width in ems, so Pinochle's twenty-card hands are a size down and never over
  their neighbour); three at a table are two over and you under. The sheet's type is a size down (a name
  1.15 rem, a figure 1.22, a total 1.5; lines 2.75 rem), and a long line under a name (Rook's "took 110 of the
  85 bid, the nest with the last trick") turns under it: on one line it pushed the score over the hands. A
  short window (under 780 px) keeps the compass two hands tall. Measured without scrolling at 1280 × 800,
  1366 × 650, 1024 × 768, 1440 × 900 and 1080p in Hearts, Spades, Bridge, Pinochle and Rook. Tests: one in
  `e2e/mobile.spec.ts` (the compass's four places, the deal's type beside the sheet's, no scroll). The dotted
  rule under a seat's name moved from the element to `play.css`: the main chunk stood 12 bytes under its
  budget on main, and a change of chunk names alone took it over.
- **A card in play lies toward the seat that played it.** Asked for on New
  York's Hearts: "E-W cards in the middle of the table with N a little higher
  and S (me) an equal amount slightly lower ... more natural to the eye in
  terms of associating the player with their card". The row of cards under
  the seats keeps its order (west, the far seats, your own, east); the far
  seats' cards now stand a quarter of a card up, your own the same step down,
  and west's and east's on the line between (38 px each way at 1280 × 800;
  before, only your own card was set low). At a table of three the two rows
  in use stand in the middle. `play.css` (`--drop`); `e2e/mobile.spec.ts`
  asserts the three levels and the equal steps at 1280 × 800 and 820 × 1180
  in three looks.

Three things the 4.4.0 play-through listed as left, done after the tag:

- **The deploy's own bundle check passes again, and CI measures what the
  deploy measures.** The 4.4.1 merge failed the Deploy workflow's "Build the
  UI for staging" step: built with the lobby address and the report button
  compiled in, the main chunk was 74.74 KB against a 74.7 KB budget, while
  CI's build (without them) had measured 74.69 and passed. Staging stayed on
  4.4.0. Take back no longer watches the trick for cards landing (it moves
  only when it appears or the dock changes size, as its own note says it
  should, so it is never moved from under a finger), which brings the chunk
  to 74.66 KB as deployed; and CI's build step now sets `VITE_LOBBY_URL` and
  `VITE_REPORT_TO` as `deploy.yml` does.
- **Bot-strength tests keep their budgets under coverage.** The coverage job
  timed out on "euchre: a Forecaster pair beats a Tactician pair" (136 s
  against a fixed 120 s; v8 instrumentation about doubles the run). The
  file's wall-clock budgets now double under `--coverage`, as the config's
  own do (`BUDGET_SCALE`).

- **The cards just picked up are marked.** After taking Rook's nest, Skat's
  skat or the kitty in Five Hundred and Bid Whist, the bidder chose what to
  lay away from one sorted hand with no way to tell the new cards from the
  dealt ones. Each new card carries a "new" tag in the discard tray until it
  is laid away or the discards are done (`TrumpPicker`: the pick-up puts the
  cards last in the hand, noted before the first discard;
  `tests/ui/rook.test.tsx`).
- **Skat's summary is on one screen on a laptop and a desktop.** Its three
  lines of working pushed the trick chart 40 to 80 px under the fold at
  1280 × 800 and 1920 × 1080: the sheet's rows, the gaps and the chart give
  way for them (`summary.css`, Skat only). Skat's game name, bids and
  figures, and The Muted Horn's "exactly N" buttons, are set in the
  table's own face, not the monospace the 4.3 audit removed everywhere
  else. "3 laid away" in Skat's goal bar is "3 points laid away".
- **The Muted Horn on small phones and at five couriers.** The goal bar's
  "0 of 3 orders met" is left to the pips beside it on a phone, so the
  lot's name has the line. Where neither corner of the felt is free (five
  couriers, or a 320 px window), Take back takes the dock's first line,
  beside "Send your postcard", and stays there for the hand so the cards do
  not move as a trick fills. Under a picker on a 320 px phone the
  heading starts below the slip (it was squeezed to a word a line).

## 4.4.0 — 2026-12-14

Three new games and a table drawn around the cards. Rook (Kentucky Discard),
Skat and The Muted Horn, an original co-operative game with a campaign of 49
lots, make twenty-three; the wire version goes from 14 to 17 with them, so the
app and the Worker deploy together, as a tag does. The cards in play are the
largest thing on the table and sized to the hand under them, Bridge's dummy is
a hand of cards in its own seat, a decision (the bid box, a pass) is laid on
the felt, and the hand summary is one score sheet. Tempo joins nerve and aim
among the things a regular's name decides. 4.4.0 in both `package.json`s, the
runbook, the protocol spec and the tester kit: after merging,
`git tag v4.4.0 && git push origin v4.4.0` deploys production.

- **A play-through of the three new games before the tag, and what it found.**
  Asked for: "review everything and make sure we're fixing all the issues and
  putting our best foot forward with the new games". About a hundred hands of
  Rook, Skat and The Muted Horn were played in a browser (as bidder and as
  defender; desktop, a tablet both ways up, phones from 320 × 568; the six
  looks; a friends' table), with a check at each decision for anything off the
  screen, cut short or lying on something else.
  - **Skat's summary gave the declarer the viewer's tricks.** Under a Null
    that came home it read "Platt took 7 tricks": each seat's breakdown carries
    that seat's tricks, and the sentence read the first seat's. It reads the
    declarer's own line (`tests/ui/skatSummary.test.tsx`).
  - **Skat's goal line asks for what is wanted.** With the skat in hand it
    still said "name your game"; it says "lay two cards away" until they are
    laid (`tests/ui/skatGoal.test.ts`).
  - **Rook's four colours fit a phone.** "Green Yellow Red Black" in a row ran
    off both sides of a 390 px screen; below 640 px they are two rows of two.
    In the auction record a dealer who is also the bidder ("S · D · BID") no
    longer breaks its column heading over two lines.
  - **An order's card is a card in every look.** New York, Berlin and Tokyo
    strip the box from a figure in a seat, and took the face off the small
    cards there too: in Berlin's black blocks a black letter was an empty
    outline. `MiniCard` is left alone (`.t-mini`), in an order, a postcard and
    a shown hand.
  - **Take back keeps off what the table is saying**, in every game. Its
    corner of the felt is free at a table of four, but a trick of five on a
    phone ran into it, and a tall picker (a postcard, Skat's games) lifted it
    onto the turn chip. The slip is measured as it appears (`Slip` in
    TakeBackButton.tsx; never as cards land, which would move it from under a
    finger): on a card of the trick, a seat's words or the goal bar it takes
    the felt's other bottom corner, and over an open picker with neither free
    it steps into the dock's own corner.
  - **The label under a trick card keeps to the trick's row.** The row kept
    22 px for it, less than the line at a tablet's type, and "Led" lay on the
    seat below: on the player's own order card at The Muted Horn with three
    at 1024 × 768.
  - **A friends' table on a phone has a header that fits.** "Trystero ·
    Remote" ran under the buttons. The phone keeps the wordmark and the live
    light, the session menu is set like the other buttons, and "Back to
    local" is inside it.
  - **The first-run question is one line on a phone** ("First time?"): "New
    to The Muted Horn?" took three, out of the felt.
  - **A pass is "pass" where the bids are numbers.** A phone's line of the
    bidding so far read "E P" in Skat and Rook: Bridge's shorthand, kept for
    Bridge.
  - `tests/describeBid.test.ts` names Skat among the games whose bids it
    reads (it already read them; The Muted Horn has no auction).
- **Component tests render the narrow layout whatever jsdom answers.** jsdom
  31.2 (a minor bump) implements `matchMedia` for a 1024 × 768 window, so two
  pass-picker tests on main rendered the wide table's layout and failed
  looking for "3 of 3 chosen". `tests/ui/setup.ts` pins `matchMedia` to no
  match, the environment those tests were written in.
- **A long name at a table of six on a tablet keeps to its seat.** The layout
  test for six seats at 1024 × 768 failed about one run in sixty: the
  regulars' names are drawn afresh for each table, and a twelve-letter one
  ("Spongiatosta") was wider than a 110 px seat. A name there is one line
  inside its seat with the seat's full width (6 px padding), cut with an
  ellipsis only where a look's lettering is too wide (Berlin, New York).
  `e2e/mobile.spec.ts` now measures with the longest name in every seat, so
  it no longer depends on the draw.
- **Skat, the twenty-second game.** Asked for: "Let's do Rook, Skat, and
  something like The Crew". Germany's national game, by the International Skat
  Order: three players, 32 cards, ten each and two to the skat. The bidding is
  in numbers from 18, middlehand to forehand ("hold" or pass), then rearhand to
  the survivor; the declarer takes the skat and lays two cards away, or plays
  Hand, and names a suit, a Grand (only the jacks are trumps) or a Null (no
  trumps, lose every trick). The jacks are the top trumps, the ten ranks under
  the ace, and the declarer needs 61 of the 120 card points. A game is worth
  its base (♦9 ♥10 ♠11 ♣12, Grand 24) times matadors plus one for the game,
  Hand, schneider, schwarz and their announcements; Null is 23 / 35 / 46 / 59.
  Won, the declarer scores the value; lost, or worth less than the bid, twice
  the value is taken off. A match is twelve deals (six and nine are offered).
  A game a trick has already lost stops at that trick: a Null whose declarer
  takes one, and a game with every trick announced (schwarz, ouvert) that
  loses one (`GameDef.settledInPlay`); a game counted in card points is played
  to the last card, since schneider still changes what it is worth.
  House rules, all off: **Ramsch** (a hand nobody bids on is played, jacks as
  trumps, and whoever takes the most points pays), **tournament scoring**
  (+50 a won game, −50 a lost one, 40 to each defender) and **Kontra and Re**
  (before the first card each defender in turn may double what the hand
  scores, and the declarer may double it back; the game's value and the bid
  are untouched). Not built: Bock rounds, claiming the rest (`ROADMAP.md`).
  - **The values are on the table, not in a rule page.** A bid is a promise
    about a number few new players can work out, so: the bid box says what
    each of your games is worth if won ("With 2. Worth if won: ♣ 36 · ♠ 33 ·
    ♥ 30 · ♦ 27 · Grand 72 · Null 23") and, pointing at a number, which of
    them reach it; the game picker (`SkatDeclare`) prints every game's value
    and its sum ("3 × 12") on its button and how far a game falls short of
    your bid; the side board (`SkatBoard`) lists the bidding in words ("holds
    20"), the game and, at the Beginner level, the card points each side has
    towards 61 and 60 (a table counts in its head: the other levels name the
    target and show tricks); the
    hand summary writes the sum out ("with 1 + game + schneider = 3 × Grand 24
    = 72 · won: +72"), shows the skat, and draws the race in card points
    (`GameDef.pointRace`). The hand sorts jacks apart, trumps beside them,
    tens under aces.
  - **Seams.** `seatCount: 3` with no partnerships and an auction
    (`auctionPairs`); a declarer's step `names: 'game'` with two calls,
    `takeKitty` and `declare` (`modules/declaration.ts`,
    `AuctionProtocol.declarerDeclares`); `Contract.declared`;
    `HandState.kittySeenBy` and `GameDef.kittyCounts` (a kitty's cards go to
    the seat that picked it up and nobody else, in every game with one: the
    declarer of a Hand game is never sent the skat, and a Bid Whist bidder
    is not sent the kitty before naming; a search deals the unseen cards
    with the kitty left over); `AuctionProtocol.passedOutPlays`; `describeBid`
    takes the caller's own hand; a ranking whose trumps are not a suit
    (`trumpWhenNoTrump`, the Grand's jacks); `GameDef.settledInPlay` (a hand
    scored with cards still unplayed); `AuctionProtocol.challenge` with the
    calls `double` and `redouble` and `challenge` on the phase (the answer is
    `Contract.doubling`). **Wire v16** (the four calls, the declaration, who
    picked the kitty up): clients reload.
  - **Bots.** The bid is the highest number at which a hand model fitted from
    play (`bench/skat-calibrate.ts`, two passes of 4,000 deals) still expects a
    profit over sixteen sampled skats; with the skat in hand the model picks
    the game and the two cards to lay away from all 66 pairs; the play is by
    rule for each game (`bots/skatBot.ts`, a lazy bot kit), and the Forecaster
    searches over it. A Grand's chance is marked down by 0.08 when the games
    are compared (`GRAND_SHADE`), so the bots name it as often as a table does:
    27 % of games, won 90.5 % (unshaded 40 % and 87 %; no difference in
    strength, −0.001 ± 0.004 over 1,000 deals). Arena: Tactician over Random +0.216 ± 0.111 and over the
    Novice +0.062 ± 0.048, Forecaster over Tactician +0.047 ± 0.038 (50 deals ×
    3 seatings each, 3 SE; `lab/bot-experiments.md`). Three Tacticians over
    1,200 hands (`bench/skat-stats.ts`): 8.8 % thrown in, the declarer wins
    81.6 %, 0.1 % overbid, forehand declares 38 % of the games. Lab
    (`lab/baselines/skat.json`): Random 7.1 % ± 1.9, Tactician 33.0 % ± 5.3,
    Forecaster 39.0 % ± 5.4 of hands against two Tacticians; the same winner on
    replay 68.3 % ± 8.4; biggest seat edge 2.4 %. Two bench-gate rows.
    Kontra and Re (`bench/skat-kontra.ts`, `KONTRA_MODEL`): a defender
    doubles a suit game its own ten cards give better than an even chance of
    failing (a logistic fit on 17,432 defender hands; long trumps carry it),
    and never a Grand or a Null, where one hand says too little; the declarer
    answers Re on a game its model puts at 0.92 or better. Three Tacticians
    with the rule on, 800 matches: Kontra in 312 of 8,730 games (3.6 %), the
    declarer then lost 178 (57.1 % ± 5.5, against 17.9 % of all games); Re 33
    times, won 21. With the rule off nothing moves (the Lab matches its
    baseline, and the table's figures above are the same to the decimal).
  - **Played through and put right** (the screens the first pass had not
    reached: Null and Null Ouvert, Hand games with each announcement, Ramsch,
    tournament scoring, the six looks, a table with friends, the guided
    hand). The goal line named 61 card points for a game that had announced
    schneider or schwarz: it now says 90, or "take every trick" (and the
    summary's race and story follow, `skatUndertaking`). A beaten Null ran on
    for up to nine dead tricks: it stops (above). After a long auction the
    side board's list pushed the column into its tight mode, which hid the
    whole board and left an empty frame: once the bidding is over the board
    says how far each seat went, one line a seat ("held 22"), and the game
    line stays whatever folds. The game picker's note is a line shorter, so
    it sits better in the Berlin look. The e2e room
    server seated three bots at a table for three, so a browser found Skat
    (and Black Maria) full: it fills every seat but one
    (`bin/e2e-room-server.ts`, and a spec in `e2e/remote.spec.ts`).
  - Tests: `tests/skat.test.ts` (the bidding, the skat, each ranking, values,
    scoring, where a lost game stops, Kontra and Re, the house rules, the
    wire, determinization, the bots); `tests/ui/skatGoal.test.ts` (the goal
    line at each level and for each announcement); the all-games suites (push
    size, trajectories, catalog, e2e) take the game in.

- **Rook, the twenty-first game.** Asked for with Skat and a co-op game.
  Parker Brothers' 1906 game in its tournament form, "Kentucky Discard", as
  pagat.com gives it: 41 cards (5 to 14 in red, yellow, green and black, and
  the Rook Bird), nine each and five to the nest; partners bid 70 to 120 in
  fives for the right to take the nest, lay any five cards away and then name
  the trump colour; the bird is the highest trump and may be played to any
  trick; fives count 5, tens and fourteens 10, the bird 20 (120 in all), and
  the nest goes with the last trick; the bidders score what they took or lose
  the bid, the others always score theirs; to 300 (200 and 500 offered). A
  pass is final and the dealer is stuck at 70 when the others pass. House
  rules, both off: the Rook is the lowest trump; the Rook follows like any
  trump. History and sources are on the Rules tab; "Rook" is its publisher's
  trademark (`THIRD_PARTY_NOTICES.md`), and the card faces and the bird are
  drawn here.
  - Engine seams, none of them asking which game is played:
    `AuctionProtocol.kittyBeforeNaming` (the kitty is taken and the discards
    made before the declarer names trumps; Bid Whist names first),
    `CardRanking.freeCard` (a card that may be played whatever was led:
    `mustFollowLeadWith` allows it, and the table memory reads no void from
    it), `rankingFor` now sees the hand's house rules, and
    `GameDef.suitNames` (the pack's own names for its suits, which the text
    seat prints: `R14 G5 Bird`).
  - Wire v15: `kitty` on both hand views, the count for everyone and the
    cards for the declarer alone after the auction (they are its own
    discards). This holds for Five Hundred and Bid Whist too, whose declarers
    were sent nothing of what they laid away. The sampler (`determinize`) no
    longer deals a declarer's discards into the other hands of its sampled
    deals, and gives every other seat's samples the leftover cards as the
    kitty. Rook's nest is scored as what the tricks leave of the 120, so a
    client holding card backs there reaches the server's score.
  - Bots (`bots/rookBot.ts`, a lazy kit): the bid from a fitted model of the
    counters a hand takes (`bench/rook-calibrate.ts`), reading the match
    score like the other bidding games (`goOut` / `block`: 53.1 % ± 0.8 of
    15,000 matches against itself not shown the scores); the five cards for
    the nest; the colour; card play that counts the counters. Bids average
    97 and two in three are made. Arena: Tactician over Novice +0.28 ± 0.14,
    Forecaster over Tactician +0.13 ± 0.11. Bench gate rows: a Tactician pair
    wins 83.3 % of hands from Random, a Forecaster pair 62.5 % from
    Tacticians. Lab (`lab/baselines/rook.json`): 7.8 hands a match, the same
    winner on every replay of a deal 56 % of the time (Pinochle: 92 %), the
    winner last at halfway in 32 % of matches. The tuning is in
    `lab/bot-experiments.md`.
  - The table: Rook's cards carry a number in their colour over a lettered
    band of it, and the bird; colours are said in words everywhere a suit
    glyph would stand ("Must follow green", "85 in red"); the goal bar counts
    points toward the bid and says made or set the moment it is settled; the
    summary shows each side's count, who took the nest and what was in it,
    and to the bidder what they laid away. A guided first hand, the bid
    ladder with the counters in hand, and the trump picker's own heading when
    a colour or suit is to be named (Pinochle's read "Order it up?").
  - Budgets: index JS 69.6 → 70.7, bot worker 39.3 → 40.5, reference worker
    45.3 → 46.8, hand summary 11.5 → 11.7 KB gz.
  - Tests: `tests/rook.test.ts` (the pack, the auction, the nest before the
    naming, the bird, both house rules, scoring, the wire, the sampler, the
    bots, whole matches), `tests/rookMatchSense.test.ts`,
    `tests/ui/rook.test.tsx`; eleven `botTrajectory` rows added, none moved;
    `tests/fiveHundred.test.ts` now asserts the kitty is shown to the
    declarer alone; `tests/misereDefence.test.ts` compares the misère
    declarer with the rule over ninety deals instead of thirty (the two are
    a few hands in a hundred apart, and thirty could not tell them apart once
    the declarer's samples stopped dealing out its own discards: 51 against
    49 made of 90, 66 against 64 of 120).
- **The Muted Horn has all 49 lots (step three of three).** Circuits 4 to 7
  bring five more kinds of order (`modules/mutedHorn.ts`): the small change
  (the table must win some trick with an Ace or a 2 of a suit), the first
  trick and the last trick (each claimed by a courier; the last holds the
  hand to its final card), and two rules of the night that bind the whole
  table for as long as the hand lasts, quiet Horns (no trick may be won by a
  Horn) and the relay (nobody wins two tricks running). Horn I can be named
  for hand delivery, and a lot can deal its letters to couriers unseen
  (`LotSpec.blind`), leaving one free to lie low. A lot may also ask
  something else of a table of three or five (`lettersAt`, and now
  `extrasAt`: Relay drops its count at three, where it cleared one deal in
  eight). The bots' rules read the new orders (who must win now, who must
  not, which cards a rule of the night forbids) and the search plays them
  out as before. Screens and the text seat say each new order in words; the
  goal bar and the briefing name what binds the whole table. The proposal's
  "sealed" order and its "blind address" as first written were not built:
  the blind deal of letters takes their place. Measured with bots only
  (`lab/muted-horn.md`): a table of Forecasters at four players clears 51 %
  [48, 54], 57 % [54, 60], 49 % [46, 53] and 32 % [29, 35] of circuits 4 to
  7 (840 deals each), and Lot 49 itself 19 % [13, 27] of 120. The two
  workers' budgets rise 1.9 KB for the 28 lots' text. Tests:
  `tests/mutedHorn.test.ts` (each new order judged won, open and lost; what
  the later lots deal at each size; every lot from 22 to 49 played to an end
  at three, four and five).
- **The Muted Horn is at the table (step two of three).** It is on the picker
  and plays on every screen. Before the deal the felt reads out the lot (its
  name, its story, and what it changes about postcards, said only when it
  changes something); the Postmaster and then each courier takes an order with
  one press (the count asks for its number; an order that lie low rules out is
  shown and barred); then each may show one card, labelled with what the
  postcard would say, or keep it for later (one quiet button above the hand on
  their turn). Each seat carries the orders it holds, ticked or crossed as
  they settle, and its postcard until that card is played. The goal bar says
  the lot, the orders met and your own; the score column lists every order
  with its courier and the sitting so far (a co-operative table has no score
  rows to show). The four Horns are their own card face: night blue, a gold
  post horn and a Roman numeral. The hand summary says how the lot went ("Lot
  3 cleared at attempt 2", "5♦ went to you, not Harvitz. The same lot is dealt
  again.") and lists the orders, not seat columns. A table of three shows its
  dead letter. The pack map (Beginner) and the whole-hand recap have a Horns
  row. Checked in a browser at desktop, laptop, tablet, phone and sideways
  phone sizes, in all six looks, at three, four and five players, at a
  friends' table and in the guided hand.
  - **The campaign carries on.** A cleared lot opens the next one for good
    (saved in the browser), and a new sitting starts where the table stands;
    the intro offers "The start" and the lot reached. New seam:
    `GameDef.coop.stages` (how many, and the match accumulator that starts at
    one), `useMatch({startStage})`, `settings.stages`. A friends' table starts
    at lot 1.
  - **The lot's postcard sentence is read from the deal**, so the Beginner and
    Expert house rules are said as they stand ("Tonight every courier has 2
    postcards"); it said "as usual" under both before.
  - The intro's length chips said "Medium" for a length longer than the full
    game (Hearts to 200, a Muted Horn round of 21): now "Long".
  - Budgets: main chunk 70.4 -> 72.3 KB (the briefing phase in the app, the
    dock and the remote table, the goal bar's words, the Horn face, the stage
    reached), hand summary 11.5 -> 12.3 KB. The briefing panel, the orders and
    the longer words are lazy (`CoopTable`, 3.1 KB; `coopWords`).
  - Tests: `tests/ui/mutedHornTable.test.tsx` (13), the game added to
    `e2e/games.spec.ts`; the size filters in `tests/ui/home.test.tsx` know it.
- **The Muted Horn, a co-operative game, plays from the text seat (wire v17).**
  Asked for: "something like the crew" on a pack of ace to nine in four suits
  and four trumps. It is an original game: three to five couriers of a post
  that officially does not exist, forty cards with four Horns as the trumps,
  and a campaign of lots, each a set of orders the whole table meets or fails
  together. A letter is delivered when its owner takes the trick it falls in;
  a postmark sets the order (First, Last, numbered); a courier may have to lie
  low (no tricks) or call an exact count. Whoever holds Horn IV is the
  Postmaster, who claims first and leads. Nobody may talk about their cards;
  each courier has one postcard a hand, a suit card shown and marked as the
  hand's highest, lowest, only or a middle card of its suit, and about half
  the lots change that rule (the count of the suit in place of the mark, the
  card alone, a few for the whole table, none). A hand stops the moment the
  lot is settled; a lost lot is dealt again. This is step one of three: the
  rules, the bots and the measurements for circuits 1 to 3 (21 lots);
  `npm run play -- new mutedHorn` plays it from the text seat.
  - *Engine.* A generic co-operative seam, no game id in core: `GameDef.coop`
    (`CoopProtocol`: the claims a seat may make, the cards it may show, what a
    signal says, the judge), `HandState.coop` (tasks, signals, result: all
    public), a `briefing` phase (claims in turn, then signals), `claim` and
    `signal` moves, the hand ended by the judge after any trick, a fifth suit
    `horn`, `GameDef.arrangeDeck` (the dead letter at three is never a Horn)
    and `GameDef.initialAux` / `makeMatch({ aux })` (a sitting starts on a
    lot). Wire v17 carries the phase, the moves and `coop`; no v16 shim.
    `determinize` treats a postcard as a fact: the card stays with its
    sender, and the mark or the count bounds that suit in the sender's hand.
  - *Bots* (`bots/mutedHornBot.ts`, a kit of its own): rules that read who
    must win each trick (Tactician, and the Novice, since a partner who
    ignores the orders loses every lot), and a search that plays each card
    or claim out on sampled deals with those rules in every chair
    (Forecaster 24 deals, Strategist 48).
  - *Measured* (`bench/muted-horn.ts`, lab/muted-horn.md; bots only): tables
    of Forecasters clear 80 % [78, 82] of 1,260 deals at three players, 69 %
    [67, 71] of 2,100 at four and 58 % [56, 59] of 4,200 at five, from about
    95 % on lot 1 to about 45 % on lot 21 at four. Five lots have a letter
    fewer at five players, where they cleared under 41 %. The postcard rule,
    on the same 2,100 deals at four: none 61 %, the card alone 67 %, the mark
    69 %, the count 72 % (each ±2).
  - *Budgets raised:* the bot worker 39.3 to 44.4 KB and the reference worker
    45.3 to 51.4 (the game's def, orders and 21 lots with their text ride in
    the registry), the main chunk 69.6 to 70.4.
  - Tests: `tests/mutedHorn.test.ts` (the pack and deal, the briefing and the
    lie-low rule, postcards under each rule, the judging on written-out
    tricks, the sitting, the wire, determinization, the bots); the new game
    also runs through the smoke, text-seat, trajectory, push-size and catalog
    suites.
- **The cards in play are the largest thing on the table.** Asked for: "the
  cards should be 2-4x bigger". On a 1280 × 800 window a trick card was
  79 × 111 to 94 × 130 px (by the height the seats took): the two side seats stood either side of the trick, 240 px each,
- **A decision takes the felt: Bridge's bid box fills its frame, and a pass is laid on the table.** Two leftovers
  of the screen audit. Bridge's (and Five Hundred's) bid grid on a wide table was buttons of 61 × 30 px in a
  frame it filled less than half of at 1280 × 800: the grid now takes its share of the frame's width (89 × 38
  there, 103 × 45 at 1440 × 900, 136 × 56 at 1080p; a short laptop's stay 26 px tall, set in smaller figures so
  "NT" stands inside its button), and Pass, Double and Redouble are the same height beside it, Pass across the
  column and the doubles under it, as in a bidding box. In Hearts, Black Maria at four and Ninety-Nine the felt
  stood empty over a tray that held the hand, a count and the button: the cards chosen now stand on the felt
  where the trick will be (seats, cards on the table, you, your hand: the order of play), a trick card's size,
  between what is asked and the button that sends them; empty places are the count, a chosen card leaves its
  outline in the hand, and a tap there takes it back. A wide table does so from 600 px of height (a short
  laptop too), and a long hand (Black Maria's seventeen at three) is then one row under it, as in play: its
  two rows of big cards in the tray stood over the player's own name at 1280 × 800. An upright tablet has the
  same row in its tray; phones are as they were. The Settings dialog hangs from the top of the window off a
  phone: centred, each tab was a different height and the row of tabs moved under the pointer at every change
  (170 px between Game and Bots at 1280 × 800). In the hand summary, a score bar that reaches below nothing
  names one point on its axis, "0" over the bars' black line: the low end's figure ("-100") was printed beside
  it and the two overlapped in every game (`tests/ui/fiveHundredSummary.test.tsx`). Berlin's side seats at laptop widths set a name
  of seven or eight letters a step smaller ("MUFFAG/E" and "HEPWOR/TH" broke beside the auction). The pass
  picker is its own chunk, loaded when a hand first asks for a pass (as the trump picker is), which takes
  1 KB off the main chunk. Tests: three in `e2e/mobile.spec.ts` (the bid grid's button width and its calls inside
  the frame; three cards laid on the felt above the hand, taken back, committed; Settings' tabs in one place across tabs); `tests/ui/tableShell.test.tsx`
  awaits the lazy picker.
- **The hand summary is one score sheet, and every screen was checked against what it taught.**
  From play: "I know you can do way better than this", over a Hearts summary
  with a third of the dialog empty, the seats' names shrunk to fit as column
  heads, figures in a monospace face nothing else used, score bars a tenth the
  width of the numbers beside them and the four hands boxed so tightly that a
  suit broke over two lines. The summary is now one layout for every game,
  look and size: the turning point as the heading; one score sheet with a
  player a line (a partnership a line where the sides are pairs) and a figure
  a column (the game's own figures, the bar to the target, the sum this hand
  made of the score, the total); the hand trick by trick under it; the four
  hands as dealt beside them, each holding on one line; and the way on with
  the playtest thumbs in its row. Spades' bid, took and bags and Pinochle's
  meld and tricks are columns of the sheet instead of sentences and a second
  table; a moon or a nil is a sentence under it. Every game fits its window
  without scrolling from 1024 x 768 up (measured for Hearts, Spades, Whist, Oh Hell, Sloppy Seconds,
  Bridge, Five Hundred and Pinochle); a phone folds the four hands away as before.
  The audit that followed (fifteen screens, two looks, three sizes) applied
  the same rules elsewhere: figures are set in Outfit with tabular figures on
  every screen (monospace stays for addresses, errors and the debug panel);
  Settings is one column where the window is tall enough, so six looks or
  three ways to play a card stand on one line instead of a ragged stack, and
  "Sound" and "Show bot reasoning" are labels with a line under them instead
  of sentences in capitals; the bid card is two columns on a laptop (three
  from 1600 px), with a call's meaning on a line or two instead of five, and
  six pages instead of eight at 1280 x 800. `docs/DESIGN_ETHOS.md` rules 15 to
  21 say what was learned. Tests: `tests/ui/matchEnd.test.tsx` (a line a
  player or a partnership, each named once; the game's figures are columns of
  the same sheet), `fiveHundredSummary.test.tsx` (the sums, the scale below
  nothing, the spoken sum), `pinochle.test.tsx` and `components.test.tsx`
  (Pinochle's and Spades' columns).
- **The board is a hand of cards.** Asked for: "how about the board? in
  bridge for example", and "make it all make sense". A hand laid open on the
  felt (Bridge's dummy, a bot declarer's cards beside a human dummy) was four
  rows of rank chips 26 px square inside its seat. On a desktop or a tablet
  it is cards now, lying where it lies at a table: across from the player a
  row of four fans along the top of the felt (81 × 97 px a card on a
  1280 × 800 window), the mirror of the player's own hand; at the left or
  the right four columns of overlapping cards down that side (82 × 114 px,
  sized by the felt's height so the last card stands clear of Take back),
  each covered card showing its rank and the last of a suit its face. The
  three seats keep their places and the trick is the same row as in every
  other game. Tried and dropped on the
  way: the dummy as one band under the seats whichever seat it was (three
  stacked rows left the trick 104 px tall), and a cross of cards beside a
  side dummy (a second arrangement of the trick for one case). Same markup
  as before (`DummyHand` gains class names and `data-sym`); the layout is in
  `play.css`; a phone keeps the rows of chips. Also fixed: in Berlin a bot
  declarer's open cards were black on the seat's black. `e2e/mobile.spec.ts`:
  at 1280 × 800 the dummy's cards are 60 px wide or more, inside the felt and
  clear of the trick, and a card in play is 120 px tall or more; the
  short-laptop Bridge test now makes the opening lead (it tapped once on a
  tap-then-confirm table, so its dummy check never ran).
- **A table of six on a tablet on its side.** At 1024 × 768 the five seats
  across the top are about 110 px each: "Bid: 0 · 0 taken" ran over the next
  seat, a name broke beside its seat letter, and a remark made one seat four
  lines tall beside one of two. There (1024 to 1199 px wide, six at the table)
  a seat is its name, with the bid over the tricks as on a phone; no seat
  letter (the row is in seat order) and no remark. `play.css`, the last
  block. `e2e/mobile.spec.ts`: six at Oh Hell on 1024 × 768, the seats are one
  height, none spills, and a card in play lies under them. Looked at and left
  alone: a phone's cards in play are already about 1.45 times its hand's
  (73 × 107 px over 50 × 72), and the auction's bid box already spans the
  felt at every window size measured.
- **The cards in play are a size up from the hand, in one row under the
  seats.** Asked for: "the cards should be 2-4x bigger", then, on seeing them
  at 183 × 255 px beside a hand of 88 × 125, "maybe the cards are too big
  now ... make it feel coherent with the rest of the design". On a 1280 × 800
  window a trick card was 79 × 111 to 94 × 130 px, smaller than the hand it
  was played from, because the two side seats stood either side of the trick
  and four cards in a cross had the third of the felt between them. On a
  desktop or a tablet the seats are now one row across the top of the felt
  and the trick is one row under it in the same order, the player's own card
  set lower than the others, each card about a quarter larger than a card of
  the hand whatever room the felt has (19 % of the window's height): 109 × 152
  px there, 147 × 205 on a 1080p monitor, 115 × 159 on an upright tablet,
  88 × 123 on a 1366 × 650 laptop, where each seat is one line and says no
  remark. Tables of three, five and six are laid out the same way. A card
  still arrives from its seat and a taken trick still goes to the winner's
  (`data-to` on the resolved trick); trick labels grow with the cards. In
  Berlin the table under the row is a red bar the felt's width where the disc
  was, labels are ink on paper and cards opaque. Phones are unchanged: four
  cards already span a phone's width. All of it is CSS in `play.css` over the
  cross `TrickArea` still sets inline. `e2e/mobile.spec.ts`: at 1280 × 800 and
  820 × 1180 in three looks the four cards are 130 px tall or more and no
  more than a fifth of the window's height, apart, inside the felt and under
  the seats, and the page does not scroll; the short-laptop floor is 105 px.
- **Fixed: `npm ci` failed on main.** The 4.3.2 version commit rewrote every
  "4.3.0" in `package-lock.json`, so the lockfile asked the registry for
  `std-env` 4.3.2 and `esrecurse` 4.3.2, which do not exist, and every CI job
  and the deploy stopped at the install. The two packages are back at 4.3.0;
  the project's own version in the lockfile stays 4.3.2.
- **Tempo, the third thing a regular's name decides.** On lead, a regular
  either forces the play or sits back: it draws trumps (any game with a trump
  suit) or leads a spade under the queen while she is out (Hearts, and the
  heaviest penalty card's suit in Black Maria), or it holds off. Like nerve
  and aim it is drawn from the name, found out by playing and printed nowhere.
  It only chooses among leads the expert's play-outs cannot tell from the best
  one (within half a standard error at full tempo, `TEMPO_Z` in the new
  bots/tempo.ts; the Forecaster's card search reads it), so it changes how a
  seat plays and not how well: a table that forces leads a trump to 42 % of
  the first four tricks of Whist and one that waits to 15 % (Five Hundred
  38 % and 22 %; in Hearts a low spade while the queen is out, 30 % and
  16 %), and a chair of either kind among even experts scored the
  same on the same deals in Whist, Five Hundred, Euchre and Hearts
  (`bench/tempo.ts`; figures in lab/bot-experiments.md). The Tactician and
  the Bridge bots do not read it. Three bundle budgets rise by 0.3 KB for it
  (index 69.6, bot worker 39.3, reference worker 45.3). Tests:
  tests/tempo.test.ts.
- **A bid's description names the bidder, not "you".** The auction record
  shows a game's own words for a bid (`AuctionProtocol.describeBid`) under
  every seat's bid, so with "90 in green by Zipi" standing against you the
  panel read "Your side must take 90 of the 120 points in tricks, or lose 90":
  the wrong side. Rook, Pinochle, Bid Whist and Five Hundred's misères now say
  "the bidding side" and "the bidder" (Pitch already did), which reads true in
  the bid picker and under anyone's bid. `tests/describeBid.test.ts` holds
  every game's every bid to it.

## 4.3.2 — 2026-12-14

Regulars with temperaments, bots that play the match, and a table that fits
every screen. Each named bot plays with a nerve and an aim of its own, to be
found out by playing, at a friends' table as at your own; a real Novice
replaces the random bot; Hearts, Five Hundred, Bid Whist and Pinochle are
played and bid by the match score; and the Bridge bots bid as their explanations say, and
answer when the opponents bid. Two polish passes went over every screen in
every look: the table is one screen on every phone from 320 × 568 to
430 × 740, a short laptop's trick is readable, and the game list and Bridge's
bid card fit their windows. The tags `v4.3.0` and `v4.3.1` went out while the
version strings still read 4.2.0, so this section is all three: 4.3.2 in both
`package.json`s, the runbook, the protocol spec and the tester kit, to match
the next tag. The wire version is unchanged (14): after merging,
`git tag v4.3.2 && git push origin v4.3.2` deploys production.

- **Pinochle is bid by the match score.** The bidding side goes out first,
  so with either side near 1500 the bid itself is worth having, and the bots
  bid every hand alike. The hand now carries the match scores
  (`HandState.standing`) and the bidder goes further, by a share of the
  hand's spread (`PinochleBidParams` `goOut` 0.35 and `block` 0.35, in
  bots/pinochleBot.ts), when making its bid would take its side out, and when
  the other side holds, or could take at the least bid, a contract that would
  take it out. Every level bids this way (the bidder is shared). Against the
  same bot not shown the scores it won 52.9 % ± 1.0 of 10,000 matches
  (`lab/bot-experiments.md`). `tests/pinochleMatchSense.test.ts` covers the
  deal's stamp and both changes of mind over dealt hands.
- **The polish sprint's leftovers: every phone is one screen, a short laptop's trick is readable, and Bridge
  fits there.** *Phones.* The table is one screen in every look from 320 × 568 to 430 × 740. Three height tiers
  each leaked: the smallest phones (375 × 553, an iPhone SE in Safari) scrolled, the one-screen plan now starts
  at 520 px of height with a tighter header, goal bar and felt; London's marquee and rail cost 30 px at
  390 × 664; and from 700 px up (a phone in Chrome with its bars showing, 412 × 760) the trick's row held
  240 px whatever was left, so the page ran 45 to 80 px long with the hand's dock over the felt's foot. Under
  430 px the header's three buttons keep one row, under 390 the hand keeps two rows of seven, Berlin's goal
  line is two lines (three before) with a narrower red end, and a long seat name (nine letters and up) steps
  down a size before it breaks mid-word (`data-long` on the name). *A short laptop (1366 × 650).* The trick's
  row is 150 to 210 px there and four cards in a cross stood 62 px tall beside a hand of 115: in a row under
  250 px (300 on a wide table) the far card and the player's own step to either side of the middle, a diamond
  laid flat, and every card is 100 to 132 px tall; a label is held to its card's width so a long "Wins" line
  does not push a side card inward. *Bridge there.* The column's auction, score and last trick stood 435 px
  in 330: a tight column drops the auction's title, keeps "E · decl" on one line and closes its rows, and
  fits; dummy at a side seat starts at the felt's top, so its fourth suit is no longer under Take back; and
  the call being explained is a wash with a rule round it (the solid rule colour was near black in Berlin and
  Tokyo, and a red suit could not be read on it). *Settings on a phone.* Game, Bots and Visual fit a
  390 × 664 screen (Visual's six-look paragraph is one line about the look chosen; the rules' sub-tabs are one
  row). Tests: `e2e/mobile.spec.ts` (five phone sizes × Paris, Berlin and London are one screen with a one-row
  header and a two-row hand; the short laptop's four trick cards apart at 90 px and up; Bridge's column and
  side dummy there; Settings' three tabs do not scroll).

- **Four stale rows of the weekly bench gate re-recorded.** The scheduled
  gate of 2026-12-12 failed on "Forecaster vs Tactician" in Whist, Bid Whist,
  Black Maria and Euchre, each because the expert now wins more than its
  recorded baseline (38.8 % against 26.5, 64.5 against 59.1, 40.0 against
  34.5, 53.6 against 46.9): the baselines predate the anchoring of the
  Forecaster on the Tactician's card in 4.0 and were never re-recorded, as
  the Hearts row was in 4.2.0. Re-measured on main at the gate's own
  settings (500 hands × 3 seeds) and recorded in `bench/empirical-ladder.ts`.
  No bot changed.
- **The weekly checks finish, and the coverage job stops timing out.** Three
  things were wrong in CI and none of them was a bot playing worse.
  (1) The Playtest Lab check ran every game in one job and was cancelled at
  its 30 minutes, so it reported nothing: it is one job per game now, as the
  bench gate is (`.github/workflows/ci.yml`). Run that way, nineteen of
  twenty games match their baselines; Hearts moved on purpose and is re-recorded
  (`lab/baselines/hearts.json`, `hearts-3p.json`): since its bots play to the
  match score, more of a player's decisions change the result (consequential
  decisions 28.8 % to 31.7 %, at three players 26.6 % to 30.6 %).
  (2) The coverage job, which runs the whole suite at about half speed, timed
  out in two bot tests on main: a whole Hearts match of search bots at three
  players (longer since PR 158) and the misère defence comparison. The
  default test budget now doubles under coverage like the slow project's
  (`vitest.config.ts`), and those tests carry explicit budgets of several
  times their local run. No assertion changed.
  (3) The gate's report job did not know Black Maria, Pitch, Bid Whist and
  Pinochle were expected, so a missing result from one of them was not named.
  (4) The coverage job's own limit is 45 minutes, up from 30: the first green
  run after the fixes above took 29.
- **Bid Whist is bid by the match score.** A match to 7 is about three
  hands, and only the side that plays the bid scores, so who gets the bid at
  5 points to 4 is most of the match; the bots bid every hand as if it were
  the first. The bidder now reads the match scores the deal already stamps
  (`HandState.standing`) and forgives or charges a bid some of the books it
  wants to spare (`BidWhistParams` `goOut` 0.5, `block` 1, `ruin` 1, in
  bots/bidWhistBot.ts): a bid that would take its side out, a bid made while
  the other side stands where any bid takes it out, and a bid whose failure
  puts its side out at minus the target. Every level bids this way (the
  bidder is shared). Against the same bot not shown the scores it won
  53.6 % ± 0.5 of 40,000 matches; pushed twice as hard it lost
  (`lab/bot-experiments.md`). `tests/bidWhistMatchSense.test.ts` covers the
  three changes of mind over dealt hands. The four `tournament bidWhist`
  rows of `tests/botTrajectory.test.ts` are re-recorded on purpose.
- **The Bridge bots bid as they explain, and answer when the opponents bid.**
  A player's partner opened 1♥ on a 5-5 hand with a spade void, an opponent
  overcalled 1NT, the player bid 2♠, and the bot passed; the panel called the
  2♠ an "Overcall". Both came from one gap: the bidder was a tree of
  uncontested auctions, and when an opponent's bid made the call it meant
  illegal it passed (9.6 boards in 100, `bench/bridge-bid-audit.ts`), while
  the explanations read the opening side's calls after interference as if
  that side were the overcallers. Now (`bots/bridgeBidder.ts`,
  `bots/bridgeExplain.ts`): responder has free bids over an overcall (a new
  suit is forcing: 6+ at the one level, 10+ at the two level, 12+ at the
  three level), negative doubles up to 3♠, raises and notrump bids by
  strength, and over their 1NT a double with 10+ or a suit to play; over
  interference with our 1NT Stayman and transfers are off (two of a major to
  play, three forcing, four with six, a penalty double); the opener raises,
  rebids a six-card suit, answers a negative double, runs from a misfit with
  a second five-card suit, and bids notrump only with their suit stopped; an
  advancer raises partner's overcall over the next hand's bid; Forcing 1♣
  falls back to these natural replies when an opponent bids over the 1♣.
  Explanations carry a `forcing` mark, and a bot never passes a call its own
  explanation calls forcing (`forcedCall`: the cheapest natural call whose
  explanation fits the hand). Fixed on the way: a 1NT *response* was read as
  a 1NT opening (2♥ over it as a transfer), a second bid after Stayman as a
  transfer, a jump rebid was explained as "16+" but made on fewer with a
  good suit, and other texts that claimed a range or a length the bidder
  did not keep. The audit deals boards, seats a player who bids
  off the book about half the time, and checks every bot call against the
  HCP range, suit lengths, figures and forcing mark of its own explanation:
  none broken in 200,000 boards across both systems and each chair (passes
  for want of a legal call: 9.6 → 2.7 boards in 100, nearly all a minimum
  opener with nothing to add). At double dummy against the old bidder:
  +0.17 ± 0.06 IMPs a board in Standard American and +0.22 ± 0.06 in Forcing 1♣ (6,000 duplicate boards each, `bench/bridge-dd-eval.ts --baseline`). The bots' bid card says the new agreements; the Bridge kit's bundle
  budget goes 18 → 22 KB. Tests: `tests/bridgeBiddingAudit.test.ts` (the
  board itself, the free bids, and the audit over 7,500 boards in five
  seatings); five Bridge rows of `tests/botTrajectory.test.ts` re-recorded.
- **A polish pass over every screen, in every look.** Twenty games walked on a
  desktop, a laptop, an iPad both ways and a phone both ways, in all six
  looks; what was found and fixed:
  - *A phone in Safari (390 × 664).* The table scrolled, the hand lying over
    the foot of the felt, and the felt changed height as "Must follow" and
    "Tap it again to play" came and went, so the trick moved under the eye.
    The one-screen phone layout now starts at 600 px of height (was 700), the
    line over the hand keeps its room, and "Tap it again" stands over the hand
    without taking a row. A card flying in from the east seat no longer widens
    the page for the length of its flight (the browser zoomed out to fit).
  - *Seats under a bid box.* On an upright phone or tablet a bid or call box
    takes the trick's row (no trick is in play while one is open), so the
    three seats stand whole above it; they were cut off by it.
  - *An upright iPad.* The header is one row (short button labels, the game's
    name ellipsed) and so is the first-run question; both wrapped to two.
  - *A laptop.* The first-run question stands in the header (`Header`'s
    `notice` slot, from 1240 px), so the table does not jump a row when it
    is answered or leaves after the first trick.
  - *A phone held sideways.* The summary's buttons stay in reach under long
    scores; West is no longer hidden beside a dummy at East; the dummy is
    whole; a bid box no longer lies over the turn chip.
  - *The hand summary.* A long name is set smaller on one line instead of
    breaking mid-word.
  - *New York and Berlin on a phone.* The header is one row. Berlin's disc is
    dropped where the trick's row is too short to hold it.
  - *Berlin on a laptop and an iPad.* Take back stood over the last lines of
    the score column on a short laptop: from 1200 px it stands at the foot of
    the felt. The goal line's capitals ran under the tricks bar and the trump
    badge between 1024 and 1280 px: a size down, both fit.
  - *Pinochle on a phone.* The goal line broke one word to a row beside the
    trump badge.
  - *Settings on a phone.* The tabs are a readable size and the dialog hangs
    from the top, so it does not jump as tabs of different lengths are chosen.
  - *A seat's name under a finger* takes the tap from a taller area (its line
    was 19 px).
  - *The Five Hundred guided hand* was stale again (the coach's bid did not
    stand up against the bots' new bidding): a new deal (`lessonDeals.ts`),
    found with `bin/find-lesson-deals.ts --suit-bid` (new: the lesson's bid
    is a suit bid the player then plays as declarer).
  - *The game picker* ran a row or two past the window at several sizes (a
    1280 × 800 window in every look; Berlin on most laptops), behind a
    scrollbar. The list is now set smaller, a step at a time and not below
    seven tenths, until the screen holds it (`GameLibrary`; the index
    script's budget 69.1 -> 69.2 KB for it). A phone's list scrolls as before.
  - *The Bridge bid card.* In New York, Berlin and Tokyo the card had no
    ground of its own (those looks' panels are clear), so its text lay over
    the table: it stands on the dialog's ground in every look. On a phone it
    came to thirty-one pages of two or three rows, half a screen each: a
    page is now sized to the screen, and one that still runs past it gives up
    budget until it fits (`BidCardModal`), so no page scrolls; your own card
    (a row of buttons under it) ran 17 px over on a desktop. A phone on its
    side has no height for a page, and scrolls the card as one list.
  Tests: `e2e/mobile.spec.ts` (an upright phone is one screen and the felt
  holds still as a card is armed; Bridge seats whole above the call box; the
  summary's names and its buttons sideways; the upright iPad's header; the
  laptop's first-run question in the header; the game list fits a 1280 × 800
  window; the bid card is opaque in every look and its page does not scroll
  on a phone).

- **Five Hundred is bid by the match score.** A side goes out only by making
  a bid that takes it to the target, and is out at minus the target, but the
  bots bid every hand as if it were the first. The hand now carries the match
  scores (`HandState.standing`) and the bidder adds what the ending is worth
  to a bid's points (`matchSwing`, `MATCH_WORTH` = 150, in
  bots/fiveHundredBidder.ts): a side that a bid would take out opens hands it
  would have passed, and settles for the six that is enough; a side whose
  opponents have bid the contract that takes them out fights it on hands it
  would have given up; a side near minus the target thinks twice. Every level
  bids this way (the bidder is shared). Against the same bot not shown the
  scores it won 53.5 % ± 1.3 of 6,000 matches; twice the weight overbid and
  lost (`lab/bot-experiments.md`). The misère bar is as it was.
  `tests/fiveHundredMatchSense.test.ts` covers the swing, the deal's stamp,
  and both changes of mind over dealt hands.
- **Hearts is played as a match, and the regulars differ in who they go
  after.** The expert valued every hand on its own, so the queen of spades
  went to whoever happened to win the trick and nobody cared that a hand was
  about to end the match. A Hearts hand now carries the match scores
  (`HandState.standing`, as Pitch's does), and the search bots' reward
  (`heartsReward`, games/hearts.ts) reads them: points count for more on a
  seat that is winning the match than on one that is out of it, and a hand
  that puts somebody over the target is worth what the ending does to the
  seat's chance, so the seat in front wants it and a seat close behind would
  sooner take a few points and play another hand. Measured
  (`lab/bot-experiments.md`): one chair that plays this way at a table of
  experts that do not wins no more matches (25.4 % ± 3.8 of 500), but a
  table of them plays a different game. With a seat ten or more points ahead,
  that seat takes 7.8 points a hand to the others' 6.1 (6.7 to 6.4 before),
  matches finish 19 points apart instead of 24, and the seat ahead going into
  the last hand wins 83 % of the time instead of 94 % (150 matches each way,
  `bench/match-sense.ts`). A lead has to be defended now. The second
  temperament dial, aim, sets how much the leader counts for
  (`Temperament.aim`, drawn from the regular's name apart from its nerve;
  `RewardStyle` on `botHints.seatReward`): at −1 a regular plays its own hand,
  at +1 it has eyes only for whoever is in front. Either chair among even
  ones wins as many matches as they do (23.8 % ± 5.4 of 240, both ways).
  Like nerve, it is found out by playing. `tests/heartsMatchSense.test.ts` covers the reward
  (the plain margin without scores, the leader's weight and the aim, both
  sides of an ending, the scale, the deal's stamp); `tests/temperament.test.ts`
  the aim's draw.
- **The regulars sit down at a friends' table too.** A bot the server seats
  to fill a chair is now one of the house regulars (`bots/regulars.ts`, where
  the name pool moved from the interface; `regularFor(id)` draws the same
  name for the same bot at every restart of its room), joins under that name,
  and plays with the temperament the name has everywhere
  (`server/botFill.ts`). The name reaches every screen in `seatNames`, which
  was `null` for a bot: the screens used to make up the bot's name from the
  room's address, each for itself. No wire version change (the field and its
  type are as they were; a client already shows a seat's name when it has
  one). A stand-in for a player who is away keeps that player's name and the
  even temperament. Tests: `tests/server/seatNames.test.ts` (fill bots are
  named, each differently, as their ids draw), `tests/temperament.test.ts`
  (each fill bot decides with its name's temperament).
- **A real novice.** The easy opponent was a bot that played at random: it
  taught a new player nothing and lost in ways nobody could read. The Novice
  (`bots/novice.ts`) is a beginner who knows the rules and a few habits and
  looks no further than the trick on the table: it leads its best card, wins
  with its best card (and ruffs with its biggest trump, partner's ace
  included), throws a middle card when it cannot win, bids a trick for every
  honour and every trump and then takes all it can; in Hearts it leads high
  "to get the big cards out of the way" and goes low only once a point is
  down. It remembers nothing and plans no moon, nil or misère. Its auction
  calls are the standard bot's.
  - Measured in every game (Arena, 400 deals; Knockout Whist by 600 matches):
    the standard bot beats it in 17 of 19, and it beats Random in 18 (in
    Sloppy Seconds it is level with Random). In Ninety-Nine the standard bot
    is not shown to be better, and in Wizard the Novice scores more than it:
    both are on the roadmap as the standard bot's gaps, not the Novice's.
  - Settings offers Novice where it offered Random, and a saved Random seat
    moves to it once (`BOTS_REVISION` 3). Random stays in the registry as the
    benches' floor.
  - The main chunk's budget goes from 68.5 to 69 KB: the bot registry is
    first-paint code and the Novice rides in it.
  - Tests: `tests/novice.test.ts` (the habits; a hand of every game with
    legal moves; ahead of Random and behind the Tactician at Whist),
    `tests/persistence.test.ts` (the one-time move of saved seats);
    `e2e/local.spec.ts` picks the Novice in Settings.
- **The regulars each have a temperament, to be found out by playing.** A
  bot's name draws its nerve (`bots/temperament.ts`: five levels from
  cautious to bold, about a fifth of the 554 names at each, the same name the
  same every visit), and at a table against the regulars each bot plays with
  its own: who shoots the moon on a thin hand in Hearts, who bids the misère
  in Five Hundred. Nothing on the table says which is which. Temperament
  never changes what a bot is able to do, only which of the plays worth
  making it prefers. A table opened from a seed and a guided hand keep the
  even temperament (the seed must replay the same game; the lesson's deal
  was chosen for it).
  Tests: `tests/temperament.test.ts` (the draw is fixed, spread over every
  level, and the bot worker plays a named seat with its temperament: a bold
  name bids a misère that an unnamed or a cautious one leaves alone).

## 4.2.0 — 2026-12-12

Six cities to play in, and bots with nerve. The looks are named for cities and
two are new, Shanghai and Tokyo, with Paris bent toward Art Nouveau; a hand and
a match end with what happened, said from your chair; the home screen and every
dialog were checked at every size. The Hearts expert plans a moon from the
deal, Five Hundred's misère declarer works its cards out, and the bots are
named from 554 Pynchon characters. Version 4.2.0 in both `package.json`s, the
runbook, the protocol spec and the tester kit. The wire version is unchanged
(14): after merging, `git tag v4.2.0 && git push origin v4.2.0` deploys
production.

- **Last fixes before the release.** Berlin on a tablet: a side seat's
  figures fit their block ("BID: 2 · 2 TAKEN" was cut at its edge) and the
  Take back slip stands at the right, clear of the player's own name. The
  hand summary on a phone: the chart there is too short to letter its dashed
  lines (a label sat on the line beside it), so "you need 3 · they need 2" is
  said beside "Trick by trick", and the score scale's low end, which sat on
  its 0, is left unlabelled. Checked on screen at 1024, 1180 and 1440 wide
  and at 390 × 844; `tests/ui/fiveHundredSummary.test.tsx` still reads the
  scale.

- **Two new looks, Shanghai and Tokyo, and Paris bent toward Art Nouveau.**
  Settings → Visual now offers six cities.
  - *Shanghai* is Shanghai Deco, the counterpart to Paris: black lacquer, a
    jade table with a lattice of nested squares, cinnabar rules, condensed
    poster capitals, a stepped plaque for the turn (cinnabar when it is
    yours) and a seat's letter as a wind tile (北 東 南 西 under N E S W; a
    table of five or six and a phone keep the plain letter).
  - *Tokyo* is ink on paper: a washi ground, one typeface with no capitals
    or italics, no felt and no frames, and one vermilion kept for the seal
    (your turn, a verdict, the stroke under the seat to play, your line on a
    chart, the red suits).
  - *Paris* keeps its night palette and gold rule and takes the curve, so it
    and Shanghai read as two cities: the felt and dialogs are arched at the
    head, the turn plaque is a leaf (it was a lozenge) and the wordmark is a
    swash poster letter (Elsie Swash Caps for Limelight).
  - Found while setting all six side by side: Berlin's and London's seat
    names broke mid-word on an iPad and a phone ("MOSSM/OON"); the names step
    down a size there and Berlin's disc gives the side seats room. The
    summary's buttons are sentence case in the source ("Next hand"), which
    shows only in Tokyo, the one look without capitals.
  - Tests: `tests/ui/look.test.ts` keeps the two new ids; `e2e/a11y.spec.ts`
    runs axe on the picker, an intro, the table and Settings in Shanghai and
    Tokyo as well as New York. `docs/DESIGN_ETHOS.md` describes each look's
    devices.

- **A pass for feel: results said from your chair, the looks named for
  cities, New York on graph paper.**
  - *A hand ends with what happened.* The summary's heading was "The hand is
    scored" over the sentence that says how; the sentence is now the heading,
    under "Hand 3". A row of the four names stood over an empty table in the
    games whose race bars say everything (Whist, Euchre, Spades): it is drawn
    only over a table of figures. The unlabelled "6 of 13" beside "Points
    taken" is gone (the chart's own labels give the counts), "you need" and
    "they need" no longer print over each other, a long name is set smaller
    or given a wider column rather than broken mid-word ("Gaspereau/x"), and
    Spades' result lines are plain type, not small italic capitals.
  - *A match ends with who won, from where you sit.* "Elmhurst and Sloane
    win" was gold whoever won. Gold is now for your side's win; the heading is
    followed by the hands the match took, the last hand's turning point and
    your record at that game with this match counted ("Your record at Euchre:
    3 wins, 2 losses"). A tie reads "A and B tie". With sound on, a won match
    rings three rising notes (`data/tick.ts` `chime`); sound stays off by
    default and the switch now names both sounds.
  - *"New to this game?" leaves by itself.* The first-run line stayed over
    the table for whole matches until answered (two rows of a phone). Left
    unanswered, it goes with the first trick and the table stays as it is.
  - *The goal bar keeps its height.* Another seat's turn is its name alone
    below 1500 px (the lit seat says the rest) and the bar of tricks narrows
    before it wraps, so the table no longer shifts when the turn passes. The
    match race reads "Your side needs 7 to win · …", which the hand's own
    "need 7 to score" could be mistaken for.
  - *Number bids are bigger* on a tablet and a desktop (56 px buttons, were
    40): the bid is the decision.
  - *The looks are cities:* Paris (Parlor), New York (Ledger), Berlin
    (Compass), London (Theatre). Only the names a player reads change; a save
    holds the old ids.
  - *New York is graph paper.* A nearly white ground with the non-photo blue
    in the ruling (a fine square, a heavier line every fifth) under the table
    and the hand, and plain paper under the scores, so the paper itself
    separates the plan from the figures.
  - Five Hundred's guided deal is re-found (the old one had drifted from the
    coach's line as the bots changed).
  - `tests/ui/matchEnd.test.tsx` (headings, tone, record, the names row),
    `tests/ui/moments.test.ts` (the race wording), `tests/ui/tableMotion.test.tsx`,
    `e2e/local.spec.ts`, `e2e/smoke.spec.ts` and `e2e/a11y.spec.ts`.
- **The Hearts expert plans a moon from the deal, and the standard bot knows
  the jack of diamonds.** The first work on the bots' two layers, skill and
  temperament (what a bot can do, and what it likes to do).
  - *The planned moon (Forecaster; Hearts, and Black Maria with its house
    rule).* At the pass and at every card while no other seat holds a point,
    the hand is also played out with this seat shooting (`shooterCard` /
    `shooterPass` in `bots/moon.ts`: keep the high cards, cash the sure
    tricks side suits first, win what it can, stop the moment a point goes
    elsewhere) on the same sampled deals as the ordinary play, and the seat
    shoots when the paired gain clears a bar. Until now a bot shot only once
    half the points were already its own.
  - *What a moon is worth to the search.* Hearts' search reward is the seat's
    points against the other seats' mean (`botHints.seatReward`). It ranks
    ordinary hands exactly as the seat's own points do; a moon made or
    suffered now counts for what it does to the table, where "none taken"
    used to be all a made moon said.
  - *Nerve, the first temperament dial.* `BotContext.temperament.nerve`
    (−1 to +1, `withTemperament`) moves that bar (`moonThreshold`): a bold
    seat shoots on a thinner showing, a cautious one wants it plain. No table
    seats a temperament yet; the regulars get theirs in a later step.
  - *The defence that goes with it.* Planning made moons too common, and the
    cause was the defenders: against a seat alone on the points they threw
    their highest harmless cards away, so a shooter who ran out of winners led
    a small card at the end and found nobody able to take it. A defender now
    keeps a card in every suit (a card of a suit the shooter is out of goes
    first, then the lowest of its longest suit). At a table of four
    Forecasters a moon came in 10 % of hands before this work, 20.5 % with
    planning and the old defence, and 12.6 % ± 2.3 with the new (800 hands).
  - *The jack of diamonds (house rule).* The Tactician used to treat the J♦ as
    any other card. With the rule on it takes a trick the jack is on when
    what comes with it costs less, plays its own jack only where it wins,
    leads it once the higher diamonds have gone, and keeps the jack and the
    diamonds that catch it out of its discards and its pass
    (`botHints.cardBonus`, `bots/prize.ts`). With the rule off nothing changes.
  - Measurements are in the pull request and `lab/bot-experiments.md`;
    `bench/moon-plan.ts` is the new bench. Five Hearts rows of
    `tests/botTrajectory.test.ts` that seat a Tactician are re-recorded on
    purpose (the defender's discard). `tests/moonPlan.test.ts`, `tests/prize.test.ts`,
    `tests/moon.test.ts`.
- **Five Hundred: the misère declarer works its cards out, and nerve reaches
  the misère bid.** The second work on skill and temperament.
  - *The declarer (Tactician, Forecaster and Strategist alike).* While it has
    taken no trick, the declarer of a misère deals out the defenders' hands a
    number of times, solves each face up (`bots/misereSolver.ts`) and plays
    the card after which the fewest of them can force a trick on it
    (`misereDeclarerCard` in `bots/misereDefence.ts`; the rule's card stands
    among equals). It played by rule of thumb against defenders who solved.
    On hands worth bidding (three dangerous cards or fewer) it brings home
    60% of misères where the rule brought home 48%, the same 741 hands; on
    worse hands it makes no difference.
  - *The bid.* `MISERE_MAKE` and `OPEN_MISERE_MAKE` are re-measured for the
    new declarer (81%, 72%, 64%, 54% at none to three dangerous cards, 20,000
    deals), and the bar a hand must clear goes from 0.6 to 0.68 so that the
    table bids misère as often as before (2.9% of hands) and makes more of
    them (64%, was 55%).
  - *Nerve.* A seat's nerve moves that bar by a tenth: the bold bid with two
    dangerous cards (6.8% of hands at a table of them), the cautious only
    with none (0.3%), each making about 64%. No table seats a temperament
    yet.
  - Tried and left out: working out the three kitty discards together by the
    same solver (no gain over throwing the three most dangerous cards, and up
    to four seconds a decision).
  - `bench/five-hundred-misere.ts` gains `--declarer=rules` (the old
    declarer on the same deals) and `--table [--nerve=N]` (hands as the bots
    bid them: misères played and made).
  - Tests: `tests/misereDefence.test.ts` (the declarer's card is the
    declarer's alone and legal; over thirty hands worth bidding it brings
    home more than the rule against the same defence),
    `tests/fiveHundredMisere.test.ts` (nerve moves the bar and never takes it
    under an even chance).
- **The bench gate's Hearts expert row is re-recorded** (Forecaster vs
  Tactician, 25.1% to 31.1%). The September baseline predated the anchored
  Forecaster of 4.0: main read 30.0% on the same seeds, at the edge of the
  tolerance, and the planned moon reads 31.1%.
- **554 bot names, up from 44.** The pool the bots are named from now takes
  one-word characters from every Pynchon novel and the early stories (Oedipa,
  Enzian, Zoyd, Dixon, Dally, Shasta, Windust, …), so a new table is far less
  likely to seat the same faces. The original 44 stay first in the list, so
  the regulars a browser has saved, and the extra two they bring to a table
  of five or six, do not change. Left out on purpose: real people who walk
  through the books, names that read as a card or a call ("Ace", "Deuce"),
  ordinary first names a friend might share, and the cruder jokes. No name is
  longer than "Tchitcherine", the longest before. `tests/ui/names.test.ts`.
- **Every screen checked at every size, and each thing said once.** A sweep
  of the game selection screen, the intro, the table and its trays on a phone
  (upright and sideways), an iPad (both ways), a laptop and a desktop, in all
  four looks, with a script that flags controls that overlap, text that is cut
  short, and dialogs taller than the screen.
  - *The game selection screen is rebuilt.* The close button sat on "Play with
    friends", game descriptions ended in "…", "Today's Bridge board" shrank to
    "T…" on an upright iPad and "Duplicate Bridge (IMPs)" ran into its length.
    The top is now one wrapping row (the name, Continue, bots or friends,
    today's board) and the games are one grid whose columns are as many as
    fit, so nothing is placed by hand. A game is its name, its length (and
    your record once you have one) and its sentence, which wraps and is never
    cut. A phone, either way up, shows names alone at a full 44 px tap target,
    without the filter chips (every game is already on screen). The index's
    column headings, the daily board's pitch line and the separate wide-window
    component (`GameIndex`) are gone. `tests/ui/home.test.tsx`.
  - *The intro.* The game's name no longer collides with its era on a phone
    (the era is cut: the History page has it); "How many?" and "How long?" are
    tidy rows; "you and 3 others" is cut; the steps fold on a sideways phone.
  - *The Bridge auction is told once.* It was drawn five ways on a wide
    screen: the goal bar, each seat's calls, the climb graph, the column's
    table and the call box's recap. Now the seats say the calls, the goal bar
    the standing bid, and the call box what the last call meant. The climb is
    removed. The column's table stays throughout (Jeff: "I like the auction
    table. Keep it throughout… useful but minimalist"), without its systems
    line (the seats' card buttons say it) and its row of names (cut short in a
    quarter of the column; now a tooltip).
  - *The hand summary.* The seat headings read "DRIB…", "STE…": they are now
    whole, in upper and lower case, on two lines if a name needs them. The
    chart's end labels ("13 Padzhitnoff") ran into the table beside them and,
    on a phone's shorter chart, onto each other: the labels' column is as wide
    as its longest name and the labels keep a line apart at any height. The
    "hand" row is dropped where the race bars already say the sum
    ("0 + 13 = 13"), as Five Hundred's was.
  - *Settings.* Seats are "West", not "West (seat 1)"; the Strategist is
    described in a player's words, not "Information-Set MCTS… UCB1"; a hint
    under a setting is sentence case in Compass and Ledger (it was set in
    capitals).
  - *A sideways phone at Safari's real sizes* (331 to 380 px tall once its
    bar is counted, with a notch's inset each side; checked with the insets
    emulated at 844 × 340, 667 × 331 and 932 × 380 in nine games). The bid box
    covered the side seats' bids and, on the smallest, ran under the hand with
    Pass out of view. While a decision is open the side seats keep to narrow
    columns and the tray to the width between them; the call box lies on its
    side (bids left, Pass and Double right) and drops its line of calls, which
    the seats say. Dialogs keep clear of the notch (the game selection
    screen's tiles ran under it).
  - *Other things said twice.* The bid tray's "Your bid" / "Your call" title
    (the goal bar says it; a shared screen still names the seat); "0 taken"
    beside every bid before a card is played, and the gold "on track" a bid of
    0 got with it; the hand drawn a second time under a kitty discard (Bid
    Whist, Five Hundred, Euchre's dealer); "target 500" in the match badge
    where the score pad's heading says "Score to 500"; the Oh Hell dealer's
    barred bid explained in one line, not two.
  - *Phones.* The bid box no longer covers the West and East seats at 390 px
    (Spades, Oh Hell, Five Hundred, Bid Whist): the trump badge shares the goal
    bar's first row, and under a call box the side seats keep to their names
    (the box's own line says the auction). Seat names are never cut short: the
    Parlor sets them in upper and lower case, and a name too long for its seat
    wraps.
  - *The guided first hand fits a phone.* The lesson said the game's aim and
    the part of the hand at once, and with the tray, the coach and the hand
    the page scrolled in most games. On a phone the aim comes alone, then the
    part of the hand before the next decision; while it is read the felt
    gives its room to a tray, the goal bar is the trump suit alone, and the
    coach's reason and buttons are two fixed lines. Measured at the first four
    decisions of all 19 lessons at 390 × 664: nothing hangs below the screen
    and the page does not scroll while a lesson line shows.
  - Tests: `tests/ui/home.test.tsx`, `tests/ui/tableShell.test.tsx`,
    `tests/ui/components.test.tsx`, `tests/ui/dailyStreak.test.ts`,
    `e2e/local.spec.ts` (the match target is read from the score pad).

## 4.1.0 — 2026-12-11

Bots that handle the special plays, and a table that says less. The bots stop
a moon in Hearts and finish their own, the expert Spades bot plays to set the
other side, and Five Hundred's defenders solve a misère. The Parlor is dressed
in Art Deco, Ledger's ground is paler, a Data view opens from the header, and
played cards are tracked at the Beginner level only. Version 4.1.0 in both
`package.json`s, the runbook, the protocol spec and the tester kit. The wire
version is unchanged (14): after merging, `git tag v4.1.0 && git push origin
v4.1.0` deploys production.

- **The bots handle the moon, and the expert Spades bot plays to set the
  other side.** A check of the special plays in every game found two that the
  bots got wrong.
  - *Hearts (and Black Maria with its moon rule on).* The standard bot fed a
    seat that was shooting the moon: it threw its queen and its hearts on
    whatever trick it could not win, so a seat that simply played its highest
    card every trick shot the moon in 104 of 300 hands against three of them.
    The Tactician now reads the piles (`src/bots/moon.ts`,
    `botHints.takeAllPays`): while one other seat holds every point so far,
    five or more, it keeps its points off the tricks that seat is winning,
    puts them on anybody else's, keeps its high cards as stoppers and takes a
    cheap trick with a point in it; and once half the hand's points are its
    own and nobody else has any, it cashes its boss cards and goes for the
    rest. The Forecaster plays the stopping card without searching past it
    (its play-outs seat a Tactician in every chair, which does not shoot
    from the deal as a person might). `bench/moon-probe.ts` seats a scripted
    shooter: the share of its attempts that came off fell from 65 % to 12 %
    against the standard bot, 28 % to 10 % against the expert, and 85 % to
    5 % in Black Maria; shooting at the bots now loses points where it won
    them.
  - *Spades.* The search bots valued a hand by their own side's score alone,
    so they had no reason to set the other side's bid or nil. Their reward is
    now the side's margin over the other side (`spadesSeatReward`, bags still
    charged 10 each). A Forecaster pair playing for the margin won 60.7 % of
    150 matches from a pair playing as before. The same change made no
    difference in Euchre or Oh Hell and was left out there
    (`bench/reward-ab.ts`).
  - Tests: `tests/moon.test.ts` (each rule on a built position, the
    Forecaster keeping the stopping card, the greedy seat's moons),
    `tests/spadesReward.test.ts`. Seven Hearts rows of
    `tests/botTrajectory.test.ts` re-recorded on purpose. Evidence in
    `lab/bot-experiments.md`.
- **Five Hundred: the bots defend a misère by working it out.** The defenders
  played an opponent's nil rule (lead low, stay under) and never looked at an
  open misère's hand on the table: open and closed were beaten equally often.
  Now a defender deals out the cards it cannot see (the declarer's hand
  weighted towards one someone would bid misère on; against an open misère
  only the other defender's), solves each deal face up
  (`src/bots/misereSolver.ts`, exact: three hands, no trumps, over at the
  declarer's first trick) and plays the card that traps the declarer in the
  most deals (`src/bots/misereDefence.ts`); the old rule decides among
  equals. Every level above the novice does this, in the Five Hundred bot
  kit, at a median 3 ms a card (95th percentile about 100 ms). On the
  misère bench (`bench/five-hundred-misere.ts`, the second caller made to bid
  it on every deal, 1,500 deals) a misère made 31.9% ± 2.4% against the rule
  and makes 24.8% ± 2.2% now; an open one 15.3% ± 1.8%, where 9.9% cannot be
  beaten with every card seen. On hands a bot would bid (two dangerous cards
  or fewer, 20,000 deals) it makes 57% closed and 45% open, against the 73%
  to 90% the bidder had been told, so the bidder's table was measured again:
  the bots bid misère on a hand with at most one dangerous card (it was
  two), and open misère on a hand with none, as before. The bench prints the
  face-up ceiling beside each row. Tests: `tests/misereDefence.test.ts`.
- **Said once.** In an auction the player's own seat no longer says "your
  bid" (the plaque and the bid box's heading say it) and another seat no
  longer says "bidding…" (the plaque names the seat and its frame is
  marked). In partnership Whist the column's board of each seat's tricks is
  gone: the goal bar's line already draws both sides' tricks, and a seat's
  own count decides nothing. "When in doubt leave it out."
  `tests/ui/columnFit.test.tsx` (Whist's column has no tricks board).

- **The Parlor in Art Deco.** The default look is dressed as a card room of
  about 1930. Nothing is added to the table: every frame is square with one
  gold rule (only cards keep round corners), names, headings and
  buttons are lettered in bold geometric capitals (Josefin Sans) with the
  wordmark in a marquee face (Limelight), whose turn it is sits on a lozenge
  plaque, and a seat's letter is an octagonal stud. (A second, inner rule on every
  frame, a frame drawn round the hand and a gold cap on the seat to play,
  which the turn frame already marks, were tried and cut in review. The
  square-corners rule is written with Tailwind's radius variables: as one
  broad selector it cost about 200 ms of main-thread time over two tricks
  at a phone's speed, and `e2e/botWorker.spec.ts` caught it.) Prose, the bots' remarks and the hand story keep the
  serif italic, since a sentence is read, not announced. The dress is its
  own stylesheet (`styles/parlor.css`), in place before the first render as
  the other looks' is, so the entry stylesheet stays inside its budget. On a
  phone the header's buttons keep their plain face, so the header and the
  goal bar are one row each as before. Tests: `e2e/smoke.spec.ts` tells the
  looks apart by Compass's own marks (the corner radius is no longer one);
  `e2e/local.spec.ts` reads the winner's name as written, not as lettered;
  `e2e/mobile.spec.ts` (the Bridge call buttons) waits for the dealt cards to
  land before it asks what covers a button, since the deal crosses the
  picker and the test passed or failed by timing; `e2e/a11y.spec.ts` runs
  axe on the dressed screens.

- **The column is measured afresh when the auction gives way to the play**
  (`TrickLog`), so it is not left tight, with a "Show the whole column" link,
  over panels that are no longer there.

- **Played cards are tracked at the Beginner level only.** Played cards are
  not open information: at a real table a player sees the trick in front of
  them and may ask to see the last one. The column's list of every trick
  played is now the Beginner level's; Normal, Expert and the daily board show
  the last trick alone (under its own number). A seat's card no longer lists
  the cards the seat has played or the suits it is out of except at Beginner.
  Sloppy Seconds' "suit pulse" (the points still to come in each suit) is a
  count of the cards played, so it is Beginner's too, and so is the goal
  bar's note of where the penalty spades are in Hearts and Black Maria ("Q♠
  still out"); each seat's running points stay, being the score
  (`tests/ui/goalLine.test.ts`; the suit pulse in `tests/ui/columnFit.test.tsx`).
  The pack map and the seats' shown-out marks were already Beginner's. Tests:
  `tests/ui/columnFit.test.tsx` (the last trick alone), `tests/ui/tableShell.test.tsx`
  (the column at both levels), `tests/ui/seatCard.test.tsx` (the card without
  aids), and `e2e/local.spec.ts` (the Data view test counts one row at Normal;
  the laptop-window test folds the full list at Beginner).

- **A Data view, opened from the header.** The table keeps what the hand in
  play needs and the rest waits behind a **Data** button at the top: the match
  as a line a side and the stats (or a partnership's score sheet) leave the
  score column for it, so the button appears once a hand has been scored. The
  pack map is not there: played cards are not open information, so it stays
  an aid of the Beginner level. The view is a sheet over the table with its
  panels side by side. Where the log is already a sheet
  (a phone, the Theatre look) there is still one button, Scores, and the same
  panels follow the scores. The column no longer needs the rule that let an
  opened Stats panel take it over (`styles/stats.css` is gone). A remote
  table keeps no hand-by-hand record, so it has no Data button. `tests/ui/dataView.test.tsx` covers the
  button, the two sheets and the panels; `e2e/local.spec.ts` ("the Data
  view") plays into a second hand and checks the column carries none of them,
  the button opens them, and a phone finds them in its scores sheet.

- **Ledger's ground is paler.** The non-photo blue is washed out to a pastel
  (`#a4dded` to `#cfe4ec`: the same hue with about a third less colour and
  more white), because the saturated cyan competed with the ink and tired
  the eye as a background. Ink, purple and red are unchanged, and each now
  reads against the ground with more contrast than before (navy 11.4:1 from
  10.1, purple 7.2 from 6.4, red 5.6 from 4.9). `e2e/a11y.spec.ts`
  (the Ledger case) waits for the new ground and runs axe on four screens.

## 4.0.0 — 2026-12-11

Four new things a player can do: be walked through a first hand of any of the
twenty games, play bots whose expert level beats the standard one everywhere
(and meet the same bots at a table with friends), choose a seat and a
partner at that table, and play Oh Hell, Wizard and Hearts with three, five
or six. Version 4.0.0 in both `package.json`s, the runbook, the
protocol spec and the tester kit. The wire version moved to 14, so the Worker
and the app go out together: after merging, `git tag v4.0.0 && git push origin
v4.0.0` deploys both to production.

- **The last tidy before the 4.0.0 tag.** A sweep of every export, source
  file, stylesheet rule, dependency and document path found no dead code, so
  the changes are to the documents: this file keeps 4.0.0 only (3.5.0 and
  3.6.0 moved to `docs/history/`, as 3.1 to 3.4 did at 3.5.0); the README no
  longer lists tables of five and six as still to come and says how many
  friends a table takes; `src/ui/README.md` names the stylesheets that load
  with their screens; `CLAUDE.md` says what is left of the N-seat plan. No
  code changed.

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
