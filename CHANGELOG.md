# Changelog

Notable changes to Trystero. The Stage 1 single-file React artifact
(artifact v3.0) under `artifact/` is the historical baseline; the TypeScript engine + UI port (the
"v4.x" development lineage) reaches its first stable semver release at **1.0.0**.

Entry style (from 2026-12-04): a short paragraph or a few bullets per change:
what changed, why, and the tests that cover it. Measurements and design
argument go in the PR description, not here.

## Unreleased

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

## 3.0.0 — 2026-10-02

The hardening release: remote play that survives real people, and the
evidence that it does.

- **Remote play:** the beats the local engine imposes (a pause on the
  resolved trick, a readable hand summary); spectator links; Durable Object
  persistence and hibernation (a Worker restart or an eviction no longer
  drops a live table); seat presence with a 90 s grace and a stand-in bot for
  an absent seat (the table waits instead when nobody else is there); leave /
  abandon / rematch and a per-room identity; seat names; a reconnect that
  never gives up and stops only when another tab takes the seat or the match
  is over; a keepalive that notices a dead socket; an escape from a room that
  no longer exists.
- **UI:** a phone layout (portrait and sideways), failure states with a way
  forward, copy-diagnostics and a report-a-problem link, bots off the main
  thread, and a tester kit (`docs/TESTING.md`).
- **Worker:** locked down (origin allowlist, per-IP and per-socket limits,
  structured logs, an admin purge) and deployed from a tag.
- **Tests and CI:** honest e2e, a fast/slow tier, a mobile Playwright project
  and a remote-play spec, a bench gate on three seeds, coverage floors.
- **Toolchain:** ESLint 10, Vite 8, Vitest 5, React 19, Tailwind 4,
  TypeScript 7, zod 4, Node 22/24.
- **Content folded in before the tag:** a partner-aware Spades Tactician and
  a bag-charged search-bot reward; the card-ranking seam and **Euchre** as the
  tenth game (wire v4, a bump that costs nothing before the first
  deployment); a live sandbag counter.

**Release process.** By the owner's decision of 2026-10-02 the tag precedes
the beta: gate 3 (four devices on a deployed origin) and the testing cycle
run on 3.0.0 as released, and their fixes ship as 3.0.x. The review behind
the release is `V3_HARDENING_PLAN.md`; the readiness review and its gates,
`V3_RELEASE_READINESS.md`.

### Fixed — the test programme's loose ends (2026-10-02)

- **An old browser is told to reload.** The Worker answered a handshake at
  another wire version with a bare `1003` close, which the browser retried
  forever; it now sends `error wire-version-mismatch` first, like `WsServer`,
  so the "reload" banner appears after every deploy that bumps the wire
  version and every rollback across one. Test: `worker/matchRoom.test.ts`.
- **A finished match is one log line.** `match-over` is logged when a match
  plays out, so the weekly tally can count completed matches (an `abandon`
  already had its own line). Test: `worker/matchRoom.test.ts`.
- **The connection-details panel shows the player tag, not the key.** The
  raw player id — the only key to a seat — no longer appears on screen, so a
  screenshot of the panel leaks nothing; the diagnostics block never carried
  it.
- **The end-of-match line names the seat** ("Match ended early by Zoë.")
  instead of "Seat 2" when a name is set, like the rest of the table. Test:
  `ui/remoteApp.test.tsx`.
- **The documents, reviewed for the four Cs** (clear, concise, correct,
  complete) against the code, with the tester kit first: `docs/TESTING.md`
  is rewritten around what the UI does (a three-friend table has no bots and
  deals when the fourth sits; the watch link exists only before the deal; a
  second tab and a second browser are different cases; the remote script is
  runnable in order, with a regroup after "play again" and the lone-player
  case from the Network tab; a host section with the release order, a
  severity scale, pass/fail rules, the stall definition, the log line behind
  each tally column and a browser matrix). `docs/RUNBOOK.md` gains a complete
  first-deploy list (the workers.dev subdomain, the token, `DEPLOY_ENABLED`
  before the tag, the admin token after the first deploy), HTTP/1.1 curl
  checks, the tally procedure and the missing close codes. STAGE3_PROTOCOL
  carries wire v4 and the error codes as the server applies them; ROADMAP,
  the hardening plan and the readiness review agree on one order to the tag;
  README, the quickstart and the templates match the registry and the
  scripts; the historical plans carry banners.

### Added — a live sandbag counter (ROADMAP 7)

- **Spades shows the bags as they pile up.** A `BagsBadge` in the score
  column reads the running per-team count from `MatchState.aux.bags` (zeros
  on the first hand, before the accumulator exists), names each pair, turns
  the count red within two bags of the next −100, and says the rule
  (10 = −100). The hand summary's count is unchanged. Tests:
  `ui/components.test.tsx` (the badge's counts, names, the warning colour and
  the rule line; the sidebar shows it for Spades from the deal and not for a
  game without partnerships).

### Added — Euchre (ROADMAP 6, part 2; wire v4)

- **Euchre is the tenth game.** 24 cards (9 to ace), five each, partnerships
  (0,2) vs (1,3), the top of the kitty turned up. Trump is made in a new
  engine phase, `trumpSelection`, that `applyMove` orchestrates generically
  from `modules/trumpSelection.ts` (the legal set every driver and the picker
  share, like `modules/auction` for Bridge): round one, from the dealer's
  left, `orderUp` (its suit is trump; the dealer takes the card — six in hand
  — and must `discard` one, the turned card included) or `pass`; four passes
  turn it down (`trump.ineligible`) and round two lets each seat `name` any
  other suit or pass, except the dealer, who must name — "stick the dealer",
  because `applyMove` has no PRNG and a redeal is not expressible. The turned
  card is `trump.flippedCard` throughout (public; `flippedCardHolder` is the
  dealer while it sits in their hand, so a wire-fed bot's determinization
  seats it, and a discarded turned card is out of every unseen pool). The
  maker is stamped on the hand (`HandState.maker`, public) and the bower
  ranking (`modules/bowers.ts`, `GameDef.ranking`) drives following and
  winning. Scoring: the makers score 1 for three or four tricks, 2 for a
  march; fewer than three and the defenders score 2. First team to 10 (5 and
  15 as presets). Not in v1: going alone (it fights the fixed four seats),
  bot chatter for the calls, and the bots' table memory — it still counts
  the left bower in its printed suit and assumes 13 cards a suit, so on the
  24-card deck the Tactician overestimates the trumps still out and plays its
  winners a little more conservatively than it should (a follow-up; play is
  legal and the goldens pin it).
- **Bots.** `BotStrategy.chooseTrumpCall` (driver default: pass, or the
  forced call, `fallbackTrumpCall`). The Tactician orders up or names on
  "two trumps and an off-ace" (trumps with bowers plus half a point per
  off-suit ace, at 2.5; the dealer's side counts the turned card), a stuck
  dealer names its best suit, and the discard is the lowest off-suit card
  keeping a lone ace; Forecaster, Strategist and Specialist share it; Random
  picks uniformly among the legal calls; the Saboteur takes the driver
  default. The simulator drives the phase with the default.
- **Wire v4.** The `trumpSelection` phase kind on every view (public,
  projected verbatim), the `trumpCall` move (validated strictly by the
  schema), and `maker` on the views (additive). No v3 → v4 shim: a v3 client
  has no rendering for the phase, so the handshake says reload, as for v2 →
  v3 (`STAGE3_PROTOCOL.md` "Versioning").
- **UI.** A `TrumpPicker` beside the table for the human's call (order up /
  pass; the four suits with the turned-down one greyed and "dealer must
  name" when stuck; the six cards to discard), the hand fan visible during
  the selection, the catalog entry and concept cards, the hot-seat handoff,
  the replay recorder's progress ordinal and persistence's phase shape all
  know the phase.
- Tests: `euchre.test.ts` (new, 18: the deal and the turned card; order up,
  the pick-up, the discard and the turned card discarded; out-of-turn and
  wrong-round calls rejected; the turn-down, naming, stick the dealer; the
  bower table and the left bower following trump through `legalMoves`; the
  outcome table, both partners paid, euchred; every bot-played hand pays one
  team and a match to 10 ends; the Tactician's order-up, pass and discard;
  every bot's call legal from every selection state; the phase and maker
  projected and reconstructed for seats and spectators; the schema),
  `ui/trumpPicker.test.tsx` (new: each state's controls and the call each
  button submits), the smoke suite (every bot × Euchre × 25 hands),
  `botTrajectory.test.ts` (eleven Euchre rows recorded; every other row
  unchanged), `wire/pushSize.test.ts` (Euchre's measured max).

### Added — the card-ranking seam (ROADMAP 6, part 1: no behaviour change)

- **`GameDef.ranking`** (`CardRanking`: `effectiveSuit(card, trump)` and
  `rankValue(card, trump)`) decides which suit a card follows and wins as and
  how cards rank inside a suit — the one seam Euchre's bowers need, where the
  jack of the same colour as trump counts as trump and both bowers outrank
  the ace. `STANDARD_RANKING` (the printed suit and rank) is the default:
  `determineWinner`, `effectiveLeadSuit`, `nextLeadSuit` and `wouldWin` take
  the ranking as a trailing optional argument, the engine stores a led card's
  effective suit as the trick's lead and resolves the trick by the def's
  ranking, `mustFollowLeadWith(ranking)` is the follow-suit rule
  (`mustFollowLead` is the standard one, unchanged), and the Tactician's
  trick play reads trump membership and in-suit order through it. Every
  existing game is byte-identical: the golden trajectories are unchanged and
  the seam test runs a frozen copy of the pre-seam resolution against the
  new one on 3000 random tricks from both decks. Not in this part: the bots'
  table memory still counts trumps by printed suit (the Euchre game PR owns
  that with its bidding phase).
- Tests: `cardRanking.test.ts` (new: a Euchre-shaped bower ranking through
  `determineWinner`, `nextLeadSuit`, `effectiveLeadSuit`, `wouldWin`,
  `mustFollowLeadWith` and an engine-resolved trick; the frozen-copy
  differential; every game plays identically with `STANDARD_RANKING` named).

### Changed — a partner-aware Spades Tactician (ROADMAP 5)

- **The Tactician plays for its team in games that declare `partnerships`.**
  Bidding (per-seat bids, Spades): nil on a hand with nothing to win (no
  likely trick, at most three low trumps), never into a partner who already
  bid nil; otherwise a team-aware count — a little under the raw estimate
  (an over-bid costs 20 × the bid, an under-bid one bag), one more when
  covering a partner's nil, and never past what the pair can take once
  partner's bid is on the table. Play: cover partner's nil (lead high, win as
  high as possible before them, overtake a trick they are unluckily winning
  instead of trusting it), and once the team contract is made duck every
  trick that would only be a bag — unless the opponents can still be set,
  when a trick taken from them (−10 × their bid) outweighs a bag.
  `src/bots/partnership.ts` (new) reads both contracts off the table;
  `makeTactician({ partnerAware })` builds the variant, `tacticianBot` is the
  partner-aware one, and the solitaire games are untouched (their golden
  trajectories are unchanged). Measured over 40-match samples at three seeds:
  the new pair beats the old pair 64-73 % of the time (combined over both
  seatings), and both pairs beat a Random pair every time.
- **Bridge is unchanged.** A "second hand low" default for the Tactician was
  tried and measured neutral over 400 Tactician-pair matches (0.517 vs 0.520:
  the seating effect alone), so it was not kept; the PIMC solver is the
  Bridge card player that matters, and the server's fill bots defer to the
  bidder for the auction as before.
- Tests: `spadesPartnerBot.test.ts` (new: both contracts and the "can they
  still be set" flag; nil and never-into-a-nil; the pair cap; one more for a
  nil cover and a little under otherwise; Oh Hell bids identical with the
  option off; covering a nil by lead, by winning high, by overtaking; ducking
  once made vs contesting while the opponents can be set; Bridge identical),
  `botStrength.test.ts` (two Spades partnership rows on `teamWinShare`, a new
  fixture helper), `botTrajectory.test.ts` (the eight Spades rows re-recorded
  on purpose; every other row unchanged).
- **The bench ladder has a Spades row.** `bench/empirical-ladder.ts` seats a
  partner (`Row.partner`, seat 2) beside seat 0 and credits a partnership win
  to the pair, so "Spades: Tactician vs Random" measures the Tactician pair
  against a Random pair by per-hand team win share. The Stage 1 artifact
  published no Spades target, so the row's target is its own baseline,
  recorded 2026-09-30 at the gate's N, seeds and budget: 94.9 % pooled, 95 %
  CI [93.8, 96.0], per seed 95.4 / 94.2 / 95.2. The other eighteen rows
  reproduce their 2026-09-27 baselines bit-for-bit (the change is gated to
  games that declare `partnerships`).
- **The search bots' Spades reward charges every bag its expected cost.**
  `spadesSeatReward` (`src/modules/scoring.ts`, wired through
  `botHints.seatReward`) is the hand score minus 10 per bag the seat's team
  took this hand — the sandbag penalty spread over its threshold — so an
  overtrick is worth −9 net to Forecaster / Strategist rather than +1 (audit
  note 34). It stays hand-local (the reward never reads the match's running
  count) and the reward range constants are unchanged (the charge fits inside
  the documented span). A separate commit so its effect is attributable, and
  at match level it is large: over 80 Forecaster-pair matches to 500 (40 per
  seating, fixed seeds, the same bot with the old reward in its context for
  the other pair), the pair on the charged reward won 87.5 % and 82.5 % of
  them, by 325 and 252 points a match on average over about nine hands. The
  per-hand bag count itself barely moves over 40 hands (4.63 → 4.50), so the
  points come through the bids and the sandbag penalty the other pair keeps
  paying rather than a visible drop in bags; the mechanism was not decomposed
  further. Tests: `spadesReward.test.ts` (new: the
  formula and its zero before scoring; `terminalReward` stays within
  `[0, scale]` and equals the charged score plus the shift on hands that did
  take bags). No golden trajectory uses a search bot on Spades, so the goldens
  are unchanged.

### Docs — before the first deploy (V3_RELEASE_READINESS gate 3 groundwork)

- `docs/RUNBOOK.md` opens with "Before the first deploy": the setup order
  (STAGE3_PROTOCOL's four steps plus `ADMIN_TOKEN` per environment), what was
  rehearsed without an account (both environments' `wrangler deploy
  --dry-run` with the workflow's `--var`s; the UI build with a
  `VITE_LOBBY_URL` under budget) and the gate 3.2 checks as `curl` commands
  (`/healthz`, a foreign `Origin` → 403, an unissued room → 404, create-match,
  the tail), then the four-device script and the tally (run on the released
  3.0.0, since the tag now comes first).

### Added — seat names (V3_RELEASE_READINESS R23)

- **The others read your name, not "Seat 2".** An additive wire field:
  every `welcome` / `state` carries `seatNames` beside `presence` (a
  sanitized display name per seat, null for an unnamed human, a bot and an
  empty seat; public, never an id), and `rejoin` takes `displayName` like
  `join` does. The server keeps a name for as long as the seat binding (a
  mid-match `leave` leaves it for the stand-in; a `leave` that frees the seat
  drops it), carries it in the snapshot (an older snapshot restores unnamed),
  and pushes a rename to the table like a presence change. Names are
  sanitized on both ends (`src/wire/displayName.ts`: control and format
  characters stripped — a zero-width joiner cannot impersonate a name —
  whitespace collapsed, trimmed, capped at 64).
- **Where you set it.** Settings → Network → **Your name** (persisted as
  `remoteName`), the **Play online** block (beside the friends chips), and
  the waiting panel of a remote table (**set name** / **rename**), which also
  lists who has arrived by name. A change while seated re-sends the handshake
  with the new name — no reconnect — and the table sees it at once. On the
  felt the other seats read by name where there is one, "Seat N" where there
  is none, and "You" for yourself.
- Tests: `server/seatNames.test.ts` (new: the welcome and the pushes, a
  spectator, fill bots unnamed, sanitizing, rename by rejoin and by a bound
  join, leave before the deal vs mid-match, the snapshot round-trip and a
  legacy snapshot), `wire/displayName.test.ts` (new), `wire/schema.test.ts`
  (the tuple, the cap, rejoin's name), `ui/seatNames.test.tsx` (new: names on
  the felt and a rename push; the saved name on join; the waiting panel's
  form re-sends the handshake without a reconnect; the Network field),
  `ui/remoteView.test.ts`, `persistence.test.ts`, and `e2e/remote.spec.ts`
  (the spectator sees the player's name after it is set in Settings).

### Tests — the environment lying to the code (V3_RELEASE_READINESS §5)

The readiness review's testing strategy, audited on 2026-09-30: items 5
(timing against a same-run baseline) and 6 (the coverage ratchet, `worker/src`
included) were already in the tree; 1 (a socket that swallows pings or never
closes) and 2 (a hibernated room with a stand-in, a leave in flight) are what
gate 2's transport and Durable Object tests exercise. The three that were
missing:

- **Hostile-but-valid moves through the reducer (§5.3).**
  `tests/server/hostileMoves.test.ts` (new) replays the engine-hardening cases
  through `InProcessServer.handle` with four passive recorder seats: a forged
  suit/rank on a real id is played as the real card and every seat sees the
  real card; an unknown id, another seat's card, a duplicated pass and a
  fractional or NaN bid are `illegal-move` to the sender only, with the `seq`
  echoed and no frame to any other seat; a play naming another seat, out of
  turn or in the wrong phase is `not-your-turn`; a forged pass is canonicalized
  (the sender sees their real cards, the others see `committed`); after a
  rejection the next seq goes through.
- **Two tabs on one invite (§5.4, R1).** `e2e/remote.spec.ts`: a second tab
  of the same browser takes the seat with the same hand, the first stops with
  "open in another tab or app on this device" and does not fight back over
  three seconds, and **take over here** brings the seat back to it.
- **A socket that dies without a close frame (§5.4, R2).** The e2e room
  server gains `POST /__mute`: every socket of a room goes silent without
  closing (no keepalive answer, no pushes, no reads), the way a phone's
  connection dies when it sleeps through the server's close. The spec fires a
  `visibilitychange`, and the browser notices within `KEEPALIVE_TIMEOUT_MS`,
  reconnects on a fresh socket and plays a card through it.
- `tests/ui/mockWebSocket.ts`: `simulateClose(code, reason)` delivers a late
  close with any code; its silence on keepalives is the swallowed-ping dial.
- The PR template's checklist names the bench gate for `src/bots` and
  `src/games` changes (§5.7).

### Added — the tester kit and a report-a-problem link (V3_RELEASE_READINESS gate 4)

- **`docs/TESTING.md` (G1).** Where the game is, what to expect, the 20-minute
  solo checklist (moved out of README so it has one home), the 30-minute
  four-device remote script — the plan's §8 steps plus the readiness review's
  three: the invite opened twice on one phone (R1), a phone backgrounded with
  the socket alive (R2), a lone player backgrounded (R4) — with a results
  table for gate 3's run, how to report, and the host's cadence, weekly tally
  and beta exit checklist (G3, G4). The Welcome picker links it ("read the
  tester guide").
- **Report a problem (G2).** `ui/data/reportProblem.ts` builds a new-issue URL
  with the bug-report template's sections and the diagnostics block already
  filled in — the same text **copy diagnostics** produces, so the build, the
  mode, the room and the player *tag* (never the id) arrive with every report.
  `ReportButton` sits beside **copy diagnostics** in Settings → Rules, under
  a remote table's **connection details**, and on the crash screen (with the
  error as the title). The link's address is built at click time and followed
  as an ordinary new-tab navigation, so no popup blocker gets a say and no
  backend or analytics is involved.
- **Doc reconciliation (4.1).** The 40 drift rows of the readiness review's
  §3.4: wire v3 in README; the shipped-lists in README and ROADMAP; the test
  inventory (101 files / 1071 tests; nine specs; the 20-match Forecaster row);
  hibernation in `wrangler.toml`, `MatchRoom.ts` and the 3b entry below;
  `ownPass` and `presence` in STAGE3_PROTOCOL; the QUICKSTART's
  `.gitattributes`, script list and spec list; the UI README's dialog, card
  and file rows; the bench-gate comment in `tests/botStrength.test.ts`; A1, A3,
  G1, G2, G5 and §6 annotated in `V3_HARDENING_PLAN.md`; the Hosting bullet
  removed from ROADMAP 8 (`deploy.yml` deploys Pages). `npm test`'s timing has
  one home (CLAUDE.md) and the manual checklists one (`docs/TESTING.md`).
- **Worker: wrangler 4.144.0** (lockfile only, within `^4.140.0`): the
  `audit` job went red on 2026-09-30 when new undici advisories
  (GHSA-3wwx-pv8p-q78v and nine more) landed on the miniflare that wrangler
  4.140 bundles; 4.144 carries the patched miniflare / undici 7.29.1.
- Tests: `ui/reportProblem.test.ts` (new: the URL, the template sections, the
  verbatim block, the title, the cap), `ui/localUx.test.tsx` (the crash
  screen's report link carries the error; the Welcome picker links the tester
  guide), `ui/remoteAppUx.test.tsx` (the remote report link carries the player
  tag, never the id).

### Fixed — the browser survives a second tab, a sleeping phone and a dead room (V3_RELEASE_READINESS gate 2, browser half)

- **A second tab no longer fights the first (R1).** Every server closes the
  socket a reconnect replaces with `4000 'superseded by reconnect'`; the
  browser transport treated that like any drop and reconnected, which
  superseded the other tab, which reconnected, every 250 ms for as long as
  both lived — and burned the household's upgrade budget doing it. The
  close code is now terminal (`SUPERSEDED_CLOSE_CODE`): the transport stops
  with `lastClose` saying why, the banner reads "This table is open in
  another tab or app on this device", and only **take over here** reconnects
  (`reconnectNow`), superseding the other tab on purpose. The Worker's upgrade
  limiter is keyed on IP *and* room, so a storm on one table can no longer
  lock a household out of every other table for the rest of the minute.
- **A socket that says open but is dead is noticed (R2).** The 45 s keepalive
  now expects an answer: nothing back within `KEEPALIVE_TIMEOUT_MS` (10 s)
  drops the socket into the reconnect loop, and any inbound frame proves it
  alive, not only the `pong`. A tab coming back to the foreground sends a
  keepalive at once. Before, a phone that slept kept a "live" pill for
  minutes while every tap went into the void and the seat only turned
  `away` after the Worker's 10-minute sweep.
- **A room that never answers has a way out (R6).** After
  `DEAD_ROOM_ATTEMPTS` (4) first connects with no welcome — a room purged
  after a day, a wrong address — the banner says the table isn't reachable
  and offers **keep trying** and **start a new table** (back to local play,
  the room forgotten). A room that answered once is a reconnect, never
  "unreachable".
- **Phones (R13–R20).** `loadState()` / `saveState()` survive a
  `localStorage` getter that throws (site data blocked: a white page before
  the error boundary existed). The crash screen gains a plain **Reload** that
  keeps the saved match. A phone held sideways gets the phone layout (the
  breakpoints are by width *or* by height under 520 px), and when it is also
  wide the side panels flank the trick area so the whole trick is above the
  docked fan at 844 × 390. `touch-action:
  manipulation` on every control, so a fast second tap plays a card instead
  of zooming. On a phone the session controls fold into one **session** menu
  in the header (`useMediaQuery`, one copy in the DOM), so the felt stays on
  screen above the fan. Eleven sub-44 px controls (the Network tab's pickers
  and create button, the intro's back / Full rules / Begin, the observation
  panel's buttons, the tournament summary's) are 44 px tall. "This table is
  full" says what to do when the seat is held from another browser or app on
  the same device. The bot watchdog allows `BOT_PREPARE_WATCHDOG_MS` (30 s)
  while a lazy engine loads, so a slow phone on a slow network is a wait,
  not a stall. A `?seed=` match no longer overwrites the saved match.
- Not done here: seat names (R23) need the server to carry a name per seat,
  an additive wire field; a small cross-layer PR of its own — shipped later
  in this release (see "seat names" above).
- Tests: `ui/webSocketTransport.test.ts` (a 4000 close before and after the
  first open, any other code still reconnects, the keepalive deadline and
  what clears it, the foreground keepalive, `close()` disarms it),
  `ui/remoteAppRecovery.test.tsx` (the superseded banner and take-over, the
  unreachable banner and its way out, a room that answered once is never
  unreachable), `persistence.test.ts` (a throwing getter),
  `ui/robustness.test.tsx` (the reload button; the load budget),
  `worker/fetchHandler.test.ts` (another room is not limited),
  `e2e/mobile.spec.ts` (the trick area and the fan on screen together; a
  phone held sideways, all four cards of a trick above the fan),
  `e2e/remote.spec.ts` (a seeded Bridge deal where the browser is the dummy:
  the e2e room server takes `?seed=` on a room URL; a DOM recorder in the
  page keeps the evidence, since the bot declarer plays the whole hand out
  in about a second).

### Fixed — the table survives evictions, empty rooms and bot bugs (V3_RELEASE_READINESS gate 2, server half)

- **A stand-in survives an eviction (R3).** The room record carries
  `standIns`: the seats whose away grace had already run out — a stand-in
  playing, or a takeover waiting for an audience. A restore (a wake after
  hibernation, a deploy, the idle sweep) takes those seats over again on
  the first tick instead of arming a fresh 90 s grace for every absent
  human, so a quiet table between two bot moves no longer costs the other
  three another minute and a half after each eviction. The steward's
  `armAllAway(expired)` and `expiredAway()` carry it; the room persists on
  every takeover, stand-down and deferral, since the seat itself may not
  commit anything for a while. The e2e room server does the same across its
  simulated restart.
- **Nobody to play against: the table waits (R4, decided "pause").** A
  stand-in is only seated while someone else is at the table — another
  seated human with a transport attached, or a spectator
  (`InProcessServer.othersAtTable`). A lone human's three fill bots no
  longer play the match out to an empty room while they take a call: the
  grace still runs out and the seat reads `away`, the takeover is deferred
  (`stand-in-deferred` in the logs) and happens the moment someone arrives
  (the server's new `onAudienceChange`), or is cancelled by the player's
  return. A stand-in already playing keeps playing. A takeover now always
  runs from a timer (0 ms when due), never inside the server callback that
  made it due, so a mid-match `leave` seats its stand-in on the next tick.
- **`abandon` during a hand-summary hold reports the scored hand (R5).**
  The hold's deferred match holds the post-hand totals; `abandon` now ends
  the match on those — what a match reaching its target reports — while the
  felt keeps the scored hand and the deferred deal is never played. Before,
  the final `state` and `matchOver.finalScores` carried the totals from
  before the hand everyone had just watched being scored.
- **A bot's bug costs a move, never the table (R8).** `LocalClient` plays
  the phase's guaranteed-legal fallback when its strategy throws
  (`onBotError`), so the seat never goes silent; the paced bot sink guards
  its `receive`, so a throw past the strategy goes to `onError` and never
  into the server's broadcast loop; and `InProcessServer` isolates every
  sink during a broadcast — a throw is reported to the new `onSinkError`
  hook (the Worker logs it as `sink-threw`), or rethrown once every other
  sink has been served, so a commit is never half-announced.
- **Fill-bot ids stay in the Worker (R9).** The one log line that carried a
  bot's raw id (`bot-move-failed`) now carries its tag, and an upgrade whose
  `playerId` is one of the room's bot ids is refused with 403
  (`room-refused`, `reason: bot id`).
- **A socket whose player left is not re-attached on a wake (R10).** Its
  attachment is flagged `left`; a wake rebuilds the room from it but gives
  it no sink, so a stand-in is no longer stood down for nobody after a lost
  close frame; the socket's next `join` re-attaches it (K8 still holds).
  Left sockets count toward the player-socket cap and are closed by the
  idle sweep once silent, so an open-and-leave loop cannot hold sockets
  outside both.
- **A superseded socket is released (R1, server half).** The socket a
  reconnect replaces is marked released before its `4000` close, so a wake
  never re-attaches it and its late close never wakes the room.
- Tests: `server/seatSteward.test.ts` (the pause: a lone human's grace runs
  out with no takeover, a spectator or another human unblocks it, a return
  cancels a deferred takeover, a stand-in keeps playing when the audience
  leaves, `armAllAway(expired)` takes over on the next tick),
  `server/abandon.test.ts` (final scores and the felt after an abandon
  during a hold), `server/botErrors.test.ts` (the three nets),
  `worker/matchRoom.test.ts` (a stand-in across a wake, a lone player's
  seat deferred then taken over when a watcher arrives, a left socket not
  re-attached and re-joining later, a bot id refused, left sockets under
  the cap and swept, the superseded socket released),
  `server/snapshot.test.ts` (the PRNG-continuity case plays a short match:
  its bots send synchronously, one recursion level per move, and a full
  200-point match sat within reach of a worker thread's stack).

### Changed — tests and CI that report the truth (V3_RELEASE_READINESS gate 1)

- **The bot-worker e2e measures the page, not the runner (R24).**
  `e2e/botWorker.spec.ts` timed a Settings click with `Date.now()` around
  Playwright's `click()` and `toBeVisible()`, which spans CDP round trips and
  the assertion's polling steps (up to a second apart) on top of anything the
  page did; a shared runner took 1650 ms against a 1500 ms budget with the
  page idle, and `failOnFlakyTests` turned the retry into a red `main`. The
  page now stamps each tap itself, from the pointerdown's own timestamp to
  the first frame after the dialog is in the DOM, and the throttled open is
  budgeted against the unthrottled open measured in the same run (6× for the
  throttle, a 150 ms floor, plus one 200 ms frame). The main-thread stall
  total stays the primary assertion, unchanged.
- **Coverage covers the Worker and has floors (R26).** `npm run
  test:coverage` includes `worker/src` (95.0 % lines / 83.1 % branches when
  measured) and `vitest.config.ts` sets per-directory thresholds for lines and
  branches, each about two points under the 2026-09-28 measurement, so a
  regression fails the coverage job instead of an arbitrary bar. The floors
  are listed with their baselines in the config.
- **A nightly flake census.** `.github/workflows/e2e-repeat.yml` runs every
  Playwright test three times with no retries (nightly, or by dispatch with a
  chosen count) and `bin/e2e-flake-report.ts` tallies the JSON report into
  the job summary; when anything failed it opens or comments on a "Nightly
  e2e flake report" issue, as the bench gate does. The job is red only when
  no report was written. Tests: `tests/e2eFlakeReport.test.ts` (attempts per
  spec and project, skipped attempts ignored, retries counted, nested
  describe blocks, the Markdown, an empty report, a pipe in a title).
- **The smoke budget scales with instrumentation.** Under v8 coverage the
  smoke suite's slowest cases (Hearts and Sloppy Seconds × Forecaster) take
  ~57 s on the CI runner and up to ~100 s on a slower host, against a 90 s
  budget written for their ~29 s uninstrumented time; two runs in a row on
  that host timed both out.
  `vitest.config.ts` doubles the `slow` project's timeout when `--coverage`
  is on the command line, so the budget stays ≥ 3× the measured time in
  both modes. No assertion changed.
- The three-seed bench gate had its first run by hand on 2026-09-29 and
  passed on every row (R25).

### Docs — readiness review (2026-09-28)

- `V3_RELEASE_READINESS.md` measures this head (check, slow tier, coverage,
  Playwright, CI history), records what a fresh review of the shipped code
  found (R1–R30: the two-tab supersede loop, undetected half-open sockets,
  a stand-in reverting to a fresh grace on every wake, the solo-player
  takeover, `abandon` during a hold, the dead-room trap, phone polish, the
  wall-clock e2e assertion that turned `main` red, the unmeasured Worker
  coverage, and 40 doc-drift rows) and sequences the rest of 3.0.0 as four
  gates. No code changes.

### Added — remote pacing (ROADMAP 3a)

- **Server-side hand-summary pause.** `InProcessServer` takes
  `handSummaryMs`: a hand-ending move broadcasts the `scoring` state and holds
  it before the finalized match and the fresh deal go out one push later. The
  scoring push carries the *pre-hand* match (the engine's local shape), so
  clients project the post-hand totals with `finalizeHand` exactly as the
  local UI does; a concluded match never pauses. The next hand is dealt
  eagerly at the hand-ending move (the timer only commits + broadcasts), so
  the transition stays atomic and the RNG order is unchanged. Moves during the
  pause bounce as `not-your-turn`; rejoin returns the scoring view;
  `dispose()` cancels the timer. Absent the option (every in-process caller,
  test and demo) the transition stays synchronous. The Worker sets 6.5 s
  (≈5 s of summary after the final trick's hold).
- **Client-side trick hold.** `useRemoteMatch` applies a push that completes
  a trick, then holds for `trickHoldMs` (default 1.4 s, the local beat).
  Pushes during the hold are buffered, newest wins, and applied when it ends
  (which may start the next hold); `submit()` refuses during the hold and the
  widgets are disabled, so no move is built on a stale version. A
  re-handshake clears the hold. `RemoteApp` renders the resolved trick on the
  felt meanwhile and shows `HandSummaryModal` for a `scoring` push once the
  hold has run (projected through `finalizeHand` mid-match, read as-is at
  match end), with a Dismiss/Close button — the server advances on its own.
- **Spectator links.** Invite links take `&role=spectator` (`seated` is
  accepted as the explicit default; anything else is rejected); the Network
  tab and the waiting panel offer a second "spectator link", and a **Join as**
  picker persists as `settings.remoteRole`. Creating a match writes the room
  URL and the role in one settings write (two successive single-field setters
  each spread the same stale snapshot, and the second undid the first).

### Added — Worker state persistence (ROADMAP 3b)

- **A restarted room resumes where it was.** `InProcessServer` gains
  `snapshot()` / `InProcessServer.restore()` — plain JSON data covering
  match, hand, stateVersion, seat bindings, seq cursors, the PRNG state word
  and a hand-summary hold in progress (kept through `dispose()`, so a
  snapshot taken at teardown still carries the deferred deal; a snapshot with
  a mid-match scoring hand and no deferred deal is refused rather than
  restored as a room that can never advance) — and an `onCommit` hook fired
  after every committed change (a seat bound or freed, a move, the deferred
  deal; never a ping or a no-op `leave`). `MatchRoom` writes the room record
  to Durable Object storage on each commit and, on the first connection after
  a restart (deploy, runtime eviction, idle sweep), restores the server from
  it before serving: the bots re-seat under their original ids via `rejoin`
  (`fillSeatsWithBots` `resume`; the ids are minted up front with
  `mintBotIds` so the bots' own joins commit a complete record), and a
  returning browser's `join`/`rejoin` lands on the same hand, same cards,
  same turn, with `resumed: true`.
- **Deals never repeat.** `mulberry32` exposes its state word
  (`SeedablePRNG.state()`); the snapshot carries it, so a restored room deals
  the cards it would have dealt, never ones players already saw.
- **Record lifecycle.** The idle sweep (10 min of inbound silence) only
  releases the live room — sockets, bots, timers — and keeps the record so a
  returning player resumes; a room silent for 24 h is purged, judged from the
  record's own activity clock (refreshed on every commit, on each socket
  close, and at the sweep; a server-initiated close never counts). A
  concluded match is never persisted or restored — the room URL hosts a fresh
  match, as before — and a record the server can't restore is discarded and
  the room boots fresh instead of wedging. Hibernation remained future work
  at this point (the room's timers would need re-deriving on wake); it
  shipped later in this release — see "the Worker hibernates (D9)" below.

### Added — remote-mode Playwright spec (ROADMAP 3c)

- `e2e/remote.spec.ts`: an invite link seats a real browser at a bot-filled
  table, a card round-trips through the server, and the trick counter
  advances; a spectator link watches the same room without a seat. Backed by
  `bin/e2e-room-server.ts`, a Node stand-in for the Worker (same
  `/match/:gameId/:roomId/ws?playerId=` contract, one isolated room per test
  attempt, three server-side bots, a short hand-summary pause, the same
  socket-supersede rule as `MatchRoom`), started by `playwright.config.ts`
  alongside the preview server. `E2E_ROOM_PORT` moves all three off 8788.

### Changed — dependency refresh (ROADMAP 4)

- **Tooling.** ESLint 9.39 → 10.11 with `@eslint/js` 10 (flat config
  unchanged), typescript-eslint 8.59 → 8.70, Playwright 1.60 → 1.63, Testing
  Library patch bumps, `@types/node` 22 latest, tsx, ws. Worker: wrangler
  4.91 → 4.140 with `@cloudflare/workers-types` 5; the Node-only `ws`
  transports are excluded from the Worker's tsconfig (MatchRoom never imports
  them; the root project still typechecks them). GitHub Actions checkout /
  setup-node / upload-artifact to v5.
- **Runners.** Vite 5 → 8 (`@vitejs/plugin-react` 6), Vitest 2 → 5, jsdom
  25 → 30. `vitest.config.ts` moves from the removed `environmentMatchGlobs`
  to two `projects` — `engine` (node) and `ui` (jsdom) — and sets
  `testTimeout: 120 s` because Vitest 5 enforces the per-test timeout on
  synchronous tests too (the smoke cases run whole matches synchronously;
  assertions unchanged). `npm audit`: 12 findings → 0.
- **Node 20 retired.** jsdom 30 (undici 8) needs Node ≥ 22.22 and Node 20
  reached end-of-life in April 2026: the CI matrix is Node 22 and 24, and
  `package.json` declares `engines.node: ">=22.22.2"`.
- **React 18.3 → 19.3.** Two type-level changes were all the code needed
  (the global `JSX` namespace is gone, so `RemoteApp.tsx` imports it;
  `useRef<T>(null)` is a `RefObject<T | null>`, which `useFocusTrap` returns).
  React 19's runtime is ~24 KB gz larger than 18's, so `vite.config.ts`
  splits react, react-dom and scheduler into `vendor-react-*.js` (rolldown
  `codeSplitting`), cached across app deploys and budgeted at 75 KB gz; the
  main entry chunk is app code only (~51 KB gz, budget 65).
- **Tailwind 3.4 → 4.3** as the `@tailwindcss/vite` plugin: PostCSS config,
  autoprefixer and postcss are gone, and `tailwind.config.js` becomes an
  `@theme` block in `src/ui/styles/theme.css`. The official upgrade tool
  renamed utilities across 25 component files, all meaning-preserving
  (`rounded` → `rounded-sm`, `outline-none` → `outline-hidden`, `blur-sm` →
  `blur-xs`, `x-[var(--t-…)]` → `x-(--t-…)`); a base-layer rule keeps Tailwind v3's
  default border color. CSS chunk 4.6 → 6.6 KB gz of 8.
- **TypeScript 7** (the Go compiler; `tsc` only, no JS API) runs type
  checking and the engine build for all three projects via the npm alias
  `typescript-native`, called by path — root check ~3.5 s → ~0.6 s.
  `typescript` 5.9 → 6.0.3 stays installed for typescript-eslint's
  compiler-API needs alone; drop it once that project supports 7.
- **zod 3.25 → 4.6, via `zod/mini`.** The wire schemas move to zod 4's
  functional, tree-shakeable API (`z.int()`, `z.optional(x)`,
  `z.string().check(z.minLength(1))`) with no change to what they accept or
  reject. The classic zod 4 API would have cost ~26 KB gz in the browser's
  lazy remote chunk (zod 3: ~13); mini costs ~5.

### Fixed — remote play (ROADMAP → V3_HARDENING_PLAN B5/B6)

- **StrictMode-safe transport lifecycle (K4).** `RemoteApp` creates the
  `WebSocketRemoteTransport` inside the effect keyed on the socket URL and
  closes it in that effect's cleanup, rendering a `RemoteSession` (keyed on
  the URL) only once a transport exists. Before, the transport was built
  during render behind a ref and closed — terminally — in an unmount cleanup,
  so under React StrictMode the simulated unmount closed it, the remount never
  rebuilt it, and the hook's `open()` rejected: remote play was dead under
  `npm run dev` (the production preview, without StrictMode, never showed
  it). Now the simulated unmount closes an instance that never opened and the
  remount builds a fresh one; `close()` stays terminal. Tests:
  `ui/remoteAppStrictMode` (one live socket after a StrictMode mount, `join`
  after open, URL swap, unmount).
- **Reconnect that does not give up (K3).** `DEFAULT_RECONNECT_CONFIG` is
  `maxAttempts: Infinity` with the backoff capped at 15 s (it gave up after 8
  attempts, ~32 s, with no way back but a reload). The transport exposes
  `attempt` and `reconnectNow()`, and in a browser retries immediately on
  `window` `online` and on `visibilitychange` → visible while it is trying.
  `reconnectNow()` skips a pending backoff and also aborts a socket still
  CONNECTING (a network switch black-holes the in-flight socket until the
  browser's own connect timeout, which left the button and the wake events
  dead for tens of seconds) — at most once per attempt, so a burst of clicks
  or wake events cannot tear down every socket it spawns; the wake events
  additionally leave a socket alone for its first `WAKE_STALL_MS` (2 s),
  since browsers fire `online` late and a healthy handshake must not be
  restarted by it. `open()` during a reconnect joins the loop instead of
  spawning a second socket; a restart from `'error'` counts as attempt 1.
  The hook exposes `reconnectAttempt` / `reconnectNow`. `RemoteApp` shows a
  `ConnectionBanner` — "Reconnecting… (attempt n)" after a drop,
  "Connecting… (attempt n)" while a first connect keeps failing (a wrong
  address is no longer an endless spinner), "Connection lost" when a finite
  transport gives up — with **Reconnect now** wherever a retry is possible;
  makes the action dock inert while not connected (the pickers stay mounted,
  so a half-made Hearts pass survives a blip); and its 5 s in-flight fallback
  only runs while connected — a card sent just before a drop keeps the dock
  gated until the resumed welcome shows it applied or the fallback re-enables
  it, and the hook's queued move (submitted while the socket is down) is
  resolved only by the next welcome, never by that timer. Tests:
  `ui/webSocketTransport` (defaults pinned, 20 drops with the delay capped,
  `reconnectNow` during backoff / mid-attempt (once per attempt) / from
  error, `open()` during a reconnect, wake events including the stall
  threshold and an event burst), `ui/remoteAppConnection` (gate survives the
  outage, dock disabled, `rejoin` on the reopened socket, fallback fires only
  once connected), `ui/remoteAppConnectionLost` ("Connection lost" and its
  button with a one-shot transport), `ui/remoteAppStrictMode` (the button
  aborts a CONNECTING socket; the first-connect banner).
- **Role-aware re-handshake (K2).** On reopen a seated client sends `rejoin`;
  a spectator re-sends `spectate` (the server drops a spectator's
  subscription on disconnect, so `rejoin` bounced and a spectator could never
  come back). On `rejoin-failed` or `unknown-player` the hook resets its
  handshake refs — and the rendered board with them, so nothing can be
  submitted against the forgotten server's stateVersion while the fallback is
  in flight, and a refused fallback (`table-full`) shows the waiting panel,
  not a dead board — and re-sends the initial `join` / `spectate`, so a client
  is never stranded on a banner; a `join` for an id the server still has
  bound routes to rejoin server-side, so nothing is lost when it does. The
  fallback fires at most once per connection (re-armed by every `open` and
  every welcome), so a transport whose identity guard refuses the fallback's
  own `join` with the same code cannot make it loop; `RemoteApp` no longer
  shows these two codes as an error banner, since the hook answers them
  itself. Tests: `ui/remoteMatchReconnect` (rewritten against a bridged
  `InProcessServer` with bot-filled seats: seated drop → `rejoin` → resumed →
  play, spectator reconnect, `rejoin-failed` fallback against a fresh server,
  the board cleared before the fallback welcome, `table-full` on the
  fallback, `unknown-player`, the loop-breaker against a refusing transport,
  a queued move flushed on reconnect at the same version, transport swap).

### Added — seat presence and an away-seat steward (V3_HARDENING_PLAN B1/B2)

- **Every `welcome` and `state` says who is behind each seat.** A new
  optional `presence` tuple (`connected` / `away` / `bot` / `empty`, public,
  no ids) rides on both messages, and a change that only affects presence —
  a seat bound before the deal, a seated player's transport dropped or
  re-attached, a bot marked or unmarked — re-pushes `state` with an
  unchanged `stateVersion` (and no view before the deal). Additive within
  wire v2: the server-message schemas are shape-only and a client falls back
  to "no presence" from an older server. `InProcessServer` learns which ids
  are bot-driven from its hosts (`markBot` / `detachBot`; bot fill marks its
  bots before they join). In the UI the seat panels draw an **away** / **bot**
  chip, the felt's centre says "Seat 3 is away…" instead of "is playing…",
  and the waiting panel counts "N of 4 seated". Tests:
  `server/presence.test.ts`, `wire/schema.test.ts` (tuple validated, absent
  accepted), `ui/components.test.tsx` (the chips), `ui/remoteMatchReconnect`
  (the hook follows presence-only pushes even during a trick hold).
- **A closed laptop no longer stalls the table.** `src/server/seatSteward.ts`
  is the hosts' away-seat policy: when a seated human's socket drops, the
  seat waits a grace period (`MatchRoom`: 90 s — a locked phone, a network
  switch, a reload) and then a stand-in Tactician takes it **under the same
  `playerId`** — a paced `LocalClient` attaches as the seat's sink and
  `rejoin`s, no binding changes, the seat reads `bot`, and the other three
  keep playing. The player's next socket supersedes the stand-in before its
  own `rejoin` lands; a return inside the grace just cancels it. After a
  restart every human is away until they reconnect, so the steward is
  re-armed for all of them on restore. The Node `WsServer` runs the same
  steward when given `awayGraceMs`; the e2e room server uses an 8 s grace.
  The paced one-slot bot client is factored out of bot fill
  (`pacedBotClient`) so fill bots and stand-ins share it. Tests:
  `server/seatSteward.test.ts` (full grace with the seat away, takeover
  plays the seat, a return inside the grace, a return after the takeover —
  the stand-in never moves again — spectators / strangers / fill bots
  ignored, a silent re-attach is not taken over, `stop()`, restore +
  `armAllAway`, a concluded match gets no stand-in), `worker/matchRoom.test.ts`
  (a closed tab's seat gets a stand-in after `AWAY_GRACE_MS` and the
  reconnect takes it back; a restart re-arms the grace and a reconnect
  cancels it), `server/wsServer.test.ts` (the opt-in steward over a real
  socket: away, then bot-driven, then the player's `rejoin` on a fresh socket
  stands the bot down, with a second recorder seat holding the match still).
  Four existing test files that read "the first state push" or "every push"
  (`rejoin`, `spectator`, `wsServer`, the trick-hold recorder) now skip the
  presence-only pushes, and `LocalClient` no longer re-decides on a push at
  the version it already acted on (a presence-only push), as the protocol
  now requires.
- **Review fixes folded in before merge.** A broadcast reads presence per
  recipient, not once up front: the Worker's `MatchRoom` and the e2e room
  server call `disconnect()` from inside a sink whose send threw, and the
  seats after it were handed the tuple the loop started with (the dropped
  player still `connected`). A bot taking a seat is one push, not two (its
  `connect` no longer re-broadcasts a presence its mark already sent). A
  fill join that bounces `table-full` releases its mark and sink instead of
  leaving them in the room for good. The Node `WsServer` sends nothing to a
  socket that is not open, so the presence pushes a shutdown provokes no
  longer surface as `tx-error` traces. Tests: `server/presence.test.ts` (a
  sink that drops its player mid-broadcast; one push per takeover),
  `server/botFill.test.ts` (bounced ids leave nothing behind).

### Changed — repo hygiene and an engine clean-up (V3_HARDENING_PLAN A2/A4–A6, C5–C10)

- **License and repo files (A5).**
  - Trystero is now **MIT-licensed** (`LICENSE`, and `"license": "MIT"` in
    both package.json files).
  - `SECURITY.md` explains how to report a problem privately.
  - `.nvmrc` pins Node 22, and `.npmrc` sets `engine-strict=true`.
  - `.editorconfig` and `.gitattributes` normalise to LF.
  - A bug-report template has a place to paste diagnostics, and a PR
    template carries the pre-push checklist.
  - `artifact/legacy-tests/`, which nothing ran, is gone.
- **One pre-push command (A6).** `npm run check` runs typecheck, worker
  typecheck, lint, `test:fast` (the unit tests without the smoke suite),
  `ui:build` and `bundle:check`. CLAUDE.md and the README point at it.
- **One version (A4).** `worker/package.json` now tracks the root version
  (then 2.4.0). `tests/version.test.ts` fails if a bump forgets one of them.
- **Naming (A2).** Where the root docs and the CI comments meant the Stage 1
  artifact by "v3.0", they now say "the Stage 1 artifact (artifact v3.0)".
  STAGE2_PLAN has a naming note instead. The CHANGELOG heading was then
  `Unreleased (3.0.0)`.
- **Compaction (C5).**
  - Specialist reuses the Sloppy Seconds scorers instead of a copy of them.
  - `strainRank` is exported once.
  - `randomLegalCall` picks from `legalCalls`, in the same order, so it
    makes the same pick.
  - `GAMES` keeps its key types, so `GameId` is its keys. `ALL_GAMES` is
    derived from it, and `gameById` / `isGameId` replace four hand-rolled
    lookups.
  - `CROSS_TABLE` names the one supported partnership pairing where it was
    hard-wired.
  - Dead exports are gone, and the double-dummy oracle moved to
    `tests/oracles/`.
  - `unseededPrng` now lives in `src/ui/data/`, the one place `Math.random`
    is allowed, and `WsClient` takes an `rng` option or seeds one from Web
    Crypto.
  - **Breaking:** `unseededPrng` is no longer in the public barrel.
- **Fixed: prototype keys counted as game ids (C5).** Persistence checked
  game ids with `in GAMES`, which accepts `'toString'`, `'constructor'` and
  `'__proto__'`. The new lookups check the object's own keys only.
- **Comments that were wrong (C6).** The header comments in determinize,
  saboteur, tactician, spades, scoring (all nine stages), bridgeBidder and
  `LocalClient` now describe what the code does.
- **Guards (C7).**
  - `encodeCard` throws on a special suit instead of encoding garbage.
  - `dealHand` asserts that a hook-rule game's first bidder sits left of the
    dealer. That includes a def that opens bidding through its own
    `initialHandState`.
  - `memory.ts` documents its 13-card, 104-point assumption.
- **The viewer's own Hearts pass reaches the viewer (C9).**
  - `PlayerView.ownPass` carries the seat's own completed pass, and never
    another seat's.
  - `reconstruct` turns it back into a pass log holding only the viewer's
    entry, so a remote bot seats the cards it passed with their recipient,
    as a local bot does.
  - The field is additive and the server's view is not deep-validated, so
    there is no wire bump.
- **Faster hot paths (C10).**
  - `intersectLegalMoves` hands back a single rule unchanged. That was only
    behaviour-identical once Wizard's `mustFollowLeadOrSpecial` returned its
    cards in hand order like every other rule; the golden trajectories
    caught the difference.
  - `buildDeck` caches a frozen deck per config.
  - A single-rule `legalMoves` call went from 0.45 µs to 0.01 µs, and a
    Whist Strategist decision from about 24 ms to about 15 ms.
- **Tests (C8 and the rest).**
  - `diminishingWhist.test.ts`: a one-card hand is dealt and played through
    to scoring.
  - `engine.test.ts`: every branch where all four seats tie.
  - `wire/pushSize.test.ts`: every game's largest push stays under the
    64 KB cap. The largest measured is 8,030 bytes, and each game's is
    pinned.
  - `engineHardening.test.ts`: the hook-rule invariant.
  - `doubleDummy.test.ts`: special suits are refused.
  - `wire/view.test.ts`: `ownPass` is the viewer's own, it never leaks, and a
    remote bot's determinization seats the passed cards.
  - `legalMoves.test.ts`: every game's legal moves are a subset of the hand
    in hand order.
  - `deck.test.ts`: the deck cache.
  - `worker/routing.test.ts`: `gameById` refuses prototype keys.
  - The 99 golden bot trajectories are unchanged throughout.

### Tests — reconnects, the Worker handler, the local loop, determinism (V3_HARDENING_PLAN F1–F4)

- **Reconnects end to end (F1, T2).** `e2e/remote.spec.ts` now covers:
  - going offline mid-hand: the banner shows, and when the connection
    returns the browser has the same hand and it is still its turn;
  - a reload mid-match: the same seat and the same cards;
  - a room restart mid-hand. `bin/e2e-room-server.ts` gains
    `POST /__restart`, which works like a Worker restart: the snapshot goes
    through JSON, the sockets close 1012, and the room is restored with the
    bots resumed. The browser reconnects to the same hand and play goes on.
- **Offline is noticed at once.** The browser transport now drops an open
  socket on the window `offline` event, so the banner says so straight
  away. A dead socket can take tens of seconds to report its close, and
  under DevTools' offline emulation it never does. The `online` event that
  follows reconnects immediately (B5). Covered in
  `ui/webSocketTransport.test.ts`.
- **The Worker's edges (F2, T1).**
  - `worker/fetchHandler.test.ts` covers:
    - the CORS preflight with and without an allowlist, and under DEV_MODE;
    - which client address counts for rate limits: CF-Connecting-IP, else
      the first X-Forwarded-For hop, else one shared bucket;
    - the 400 for an over-long playerId;
    - the 404s for an unknown path or game;
    - the exact `/healthz` shape.
  - `worker/matchRoom.test.ts` covers:
    - a forged playerId: closed 1008 and not applied;
    - an oversize frame: 1009, measured in UTF-8 bytes;
    - an undecodable frame: 1003;
    - the supersede: the old socket's late close leaves the new one bound;
    - the alarm re-arming from an active socket's clock.
- **The local loop (F3, T1).**
  - `ui/localLoop.test.tsx` covers `useMatch` bot pacing, the trick hold,
    pause and step, reset and reseed, and `advance` to the next deal. It
    also covers `useSettings` round-trips, the keyboard paths through a
    card, the pass picker and the bid picker, and
    `<StrictMode><App/></StrictMode>`.
  - `e2e/local.spec.ts` covers the hot-seat hand-off, a settings round-trip
    across a reload, a tournament Run 10, the replay viewer, the hand
    summary to the next hand, and the match-end result. Bridge over remote
    is in `e2e/remote.spec.ts` and holds for whichever seat the browser
    gets.
- **Fixed: Esc was lost in the replay viewer.** After End disabled the
  focused "next" button, focus fell out of the dialog to `<body>` and Esc no
  longer reached it. `useDialog` now handles Esc on `document` for the
  topmost open dialog only, so the hand summary under the replay stays open.
  Covered in `ui/dialogs.test.tsx`. The Hearts pass picker's commit button
  also gains its 44 px height.
- **Determinism over wall-clock (F4, T3/T4).**
  - The 13 sleeps in `server/wsServer.test.ts` are now `vi.waitFor` on the
    thing waited for. The malformed-JSON case proves the bad frames were
    processed by a keepalive round trip, instead of waiting 100 ms.
  - `strategist.test.ts` counts iterations under a stepped clock, not
    milliseconds.
  - `testTimeout` drops from 120 s to 15 s. The smoke suite gets its own
    Vitest project with 90 s, and the slow files carry explicit budgets.
  - The `ui` project has `setupFiles`, so each file no longer imports
    `./setup.js`.
  - The bot-strength tests are documented as fixed-seed determinism checks.
    Forecaster plays 20 matches and must win at least 45%; it won 14/20.
    Bridge must score at least 1.2× and win at least 20 of 24 boards; it won
    24/24.
  - `npm test` takes about 115 s, up from about 100 s, because of the longer
    Forecaster sample.

### Changed — honest e2e, tiered CI, supply chain, lint everything (V3_HARDENING_PLAN F5–F9)

- **The Bridge e2e is deterministic (F5, T5).**
  - `e2e/bridge.spec.ts` plays `?seed=28`. On that seed the scripted human
    opens 1NT and becomes the declarer.
  - The spec used to deal at random and restart whenever the human ended up
    as the dummy, and failed about 1.7% of the time by design.
  - It now asserts that it plays at least two cards from the declarer's
    own hand and at least two from the dummy's. If a bot change ever moves
    the contract, the first assertion fails and says so.
  - In CI, Playwright fails a test that passes only on a retry
    (`failOnFlakyTests`), and writes the HTML report that the failure upload
    expects. The room server is never reused from another checkout.
- **Fixed: the light theme faded in from the night palette.**
  - The theme class was set by an effect, which runs after the first paint.
    So every `transition-colors` element faded from night to light over
    about 150 ms on load.
  - `failOnFlakyTests` exposed this on its first CI run: axe in the
    light-theme a11y spec sometimes measured mid-fade colours and failed
    once before passing on the retry.
  - `main.tsx` now puts the saved theme and reduced-motion classes on
    `<html>` before React renders.
  - `e2e/a11y.spec.ts` asserts that no colour transition is running when
    the picker appears. That assertion failed on the old code and passes now.
- **CodeQL on this repo:**
  - The job needs `actions: read`, which its first run lacked.
  - Results upload to code scanning only when the repository variable
    `CODE_SCANNING` is `true`. Code scanning isn't enabled on this private
    repo, and the upload failed the job.
  - The SARIF file is always kept as an artifact, and the job summary gives
    the number of findings.
- **Tiered suite (F6, T6).**
  - The six files that take most of `npm test` are in a Vitest project named
    `slow`, with a 90 s budget: smoke, botStrength, doubleDummyDifferential,
    bridgeBotStrength, strategist and doubleDummy.
  - `npm run test:fast` runs the `engine` and `ui` projects in about 40 s.
    `npm run test:slow` runs about 1m40s.
  - `npm test` still runs everything.
- **CI mechanics (F6, T7).**
  - The Node 22 + 24 matrix runs the fast tier. `slow-tests` runs once,
    alongside it.
  - Every job has `timeout-minutes`, and the workflow token is
    `contents: read`.
  - Only a PR run is cancelled by a newer push. A push to `main` or the
    weekly gate always finishes.
  - PR jobs skip the schedule trigger.
  - `@playwright/test` is pinned to 1.63.0. The e2e job caches
    `~/.cache/ms-playwright` keyed on that version: `install --with-deps` on
    a miss, `install-deps` on a hit.
- **Supply chain (F7, T7).**
  - `.github/dependabot.yml` updates root npm, `worker/` npm and GitHub
    Actions weekly, grouped by minor/patch. `@playwright/test` is limited to
    patch updates, since the browser cache is keyed on it.
  - `codeql.yml` runs CodeQL (JavaScript/TypeScript) over `src`,
    `worker/src` and `bin` on PRs, on pushes and weekly.
  - An advisory `audit` job runs `npm audit --audit-level=high` for both
    lockfiles.
  - `npm run test:coverage` (`@vitest/coverage-v8`) reports v8 coverage of
    `src/`. A `coverage` job on pushes to `main` uploads it as an artifact
    and writes the totals to the job summary. It only runs on `main`
    because, instrumented, the suite takes about 5 minutes.
  - The first measurement is 87.7% of lines, 85.0% of statements, 81.9% of
    functions and 75.3% of branches. Thresholds come later, from that
    baseline.
  - The deploy workflow already shipped with D1.
- **Lint everything that ships (F8, T8).**
  - `npm run lint` now also covers `e2e/`, `worker/src` and the root config
    files.
  - `tsconfig.e2e.json` typechecks the Playwright specs and
    `playwright.config.ts` / `vite.config.ts` / `vitest.config.ts` as part
    of `npm run typecheck`. It found an `exactOptionalPropertyTypes` error
    in `workers:`.
  - Globals come from the `globals` package, per environment: Node for the
    engine, the browser for the UI, and service-worker plus Cloudflare for
    `worker/src`, where Node globals are switched off. `no-undef` still
    keeps the engine free of `window` and the Worker free of `process`.
  - `eslint-plugin-jsx-a11y`'s recommended rules apply to `src/ui` at error.
    The package declares ESLint ≤ 9 as a peer, so an `overrides` entry lets
    it run on 10.
  - Type-aware `no-floating-promises`, `no-misused-promises` and
    `switch-exhaustiveness-check` apply to `src/**` and `worker/src` via
    `projectService`.
  - Fixed findings:
    - the three modal backdrops are `role="presentation"`, since Escape is
      the keyboard path;
    - the tournament's `done.then` is explicitly `void`;
    - an inline `import()` type in an e2e spec;
    - a stale `/* global */` in a UI test.
- **A bench gate you can trust (F9, T9).**
  - The weekly gate used to be a single seed at N=300, which is a
    determinism check, not a statistical one. One row was 1.5pp from
    tripping, and the gate had failed unnoticed for months.
  - It now runs `npm run bench -- 500 --seeds=3 --strict --strategist=full
    --json bench-gate.json`:
    - it pools 1500 hands per row over seeds 17, 10000017 and 20000017;
    - a row fails when its recorded baseline lies outside the observed 95%
      interval (mean ± 1.96·s/√n over the pooled hands) by more than 3pp,
      or 18 points per board for Bridge.
  - The tolerance is about 2.6 standard errors. A change that should not
    affect strength fails the whole table about 3% of the time, and a real
    shift of 5–6pp is still caught.
  - The interval uses the per-hand standard error. The three-seed spread has
    only two degrees of freedom, so an interval built on it would be wide and
    noisy.
  - Every hand is seeded, so unchanged code reproduces the baselines
    (recorded 2026-09-27) exactly.
  - **New Bridge row:** Forecaster partners against Random partners, scored
    as net points per board. Win share would sit near 100% against random
    bidding.
  - The JSON result (schema `trystero-bench-gate/1`) is uploaded as an
    artifact. On a failure, `actions/github-script` opens a "Weekly bench
    gate failed" issue, or comments on the open one, with the failed rows
    and the table.
  - `workflow_dispatch` runs the gate by hand. It takes about 10 minutes on
    4 cores.
  - `--jobs`, `--only` and the old single-seed `--strict` keep working, and
    `npm run bench -- 100` prints the same numbers as before.
  - The README now says that both the gate and `knownDeltaPct` measure drift
    from a recorded baseline, not strength relative to the Stage 1 artifact.
  - Covered by `tests/bench-ladder-stats.test.ts`: the interval, the gate
    rule and the seed-overlap check.

### Changed — one bot driver, and no game-id branch in the bots (V3_HARDENING_PLAN C3/C4)

- **One driver (C4, K14/P2).** `chooseMoveForPhase(bot, ctx)` in
  `core/botMove.ts`, next to the fallback move, is now the only per-phase
  bot dispatch. Five copies used it before this change's refactor: the
  local UI loop (in-thread and in the bot worker), `LocalClient`,
  `tournament.ts`, `bench/empirical-ladder.ts` and `tests/fixtures.ts`. A
  bot that leaves a decision out now gets the same default in every driver:
  - with no `chooseBid`, the hook-aware fallback bid. Three drivers used a
    bare `0` there, which the engine rejects for the Oh Hell dealer; the
    tournament runner threw on it;
  - with no `chooseCall`, a random legal call. `randomCall` moved into core
    as `randomLegalCall` so core never imports the bots; `bots/random.ts`
    re-exports it;
  - with no `choosePass`, the first cards of the hand. The UI used to throw.
  - `bots/chooseMove.ts` (from E9) is gone.
- **The bid table is keyed on the deck (C3, K13).** The Tactician picks its
  Wizard weights for a deck with special cards (`def.deck.specials`) rather
  than for `defId === 'wizard'`. That was the last game-identity branch in
  the bots.
- **Behaviour is unchanged.** `tests/botTrajectory.test.ts` pins 99
  fixed-seed trajectories, recorded before either change: every game × four
  bot mixes through the fixtures, the tournament runner and the UI driver,
  plus a Forecaster hand. Both changes leave every hash as it was.
- **Tests.**
  - `botMove.test.ts` covers the shared driver's defaults: the bid-less
    dealer bids 1, a pass-less bot passes its first cards, a call-less bot
    makes a legal call.
  - `botTrajectory.test.ts` runs the same bid-less dealer through the
    fixtures, the UI driver, the tournament runner and `LocalClient` over an
    `InProcessServer`.

### Changed — one table shell for both apps (V3_HARDENING_PLAN E10)

- **Shared pieces.** `App` (local) and `RemoteApp` now render the same
  pieces. Each was previously written out twice (P1):
  - `useTrickAnnouncer` for the screen reader;
  - `<Sidebar>`: the auction ledger, the scoreboard for the game,
    vulnerability, and the match badge;
  - `<PhasePickers>`: the bid picker and auction box, with "your bid" or
    "P2 bids";
  - `<ActionDock>`: the pass picker, Bridge's dummy, a human dummy's view of
    a bot declarer's cards, and the hand fan. It keeps the inert, dimmed
    controls while a reconnect is pending;
  - `<AppShell>` and `<Notice>`: the page, the announcer, and the banners
    under the header;
  - a `<Header>` that takes its title and buttons as children. Remote play
    now uses it, so it gains the post horn and the same button style.
- **One copy of each helper.** `data/tableCounts.ts` holds the one
  `tricksWonBySeat` / `handCountsBySeat` / `passReceiverName`. They replace
  four copies of `countTricks` and two of `passReceiverName`.
- **Size.** `App.tsx` goes from 906 to 725 lines. The remote board goes from
  about 245 lines to 150. `RemoteApp.tsx` goes from 1347 to 1164, not the
  plan's "half": what remains is remote-only (waiting panel, invite row,
  diagnostics, session actions, play again, connection banner).
- **One behaviour change.** In remote play, the viewer who is Bridge's
  dummy no longer sees a second copy of their own hand above the fan. Local
  play already worked this way.
- **Tests.** `ui/tableShell.test.tsx` covers:
  - the announcer: no replay on mount, a repeat winner re-announced, phase
    lines;
  - the sidebar per game;
  - the picker labels;
  - the dock's Bridge wiring: the declarer plays the dummy, a defender only
    sees it, the dummy sees its own fan plus a bot declarer's cards;
  - the inert pass picker offline;
  - the header;
  - the tallies.

  `ui/remoteView.test.ts` now imports the tallies from `tableCounts`.

### Changed — bots think off the main thread (V3_HARDENING_PLAN E9)

- **A Web Worker for bot decisions (U6).** The local table's bots now
  decide in `src/ui/workers/bot.worker.ts`. A Strategist search no longer
  freezes taps and animations. On a phone-speed CPU that search is 200–350
  ms a move for the IS-MCTS in the non-Bridge games (which has no time
  budget), and up to 500 ms for Bridge's PIMC.
  - The worker and the in-thread path run the same `runBotRequest`
    (`botProtocol.ts`), so a move is the same either way for a fixed seed.
  - The seat's PRNG is sent as its state word and comes back advanced.
  - The Strategist's reasoning comes back with the move, so the reasoning
    peek works in both modes (`botReasoning`).
  - The worker loads the Bridge solver on its own side.
- **The fallback is exactly the old behaviour.** `BotRunner`
  (`ui/data/botRunner.ts`) thinks in-thread, and answers synchronously,
  whenever there is no `Worker`. That covers jsdom, a browser that refuses
  the worker, and a worker that crashed; a crashed worker's pending
  requests are answered in-thread.
- **`useMatch`** drops a worker answer that arrives after the table moved
  on (a reset, a game switch, or the watchdog's own move). The per-phase
  dispatch moved to `bots/chooseMove.ts` (since removed again: C4 folded it
  into `core/botMove.ts`).
- **Bundle.** The worker is its own chunk: 22.9 KB gz, budget 28, loaded on
  the first bot turn. The main chunk grows 0.6 KB.
- **Tests.**
  - `ui/botWorker.test.tsx`:
    - the protocol makes the in-thread decisions and PRNG stream for three
      bots in three games;
    - failures come back as `ok: false`;
    - the Bridge play is loaded before the Strategist plays;
    - `BotRunner` in-thread, through a Worker, and after a crash;
    - `useMatch` plays a trick through a fake Worker and drops an answer
      held across a reset.
  - `e2e/botWorker.spec.ts`: four Hearts Strategists at 6× CPU throttle
    leave under 1.2 s of main-thread stalls over two tricks. That was 0.3 s
    with the worker and 2.2 s in-thread when it was written. It does not use
    the Long Tasks API, because Chromium reports the worker's tasks to the
    page.

### Changed — the Worker hibernates (V3_HARDENING_PLAN D9)

- **Hibernatable sockets.** `MatchRoom` accepts its sockets with
  `state.acceptWebSocket` and handles them in `webSocketMessage` /
  `webSocketClose` / `webSocketError`. A quiet room is now evicted from
  memory while its sockets stay connected, and is not billed for that
  time. A quiet room is one with a human thinking, or a table of open tabs
  over dinner.
- **Waking.** Each socket carries a small `SocketAttachment`: its player id,
  its role, whether it is watching, when it last spoke, and whether its
  match ended. The next event wakes a fresh instance, and `wake()` rebuilds
  the room.
  - It restores the room from the record, as a restart does.
  - It re-attaches every open socket and re-subscribes the watchers
    (`InProcessServer.resubscribe`), without sending anything to a client.
  - A socket of a finished match is closed `1000 match over`.
  - The close that answers the room's own release does not wake it again.
- **A constant keepalive.** The browser's 45 s heartbeat is now the text
  frame `ping`, answered `pong` (`KEEPALIVE_REQUEST` / `KEEPALIVE_RESPONSE`).
  The Worker registers the pair with `setWebSocketAutoResponse`, so the
  runtime answers it without waking the room. `WsServer` and the e2e room
  server answer it too. It is outside the JSON protocol and costs no
  message budget. The JSON `ping` / `pong` stays for timestamped round
  trips, and older browsers that still send it keep working.
  `RemoteTransport` gains an optional `keepalive()`.
- **The idle sweep counts sockets, not messages.** The alarm closes a
  socket that has sent neither a message nor a keepalive for 10 minutes
  (`1001 idle timeout`, logged `socket-idle`). The room is released, with
  its record kept, once no socket is left and it has been quiet that long.
  A room of open tabs is no longer evicted just for being quiet.
- **Timers are not moved to the alarm.** Paced bot moves, the hand-summary
  hold, the away grace and the post-match release stay `setTimeout`s. A
  pending timer keeps the object awake, and all four are short. An eviction
  re-derives them: the hold is re-armed, the bots resume, and humans with no
  open socket get a fresh grace. The plan's single-alarm scheduler is not
  needed.
- **Tests.**
  - The fake runtime in `worker/matchRoom.test.ts` now implements the
    Hibernation API: accepted sockets, attachments and the auto-response.
    A second instance on the same state is the woken object.
  - New cases: a wake with no handshake where play continues; a watcher
    still subscribed after a wake; a close that wakes the room and starts
    the grace; keepalives holding a socket open while a silent one is
    closed, then the release; the fallback keepalive costs no budget; a
    finished match's sockets closed on a wake; a release's close not waking
    the room.
  - `server/wsServer.test.ts` and `ui/webSocketTransport.test.ts` cover the
    keepalive pair.

### Fixed — robustness, touch and accessibility (V3_HARDENING_PLAN E7/E8/E11)

- **A failing bot can't wedge the table (E7, K10).**
  - `useMatch` runs each bot turn in a `try`/`catch`. A strategy that throws
    plays `fallbackMove` instead, and the App shows "X's bot hit a problem
    and played a safe move instead" for six seconds (`onBotError`).
  - A watchdog covers a bot turn that never lands (a lost timer, a lazy
    engine that never loads). After `BOT_WATCHDOG_MS` (10 s) with no move it
    re-runs the turn once. After another 10 s it plays the fallback move and
    reports `stalled`.
- **Stale chunks and surface crashes (E7, K11).**
  - A `vite:preloadError` after a redeploy reloads the page once. A
    `sessionStorage` stamp stops a reload loop within 60 s.
  - Remote play and both Settings modals sit in their own `ErrorBoundary`.
    Its compact panel names the surface and offers **Copy diagnostics** and
    a way out ("back to local", "close"). The rest of the app keeps
    running.
- **Persistence migrates instead of wiping (E7, K12).**
  - `migrate(raw)` walks an older blob up the `MIGRATIONS` chain to
    `SCHEMA_VERSION`. It is empty at version 1, so a schema bump now means
    adding a step, not losing everyone's settings.
  - A blob from a newer build is ignored but not deleted, so a downgrade
    doesn't lose it. The next save overwrites it.
  - A saved match that fails validation is dropped on its own. The
    settings and lobby address survive. Before, one corrupt hand wiped
    everything.
- **Touch and accessibility (E8, U8/K16/K18).**
  - Every `onMouseEnter`/`onMouseLeave` style swap (16 sites) is gone.
    Hover styles are the `t-hover-*` classes under `@media (hover: hover)`,
    so they no longer stick after a tap.
  - Header, Settings tabs, the StatsPanel reset, remote-header actions and
    replay controls are at least 44 px tall (`min-h-11`).
  - Playable cards always show a gold border and glow, not only on hover.
  - A shared `useDialog` hook gives the hand summary, replay, tournament
    summary, hand-off, Settings and Welcome dialogs the same focus trap and
    focus return. It adds Esc-to-close where the dialog has a close action,
    and `backdropClose` closes on a backdrop click.
  - The replay viewer no longer steps twice on an arrow key while the
    slider has focus.
  - An axe pass found contrast failures. The night theme's `--t-text-fade`
    and `--t-text-fader` tiers, and the light theme's lower text tiers and
    golds, now hold WCAG AA 4.5:1. The Settings selects have accessible
    names.
- **Small things testers notice (E11, U10/U11).**
  - The Welcome splash stays closed when a saved match with progress
    resumes. **change game** still opens it.
  - A `#join` fragment that doesn't parse, or names a game we don't ship,
    shows "That invite link is invalid or incomplete" instead of being
    ignored. The fragment is stripped either way.
  - `eslint-plugin-react-hooks` runs `rules-of-hooks` and `exhaustive-deps`
    at `warn` on `src/ui`. The three deliberate narrow-deps sites in
    `useMatch` are annotated. The v7 React Compiler rules stay off.
- **Tests.**
  - `ui/robustness.test.tsx`: a throwing bot and a stalled bot turn, the
    surface boundary's diagnostics and action, the Welcome skip and keep
    cases, and both invalid-invite cases.
  - `ui/dialogs.test.tsx`: trap, Esc, focus return and backdrop close; the
    replay's single step per key and Esc.
  - `persistence.test.ts`: the migration chain (v1 → v2, pass-through, gaps
    and newer blobs). A bad game blob now keeps the settings; this flips
    the old wipe assertions.
  - `e2e/a11y.spec.ts`: no serious or critical axe violations on the
    picker, intro, table and Settings, in both themes.

### Security — per-socket limits, split room caps, safer boots and writes (V3_HARDENING_PLAN D4/D5/D7)

- **A message budget per socket (D4, S3).** Each socket in a room has a
  token bucket that bursts to 40 messages and refills at 20/s. A socket that
  empties it is closed `1008 too many messages` and logged as
  `rate-limited`. Real clients send a handful of messages a minute. The
  64-character identity caps shipped with wire v3. The Workers `WebSocket`
  has no `bufferedAmount`, so there is no counterpart to `WsServer`'s
  backpressure guard; STAGE3_PROTOCOL says so.
- **Watchers can't lock out players (D5, S4).** The room's single 64-socket
  cap is now two allowances of 32: players and spectators. The browser
  opens a watch link's socket with `?role=spectator` (`withPlayerId`'s new
  role argument, so switching role opens a fresh socket), and the Worker
  forwards it. That socket counts against the spectators and is closed
  `1008` if it tries to take a seat. A reconnect for an id already present
  stays exempt.
- **DO hygiene (D7, S6/S7/S8).**
  - The lazy boot (restore or fresh start) moved into `boot()` and runs under
    `blockConcurrencyWhile`, so two first connections cannot both boot the
    room.
  - A failed record write releases the live room: sockets close
    `1011 storage unavailable`, and the next connection restores the last
    good record. Before, the failure was only logged, and clients believed
    in state that a restart would lose.
  - `compatibility_date` is now 2026-09-01.
  - CI installs the Worker with `npm ci`, keyed on both lockfiles, and deploys
    and dry-runs name the top-level environment (`--env=`).
- **Tests.** In `worker/matchRoom.test.ts`:
  - a steady 10 msg/s client survives, while a 41-message burst is closed;
  - 32 watchers are admitted, the 33rd gets `503`, a player still gets in,
    and a watcher's `join` is closed;
  - a failed write drops the room with `1011`, and the next connection
    resumes at the last good state version;
  - the boot runs once, under `blockConcurrencyWhile`.

  `worker/fetchHandler.test.ts` checks that `role=spectator` is forwarded
  (and that other roles are not). `ui/remoteTransport.test.ts` covers the
  role parameter.

### Added — failure states with a way forward (V3_HARDENING_PLAN E2–E6)

- **Play online in two taps (E2, U2/U9).**
  - The Welcome modal's intro stage has **Play online with 1 / 2 / 3
    friends → create table**. It creates a room on the built-in lobby
    (`VITE_LOBBY_URL`, or Settings → Network) with bots in the other seats,
    and moves the tab into it. The room's waiting panel carries the invite.
    `lobby.ts` stays lazy: the click imports it.
  - Invites now go through `data/share.ts` and a `CopyButton`, in the
    waiting panel and the Network tab. They open the OS share sheet where
    there is one, else copy with the async clipboard, else with
    `execCommand('copy')`. When all of that fails the button says "select and
    copy", instead of doing nothing as it did on plain-http origins.
  - An invite built on a `localhost` page warns that nobody else can open it.

  Tests: `ui/share.test.ts`, `ui/localUx.test.tsx` (the picker → create flow,
  a refused lobby, no section without a lobby, App landing in remote mode at
  the new room).
- **A move made offline says so (E3, K3).** A move the hook queued while the
  socket was down now reads "will send when reconnected" and can be
  **cancelled**. A move sent just before the drop reads "sent — waiting for
  the connection to come back…". The hook exposes `queued`. Test:
  `ui/remoteAppUx.test.tsx`.
- **Server errors in words (E4, U3).** `data/wireErrors.ts` maps every wire
  error code to plain copy:
  - `wire-version-mismatch` → "A new version of Trystero is available", with
    a **reload** button;
  - `table-full` → "This table is full", with **watch instead**, which
    switches the tab to spectating;
  - `stale-state`, `rejoin-failed`, `unknown-player` and `out-of-order-seq`
    are never shown, because the client answers them itself.

  The banner used to be cleared by any message, so a keepalive `pong` wiped
  it within 45 s. Now only the next `state` or `welcome` clears it. In
  development, the transport warns about a frame it cannot decode. Tests:
  `ui/wireErrors.test.ts`, `ui/remoteAppUx.test.tsx`.
- **Copy diagnostics everywhere (E5, U7/T10).** The builder is
  `data/diagnostics.ts`, and the build now has an id: `__GIT_SHA__` (CI's
  `GITHUB_SHA`, else `git rev-parse`). One block, starting
  `trystero: <version> (<sha>)`, is copied from:
  - remote Diagnostics: room, role, seat, transport, state version, phase,
    presence, and a player tag (the same FNV tag the Worker logs, never the
    id);
  - Settings → Rules in both modes (local adds seats, hand, dealer, deal
    seed, match seed, scores);
  - the crash screen (error, path, stack head), which also shows the build.

  Local deals are reproducible now:
  - each hand is `dealHand(…, mulberry32(dealSeed))`, with the seed drawn
    from Web Crypto or from the `seed` option's stream;
  - the seed is kept in the saved snapshot (validated on load; older saves
    have none);
  - `?seed=N` seeds the whole match and skips reviving a save.

  Test: `ui/localUx.test.tsx`.
- **Remote mode is a first-class screen (E6, U5).** App applies the theme and
  reduced motion for both modes: a session that booted into remote mode
  from an invite never got its theme before. The remote header gains
  **settings** (and the `,` shortcut). The Game tab there shows the room's
  game and says why it can't change, instead of a picker that would desync
  the board. Tests: `ui/localUx.test.tsx` (theme in remote mode),
  `ui/remoteAppUx.test.tsx` (header button, `,`, the locked Game tab).
- **Bundle.** The main chunk is 52.0 KB gz (was 49.8; budget 65), since the
  Welcome modal's Play online block and the crash screen's copy button ship
  on first paint. RemoteApp is 19.0 of 30.

### Security — a locked-down Worker (V3_HARDENING_PLAN D2/D3/D6)

- **Origins fail closed (D2, S1).** With `ALLOWED_ORIGINS` unset the Worker
  used to answer CORS with `*` and let any origin open a socket. Now it
  grants no CORS and refuses every upgrade (`403`) unless `DEV_MODE=1`.
  `npm run worker:dev` sets that flag for `wrangler dev`: any origin, and
  ad-hoc rooms. An explicit allowlist still wins over it. The deploy
  workflow already sets the allowlist from each environment's `APP_ORIGIN`.
  Test: `worker/fetchHandler.test.ts`.
- **Issued rooms only (D3, S2).** Before, any `/match/<game>/<anything>/ws`
  spawned a Durable Object, an alarm and a 24-hour record.
  - `create-match` now asks the new room's Durable Object to write an
    `issued` marker (`POST /issue`) before returning the URL.
  - A Durable Object with neither a marker nor a saved match answers an
    upgrade with `404` and stores nothing.
  - The marker's bot count is the room's; the URL's `bots` is only a hint.
  - The marker is purged with the record after 24 h idle, counted from the
    end of the room's last match, or from its issue if it never hosted one.
  - A room that holds no seat (spectators only, or the last seat left before
    the deal) writes no record and deletes a stale one.
  - The upgrade route is rate-limited per IP (60/min) like `create-match`.
    Both now share one `RateLimiter`.

  Tests: `worker/fetchHandler.test.ts` (the issue call, a failed issue is a
  500, both limits), `worker/matchRoom.test.ts` (unissued → 404 with empty
  storage, DEV_MODE ad-hoc boot, the marker's bots win, spectator-only rooms
  unsaved, an issued room nobody joins is purged). Every existing room test
  now issues its room first.
- **Logs that answer questions (D6, U12).**
  - `worker/src/log.ts` writes one JSON line per event: `upgrade` and
    `create-match` in the Worker (ray id, room, player tag, origin, status);
    `socket-open`/`socket-close` (with code and reason); `join`, `rejoin`,
    `spectate`, `leave`, `abandon` (seat, seats bound, match over);
    `stand-in`/`stand-down`; and `room-refused`, `-restored`, `-purged`.
  - The former `console.error` sites are structured too; `handle-threw`
    carries the state version.
  - Player ids, the only credential, are logged as an 8-hex FNV tag.
  - `/healthz` returns `{ ok, version, sha, ts }` from `APP_VERSION` /
    `GIT_SHA`, which deploy.yml now passes.
  - A new `POST /admin/purge` forgets a room now: sockets closed, record and
    marker deleted. It needs `ADMIN_TOKEN` as a Bearer token and does not
    exist when that secret is unset.
  - [`docs/RUNBOOK.md`](./docs/RUNBOOK.md) covers `wrangler tail`, the three
    checks for "a friend couldn't join", purging and rollback.

  Tests: `worker/fetchHandler.test.ts` (the upgrade line has a tag and never
  the id, `/healthz`, purge's 404/401/204/400), `worker/matchRoom.test.ts`
  (`/purge`).

### Fixed — phone layout (V3_HARDENING_PLAN E1)

- **The felt stacks below 768 px (U1).** The table layout moves from inline
  styles to `.t-felt` grid areas in `theme.css`. On desktop it is unchanged:
  West | trick | East, with North above. Below 768 px it stacks: North, then
  West and East side by side as compact panels (no face-down stacks or
  speech; "N cards" as text), then a full-width trick area with a 240 px
  floor, then the South strip. At 375 px the trick area used to be about
  55 px wide and the four cards overlapped.
- **Cards shrink instead of wrapping.** A new `table` card size reads
  `--t-card-*` variables: 72 px wide at ≥ 768 px, 52 at ≥ 480, 44 below. It
  is used by the hand fan and the trick area, so 13 cards fit in two rows of
  seven at 375 px (it was four rows), and every card stays a ≥ 44 px tap
  target.
- **The fan is always in reach.** Below 768 px the action dock sticks to the
  bottom of the viewport, clear of the home indicator (`viewport-fit=cover`
  + `env(safe-area-inset-bottom)`).
- **Side panels fit their row (K17).** The West/East panels fill the felt's
  280 px row instead of a fixed 380 px that overflowed into the South strip.
- **Header and Settings fit a phone.** The header wraps: at 390 px its two
  buttons had made the page 425 px wide, which a mobile browser answers by
  zooming the whole app out. The Settings modal pads `p-4 sm:p-7`, its tabs
  wrap, and the Network inputs lose their 320 px minimum below `sm`.
- **One trick counter.** "trick N / total" is a single element that CSS
  moves from the felt's corner into the South strip on a phone.
- **Home-screen ready.** `index.html` gains `theme-color`, a favicon, an
  apple-touch-icon and `manifest.webmanifest`; `public/` holds the post-horn
  icon as SVG plus 180/192/512 PNGs.
- **Tests.** `e2e/mobile.spec.ts` runs in a new `mobile` Playwright project
  (iPhone 13 metrics on Chromium; the desktop project ignores it). It checks:
  no horizontal scroll on the welcome modal, the table and every Settings
  tab, measured against the device width, since a zoomed-out page widens
  `innerWidth` too; the four trick cards' boxes are disjoint at 390 and at
  320 px; the fan is on screen at scroll 0, in at most two rows, with
  ≥ 44 px cards; the Settings modal is inside the screen on every tab; a
  remote table at phone width. The existing specs pass unchanged.

### Added — a deploy workflow (V3_HARDENING_PLAN D1)

- **One action per environment.** `.github/workflows/deploy.yml` deploys
  the Worker and the UI together:
  - a `v*` tag goes to production (`wrangler deploy`, Pages production
    branch);
  - a push to `main` goes to staging (`wrangler deploy --env staging`,
    Pages `staging` alias);
  - a manual dispatch goes to either.

  Each run does the fast gates (typecheck, worker typecheck, lint, build,
  bundle budget), then builds the UI with that environment's
  `VITE_LOBBY_URL` and deploys the Worker with its `APP_ORIGIN` as
  `ALLOWED_ORIGINS`. It then pushes `dist/` to Pages and polls `/healthz`.
- **Staging has its own Worker.** `wrangler.toml` gains `[env.staging]`
  (`trystero-staging`), a separate Worker with its own Durable Object
  namespace.
- **Config lives in repository settings.** Secrets
  (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) and variables stay out
  of the tree. The workflow is gated on a `DEPLOY_ENABLED` repository
  variable, so it skips instead of failing until the owner has done the
  one-time setup (STAGE3_PROTOCOL "Deploying"). A missing variable fails
  the run with a message naming it.
- **PR CI builds both Worker environments.** It runs
  `wrangler deploy --dry-run` for each.
- **The UI knows its own server.** `src/ui/data/buildConfig.ts` reads
  `VITE_LOBBY_URL`. Settings → Network uses it when its lobby field is
  empty (and shows it as the placeholder), so a deployed build's "Create
  match" works without typing an address. Test: `ui/buildConfig.test.ts`.

### Changed — wire v3: leave, abandon, rematch, identity (V3_HARDENING_PLAN B3/B4/B7/B8/B9, D8)

- **`WIRE_VERSION` became 3** (4 since Euchre, above). A v2 client gets `wire-version-mismatch` at its
  handshake. There is no v2 → v3 shim, because a v2 client could not read a v3
  server's replies anyway. What changed:
  - a new `abandon` message;
  - `matchOver` now requires `reason: 'complete' | 'abandoned'` (plus
    `abandonedBy`);
  - a mid-match `leave` keeps the seat;
  - `playerId` and `displayName` are capped at 64 characters
    (`MAX_IDENTITY_LENGTH`). The Worker refuses a longer `?playerId=` at the
    upgrade.

  Tests: `wire/schema.test.ts` (abandon, the caps, a v2 handshake,
  `matchOver.reason`), `wire/messages.test.ts`.
- **Leaving no longer stalls the table (B3).** A mid-match `leave` used to
  free the seat, and the other three waited for a stranger to join it. Now
  the server keeps the binding, drops the sink (the seat reads `away`) and
  tells `onSeatLeft` listeners. The seat steward skips the grace and seats
  its stand-in at once. The same id coming back supersedes the stand-in, as
  after a drop. Before the first deal and after the match, `leave` still
  frees the seat.
- **Any seated player can end the match for everyone.** `abandon` concludes
  the match with `winners: []` at the current scores and drops a
  hand-summary hold in progress (its deferred deal never lands). The server
  pushes the final state, then `matchOver { reason: 'abandoned', abandonedBy }`.
  That message is replayed to later rejoins and spectators, and `abandonedBy`
  survives a snapshot. The remote header gains **leave table** and **end
  match**; end match asks once, inline, before sending. An abandoned match
  reads "Match ended early by Seat N" (or "You ended the match") and hides the
  dock. Tests: `server/abandon.test.ts` (final state + matchOver to all
  four, spectator refused, pre-deal abandon, replays, snapshot/restore, the
  hold dropped, `reason: 'complete'` for a played-out match),
  `server/seatSteward.test.ts` (a mid-match leave: stand-in at once, seat
  kept, the return stands it down), `server/presence.test.ts` and
  `server/rejoin.test.ts` (mid-match leave keeps the seat away; pre-deal
  leave frees it — the previous assertions encoded the old semantics),
  `ui/remoteApp.test.tsx`.
- **Sink parity for `leave` (B9, K8).** `MatchRoom` and the e2e room server
  now re-attach a socket as the sink on any `join` / `rejoin` / `spectate`
  that finds it is not, as `WsServer` always has. Before, a `leave` then a
  `join` on one socket seated a player with no sink. All three transports
  also forget a socket that sent `leave`, so its later close cannot
  disconnect the stand-in that now owns the id. Tests:
  `worker/matchRoom.test.ts` (leave → join on one socket gets the second
  welcome; a mid-match leave's stand-in keeps playing after the socket
  closes, and the same id reclaims the seat; both fail without the fix).
- **Play again (B4) and post-match release (D8, K9).** A concluded match
  deletes its record at once, as before. `MatchRoom` now also releases the
  live room `POST_MATCH_RELEASE_MS` (60 s) later, closing its sockets with
  `1000 match over`, so the URL hosts a fresh match even while tabs stay
  open. Before, four bound seats and the keepalive held it forever. After a
  `matchOver` the hook closes its transport rather than reconnecting into
  that next match. A finished match's banner offers **play again** to any
  seated player: it creates a room with the same game and bot count (the
  lobby from Settings, else the room URL's own Worker; the bot count from its
  `bots` param) and moves the tab in, and the new invite shows in the waiting
  panel. Tests: `worker/matchRoom.test.ts` (released a minute after an
  abandon, then the URL boots fresh; released after a match played out by
  four bots), `ui/remoteApp.test.tsx` (abandoned banner, no reconnect after
  the release, play again hits `create-match?game=whist&bots=2` and switches
  rooms), `ui/lobby.test.ts` (`lobbyBaseForRoom`, `botCountFromRoomUrl`).
- **A reopened invite reclaims the seat (B7, U4/S5).** Player ids are per
  room in localStorage (`trystero:identity:<origin+path>`,
  `src/ui/data/identity.ts`). Before, they were per tab in sessionStorage,
  so an invite reopened from a messaging app got `table-full` while the old
  seat stayed bound. Ids are minted with `crypto.randomUUID()` (~41 random
  bits before). A tab's pre-3.0 session id is adopted for its room, so a
  reload across the upgrade keeps the seat. Two tabs of one browser on one
  room are now one player. Tests: `ui/identity.test.ts`,
  `ui/remoteApp.test.tsx` (a second mount with fresh sessionStorage connects
  as the same player; another room is another player).
- **Simultaneous Hearts passes stop showing a red banner (B8, K7).** When
  another seat's pass commits while ours is in flight, ours bounces
  `stale-state`. The hook now resubmits the same cards against the new
  version, when the latest push still shows our selection awaiting, and does
  not report the error. It retries at most three times (one per other seat).
  Tests: `ui/remotePassResubmit.test.tsx`, against a real server with the
  crossing forced by holding the bridge's inbound side (it fails without the
  resubmit); a stale-state with nothing newer to build on is still reported.

### Fixed — engine: wire-path Whist determinization and the solver's memory (V3_HARDENING_PLAN C1/C2)

- **A wire-fed search bot can play Whist again (K5).** The Whist family's
  flipped trump card lives in the dealer's hand, and `determinize` found its
  holder by scanning the opponents' *real* hands — which a state
  reconstructed from a `PlayerView` fills with placeholders. The card was
  dropped from the unknown pool and never seated, so every non-dealer seat's
  sample came up one card short: 0 of 40 Whist samples succeeded and the
  Forecaster / Strategist degenerated to `legal[0]` behind any
  `LocalClient` / `WsClient`. `Trump` gains a public `flippedCardHolder`,
  stamped with the dealer by `flippedTrumpInitial` (Oh Hell and Wizard flip a
  top-of-deck card no hand holds and leave it unset) and projected verbatim;
  `determinize` seats the still-held card with that seat, and
  `reconstructStateFromPlayerView` / `…SpectatorView` show the real card in
  the holder's last slot until it is played. A local save from before the
  stamp falls back to the scan, which is sound on real hands. Local play was
  never affected (same samples, same RNG order). Tests:
  `determinize.test.ts` (both Whist variants × four dealers × every seat,
  over a JSON round-tripped projection: the dealer holds the flipped card,
  sizes match, no placeholder or duplicate survives; a played flipped card is
  seated nowhere — 8 of these fail without the fix), `wire/reconstruct.test.ts`
  (seated and spectator reconstruction, a played card left on the table),
  `serialization.test.ts` (the holder survives JSON and the projection; none
  for Oh Hell / Wizard).
- **16 MB less memory on first paint (K6).** The double-dummy solver's
  transposition table — four `Int32Array(1 << 20)` at module scope — is now
  allocated on the first solve, at 2^18 entries (4 MB), which covers the
  production PIMC node cap of 600 k; `setDDTableBits` lets the dd bench keep
  2^20. And the Strategist reaches `bridgePlay.ts` (PIMC, the solver, the
  lead and declarer heuristics) through a dynamic import in
  `bots/bridgePlayLoader.ts`, so it is its own `bridgePlay-*.js` chunk
  (4.3 KB gz, budgeted at 6) and the main chunk drops 50.9 → 49.6 KB gz.
  Bot moves stay synchronous: a new optional `BotStrategy.prepare(def)`
  returns a promise while a bot has something to load, and the drivers that
  can wait do — `useMatch` holds the bot turn until it resolves, the chunked
  tournament runner and `LocalClient` load before acting (`prepareBots`
  never rejects). A caller that does not wait still gets a legal move: until
  the chunk is in, the Strategist plays the Tactician's card at Bridge and
  starts the load; a failed load is remembered, so no driver retries it
  every turn. The Bridge bidder stays in the main chunk (the Tactician's
  auction uses it). Tests: `doubleDummyTable.test.ts` (no table memory and
  under 1 MB of ArrayBuffers on import, 4 MB after the first solve; a resize
  changes no result; importing the bot registry loads neither module;
  `prepare` null off Bridge, a promise until loaded, null after; the
  pre-load card is the Tactician's, the post-load one comes from PIMC).

### Tests

- `server/handSummary.test.ts` (scoring push + hold, +2 across the boundary,
  moves rejected during the pause, rejoin sees scoring, match end never
  pauses, `dispose()`, synchronous default, bot fill through the pause);
  `server/snapshot.test.ts` (round-trip, identical views and next state, PRNG
  continuity across the next deal, a re-armed hold dealing the same hand,
  dispose-then-snapshot, refusal of a wedged snapshot, opaque-PRNG fallback,
  version/game rejection, `onCommit` cadence, bot-fill `ids` and `resume`);
  `prng.test.ts` (state capture).
- `worker/matchRoom.test.ts` drives the real Durable Object class under a
  fake runtime: join → bots → record; a second instance on the same storage
  restores the identical hand and plays on; a spectator-first restore keeps
  the bot ids; a concluded match boots fresh; a corrupt record boots fresh; a
  socket close moves the activity clock; the idle sweep keeps the record and
  the purge deletes it.
- `ui/remoteTrickHold.test.tsx` (real recorded pushes replayed: hold, buffer
  newest-wins, chained holds, submit refused, welcome clears, `0` disables);
  `ui/networkTab.test.tsx` (one settings write for room + role);
  `ui/inviteLink.test.ts` and `persistence.test.ts` gain the spectator role.
  Suite: 805 tests across 77 files (when 3a–3c landed; the README's count is current).

### Docs — review and the 3.0.0 hardening plan

- **`V3_HARDENING_PLAN.md`.** A whole-tree review (five parallel read-only
  passes: documentation drift, server/worker/wire, UI, engine/games/bots,
  tests/CI) and the sequenced plan to a 3.0.0 release that is ready for
  robust user testing. Headline findings, all reproduced: an absent remote
  player stalls the table forever (the UI never sends `leave`, nothing
  broadcasts presence); spectators can never reconnect (`rejoin` is sent
  regardless of role); remote mode does not work under `npm run dev` (React
  StrictMode closes the transport and nothing rebuilds it); Whist /
  Diminishing Whist determinization is wrong for every non-dealer seat fed
  from the wire (the flipped card is searched for in placeholder hands —
  nothing shipped hits it, since server-side fill is the Tactician); the
  double-dummy solver allocates 16 MB at import on the first-paint path; the
  felt is unusable at phone width. Seven workstreams over three milestones.
- **Documentation drift reconciled** (50 items found; the mechanical ones
  fixed here): README's architecture map and a complete grouped test
  inventory (it listed 44 of 72 unit files and one of five e2e specs), script
  list, keyboard table (the fan is Tab + Enter/Space, not arrow keys), the
  reasoning-peek toggle's tab, the stale Wizard bot-strength row, and
  "What's next"; ROADMAP's intro, status notes and numbering note;
  STAGE3_PROTOCOL's "next deployment target", migrations slot,
  `lastStateVersion`, `/healthz` shape, the create-match rate limit, the
  `handSummaryMs`/`onCommit` refinements and `MatchView.aux`; the Windows
  quickstart's Vitest 5 flags, `--port`, spec list and script subset;
  CLAUDE.md's `unseededPrng` carve-out; banners on GAME_IMPROVEMENTS,
  STAGE2_PLAN's inner status block and `artifact/README.md`; `src/ui/README.md`
  rows. "v3.0" now means the release; the artifact is "the Stage 1 artifact
  (artifact v3.0)".
- **The Welcome modal shows the real version.** `__APP_VERSION__` is defined
  from `package.json` at build time (Vite and Vitest) and replaces the
  hard-coded "v4.0".

## 2.4.0 and earlier

In [`docs/history/CHANGELOG-2.4-and-earlier.md`](./docs/history/CHANGELOG-2.4-and-earlier.md).
