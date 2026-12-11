# Beyond four fixed seats — plan (W6)

*2026-12-04, against the W5 branch. A plan, not a record: when it ships it
moves to `docs/history/`.*

> **Status 2026-12-04: Phase 1 shipped** (Knockout Whist, wire v5). Two
> departures from the sketch below: the seam is `GameDef.dealSizes` (cards
> per seat) rather than a `seatsInPlay` def hook, because the dog's life needs
> a one-card deal, not just in/out; and turn order and trick completion key
> off "still holds cards" rather than a separate in-play mask, so a dog that
> has played its card drops out of later tricks for free. `HandState` still
> carries `seatsInPlay` for the views. Phase 2 below is unchanged. A further
> four-seat anchor found on the way: `tricksWon` in `modules/scoring.ts`
> counts won cards / 4.

> **Status 2026-12-05: three seats shipped without Phase 2** (Ninety-Nine,
> wire v6). A three-player game sets `GameDef.seatCount: 3` and plays at the
> four-seat table with seat 3 as a permanently empty chair: it is dealt
> nothing, so the Phase 1 rules (a seat with no cards is passed, tricks
> complete without it) already give three-card tricks. `playingSeats(def)`
> lists the chairs in play; the server seats and readies only those, the Lab
> and Arena count fair share, seat positions and opponents over them, and the
> UI lays out south / west / east with north hidden. Every `SeatTuple` stays
> four long and every other game is byte-identical. Phase 2 is still the
> route for 5+ seats and for player-count options on Oh Hell and Wizard; a
> second three-player game (e.g. three-handed Hearts, Oh Hell at three) can
> reuse the empty chair.

> **Status 2026-12-11: five and six seats shipped for three games** (4.0,
> wire v14). Oh Hell, Wizard and Hearts play at three to six through
> `GameDef.seatOptions` and `forSeats(n)`, read with `atSeats(def, n)`: a
> def of the same id at another `seatCount`. Three reuses the empty chair;
> five and six carry per-seat arrays of that length, and the engine reads
> the table's size from the state (`state.hands.length`) or `chairCount(def)`.
> One departure from Phase 2 below: `SeatIndex` and `SeatTuple` keep their
> four-seat declarations (widening them broke about a thousand sites, tried
> two ways), so the longer arrays sit behind the old types. What is left is
> in ROADMAP.md: the honest types, and more games at other sizes.

## Why

Every game on the platform is four players, all of whom play every hand. Two
kinds of game are out of reach because of that, and they need different
amounts of work:

1. **Seats that drop out.** Knockout Whist: a player who takes no tricks is
   out; the last one standing wins. Four seats at the start, fewer later.
2. **A different number of seats.** Oh Hell is classically 3–7 players and
   Wizard 3–6; Hearts has 3-, 5- and 6-player variants; Ninety-Nine is a
   three-player game; Knockout Whist itself is 2–7. Those need a table that
   is not four.

Both feed the 100-game catalogue. The first is small and self-contained. The
second touches every layer and is the expensive one.

## How four is baked in (measured)

| Layer | `SeatTuple` | `% 4` | `[0,1,2,3]` | `SeatIndex` |
|---|---:|---:|---:|---:|
| core | 26 | 12 | 1 | 68 |
| modules | 13 | 5 | 2 | 56 |
| games | 1 | 4 | 0 | 12 |
| bots | 0 | 2 | 1 | 39 |
| sim | 5 | 9 | 3 | 30 |
| wire | 22 | 0 | 0 | 39 |
| server | 2 | 0 | 2 | 20 |
| ui | 14 | 13 | 21 | 118 |

`SeatIndex = 0 | 1 | 2 | 3` and `SeatTuple<T> = readonly [T, T, T, T]` are
the type-level anchor. The behavioural anchors are fewer than the counts
suggest. Turn order is `(seat + 1) % 4` in six places in `engine.ts` and four
`firstBidder`s. A trick ends at `plays.length === 4`. `dealHand` deals
`handSize * 4`. Seat-binding readiness is `=== 4` in `InProcessServer`. The
compass layout is in the UI. Partnerships are pinned to the cross-table
pairing (`CROSS_TABLE`, `partnerOf`).

## Phase 1: seats in play (Knockout Whist at four)

A seat can sit a hand out. Nothing changes for a game that does not use it,
and existing `HandState`s stay byte-identical (the golden trajectories prove
it).

- `HandState.seatsInPlay?: SeatTuple<boolean>`, absent meaning all four. One
  helper, `nextInPlay(state, seat)`, replaces `(seat + 1) % 4` in the engine's
  turn order (play, bidding, auction, trump selection). A trick completes
  when every seat in play has played. `dealHand` deals only to seats in play,
  and the dealer passes to the next seat in play.
- A def says who is in play for the next hand with
  `seatsInPlay?(match: MatchState)`, reading its own `MatchState.aux`.
  `finalizeMatch` already carries a cross-hand accumulator (Spades bags), so
  Knockout keeps "who is still in" and "who chooses trump" there.
- Match end: `FinalizeMatchResult` gains an optional `winners`, so a game
  that ends by elimination rather than a score target can say so. When it is
  absent, the target-score rule applies as now.
- Trump chosen by a player: the trump-selection phase gains a
  "must name, from any suit" form for the seat that won the most tricks last
  hand. Today that is only Euchre's stick-the-dealer branch, which is
  generalised rather than duplicated.
- Wire: `seatsInPlay` is public and projected field by field. Wire version
  5, with a migration note.
- UI: a seat that is out is drawn dimmed, labelled "out", and skipped by the
  trick layout.
- Bots: determinization already deals by hand size, so a seat with no cards
  is a no-op. The Tactician needs a trump-naming choice (longest suit,
  breaking ties by high cards). The Lab and the arena work unchanged because
  they go through the runner.

**Knockout Whist** (`src/games/knockoutWhist.ts`): 7 cards, then 6, down to 1.
Hand 1's trump is turned from the stock. After that, whoever took the most
tricks names trump (ties go to the earliest of them from the dealer's left)
and leads. A seat with no tricks is out. A seat that takes every trick wins
outright, otherwise the last seat standing wins; after the one-card hand, the
winner of that trick wins.

As a designer: elimination is harsh in a bot game, because a knocked-out
human just watches. So the classic **dog's life** is on by default: your
first zero-trick hand leaves you in with a single card next hand, and only a
second blank knocks you out. (Simplified from the table rule: the dog
plays its card like anyone else, rather than choosing when to play it.) The Lab will say whether it earns its place
(match length, comebacks, how often the dog survives). The text seat lets us
feel whether naming trump is a real decision. The rule text says all of this.

Tests: a golden trajectory for every existing game is unchanged; engine
turn order with a seat out (play, trick completion, dealer rotation); dog's
life; elimination to a single winner; wire projection and reconstruction of
`seatsInPlay`; Knockout Whist plays to a winner through the runner, the Lab
and the text seat.

## Phase 2: N seats (3–7), when a game asks for it

`SeatIndex` becomes a number checked against `def.seats`, and `SeatTuple<T>`
becomes `readonly T[]` of that length. Done layer by layer, each step its own
PR with green CI:

1. Types and helpers: `seats(def)`, `nextSeat(def, s)`, `mapSeats` by length.
   Core and modules switch over. Every game keeps `seats: 4`.
2. Wire and server: length-checked arrays, readiness at `def.seats`, wire
   version bump.
3. Bots: the partnership heuristics stay four-seat (they are only used by
   partnership games). The search bots are already seat-count agnostic once
   the helpers are in.
4. UI: table layouts for 3, 5 and 6 (the compass becomes a ring).
5. Proving changes: Oh Hell at 3–7 and Wizard at 3–6 as player-count options
   on the existing defs. That is cheaper and more useful than a new game, and
   the Lab compares the counts directly.

Phase 1 is first because it is small, ships a new game, and its turn-order
helper is the same seam Phase 2 needs. Phase 2 is roughly the size of the
Stage 3 wire work. It starts when a 3- or 5+-player game is the next thing
wanted, not before.

## Open questions for Jeff

- Dog's life on by default? (The recommendation is yes.)
- After Knockout Whist, should Phase 2 be next, or a four-seat game from the
  teaser list (500, Pinochle)?
