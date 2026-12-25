# Under the Rose: the paper test

Under the Rose is at the table since 5.0 (`src/games/underTheRose.ts`; the
numbers for the game as built are at the foot of this page). What follows is
the paper testing done before it was built, written when it was a proposal: an exact-bid
trick game with every hand face up and every bid sealed, in which a player on
lead may once a hand call another player's bid for a stake that shrinks each
trick (rules: `src/modules/underTheRose.ts`).
This page is the paper testing done before anything is built: first, **can a
sealed bid be read from open play at about the right rate?**, and then
**what should a call cost?**

The instruments are `bench/under-the-rose.ts` and
`bench/under-the-rose-price.ts`. Everything here is one model
playing itself; nothing says yet how a table of people plays. Intervals are
95 % (Wilson for a share, 1.96 standard errors for a mean). Recorded
2026-12-17 (the first test) and 2026-12-18 (the second), seed 1, four seats and seven cards unless a row says otherwise.

## Verdict

**With one rule changed, the design holds on paper: the stake passes between
the two players.** A right call is paid by the seat that was read, not by the
bank; a wrong call pays that seat the same stake.

- **First test: readable, yes; priced right, no.** A bid can be read from
  play (a reader that starts at a coin toss is right 71 % [70, 72] of the time
  by the fourth trick), but with the bank paying right calls a call was close
  to free money and the odd bid did not pay, so a table would bid honestly
  and every call would be right.
- **Second test: the changed rule fixes it.** When being read costs the stake,
  straying from the natural bid pays until about 45 % of bids are odd and
  costs beyond that, so a table settles there by itself. At that habit a call
  is right about four times in five (81 % [80, 82]) and earns the caller about
  1.8 points a hand; hiding in the play is worth a little (+0.33 ± 0.32 a
  hand). See "What a call should cost" below.

These are bots playing bots, with the limits listed below. What paper cannot
say is whether a person enjoys it. The next step is the game itself, in the
text seat, when the freeze on new games lifts.

## What was measured, and how

- **The natural bid.** From the open cards alone: each seat's make rate at
  every bid, with a rule player in every chair, two rounds so that each seat
  is rated against the others' bids (`roseBids`). The natural bid is the one
  that scores most on those rates; the odd bid is the better of one more and
  one fewer.
- **The player.** For each legal card, 16 play-outs with the rule player in
  every chair and the other seats' bids drawn from the public belief; it plays
  the card that most often makes its own bid (`cardValues`). It is handed its
  own bid and the belief, never another seat's bid.
- **The reader.** A public belief: a weight on each bid for each seat. It
  starts from the table's habit (how often seats stray, which it is told) and
  after each card asks how good that card was for a player wanting each number
  (`observe`). It is the player turned around.
- **Calls** in the first test are scored as if made and change nothing: no
  seal is broken. In the second they are really made.

Limits that matter when reading the numbers:

1. In the first test, how often a table strays is a setting, not a choice the
   bidders make. The second test is there to settle it.
2. The honest table's 100 % is by construction: bidder and reader share one
   way of working out the natural bid. People's natural bids will differ,
   which acts like straying.
3. Nobody spoils anybody. Seats play only to make their own bids.
4. The reader is told the table's habit exactly, and reads the very player it
   was built from. A person may be easier or harder to read.
5. The reader is limited by its samples: at 32 play-outs a card for both
   player and reader (600 deals) it is right 78 % [76, 79] at the fourth
   trick, not 71 %.

## Reader accuracy by trick

Share of seats whose likeliest bid is the true one, at the lead to each trick;
2,000 deals a column.

| Trick | Strays 30 % | Strays 50 % | Strays 50 %, disguise 0.15 |
| --- | --- | --- | --- |
| 1 | 70 % [69, 71] | 50 % [49, 51] | 50 % [49, 51] |
| 2 | 74 % [73, 75] | 59 % [58, 60] | 53 % [52, 55] |
| 3 | 77 % [76, 77] | 65 % [64, 66] | 57 % [56, 58] |
| 4 | 79 % [78, 80] | 71 % [70, 72] | 61 % [60, 62] |
| 5 | 82 % [81, 83] | 74 % [73, 75] | 63 % [62, 64] |
| 6 | 83 % [83, 84] | 77 % [76, 78] | 65 % [64, 66] |
| 7 | 84 % [83, 85] | 78 % [77, 79] | 68 % [67, 69] |

An honest table (nobody strays, the reader allowing for 10 %) reads 99 to
100 % at every trick: limit 2.

## What a call is worth

The leader's best call (the seat it is surest of) at the lead to each trick,
with the table straying 50 %; 2,000 deals. "Double" is the same call if a
wrong one cost twice the stake.

| Trick | Stake | Right | Points a call | Double | Right, disguise 0.15 | Points | Double |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 6 | 70 % [68, 72] | +2.38 | +0.57 | 60 % [57, 62] | +1.15 | −1.27 |
| 3 | 5 | 78 % [77, 80] | +2.84 | +1.76 | 68 % [66, 70] | +1.80 | +0.20 |
| 4 | 4 | 86 % [85, 88] | +2.90 | +2.35 | 73 % [71, 75] | +1.82 | +0.73 |
| 5 | 3 | 89 % [88, 90] | +2.35 | +2.03 | 76 % [74, 78] | +1.56 | +0.84 |
| 6 | 2 | 91 % [90, 93] | +1.66 | +1.49 | 77 % [76, 79] | +1.10 | +0.65 |
| 7 | 1 | 92 % [91, 94] | +0.85 | +0.78 | 80 % [78, 82] | +0.60 | +0.40 |

At 30 % straying the best call is right 81 % [80, 83] at the second trick and
worth +3.77. A call at the opening lead, were it allowed at a stake of seven,
would be a coin toss at 50 % straying (52 % [49, 54]) and worth +3.1 at 30 %.

The shape under the proposed stake is the wrong one: the price falls slower
than certainty rises until the fourth trick, so waiting is free and calling is
safe. With a double cost and a table that hides, an early call becomes a real
gamble (−1.27 at the second trick) and a late one small, sure money. That is
the shape the design wants; whether a table would hide that much is what the
next bench has to answer.

## What a call should cost (the second test)

`bench/under-the-rose-price.ts`. Calls are really made here: a right call
breaks the seal for everyone, a wrong one strikes that number, the points
move. A seat on lead calls the unbroken seal it is surest of once that clears
break-even by 0.05. Each row sets a habit (every seat strays that share of the
time, and the reader is told so) and asks whether it holds: straying is dealt
at random, so **stray − natural**, the mean hand total of the seats that
strayed less that of the seats that did not, is what straying is worth at that
habit. Above nought the table strays more, below it less; the habit settles
where it crosses. 2,000 deals a cell, stakes 6 5 4 3 2 1 from the second
trick.

| Rule | Strays 10 % | 30 % | 50 % | 70 % | Settles near |
| --- | --- | --- | --- | --- | --- |
| Bank pays a right call, wrong costs one stake (as proposed) | −0.88 ± 0.51 | −0.81 ± 0.34 | −0.92 ± 0.30 | −2.26 ± 0.32 | nobody strays |
| Bank pays, wrong costs two stakes | +0.39 ± 0.58 | −0.27 ± 0.37 | −1.01 ± 0.31 | −2.14 ± 0.33 | 25 to 30 % |
| **The seat read pays, wrong costs one stake** | +1.96 ± 0.51 | +1.14 ± 0.34 | −0.38 ± 0.30 | −2.89 ± 0.33 | **45 %** |
| The seat read pays, wrong costs two stakes | +3.34 ± 0.58 | +1.42 ± 0.37 | −0.47 ± 0.31 | −2.71 ± 0.34 | 40 to 50 % |

Finer steps for the two that cross: bank pays with a double cost, +0.85 ± 0.50
at 15 %, +0.72 ± 0.45 at 20 %, +0.20 ± 0.39 at 25 %; the seat read pays,
+1.32 ± 0.33 at 35 %, +0.65 ± 0.32 at 40 %, −0.01 ± 0.31 at 45 %.

The chosen rule ("the seat read pays, wrong costs one stake") is also the
simplest to say: the stake passes between the two players, and there is no
bank. At a 40 to 45 % habit under it:

- 0.72 calls a seat a hand at a mean trick of 3.5, right 81 % [80, 82], worth
  +1.87 a hand to the caller. One call in five costs the caller the stake.
- Bids made 65 %. Straying costs about 2.0 points a hand in missed bids and
  wins back about 2.6 in calls that go wrong or are never made.
- **The stake's shape.** A steeper stake (9 6 4 3 2 1) settles at the same
  place (+2.33 ± 0.39 at 30 %, −0.01 ± 0.35 at 50 %). A flat stake of 3 does
  not reward straying at all (−0.22 ± 0.30 at 30 %). Allowing a call at the
  opening lead for 7 moves calls earlier (mean trick 2.8 at a 30 % habit) and
  makes straying pay more there (+3.16 ± 0.38), settling in the same region.
  The proposed stake stands.
- **A choosier caller.** Waiting for 0.15 past break-even gives 0.64 calls a
  seat a hand, 84 % right, +1.80; for 0.25, 0.55 calls, 88 % right, +1.66.
  Calling early and often earns most, so calls stay frequent.
- **Hiding.** With half the seats, picked at random each hand, hiding at a
  margin of 0.15, a call is right 76 % [75, 77] and the hiders come out
  +0.33 ± 0.32 a hand ahead of the rest: about worth doing.
- **The reader knows what it knows.** A call made at a weight of 0.5 to 0.6
  was right 60 % [57, 63] of the time, 0.6 to 0.7 67 % [66, 69], 0.7 to 0.8
  77 % [76, 79], 0.8 to 0.9 89 % [88, 90], above 0.9 97 % [96, 97] (22,736
  calls).

What this still does not model: a seat strays only to one more or one fewer;
nobody spoils a seat it has read; and every seat calls by the same simple
rule. Calls are frequent and usually right at every setting tried, so the
call is less a gamble than a tax on being readable. Whether that is fun is a
question for play.

## The odd bid's price

One seat forced to a bid, the rest natural; 600 deals.

| Cards | Natural made | One more | One fewer | The odd bid | Odd / natural |
| --- | --- | --- | --- | --- | --- |
| 6 | 79 % [76, 82] | 39 % [35, 43] | 50 % [45, 54] | 54 % [50, 58] | 0.69 |
| 7 | 77 % [73, 80] | 45 % [41, 49] | 56 % [52, 61] | 62 % [58, 66] | 0.81 |
| 8 | 73 % [69, 76] | 45 % [41, 49] | 54 % [49, 59] | 61 % [57, 64] | 0.83 |

Bidding one fewer is the easier lie. Across the table, bids made fall from
76 % [76, 77] (honest) to 67 % [66, 68] (30 % stray) and 63 % [61, 64] (50 %).

## Disguise

A seat that, among cards within a margin of its best, plays the one that
leaves the reader's weight on its true bid lowest. Table strays 50 %.

| Margin | Read right at trick 4 | Bids made | Deals |
| --- | --- | --- | --- |
| 0 (plays its best card) | 71 % [70, 72] | 63 % [61, 64] | 2,000 |
| 0.05 | 68 % [66, 70] | 60 % [58, 62] | 600 |
| 0.15 | 61 % [60, 62] | 55 % [54, 56] | 2,000 |

Hiding costs made bids at about the rate it buys doubt: a real trade, and the
one a player would feel card by card.

## Seats, hand size, table size, cost

- **First leader.** No edge. Mean hand score by seat from the first leader,
  honest table, 2,000 deals: 8.96, 8.84, 8.92, 8.94, each ± 0.23. At 50 %
  straying the last seat reads a little ahead (7.35, 7.21, 6.96, 7.66, each
  ± 0.26); the other tables do not repeat it.
- **Hand size.** Six, seven and eight cards read alike at 50 % straying (72 %
  [70, 73], 71 % [70, 72], 70 % [68, 71] at the fourth trick; 1,000 deals for
  six and eight). Six makes the odd bid dearer. Nothing here argues against
  seven.
- **Table size.** Three seats 74 % [72, 76] and five seats 70 % [69, 72] at
  the fourth trick (1,000 deals each): the same picture.
- **Cost.** 1.2 ms a decision for a seat's search and the reader's update
  together at 16 and 8 play-outs, 4.1 ms at 32 and 32 or with disguise, on one
  core of the cloud container. Small enough for a browser worker and for the
  Cloudflare Worker.

## To reproduce

```sh
npx tsx bench/under-the-rose.ts --deals=2000                                  # honest, 30 % stray, the odd bid's price
npx tsx bench/under-the-rose.ts --deals=2000 --only=mixed --odd=0.5           # 50 % stray
npx tsx bench/under-the-rose.ts --deals=2000 --only=mixed --odd=0.5 --disguise=0.15
npx tsx bench/under-the-rose.ts --deals=1000 --cards=6 --odd=0.5              # and --cards=8, --seats=3, --seats=5
npx tsx bench/under-the-rose-price.ts --deals=2000 --rule=seat1 --calibration # and bank1, bank2, seat2
npx tsx bench/under-the-rose-price.ts --deals=2000 --rule=seat1 --stray=0.35,0.4,0.45
npx tsx bench/under-the-rose-price.ts --deals=2000 --rule=seat1 --stray=0.3,0.5 --stakes=steep   # flat, open
npx tsx bench/under-the-rose-price.ts --deals=2000 --rule=seat1 --stray=0.4 --margin=0.15       # 0.25; --disguise=0.15
```

## The game as built (2026-12-18)

`npm run lab -- underTheRose` (and `--seats=3`, `5`, `6`), recorded in
`lab/baselines/underTheRose*.json`. Field: Tacticians (the Standard level).
60 matches of seven hands a table size; ± is a 95 % interval.

| Seats | Random's share (fair) | Expert's share (fair) | Same winner on every replay | Biggest seat edge | Plays that change the score |
|---|---|---|---|---|---|
| 3 | 12.4 % ± 4.1 (33.3) | 40.6 % ± 6.1 (33.3) | 28.3 % ± 8.1 | 3.7 % | 37.6 % ± 2.3 |
| 4 | 5.2 % ± 2.7 (25.0) | 28.1 % ± 5.5 (25.0) | 10.0 % ± 5.4 | 3.0 % | 36.7 % ± 2.0 |
| 5 | 2.0 % ± 1.7 (20.0) | 19.2 % ± 4.9 (20.0) | 13.3 % ± 6.1 | 4.3 % | 36.0 % ± 1.8 |
| 6 | 3.2 % ± 2.2 (16.7) | 24.3 % ± 5.2 (16.7) | 5.0 % ± 3.9 | 2.9 % | 36.7 % ± 1.7 |

Reading: play decides the hand far more than the deal (at four, the same
seat wins every replay of a deal one time in ten), a careless player is
punished hard, and the biggest seat edge is 3 to 4 points of share (the
dealer at five seats; worth a look once people play). The Expert's
edge over the Standard level by the hand is inside the interval at four and
five seats; by whole matches at four it is 38.6 % ± 4.8 of 400 against an
even 25 % (`lab/bot-experiments.md`). A third of plays are forced (seven
cards, follow suit), and a third change the player's own score.

What no bench can say is whether being called feels fair. Calls are frequent
and usually right; that is the thing to watch at the table.

## Does the call earn its keep? And a penalty suit (2026-12-24)

Jeff asked whether the bid guessing earns its keep, whether the game is too
simple, and whether a random penalty suit would help ("the player who takes
the most cards of that suit loses points"). `bench/under-the-rose-thorn.ts`
plays the same deals as five games with the paper tests' search player in
every chair. Nothing at the table changed. 600 deals a game, each played
twice with different random numbers; four seats; ± and brackets are 95 %.
The thorn is one of the three suits that is not trump; most cards of it taken
costs 5 (every seat tied for most pays).

| Game | Bids made | Spread of scores in a hand | Calls a hand (at trick) | Calls right | The extra rule changed the hand's winner | Same winner both times |
|---|---|---|---|---|---|---|
| As it ships | 62 % [60, 64] | 15.0 ± 0.5 | 2.89 (3.5) | 81 % [79, 83] | 51 % [47, 55] | 44 % [40, 48] |
| No call | 76 % [75, 78] | 9.1 ± 0.4 | none | | | 74 % [70, 77] |
| Thorn, no call | 75 % [73, 77] | 10.3 ± 0.5 | none | | 54 % [49, 57] | 61 % [57, 65] |
| Call and thorn | 62 % [60, 64] | 15.8 ± 0.5 | 2.90 | 80 % [78, 82] | 58 % [54, 62] | 40 % [36, 43] |
| One call a table | 62 % [60, 64] | 15.4 ± 0.4 | 1.00 (2.0) | 76 % [72, 79] | 55 % [51, 59] | 44 % [40, 47] |

- **Without the call the deal plays the hand.** Three bids in four are made
  and the same seat wins three replays in four. The call is what makes the
  game a contest: with it the same seat wins 44 % of replays.
- **But the call is a collection more than a guess.** It is made 2.9 times a
  hand of a possible 4 and is right four times in five. Making a wrong call
  dearer does not change its nature (`bench/under-the-rose-price.ts`, 800
  deals, table straying 40 %): at two stakes for a wrong call 2.3 calls a
  hand, right 86 % [84, 87]; at three, 2.0 a hand, right 89 % [87, 90].
  One call for the whole table is taken at the first chance every hand (the
  lead to trick 2, right 76 %), which turns the first trick into the prize.
  The bid is simply too easy to read, and too early.
- **The thorn is a real rule but a mild one.** `--skill`, 1,200 deals: a seat
  that counts the penalty pays it 21 % [19, 23] of the time against 30 %
  [29, 32] for seats that do not, and makes its bid just as often (76 %
  both), for 7.75 ± 0.30 a hand against 7.38 ± 0.18. The seat that pays was
  dealt the most thorn cards only 33 % [31, 36] of the time, so it is played
  for, not dealt. It gives a seat whose bid is lost something to do, but
  that is only 7 % of choices. It does not stand in for the call (same
  winner 61 % of replays against 44 %), and beside the call it changes
  nothing about the call (still right 80 %). At a penalty of 10 (400
  deals): thorn alone, spread 14.4 ± 0.6 and the same winner 61 %.
- Limits: the rule player inside the play-outs knows nothing of the thorn, so
  these seats avoid it less well than a tuned bot would; callers use one
  fixed threshold; no human has been measured, and a human reads a bid far
  less surely than this reader does.

Reading: keep the call, do not add the thorn as it stands, and work on the
bidder's side: the bid needs a way to be harder to read, not the call a
higher price.

## A card under the rose: one face-down card each (2026-12-24)

The follow-up to the reading above, on the bidder's side: each seat holds one
card face down, drawn at random from its seven, until it plays it. Same bench
(`--only=hidden,hiddenhonest,hiddenthorn`), 500 deals a game, each played
twice. The reader keeps four guesses at the deal (every face-down card stood
in for by a card nobody can see), follows each sealed bid in all four, and
the table believes the average.

| Game | Bids made | Calls a hand (at trick) | Calls right | Same winner both times |
|---|---|---|---|---|
| As it ships (600 deals) | 62 % [60, 64] | 2.89 (3.5) | 81 % [79, 83] | 44 % [40, 48] |
| Face-down card, table strays 40 % | 64 % [62, 66] | 1.73 (3.6) | 65 % [62, 68] | 44 % [39, 48] |
| Face-down card, honest bids | 75 % [73, 77] | 1.71 (3.1) | 69 % [66, 72] | 58 % [54, 62] |
| Face-down card and thorn, strays 40 % | 63 % [61, 65] | 1.74 (3.6) | 65 % [62, 69] | 40 % [36, 44] |

- **One face-down card turns the call into a guess.** Calls fall from 2.9 to
  1.7 a hand and are right two times in three, not four in five, and the
  hand is no more decided by the deal than before.
- **It hides an honest bid nearly as well as an odd one** (69 % against 65 %),
  so a player no longer has to seal a bid they will probably miss to stay
  out of sight: honest tables make 75 % of their bids.
- **The thorn still adds little.** Beside the face-down card the call is read
  just as often, and the same seat wins 40 % of replays against 44 %, which
  the intervals do not separate.
- Limits, on top of those above: four guesses, averaged without asking which
  guess the play fits best, is a weaker reader than a careful one, so the
  true figure for calls right is somewhat higher; the seats bid and play on
  the true deal; whether straying still pays under a face-down card was not
  asked; the face-down card is random, not chosen.


## The mix of hidden cards and hidden bids (2026-12-24)

Jeff's question: is a mixture of hidden cards and hidden bids the key, and
his answer to what the fun is: catching someone's bluff. So the measure is
the catch, not how seldom a call is right. Same bench, mixes by name
(`--only=h1,h2c,h1a,…`: `h<cards face down>` then `c` chosen by the seat,
`r` a wrong call turns up one of the caller's cards, `t` a right call turns
up the cards of the seat caught, `a` each seat says low (0 or 1) or high,
`n` natural bids only), with `--counter`: one seat in turn calls from the
cards alone (the belief before any play), the rest read the play. From here
the seats bid and play on what they can see (each guess at the deal with
their own cards put right), which the table above did not. 300 deals a mix,
each played twice; the table strays 40 % of the time.

| Mix | Bids made | Calls a hand | Calls right | Plain bid caught | Odd bid caught | Hand score, odd / plain | From calls a hand: reader / counter |
|---|---|---|---|---|---|---|---|
| As it ships | 63 % [60, 66] | 3.00 | 76 % [73, 78] | 68 % [64, 71] | 41 % [36, 45] | 8.14 ± 0.64 / 6.83 ± 0.49 | +0.35 ± 0.34 / −1.05 ± 0.59 |
| 1 card, dealt (`h1`) | 58 % [55, 61] | 1.73 | 67 % [63, 71] | 32 % [29, 36] | 23 % [20, 27] | 6.10 ± 0.67 / 7.06 ± 0.46 | +0.21 ± 0.27 / −0.63 ± 0.40 |
| 1 card, chosen (`h1c`) | 63 % [60, 66] | 1.91 | 74 % [70, 78] | 39 % [36, 43] | 30 % [26, 34] | 7.58 ± 0.62 / 7.20 ± 0.48 | +0.31 ± 0.28 / −0.92 ± 0.42 |
| 2 cards, dealt (`h2`) | 52 % [49, 55] | 1.35 | 61 % [57, 66] | 23 % [20, 26] | 16 % [13, 20] | 5.43 ± 0.61 / 6.29 ± 0.45 | +0.09 ± 0.23 / −0.26 ± 0.35 |
| 2 cards, chosen (`h2c`) | 54 % [51, 57] | 1.47 | 65 % [61, 69] | 27 % [24, 30] | 19 % [15, 23] | 5.82 ± 0.66 / 6.43 ± 0.45 | +0.13 ± 0.25 / −0.40 ± 0.37 |
| 3 cards, dealt (`h3`) | 50 % [47, 52] | 1.11 | 58 % [52, 63] | 17 % [14, 19] | 15 % [12, 19] | 5.18 ± 0.62 / 6.00 ± 0.46 | +0.11 ± 0.22 / −0.34 ± 0.32 |
| 1 card, low or high said (`h1a`) | 57 % [54, 59] | 2.58 | 77 % [74, 79] | 54 % [50, 58] | 41 % [37, 46] | 6.44 ± 0.68 / 6.65 ± 0.49 | +0.25 ± 0.31 / −0.75 ± 0.50 |
| 2 cards, low or high said (`h2a`) | 52 % [49, 54] | 2.52 | 73 % [70, 76] | 49 % [45, 52] | 41 % [37, 46] | 5.71 ± 0.68 / 6.06 ± 0.50 | +0.12 ± 0.30 / −0.35 ± 0.53 |
| No card, low or high said (`h0a`) | 65 % [62, 68] | 3.01 | 83 % [81, 86] | 70 % [66, 73] | 52 % [47, 56] | 7.47 ± 0.64 / 7.67 ± 0.49 | +0.10 ± 0.29 / −0.31 ± 0.50 |

- **As it ships, the plain bid is taxed and the bluff pays.** A plain bid is
  caught two hands in three; an odd one two in five, and it scores more.
- **A dealt face-down card ends the tax and the bluff with it.** Plain bids
  are caught one hand in three, but an odd bid now scores a point less than
  a plain one, so an informed table would stop sealing them: nothing left
  to catch. The reader's lead over the card counter falls from 1.4 to 0.8.
- **More cards face down is worse on every count**: bids made fall to a
  half, one bluff in six is caught, and reading the play is worth a third
  of a point a hand over counting cards.
- **A card the seat chooses** (here always its strongest, and the table
  knows the habit) keeps bids as makeable as today, catches a plain bid 39 %
  and an odd one 30 % of the time, leaves the odd bid paying about what the
  plain one does, and keeps the reader 1.2 a hand ahead of the counter.
- **Low or high said aloud** catches the most bluffs but brings the tax on
  plain bids half-way back, with half as many calls again.
- **Cards turned up by a call** (`h1r`, `h1t`, `h1rt`, `h2t`) left every
  figure where it was: these callers do not weigh what a card shown costs.
- Limits: a seat that chooses hides its strongest card every time, where a
  player would vary it (the variation is the bluff, and is not modelled);
  the stray rate is fixed at 40 %, not solved for each mix; callers use one
  threshold; four guesses at the deal; 300 deals, so differences under about
  six points of a rate or 0.8 of a hand score are not separated.

Reading: one card each, chosen by its owner before the bidding.

## Test rules, played by the real game (2026-12-24)

Jeff asked for more detailed simulations under different test rules, with the
game out as a beta. Earlier sections used the paper tests' own players; this
one plays the game as it ships (the engine, the face-down card of the
player's choice, the bots of `bots/roseBot.ts`) with other numbers, through
`bench/under-the-rose-rules.ts` and `underTheRoseWith(rules)`. The game at
the table is not changed by any of it. What is being looked for is what Jeff
named as the fun: catching a bluff, and its mirror, a caller fooled by one.

A bid is "odd" when it is not the number the seat's own reading of the table
calls natural. 840 hands a run at four seats, chairs turning every hand;
intervals are 95 %.

### 1. Seventeen rules, today's Experts in every chair

| Rule (`--rule`) | Calls a hand | Calls right | Plain bid caught | Odd bid caught | Odd bids | Points the calls move a hand | Calls changed the winner |
|---|---|---|---|---|---|---|---|
| As shipped (`built`) | 1.99 | 72 % [69, 74] | 38 % [36, 40] | 24 % [20, 27] | 16 % | 8.5 | 34 % [31, 38] |
| Every stake halved (`half`) | 1.99 | 72 % [69, 74] | 38 % [36, 40] | 24 % [20, 27] | 16 % | 4.2 | 25 % [23, 28] |
| Every stake doubled (`double`) | 1.99 | 72 % [69, 74] | 38 % [36, 40] | 24 % [20, 27] | 16 % | 17.0 | 45 % [42, 48] |
| Every call stakes 3 (`flat3`) | 1.99 | 72 % [69, 74] | 38 % [36, 40] | 24 % [20, 27] | 16 % | 6.0 | 25 % [23, 29] |
| A right call wins two stakes (`right2`) | 2.85 | 62 % [60, 64] | 46 % [44, 48] | 36 % [32, 40] | 18 % | 20.5 | 44 % [41, 48] |
| A wrong call loses two stakes (`wrong2`) | 0.88 | 84 % [81, 87] | 20 % [18, 21] | 13 % [11, 16] | 18 % | 3.7 | 18 % [16, 21] |
| A wrong call loses three (`wrong3`) | 0.46 | 90 % [87, 93] | 11 % [10, 12] | 9 % [7, 11] | 20 % | 1.9 | 10 % [9, 13] |
| Two calls a seat (`calls2`) | 2.66 | 69 % [67, 71] | 48 % [46, 49] | 39 % [36, 43] | 19 % | 8.0 | 32 % [29, 35] |
| A call at the opening lead (`first1`) | 2.04 | 71 % [69, 73] | 38 % [36, 40] | 27 % [24, 31] | 19 % | 9.7 | 34 % [31, 37] |
| No call before the third lead (`first3`) | 1.82 | 74 % [72, 76] | 35 % [33, 37] | 28 % [25, 32] | 18 % | 6.8 | 26 % [23, 29] |
| A made bid scores 5 + tricks (`made5`) | 2.01 | 68 % [66, 71] | 37 % [35, 39] | 27 % [24, 30] | 24 % | 8.4 | 38 % [35, 42] |
| 15 + tricks (`made15`) | 1.99 | 72 % [70, 74] | 37 % [35, 39] | 28 % [24, 32] | 16 % | 8.5 | 31 % [28, 34] |
| 10 + two a trick (`trick2`) | 2.02 | 72 % [69, 74] | 38 % [36, 40] | 27 % [23, 31] | 16 % | 8.7 | 28 % [25, 31] |
| 5 + three a trick (`trick3`) | 2.06 | 68 % [66, 70] | 38 % [36, 40] | 26 % [23, 29] | 23 % | 8.7 | 27 % [24, 30] |
| Five cards each (`cards5`) | 1.85 | 72 % [70, 74] | 35 % [33, 36] | 27 % [23, 31] | 15 % | 5.3 | 28 % [25, 31] |
| Nine cards each (`cards9`) | 1.94 | 70 % [68, 73] | 36 % [34, 38] | 26 % [23, 30] | 21 % | 11.2 | 38 % [35, 41] |
| Ten cards each (`cards10`) | 1.88 | 71 % [69, 73] | 36 % [34, 38] | 24 % [21, 27] | 22 % | 12.3 | 38 % [35, 41] |

- **The stake's size, and what a made bid pays, change nothing these bots
  do**: they call when they are sure enough and bluff where the bid is cheap,
  whatever the prize. Only the points move. So these rows say what a rule
  does to the score, not to the play; section 2 asks what the play would
  become.
- **What a call wins and loses is the lever.** A wrong call that costs two
  stakes cuts calls from 2.0 to 0.9 a hand, and three stakes to 0.5: the
  catch all but leaves the game. A right call that wins two stakes brings 2.9
  calls a hand, right 62 % of the time, and an odd bid is caught 36 % of the
  time where it was 24 %.
- **Two calls a seat** catch more of everything: 48 % of plain bids, which is
  the toll on honest bidding that the face-down card was built to end.
- **When the first call may come, and the hand's size, matter little.** At
  five cards there is less to read and less to call for; at nine and ten the
  calls move more points because the stake counts tricks.
- **The finding that mattered: one bid in six is odd.** At four seats that is
  two bluffs in three hands and a bluff caught about once a match (0.15 a
  hand). Most catches at this table are of honest bids.

A seat that bluffs more does better against these Experts: among three of
them and on the same deals, never bluffing leads by −0.18 ± 0.57 a hand,
the shipped habit by +0.18 ± 0.57, bluffing wherever it costs under three
points (34 % of hands) by +0.30 ± 0.58, and bluffing every hand by
+0.74 ± 0.58 (always against never, hand by hand: +0.92 ± 0.75). The Experts
read the table as if it bluffed 40 % of the time and bluff 16 % themselves:
the table is not settled, and a rule should not be judged on it.

### 2. Where the bluff settles under a rule

A table of one habit: every seat seals an odd bid `q` of the time whatever it
holds, and every reader knows the rate (`--table=habit --q=`). The hand does
not choose the bluff, so what an odd bid scores less what a plain bid scores
is what bluffing is worth at that rate. Where that is nothing, nobody gains
by bluffing more or less: that is where a table would settle. Two seeds of
840 hands a row.

| Rule | Odd bids | Odd bid less plain bid, points a hand | Calls a hand | Calls right | Plain caught | Odd caught | Bluffs caught a hand | Callers fooled a hand | Points moved | Calls changed the winner |
|---|---|---|---|---|---|---|---|---|---|---|
| As shipped | 20 % | +1.14 ± 0.44 | 2.21 | 67 % | 40 % | 25 % | 0.20 | 0.18 | 9.8 | 35 % |
| As shipped | 50 % | -0.50 ± 0.32 | 1.94 | 64 % | 34 % | 28 % | 0.57 | 0.26 | 7.8 | 35 % |
| As shipped | 80 % | -2.10 ± 0.41 | 2.02 | 65 % | 28 % | 34 % | 1.09 | 0.23 | 8.7 | 35 % |
| Every stake doubled | 20 % | +3.18 ± 0.64 | 2.21 | 67 % | 40 % | 25 % | 0.20 | 0.18 | 19.7 | 47 % |
| Every stake doubled | 50 % | -0.02 ± 0.45 | 1.94 | 64 % | 34 % | 28 % | 0.57 | 0.26 | 15.5 | 48 % |
| Every stake doubled | 80 % | -3.23 ± 0.59 | 2.02 | 65 % | 28 % | 34 % | 1.09 | 0.23 | 17.4 | 48 % |
| A right call wins two stakes | 20 % | +2.00 ± 0.59 | 2.91 | 62 % | 48 % | 33 % | 0.26 | 0.22 | 20.9 | 48 % |
| A right call wins two stakes | 50 % | +0.25 ± 0.46 | 2.97 | 56 % | 44 % | 39 % | 0.78 | 0.43 | 20.2 | 51 % |
| A right call wins two stakes | 80 % | -2.34 ± 0.57 | 3.00 | 57 % | 39 % | 44 % | 1.38 | 0.43 | 20.8 | 49 % |
| A wrong call loses two stakes | 30 % | -0.19 ± 0.36 | 0.95 | 78 % | 21 % | 13 % | 0.15 | 0.08 | 4.5 | 22 % |
| A wrong call loses two stakes | 60 % | -0.71 ± 0.30 | 0.74 | 78 % | 16 % | 14 % | 0.32 | 0.06 | 3.0 | 18 % |
| Two calls a seat | 30 % | +0.26 ± 0.39 | 2.89 | 65 % | 50 % | 41 % | 0.49 | 0.31 | 8.1 | 36 % |
| Two calls a seat | 60 % | -0.93 ± 0.34 | 2.65 | 63 % | 45 % | 40 % | 0.95 | 0.31 | 6.9 | 34 % |
| Nine cards each | 30 % | +1.09 ± 0.44 | 2.05 | 63 % | 35 % | 26 % | 0.32 | 0.24 | 12.1 | 39 % |
| Nine cards each | 60 % | -0.50 ± 0.38 | 1.93 | 63 % | 33 % | 29 % | 0.69 | 0.23 | 10.7 | 38 % |
| A made bid never caught scores 3 more | 20 % | +1.21 ± 0.50 | 2.21 | 67 % | 40 % | 25 % | 0.20 | 0.18 | 9.8 | 28 % |
| A made bid never caught scores 3 more | 50 % | -0.59 ± 0.37 | 1.94 | 64 % | 34 % | 28 % | 0.57 | 0.26 | 7.8 | 27 % |
| A made bid never caught scores 3 more | 80 % | -2.40 ± 0.47 | 2.02 | 65 % | 28 % | 34 % | 1.09 | 0.23 | 8.7 | 27 % |

| Rule | Settles near | Bluffs caught a match | Callers fooled a match | Calls a hand, right | Calls changed the hand's winner |
|---|---|---|---|---|---|
| As shipped | 41 % | 3.2 | 1.6 | 2.0, 65 % | 35 % |
| Every stake doubled | 50 % | 4.0 | 1.8 | 1.9, 64 % | 48 % |
| A right call wins two stakes | 53 % | 5.8 | 3.0 | 3.0, 56 % | 51 % |
| A wrong call loses two stakes | under 30 % | under 1.1 | 0.5 | 1.0, 78 % | 22 % |
| Two calls a seat | 37 % | 4.1 | 2.2 | 2.8, 65 % | 35 % |
| Nine cards each | 51 % | 4.0 | 1.6 | 2.0, 63 % | 38 % |
| A made bid never caught scores 3 more | 40 % | 3.1 | 1.6 | 2.0, 65 % | 27 % |

(The settle point is read off the straight line between the two rates either
side of nothing; the counts beside it are read off the same line. A match is
seven hands.)

- **As shipped the bluff settles near 40 %**, where the second paper test put
  it and where the readers already assume it. There a bluff is caught about
  three times a match and a caller is fooled once or twice: three times what
  today's bots show a player.
- **Bigger stakes raise it a little** (doubled: about 50 %), because a random
  bluff costs about a point of bid score whatever the stake and the calls
  pay it back in proportion. The same sum says halved stakes settle near
  25 %, and that no stake takes it past about 58 %. At doubled stakes the
  calls move 16 points a hand, against 28 scored by the bids, and change the
  hand's winner as often as not.
- **A right call that wins two stakes makes the most of the catch**: about
  53 % bluffs, three calls a hand of which 56 % are right, six bluffs caught
  a match and three callers fooled. Its price: the calls move 20 points a
  hand and decide half the hands, and 44 % of honest bids are caught too.
- **Two calls a seat** settles a little under the shipped rate, with four
  bluffs caught a match, and half of all honest bids caught: more catching,
  less of it a bluff.
- **Nine cards each** settles near a half: a bluff costs less of a longer
  hand (a plain bid is made 57 % of the time, an odd one 51 %). Four bluffs
  are caught a match to the shipped game's three, in hands a third longer.
- **A wrong call that costs two stakes ends the bluff**: an odd bid loses at
  30 % already, under one is caught a match.
- **A bonus for a made bid never caught** (three points) changes nothing: an
  odd bid is made less often, so it collects the bonus no more than a plain
  one does.

### 3. What choosing your moment is worth

One seat of other habits among three of the settled table (40 %, as
shipped), 1,680 hands each (`--table=probe --others=habit --q=0.4`). Lead is
its points a hand less the others' average.

| The seat | Odd bids | Calls a hand, right | Lead a hand |
|---|---|---|---|
| Bluffs 40 % of hands at random, calls as the Expert does (the control) | 40 % | 0.52, 63 % | +0.41 ± 0.40 |
| Never bluffs | 0 % | 0.47, 64 % | −0.06 ± 0.40 |
| Bluffs wherever it costs under three points | 47 % | 0.50, 63 % | −0.05 ± 0.39 |
| Calls at even money | 40 % | 0.60, 61 % | +0.40 ± 0.41 |
| Calls only when very sure (70 %) | 40 % | 0.22, 74 % | +0.11 ± 0.37 |
| Never calls | 40 % | 0 | −0.49 ± 0.35 |

- **Calling at all is worth about 0.9 a hand** (the control against the seat
  that never calls: 0.90 ± 0.53), an eighth of a hand's score. How sure to be
  before calling is not separated: even money and 55 % score alike, and
  waiting for 70 % gives up 0.3 that these runs cannot tell from nothing.
- **No way of choosing when to bluff stands out.** Never, at random and
  where it is cheap are within half a point of one another, inside the
  intervals. At a settled table that is what settling means: the bluff pays
  what the plain bid does. For these bots the skill of the game is reading
  and calling; whether a person can pick a moment better than a coin can is
  a question for players.

### What follows

1. **The bots should bluff more, whatever the rules.** The Expert was cut
   from 40 % to about 20 % of hands to win more matches against the Standard
   bot (`lab/bot-experiments.md`, `rose-cheap-bluff`), and that gain was
   never separated from nothing. A table that bluffs at the settled rate
   gives a player three times the bluffs to catch. This
   change makes that the Expert's habit: it now bluffs wherever the odd bid
   costs under three points, a hand in three. Against three Standard bots on
   the same deals that scores +0.06 ± 0.13 points a hand over the old habit
   (3,360 hands, four seeds), so nothing is lost (`rose-bluff-a-third`).
2. **One rule is worth putting in front of players: a right call wins two
   stakes.** It doubles the bluffs caught and the callers fooled. Whether
   calls that decide half the hands feel like the game or like noise is not
   something a bench can say.
3. **Not worth a player's time**: a costlier wrong call, a bonus for a
   secret kept, moving the first call, the prize for a made bid.
4. Limits: the bots do not weigh a rule when they play a card (they play to
   make their number), so a rule changes their calls and their bluffs only;
   a habit is one rate for every hand; readers are told the table's rate,
   which players must learn; 840 hands a run separates rates about four
   points apart and hand scores about half a point apart, no finer.

To reproduce: `npx tsx bench/under-the-rose-rules.ts --rule=right2
--table=habit --q=0.5 --seed=1` (and `--json`); the header of the file lists
the rules and tables. The rows of section 1 were run before the bench gave
every hand its own seed, so a rerun deals other hands: expect the same
figures within their intervals, not to the digit.
