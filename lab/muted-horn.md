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

## The second layout: six new orders and a slope

Recorded 2026-12-15, after the review above. Jeff chose what to do with its
findings (first trick and tail never the Postmaster's; Horn I must carry a
letter; a blind lie low goes to a courier with no Horn; build the turned-up
letter, the whistle and the bundle), asked for more kinds of order besides
(the dead drop, the split shift and the roll call came of that), and set the
aim: with the search in every chair at a table of four, a smooth slope from
about nine in ten on lot 1 to about one in three in the finale, no cliffs.
All 49 lots were laid out again to that line; five left (The summons, The
smudge, Power of attorney, Stakeout, The last tail) and the names of the
rest moved to where their measured rate put them.

### What each order costs

One lot with nothing else on it, four players, 80 deals each (±10), the
Forecaster table of 4.4.1 plus the rules for the new orders. These were the
building blocks the layout was put together from.

| Lot of | Cleared |
| --- | --- |
| 2, 3, 4, 5 letters | 93, 81, 70, 69 % |
| 2 letters + whistle by trick 5; 3 letters + whistle 5 | 75, 59 % |
| 3 letters + roll call | 86 to 93 % |
| 3 letters + dead drop | 85 to 100 % |
| 3 letters + turned-up letter | 76 to 84 % |
| 3 letters + first trick; + the tail (not the Postmaster) | 63 to 71; 61 to 70 % |
| 3 letters + split shift | 58 to 70 % |
| 2 letters + bundle | 53 to 70 % |
| 4 letters + quiet horns; 3 + no two running | 64; 51 % |
| 4 letters blind + lie low (dealt to the courier with no Horn) | 49 to 53 % |
| 3 letters + Horn I carries a letter | 26 to 45 % |

The whistle is the strongest dial: it turns an easy lot into a race without
adding a card to remember. The dead drop and the roll call cost almost
nothing by themselves and are there for what they do to a hand's shape (a
high card that must be wasted; nobody may sit out), so they ride on lots
whose difficulty comes from elsewhere. Horn I carrying a letter is the
hardest single order in the game and sits in circuit 6 and the finale.

### The slope

A table of Forecasters, each lot under its own postcard rule: 100 deals a
lot at four players, 80 at five, 60 at three. The aim column is the line
92 − 1.19 × (lot − 1) at four.

| Circuit | 3 players | 4 players | 5 players | Aim at four |
| --- | --- | --- | --- | --- |
| 1 First round | 95 % [92, 96] | 88 % [85, 90] | 84 % [81, 87] | 88 % |
| 2 Postmarks | 86 % [82, 89] | 81 % [78, 84] | 82 % [78, 85] | 80 % |
| 3 Lying low | 72 % [68, 76] | 73 % [70, 76] | 69 % [65, 72] | 72 % |
| 4 Hand delivery | 75 % [70, 79] | 65 % [61, 68] | 61 % [57, 65] | 63 % |
| 5 Muted | 77 % [73, 81] | 59 % [55, 63] | 62 % [58, 66] | 55 % |
| 6 The tail | 70 % [66, 74] | 47 % [44, 51] | 50 % [46, 54] | 47 % |
| 7 Lot 49 | 60 % [56, 65] | 40 % [37, 44] | 47 % [43, 51] | 38 % |

Over all 49 lots: 76 % [75, 78] of 2,940 deals at three, 65 % [63, 66] of
4,900 at four, 65 % [63, 66] of 3,920 at five. The layout it replaced ran 51,
57, 49 and 32 % over circuits 4 to 7 at four (and 19 % on Lot 49), with
cliffs at the old lots 20, 21 and 28.

Per lot, percent cleared (a row is good to about ±10, so neighbours are not
ordered by it; the circuits are):

| Lot | Name | 3 players | 4 players | 5 players | Aim at four |
| --- | --- | --- | --- | --- | --- |
| 1 | The short walk | 97 | 98 | 94 | 92 |
| 2 | Two doors down | 95 | 97 | 84 | 91 |
| 3 | Small parcels | 95 | 92 | 82 | 90 |
| 4 | Registered mail | 97 | 85 | 91 | 88 |
| 5 | The lunch counter | 98 | 85 | 84 | 87 |
| 6 | The night shift | 92 | 80 | 72 | 86 |
| 7 | Inspection day | 88 | 79 | 80 | 85 |
| 8 | First class | 90 | 88 | 85 | 84 |
| 9 | The interoffice run | 92 | 81 | 84 | 82 |
| 10 | Last post (at five: 2 letters and a dead drop) | 80 | 85 | 69 | 81 |
| 11 | Carbon copies (at five: 2 letters and an exact count) | 92 | 82 | 65 | 80 |
| 12 | The audit | 87 | 82 | 85 | 79 |
| 13 | The chain letter | 83 | 80 | 84 | 78 |
| 14 | The chain letter (No. 1, 2, 3; at five: 2 letters and a turned-up one) | 82 | 70 | 57 | 77 |
| 15 | Followed | 78 | 79 | 76 | 75 |
| 16 | The quota | 80 | 77 | 74 | 74 |
| 17 | Sick leave | 72 | 76 | 81 | 73 |
| 18 | The quiet partner | 55 | 74 | 65 | 72 |
| 19 | Roll call | 72 | 63 | 52 | 71 |
| 20 | The lookout | 68 | 75 | 64 | 69 |
| 21 | Timesheets | 80 | 68 | 69 | 68 |
| 22 | Small change | 87 | 66 | 52 | 67 |
| 23 | By hand | 78 | 72 | 60 | 66 |
| 24 | The hollow tree | 70 | 63 | 88 | 65 |
| 25 | Witnesses | 78 | 68 | 62 | 63 |
| 26 | The notary | 80 | 68 | 61 | 62 |
| 27 | String and brown paper | 68 | 56 | 51 | 61 |
| 28 | The collection plate | 62 | 61 | 51 | 60 |
| 29 | Wrong pigeonholes | 78 | 72 | 81 | 59 |
| 30 | Poste restante | 82 | 65 | 49 | 57 |
| 31 | One call | 78 | 55 | 78 | 56 |
| 32 | Radio silence | 65 | 63 | 51 | 55 |
| 33 | The blackout | 78 | 54 | 60 | 54 |
| 34 | Short of stamps | 95 | 59 | 50 | 53 |
| 35 | The mislaid sack | 63 | 45 | 66 | 52 |
| 36 | Shaken off | 63 | 51 | 74 | 50 |
| 37 | Front door | 85 | 64 | 48 | 49 |
| 38 | Closing time | 45 | 38 | 48 | 48 |
| 39 | Quiet horns | 73 | 52 | 40 | 47 |
| 40 | Relay | 82 | 39 | 46 | 46 |
| 41 | The smallest horn | 67 | 46 | 59 | 44 |
| 42 | The procession | 77 | 41 | 34 | 43 |
| 43 | The long round | 87 | 44 | 48 | 42 |
| 44 | The night desk | 72 | 48 | 32 | 41 |
| 45 | Five addresses | 68 | 40 | 52 | 40 |
| 46 | Lost property | 50 | 47 | 52 | 38 |
| 47 | The ledger | 78 | 34 | 60 | 37 |
| 48 | The estate | 35 | 30 | 44 | 36 |
| 49 | Lot 49 | 33 | 38 | 40 | 35 |

- **Four** follows the line: no circuit is more than four points off its aim,
  and no lot falls more than twelve under it. Front door (64 against 49) is
  the one clear bump; it has measured 45, 51, 64 and 69 on different runs of
  100 and was left where it is.
- **Five** was brought to the same slope by size: lots with three letters or
  more carry one fewer at five (`lettersAt`), fifteen lots were eased further,
  and three lots drop or change an extra there (`extrasAt`). It is rougher
  than four (The hollow tree 88, The procession 34, The night desk 32).
- **Three** is still too easy, and letters alone do not fix it: 38 lots carry
  more letters at three (up to six) and circuits 4 to 6 still clear seven in
  ten. With thirteen cards a hand, three couriers have the length to run
  suits and the Horns to spare. What would bite at three is a tighter whistle
  or a second extra, lot by lot. ROADMAP, tuning.
- **The rules alone** (the Tactician in every chair, 100 deals a lot at four)
  clear 23 % [22, 24] of 4,900: by circuit 55, 36, 25, 11, 17, 8 and 3 %.
  The later circuits are the search's; a table of rules partners should not
  be sent there.

### No lot deals a hand that cannot be won, bar a handful

`bench/muted-horn-ceiling.ts --bot=none`, 30 deals a lot at each size (1,470
deals a size): at four 1 deal with no line (Witnesses) and 15 the solver could
not settle; at three 3 (two on Lost property, one on Wrong pigeonholes: a
blind deal can still hand a courier a letter they cannot win) and 16
unsettled; at five 4 and 54 before the fix below, none on the Horn I lots
after it.

The run found a fault in the new Horn I order as first written. Horn I must
win a trick that holds a letter and the letter must reach its courier, so
only the courier holding Horn I can do it, with a letter of their own; but
letters are claimed in turn from the Postmaster, and with three letters among
four couriers (two among five) the last chairs get none. A quarter of the
deals at four and three in five at five could not be won, and the solver
ran out of budget proving it (The smallest horn: ceiling 73 % at four, 50 %
at five, with 8 and 13 deals unsettled). Now the errand is dealt in the open
to Horn I's courier, at least one letter lies in another hand, and the last
letter unclaimed is kept for that courier. Ceiling on 40 deals a lot after
it: The smallest horn 100, 98 and 88 % at three, four and five, Lot 49 98, 98
and 85 %, the rest unsettled, none impossible. The two lots were retuned
after the fix (The smallest horn went from three letters to four; Lot 49 has
its lie low at every size) and the table above is measured with it.

### What was not measured

Everything here is still bots with bots. A row has 60 to 100 deals. The
lots were not played through by a person beyond a few hands of Poste
restante from the text seat; whether the dead drop, the bundle and the split
shift are as much fun as they read is for the table to say.

### Guest orders in circuits 1 and 2 (2026-12-16)

Lots 1 to 14 were letters and postmarks only (a whistle at lot 6), so the first
two circuits read as one kind of order. Five lots now carry an easy form of a
later kind: a card to throw away (lot 3), a roll call (5), a turned-up letter
(9), an exact count (12) and a courier who wins nothing (13). They replace
Small parcels, The lunch counter, The interoffice run, The audit and Bookends;
circuit 2 is ordered by its measured rate. A table of Forecasters, each
lot under its own postcard rule (100 deals at four, 60 at three, 80 at five;
lots 9, 12 and 13 at four are of 200 or 300):

| Lot | Name | 3 players | 4 players | 5 players | Aim at four |
| --- | --- | --- | --- | --- | --- |
| 1 | The short walk | 97 | 98 | 94 | 92 |
| 2 | Two doors down | 95 | 97 | 84 | 91 |
| 3 | Return to sender (2 low letters, a dead drop) | 92 | 88 | 79 | 90 |
| 4 | Registered mail | 97 | 85 | 91 | 88 |
| 5 | Payday (2 letters, roll call; 1 letter at five) | 95 | 87 | 73 | 87 |
| 6 | The night shift | 92 | 80 | 73 | 86 |
| 7 | Inspection day | 88 | 79 | 80 | 85 |
| 8 | First class | 90 | 88 | 85 | 84 |
| 9 | General delivery (3 letters, one turned up; postcards say the count) | 95 | 83 | 78 | 82 |
| 10 | Last post (at five: 2 letters and a dead drop) | 80 | 85 | 69 | 81 |
| 11 | Carbon copies (at five: 2 letters and an exact count) | 92 | 82 | 65 | 80 |
| 12 | Piecework (2 letters, an exact count) | 78 | 74 | 79 | 79 |
| 13 | The decoy (1 letter, one courier lies low) | 73 | 74 | 68 | 78 |
| 14 | The chain letter (No. 1, 2, 3; at five: 2 letters and a turned-up one) | 82 | 70 | 57 | 77 |

Tried and moved: the lie low at lot 3 cleared 78 % at three and at five (a
courier who must win nothing all night is not a third-night order), so it went
to lot 13 and the dead drop came forward; Payday with low letters cleared 77 %
at four and 59 % at five, so the low letters went to lot 3 and five couriers
carry one letter; the lie low under count postcards cleared 66 % of 100 at
four and has the usual postcards. Piecework at five cleared 59 % of 80 with two
letters and carries one there (79 %). Rows are good to about ±10 (±6 for the rows of
200 or more). The daily dispatch's picks for the dates of lots 3, 5 and 9 to 13
and 14 from 2026-12-17 on were played again (`bench/horn-daily.ts --lots=`).

**Marks that come to the same thing.** Marks that leave the letters one order
are one order however written: with three letters a First and a Last force
the middle one, as do No. 1, No. 2 and a Last, so The audit, The chain letter
and Bookends were one lot at four players; with two letters a First, a Last
and No. 1, No. 2 are all "one before the other", so at five (two letters each)
five of the old circuit's seven lots were one. `plainMarks` now deals such a
set in its plain form (numbered through from three letters, one First with
two), circuit 2 keeps one lot of each real kind (a First, a Last, two numbered
beside a free one, the chain), and tests/mutedHorn.test.ts holds every circuit
to seven different sets of orders at three, four and five. At five three
marked letters are too much for eight tricks (Last post 56 %, Carbon copies
61 %, the chain 46 % of 80), so there those lots carry two letters and a
second order of another kind; a first-trick order beside two letters cleared
44 % and was not kept. Circuit 2 at five is steeper than it was (72 % over the
seven rows against 82 %): its last lot at 57 % is the row to ease next.

## More postcards after three failed deals (2026-12-16)

A lot that has failed three deals running is dealt with more postcards until it
clears (`RELIEF_AFTER`): one more each, two more in a shared pool, one for the
table on a silent lot. Forecaster in every chair, four players, 100 deals a
lot, the same deals both ways (`bench/muted-horn.ts --attempts=3`). A lot of
100 deals swings about ±10, so read the groups, not a row.

| Lot | Postcards | As usual | Eased |
| --- | --- | ---: | ---: |
| 28 The collection plate | one each | 61 | 65 |
| 29 Wrong pigeonholes | one each | 72 | 79 |
| 30 Poste restante | 2 shared | 65 | 71 |
| 31 One call | 1 shared | 55 | 65 |
| 32 Radio silence | none | 63 | 65 |
| 33 The blackout | none | 54 | 60 |
| 34 Short of stamps | 2 shared | 59 | 73 |
| 35 The mislaid sack | 2 shared | 45 | 46 |
| 43 The long round | 2 shared | 44 | 48 |
| 44 The night desk | none | 48 | 52 |
| 45 Five addresses | one each | 40 | 40* |
| 46 Lost property | 2 shared | 47 | 44 |
| 47 The ledger | one each, count | 34 | 53 |
| 48 The estate | one each | 30 | 36 |
| 49 Lot 49 | one each | 36 | 42 |

The one-each lots 28, 29, 47, 48, 49: 233 of 500 as usual, 275 eased (+8.4
points, ± about 6). Those rows are with the bots sending a second postcard on
their turn in the first trick; before that change the bots sent one, and the
same five lots read 61, 72, 34, 30, 36 eased, to the deal: the extra postcard
did nothing at a table of bots. (*Lot 45 was measured before that change only.)
The shared and silent lots 30 to 35 and 43, 44, 46 go from 480 to 524 of 900
(+4.9 points). Not measured: three and five players, the Beginner level
(two each already, so its bots now send two as well), and how much a
person's own second postcard is worth, which is the point of it.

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

**Recorded again on 2026-12-15 for the second layout.** The lots a date
draws from changed (and with them every deal's orders), so the whole record
was played again from 2026-12-14 with the same ask a weekday and the bots as
they are now: the picked deals of 736 dates were cleared 4,434 times of 5,888
(75 %), and 600 dates kept their first deal. `--verify`: 733 have a clearing
line, none is without one, three were not settled in two million nodes
(2027-05-30, 2027-11-11, 2028-01-03). The dates already played before this
shipped keep their stored results, which carry the lot's name as it was; a
table part-way through its tries on the day of the release meets a new deal.

### Circuit 2 at five players (2026-12-16, the play-test review)

The guest-orders table above took circuit 2 at five on 80 deals a lot. On 200
deals a lot (Forecasters in every chair, each lot under its own postcard
rule):

| Lot | Name | At five, as it was | 95 % interval | Now |
| --- | --- | --- | --- | --- |
| 8 | First class | 82 | 76 to 86 | |
| 9 | General delivery | 70 | 63 to 75 | |
| 10 | Last post (2 letters, a dead drop) | 69 | 62 to 75 | |
| 11 | Carbon copies (2 letters, an exact count) | 62 | 55 to 68 | 78 (71 to 83): 2 letters, one First, card-alone postcards |
| 12 | Piecework | 80 | 74 to 85 | |
| 13 | The decoy | 72 | 65 to 78 | |
| 14 | The chain letter (2 letters, one turned up) | 56 | 49 to 63 | 75 (69 to 80): 2 letters, one First, two postcards for the table |

The circuit at five averages 75 % (it was 70 %); four players average 79 %.
Tried for lot 14 at five and dropped, 160 deals each: its two letters under a
whistle at trick 5 (56 %) and at trick 6 (64 %). Most of that lot's weight at
five is its postcard rule: two postcards among five couriers.

The chain letter at five also set a First beside a turned-up letter. Postmarks
are judged among the letters dealt face up (`judgeOrders`, second pass), so a
turned-up letter delivered ahead of the First did not break it, though the
words said "before any other letter". No lot sets a postmark beside a
turned-up letter or a bundle now (`tests/mutedHorn.test.ts`).

The daily dispatch deals four players, whose lots did not change:
`bench/horn-daily.ts --verify` on the record as it stands (the picks for lots
3, 5 and 9 to 14 re-recorded on 2026-12-16 had not been verified) finds a
clearing line for 733 of 736 picks, none without one, and three not settled in
two million nodes (2027-05-30, 2027-11-11, 2028-01-03).
