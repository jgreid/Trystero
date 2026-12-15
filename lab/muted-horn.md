# The Muted Horn: clear rates

The Muted Horn is co-operative, so the Playtest Lab's measures (hand-win
share, seat edge, lead changes) do not describe it. Its measure is the **clear
rate**: of the deals of a lot, how many a table clears. The instrument is
`bench/muted-horn.ts` (a table of one bot, each deal played once); intervals
are 95 % Wilson intervals. Everything here is bots playing bots: nothing yet
says how a table of people finds a lot.

Recorded 2026-12-14: circuits 1 to 3 (lots 1 to 21) first, circuits 4 to 7 in
their own section below.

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

## Circuits 4 to 7 (lots 22 to 49)

Recorded 2026-12-14, with the lots as shipped. A table of Forecasters, each
lot under its own postcard rule; 120 deals a lot at four players (840 a
circuit), 80 at five (560), 60 at three (420).

| Circuit | 3 players | 4 players | 5 players |
| --- | --- | --- | --- |
| 4 Hand delivery | 70 % [66, 74] | 51 % [48, 54] | 43 % [39, 47] |
| 5 Muted | 72 % [68, 76] | 57 % [54, 60] | 56 % [51, 60] |
| 6 The tail | 66 % [62, 71] before Relay was eased | 49 % [46, 53] | 47 % [43, 51] |
| 7 Lot 49 | 52 % [47, 57] | 32 % [29, 35] | 38 % [34, 42] |

Per lot, percent cleared (a row at 60 to 120 deals is good to about ±10):

| Lot | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3 players | 82 | 85 | 78 | 80 | 62 | 53 | 52 | 82 | 70 | 77 | 85 | 53 | 60 | 80 |
| 4 players | 64 | 57 | 62 | 55 | 47 | 43 | 31 | 60 | 63 | 62 | 63 | 43 | 53 | 58 |
| 5 players | 61 | 48 | 48 | 50 | 26 | 48 | 19 | 64 | 74 | 55 | 60 | 26 | 66 | 44 |

| Lot | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3 players | 82 | 85 | 73 | 83 | 57 | 63 | 72 | 85 | 23 | 83 | 65 | 57 | 32 | 18 |
| 4 players | 61 | 68 | 50 | 46 | 49 | 36 | 35 | 58 | 23 | 44 | 33 | 24 | 23 | 19 |
| 5 players | 64 | 56 | 50 | 40 | 56 | 41 | 23 | 45 | 19 | 45 | 57 | 43 | 29 | 28 |

- The orders' rules alone (a table of Tacticians, four players, 150 deals a
  lot, before the tuning below): 19 % of lots 22 to 35 and 9 % of lots 36 to
  49. The later lots are the search's ground, as they should be a person's.
- Tuned from a first pass of 60 deals a lot (57 % on lots 22 to 35, 39 % on
  36 to 49): a letter more on lots 24, 29 and 37 and a letter fewer on 41,
  which ran against their circuits' slope; Lot 49 carries five letters.
- Five players: hands of eight cards do not hold a four-player lot's letters,
  so lots 23 to 49 with three or more deal one fewer (two fewer from five),
  and lots 42 and 46 deal two. Lot 46 then clears 57 %, easy for its place.
- Three players: a letter more on seventeen of the lots. It is still the
  easy size (seven in ten through circuit 6). Relay was the exception: its
  count holds the hand to its last card, and no courier winning two tricks
  running for thirteen tricks cleared 12 % [6, 22] of 60, and 14 % [9, 22] of
  100 with one letter. At three it drops the count and deals four letters
  (`extrasAt`): 63 % [53, 72] of 100.
- Circuit 5 clears more than circuit 4 at every size: its lots change the
  postcards more than the orders, and the bots lose less to a thin postcard
  than people will. Left as it is until people have played it.
- Lost property (letters dealt to couriers unseen, postcards shared) is about
  one in five at every size and Lot 49 one in five at four: the campaign
  ends on lots a table deals several times.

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

## The review: a ceiling, and what the bots leave under it

Recorded 2026-12-15, by a second pair of eyes: an adversarial review of the
game's balance and of its bots. Two instruments are new.
`bench/muted-horn-ceiling.ts` solves each deal with every hand face up
(`src/bots/mutedHornSolver.ts`): an exhaustive search over the claims and the
cards for any line that clears the lot. A deal with one counts toward the
**ceiling**, which no table can beat however it signals; a deal the search
proves has none is **impossible** as dealt; one it could not settle in its
budget is marked `?`. The solver keeps its own copy of the orders' rules for
speed, and `tests/mutedHornSolver.test.ts` holds that copy to the engine.

### The deals are fair; one lot was not

Four players, 100 deals a lot (4,900), the same deals `bench/muted-horn.ts`
plays. "Before" is the Forecaster table as it shipped in 4.4.0 on those deals,
which reproduces the tables above. "Now" is the Forecaster with the change
described below, on the first 40 deals of each lot (about ±15 a lot).

| Lot | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Deals with a clearing line (of 100) | 100 | 100 | 100 | 100 | 99 (+1?) | 100 | 100 | 98 (+2?) | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 |
| Forecasters before, % of 100 | 95 | 87 | 78 | 80 | 88 | 69 | 56 | 84 | 75 | 72 | 68 | 56 | 69 | 46 | 63 | 84 |
| Forecasters now, % of 40 | 98 | 98 | 92 | 85 | 95 | 75 | 75 | 95 | 82 | 85 | 75 | 70 | 70 | 68 | 78 | 72 |

| Lot | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Deals with a clearing line (of 100) | 100 | 100 | 100 | 100 | 100 | 98 (+2?) | 100 | 100 | 100 | 95 (+5?) | 100 | 98 (+2?) | 100 | 99 (+1?) | 100 | 100 | 99 |
| Forecasters before, % of 100 | 74 | 51 | 51 | 52 | 43 | 65 | 56 | 60 | 56 | 41 | 39 | 28 | 63 | 62 | 58 | 62 | 45 |
| Forecasters now, % of 40 | 82 | 68 | 72 | 45 | 48 | 80 | 75 | 62 | 72 | 60 | 55 | 35 | 78 | 70 | 62 | 82 | 60 |

| Lot | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Deals with a clearing line (of 100) | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 97 (+3?) | 100 | 68 (+3?) | 100 | 100 | 100 | 100 | 99 (+1?) |
| Forecasters before, % of 100 | 50 | 61 | 60 | 65 | 51 | 42 | 50 | 35 | 36 | 56 | 26 | 43 | 34 | 24 | 22 | 18 |
| Forecasters now, % of 40 | 68 | 60 | 70 | 78 | 65 | 62 | 70 | 52 | 40 | 78 | 32 | 55 | 45 | 25 | 30 | 20 |

- 4,850 of 4,900 deals have a clearing line, 30 are impossible and 20 were not
  settled. At three and five players (40 deals a lot, 1,960 each): 99 % with a
  line, 3 and 2 impossible, 14 and 16 unsettled. So a lot's difficulty is not
  in the deal: almost every hand of every lot can be cleared by a table that
  finds the line. What a table loses, it loses to what it cannot see and to
  its own play.
- **Lost property (lot 44) was the exception: 29 of 100 deals were impossible.**
  Its letters are dealt blind round the table from a courier the pack picks,
  which leaves one courier with none, and that courier has to take the lie
  low. When it was the Postmaster the lot was lost before a card was played:
  Horn IV takes the trick it is played in. The deal now starts at the
  Postmaster when a lie low is on the table (`dealOrders`), and 8 of 100 are
  impossible: hands where the free courier still cannot lie low (two top
  Horns, a run of nines). Those are left for a ruling: see the proposals.
- Of the Forecaster table's 2,101 lost hands that had a line at the deal, the
  move after which no line was left (`--blunders`) was a lead 1,222 times, a
  card played to a trick 697 times and a claim 72 times. A courier cannot see
  the other hands, so many of these are honest guesses; but it is the lead
  that loses hands, and the claim almost never.

### What limits the bots

A table of Forecasters on 1,960 deals (40 a lot, four players), each change
against the shipped bot on the same deals (paired, 95 % interval):

| The search, changed how | Cleared | Against shipped |
| --- | --- | --- |
| As shipped in 4.4.0 | 57.5 % | |
| Told who holds Horn IV (the Postmaster says so; the sampled deals ignored it) | 56.8 % | −0.7 ± 2.4: no difference, not kept |
| The claim by the rules alone, no search | 52.6 % | −4.9 ± 2.5: the claim search earns its place |
| A choice must beat the rules' own by 8 points, not 2 | 55.0 % | −2.5: worse |
| The claim played out on 96 deals, not 24 | 62.8 % | +5.3 ± 2.4 alone; nothing on top of the solver below (66.5 % against 66.7 %), so not kept |
| **Given every hand face up** (one true deal in place of 24 sampled) | **75.0 %** | +17.5: an upper bound for this search, not a bot |
| **A failed play-out asks the solver if any line is left** (kept) | **67.4 % of 1,920** | **+9.2 ± 2.3** (lot 44 left out: its deal changed) |

The row that matters is the one with every hand face up. The search plays every choice out with the
orders' rules in every chair, and those rules are a plain player: shown all
four hands they still clear only 75 % of deals of which 99 % can be cleared.
So the shipped bots were held back as much by how they judge a position as by
what they cannot see. The kept change addresses that: when a play-out from a
sampled deal fails, the solver is asked whether that deal could still be
cleared by anyone after this card (4,000 nodes; a position it cannot settle
keeps its play-out's score), and a card that keeps a line open scores half a
clear. A weight of all (no play-out credit) was worse on the first lots tried
(lot 21: 33 % against 53 %) and was stopped; 600 nodes kept +8.6 ± 4.5 of 560
against +12.2 at 4,000 on the same lots; asking only once per sampled deal
when the solver ran out gave back 6.9 ± 2.2 of the gain. The build as merged
(the solver's memo shared across the choices tried on one deal) read
+10.4 ± 4.4 on 560 deals of fourteen lots.

It costs time: a Forecaster hand takes about half a second where it took a
fifth, a card a quarter of a second at the 95th percentile and half a second
at worst on the machine that measured it (the Strategist, on twice the deals,
1.4 s at worst).

### Against a person

Not measured, and the honest position is that it cannot be from here. What
there is: the reviewer played two lots by hand in the first chair with three
Forecasters (lots 6 and 20, as shipped), and both cleared; the partners read
the postcards, threw the right letters on a Horn lead that was sure to hold,
and counted to the trick. Beside that, the numbers above say the bots still
lose about three hands in ten that have a line, mostly on the opening leads
of the later lots, where a table of people would lean on conventions the bots
do not have (what a held postcard means, what a first lead asks for).

### Which order sinks a hand

A table of Forecasters as shipped, 30 deals a lot (1,470 hands): of each kind
of order dealt, how many failed, and how often the Postmaster took it.

| Order | Dealt | Failed | Taken by the Postmaster |
| --- | --- | --- | --- |
| Letter | 3,870 | 9.6 % | 34 % |
| Stamped letter | 990 | 12.4 % | 36 % |
| Count | 180 | 14.4 % | 33 % |
| Quiet Horns | 60 | 16.7 % | the table's |
| Hand delivery | 240 | 21.7 % | the table's |
| Lie low | 330 | 22.4 % | 5 % |
| No two tricks running | 90 | 25.6 % | the table's |
| The tail | 30 | 26.7 % | 57 % |
| Small change | 90 | 27.8 % | the table's |
| The first trick | 30 | 3.3 % | 83 % |
| Horn I must win a trick | 60 | 3.3 % | the table's |

Two orders ask almost nothing. The first trick goes to the Postmaster, who
leads it and holds Horn IV. Horn I wins a trick whenever its holder is out of
the suit led and nobody else plays a Horn, which nobody has to. Both are
raised with the proposals; nothing in the lots was retuned in this pass.

## The daily dispatch's deals

The daily dispatch (`src/ui/data/hornDaily.ts`) deals one lot a date to
everyone, at four, with three Forecasters beside the player. Tables of four
Forecasters, eight plays a deal with different streams:

| Deals | Cleared | Dates with no clear in eight |
| --- | --- | --- |
| The first deal of each of the first 49 dates (Lot 49 twice, in Lost property's place) | 210 of 392, 54 % | 8 of 49 |
| The recorded pick of each of 736 dates (`bench/horn-daily.ts`) | 4,232 of 5,888, 72 % | 0 |

A pick is the first of a date's ten deals cleared at least 6, 5, 4, 4, 3, 3,
2 times in eight, Monday to Sunday; 515 dates kept their first deal and every
date met its ask. The picks select for deals these bots clear, so the 72 % is
not a clear rate for the lots; it says the day's deal is one a table can win.
Lost property's fifteen dates were picked after the review's fix and with
its stronger Forecasters (65 of 120 plays on the picks); the rest with the
Forecasters before it. `--verify` solves each pick with the hands open: 735
have a clearing line, one (2028-04-25, lot 8) was not settled in two million
nodes, and the bots cleared it. How often a person clears the day's deal
with three Forecasters is not measured.
