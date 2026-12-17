# Under the Rose: the paper test

Under the Rose is a **proposed** game, not one at the table: an exact-bid
trick game with every hand face up and every bid sealed, in which a player on
lead may once a hand call another player's bid for a stake that shrinks each
trick (rules: `src/modules/underTheRose.ts`). New games are frozen until 5.0.
This page is the test run before anything is built: **can a sealed bid be read
from open play at about the right rate?**

The instrument is `bench/under-the-rose.ts`. Everything here is one model
playing itself; nothing says yet how a table of people plays. Intervals are
95 % (Wilson for a share, 1.96 standard errors for a mean). Recorded
2026-12-17, seed 1, four seats and seven cards unless a row says otherwise.

## Verdict

**Readable: yes. Priced right: no. Do not build the game on these numbers;
retune the call first, on paper.**

- A bid can be read from play. Against a table that strays from its natural
  bid half the time (so the reader starts at a coin toss, 50 % [49, 51]), the
  reader's likeliest bid is the true one 71 % [70, 72] of the time by the lead
  to the fourth trick and 78 % [77, 79] by the seventh, over 2,000 deals.
- The call as proposed is close to free money. Under "stake = tricks left,
  a wrong call costs what a right one pays", the leader's best call is worth
  points at every trick in every table tried: +2.4 to +2.9 a call at tricks
  two to four even when half the bids are odd. A seat that simply calls once
  its top guess passes 0.6 is right 85 % [84, 85] of the time and gains
  1.97 ± 0.07 points a hand.
- So the odd bid does not pay. It is makeable (62 % [58, 66] against 77 %
  [73, 80] for the natural bid, 600 deals), but it costs about two points a
  hand in missed bids and earns the stake only when someone calls wrong,
  which is rare. A table that knows this bids honestly, and then every call is
  right. The three-way trade the design rests on is not there yet.
- Hiding in the play works and has a price, which is the part of the design
  that held up best: see Disguise below.

What to try next, still on paper: a wrong call that costs more than a right
one pays (the last column of the call tables), a right call paid by the seat
that was read and not by the bank, and a bench in which callers and bidders
answer each other, so that how often a table strays is an outcome and not a
setting.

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
- **Calls** are scored as if made and change nothing: no seal is broken.

Limits that matter when reading the numbers:

1. How often a table strays is a setting here, not a choice the bidders make.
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
```
