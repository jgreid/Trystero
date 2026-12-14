# The Muted Horn: clear rates

The Muted Horn is co-operative, so the Playtest Lab's measures (hand-win
share, seat edge, lead changes) do not describe it. Its measure is the **clear
rate**: of the deals of a lot, how many a table clears. The instrument is
`bench/muted-horn.ts` (a table of one bot, each deal played once); intervals
are 95 % Wilson intervals. Everything here is bots playing bots: nothing yet
says how a table of people finds a lot.

Recorded 2026-12-14, circuits 1 to 3 (lots 1 to 21).

## By table size

A table of Forecasters (the search, 24 sampled deals a choice), each lot under
its own postcard rule.

| Players | Cleared | Deals | Rate |
| --- | --- | --- | --- |
| 3 | 1,010 | 1,260 (60 a lot) | 80 % [78, 82] |
| 4 | 1,441 | 2,100 (100 a lot) | 69 % [67, 71] |
| 5 | 2,415 | 4,200 (200 a lot) | 58 % [56, 59] |

Per lot, percent cleared:

| Lot | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3 players | 95 | 95 | 95 | 97 | 93 | 88 | 100 | 92 | 93 | 92 | 92 | 80 | 87 | 88 | 67 | 62 | 85 | 53 | 42 | 40 | 48 |
| 4 players | 95 | 87 | 78 | 80 | 88 | 69 | 56 | 84 | 75 | 72 | 68 | 56 | 69 | 46 | 63 | 84 | 74 | 51 | 51 | 52 | 43 |
| 5 players | 94 | 83 | 60 | 60 | 81 | 61 | 49 | 78 | 60 | 55 | 55 | 45 | 38 | 49 | 69 | 52 | 64 | 43 | 38 | 43 | 34 |

A row at 60 or 100 deals has an interval of about ±10 points, so the order of
neighbouring lots is not settled by it; the slope across a circuit is.

- Four is the size the lots were written for: from 95 % down to about 45 %.
- At five, lots 6, 7, 12, 14 and 21 cleared 16 to 41 % of 100 deals with four
  letters among hands of eight cards. They have three letters there now
  (`lettersAt`), and the row above is measured with that.
- At three the first two circuits are too easy (nine in ten). Not changed
  yet: ROADMAP, tuning.

## The postcard rule

The same 2,100 deals at four players (100 a lot), every lot under one rule.

| A postcard says | Cleared | Rate |
| --- | --- | --- |
| nothing (no postcards) | 1,290 | 61 % [59, 63] |
| the card alone | 1,417 | 67 % [65, 69] |
| the card and its mark: highest, lowest, only, middle (the usual rule) | 1,446 | 69 % [67, 71] |
| the card and the count of its suit | 1,512 | 72 % [70, 74] |

The count is the most a postcard can say and the bots clear the most with it;
no postcards costs about eight points against the usual rule. The mark and
the card alone are not told apart at this sample. What the bots do with a
postcard is limited: the rules read only where a shown card is, and the search
deals the unseen cards to fit the mark or the count (modules/determinize.ts).
People read more into a postcard than that, so for a table of people the gaps
are probably wider.

## What the bots are

Four players, each lot under its own rule, 200 deals a lot (4,200 in all)
unless said.

| Table | Rate |
| --- | --- |
| Random (630 deals) | 3 % [2, 4] |
| The orders' rules in every chair (Tactician) | 33 % [32, 35] |
| One Forecaster, the Postmaster, with three rules partners | 51 % [50, 53] |
| Forecasters in every chair (2,100 deals) | 69 % [67, 71] |

The search plays its choices out with the rules in every chair, so it plans
for partners who play those rules. With partners who do (the third row) one
searching courier is worth 18 points. With partners who ignore the orders
(the Novice as it was: its best card every trick; 1,260 deals) nothing saves
the table: 6 % [5, 8] with a Forecaster as Postmaster, 4 % [3, 5] with a
Tactician, 2 % [2, 3] with a Novice. So in a co-operative game the Novice
plays the orders' rules, and the levels change the help, not the partners.
How the search does beside a person, who plays neither way, is not measured.
