# Game-mode review & improvements

> **Historical (1.0), status notes current to 3.0.0.** The "implemented"
> table below shipped in 1.0; the costed roadmap moved to
> [`ROADMAP.md`](../../ROADMAP.md) (items 5 and 6 and the sandbag counter shipped
> in 3.0.0; the rest of 7 and 8 remain). Kept as design rationale.

> A review of every existing game + the engine for high-value / low-effort
> improvements, plus a survey of new games the engine could absorb. This PR
> implements the cheap, high-ROI wins; the rest is a costed roadmap.

## Engine capability map (what gates what)

Four structural facts decide whether a feature is cheap or a rewrite:

- **Decks are fully declarative** (`src/modules/deck.ts` — suits / rankRange /
  specials / copies). Non-52 decks (Euchre's 24, Pinochle's double deck) are free.
- **Trick ranking has a seam** since 2026-09-30: `GameDef.ranking`
  (`CardRanking`, `src/core/types.ts`) decides a card's effective suit and its
  rank inside a suit; `trickWinner.ts` and `mustFollowLeadWith` read it. Euchre's
  **bowers** are a ranking; joker-as-trump (500) would be one too.
- **Seats are hardwired to 4** (`SeatIndex = 0|1|2|3`, `SeatTuple`). Any 2/3/5/6-
  player game is a kernel+wire+UI rewrite.
- **Match aggregation was a plain sum** with no cross-hand state — this PR adds an
  accumulator seam (below), which unblocks a class of "running counter" rules.

## Implemented in this PR

| Change | Kind | Notes |
| --- | --- | --- |
| **Hearts: no points on the first trick** | rule (legalMoves) | Near-universal Hearts rule; can't empty the legal set. |
| **Bridge (IMPs)** | new variant game | Swing-IMPs: each board's raw swing → IMPs via a continuous scale interpolated from the standard table (scored in tenths), raced to an IMP target. Tames raw-point variance. Rides the existing sum-to-target aggregation; bots keep their raw-swing reward so play is just as strong. |
| **Spades: nil bonus** | scoring | Bid 0 = nil: ±100 to the team. Failed-nil tricks count as team bags. |
| **Engine: `finalizeMatch` accumulator seam** | engine | `MatchState.aux` + optional `GameDef.finalizeMatch` hook in `finalizeHand`. Default = plain sum, so the other games stay byte-identical. |
| **Spades: sandbags** | scoring (on the seam) | 10 accumulated overtricks dock the team 100. Scored authoritatively in `finalizeHand`, so it works local + online with no wire change; round-trips persistence. |

## Roadmap (costed, not done here)

**Improvements**
- **Spades blind nil** (±200, declared sight-unseen) — needs a bid-representation
  extension (a bid isn't just a number) + a UI affordance. *Small–Medium.*
- **Live sandbag counter UI** — *shipped 2026-09-30* (`BagsBadge` in the Spades
  score column, from `MatchState.aux.bags`).
- **Hearts variants** — Omnibus (J♦ = −10), "shoot the sun" — each a scoring-stage
  tweak; J♦ interacts with the `=== 26` shoot-the-moon check. *Small.*
- **Partner-aware bots** for Spades/Bridge (a `partnerAware` Tactician style + a
  team-aware bid payoff) — *shipped 2026-09-30 for Spades* (ROADMAP 5: team-aware
  bids and nil, covering partner's nil, ducking bags once the contract is made;
  Bridge measured neutral and was left as is), with the search bots' reward
  charging each bag its expected sandbag cost (`spadesSeatReward`).
- **Bridge par-IMPs / matchpoints** — needs a double-dummy/par solver (par-IMPs)
  or a simulated field (matchpoints); the swing-IMP model here is the single-table
  substitute. *Large.*

**New games**
- **Euchre (partnership, 24-card)** — *shipped 2026-09-30* (ROADMAP 6): the
  card-ranking seam (`GameDef.ranking`, `modules/bowers.ts`) and the engine's
  `trumpSelection` phase (order up, the dealer's discard, turn-down, name,
  stick the dealer). Going alone is not in v1. The seam also unlocks Bid
  Whist, Pitch, and partial 500/Solo.
- **Pitch / Setback (4-player)** — standard deck, standard ranking, no seat-count
  blocker. New bits: a "trump named by the winning bidder" step + High/Low/Jack/Game
  point-card scoring. *Medium.*
- **Blocked / not cheap:** Pinochle (meld phase + cross-hand state; its
  ranking now fits the seam), 500 / Rook (bid-naming + widow; the joker fits
  the ranking seam), full Knockout Whist (seat elimination), and every
  2/3/5/6-player game (the 4-seat ceiling).
