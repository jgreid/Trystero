# Bridge Implementation Plan

> **Status: SHIPPED (1.0).** Contract Bridge — including the 16-board vulnerability cycle and a
> Bridge (IMPs) variant — is a first-class game, end-to-end (engine → bots → wire/remote → UI),
> with the other games unchanged. **This document is the original implementation plan, kept as
> design rationale.** The "Implementation status" section below records what landed; the prose
> further down is the as-planned design and still says things like "v1 = constant None" or
> "Stage 7 deferred" — those were planned phases that have since shipped. For the current,
> authoritative state see [`CHANGELOG.md`](../../CHANGELOG.md); for the deferred roadmap (par-IMPs,
> matchpoints) see [`ROADMAP.md`](../../ROADMAP.md) item 8. **Historical (1.0).**
>
> **As-shipped correction:** the Bridge wire changes (the `call` move; the
> `contract`/`dummy`/`vulnerability`/`auctionRecord` projection fields) landed
> *additively within `WIRE_VERSION` 2* — Bridge itself caused no bump and no
> `migrations/v2-to-v3.ts` (the later v3 bump, 3.0.0's leave / abandon, and v4, Euchre, are unrelated). The "2 → 3" / "v2→v3" references in §10, §13/§14 and
> the scope list describe the as-planned approach, not what shipped.

## Implementation status

The plan below is the full design; **all of it shipped** — the engine, online infrastructure,
the React UI, stronger bots, authentic duplicate vulnerability, and the Bridge (IMPs) variant.
Landed and green (typecheck, lint, full suite, UI build, bundle, worker typecheck all passing):

- **Stage 0 — types + engine kernel.** `Call`/`Contract`/`Strain`/`Partnerships`; the `auction`
  `HandPhase` + `call` `Move`; `applyCall`/`advanceFromAuction`; opening-lead `exposedSeat` stamp;
  `controllerForSeat`/`partnerships`/`auction` GameDef seams. The engine turn-check is unchanged —
  declarer-plays-dummy is a server/client authorization concern (the corrected design, §3 D3).
- **Stage 1 — scoring.** Pure `bridgeContractScore` + `bridgeScoring`, locked by the §7 KAV table.
- **Stage 2 — auction state machine.** `src/modules/auction.ts` (legality, termination, declarer
  derivation), incl. the West-bid-1S/East-bid-4S declarer vector.
- **Stage 3 — the Bridge game.** `src/games/bridge.ts` registered in `ALL_GAMES`; a simple sane
  `bridgeBidder`; the replay-`snapshotKey` and partnership win-share fixes. Smoke runs
  `bridge × every bot`.
- **Stage 5 — online wire + server.** `call` schema; dummy-exposure projection (`view`/`reconstruct`);
  contract/vulnerability on views; controller-aware server authorization; `LocalClient`
  declarer-plays-dummy. A full Bridge match plays through `InProcessServer` with bot clients.
- **Stage 4 — the React UI (local + remote).** `AuctionBox` (level×strain grid + pass/double/redouble,
  legal-call gated), the exposed `DummyHand`, the `bridge` catalog entry, a `BridgeBreakdown` summary,
  and controller-aware hooks (`useMatch`, `remoteActionState`, the handoff) so a human declarer plays
  the dummy by clicking and a bot declarer plays it automatically. **Verified in a real browser**:
  a full local hand plays end to end (auction → contract → dummy exposed → declarer plays both hands →
  13 tricks → summary), and an **online** hand plays over a live WebSocket server (browser as the 4th
  player, calls + declarer-plays-dummy across the wire) — both with zero page errors, and all games
  still reach a playable table.
- **Stage 6 — stronger bots.** Once the dummy is exposed (the generic `exposedSeat` signal),
  `determinize.ts` treats as *known* every hand the perspective's controller can see — the public
  dummy plus both declaring hands — instead of redistributing the dummy's 13 known cards at random.
  A per-**side** reward (`bridgeSeatReward` via a new `botHints.seatReward` hook) gives the search bots
  the signed board swing for their side, so a beaten declarer minimises undertricks and the defenders
  hold declarer to the fewest overtricks. Shared `terminalReward` (`bots/reward.ts`) replaces the
  duplicated `rewardFor`. All game-agnostic — gated on `exposedSeat`, so the seven games are
  byte-identical. The Forecaster partnership now outscores Random head-to-head over many boards.
- **Stage 7 — authentic duplicate vulnerability.** `vulnerabilityForBoard(boardNumber)` implements the
  canonical 16-board cycle (None / N-S / E-W / Both, repeating every 16). `dealHand` stamps
  `HandState.vulnerability` per board (via the optional `vulnerabilityForBoard` GameDef seam) and
  `advanceFromAuction` resolves `declarerVulnerable` from the board vulnerability + the declaring side,
  so the scorer's doubled/undertrick/bonus ladders now key on real per-board vulnerability instead of
  constant *None*. Surfaced end-to-end: wire views carry `vulnerability`, and a `VulnerabilityBadge`
  shows it in both the local and online UIs. Additive — only the vulnerability *source* changed; the
  pure scorer was already parameterized on it.

- **Bridge (IMPs)** (1.0). A sibling `bridgeImps` GameDef scores each board at swing-IMPs (the raw
  partnership swing → IMPs via the standard table, raced to an IMP target) on the existing
  sum-to-target aggregation; the search bots keep their raw-swing reward. See `GAME_IMPROVEMENTS.md`.

**Remaining (roadmap, see `ROADMAP.md` item 8):** par-IMPs (needs par computation on top of the double-dummy solver, which shipped in 2.0) and
true cross-table matchpoints (need a simulated field). The base game still also offers raw-point
accumulation to a target. The per-board `bridgeContractScore` + the vulnerability cycle are the stable
foundation any of these would sit on.

---

Bridge is the hardest game in the canon. `PROJECT.md` §10.2 classes it as an *expert add*
("essentially a new engine") and §11 puts it at *Stage 6+*. The design document calls out
multi-contract games as needing "a contract-typing system with polymorphic contract objects."
The platform was deliberately stopped short of it. This plan adds the missing infrastructure
**as game-agnostic, additive, optional declarative seams** so the load-bearing invariant —
*the engine never branches on game identity* — survives intact, and any future declarer/dummy
game (Skat, 500, Tarock) can reuse the same seams.

---

## 1. Why Bridge is hard: five assumptions it breaks

| Today's assumption | Where it lives | What Bridge needs |
|---|---|---|
| Bidding = one integer per seat, each seat bids exactly once, ends when all four have bid | `HandPhase.bidding` + `BidsState = SeatTuple<Bid\|null>`; `applyBid` terminates on `bids.every(b=>b!==null)` (`engine.ts:126`) | A **multi-round auction** of *calls* (level 1–7 × strain C/D/H/S/NT, plus Pass/Double/Redouble) that ends after **3 consecutive passes** (or 4 opening passes = passed-out) |
| Trump is fixed (Spades), flipped at deal (Whist/OhHell/Wizard), or absent (Hearts) | `Trump.suit` set in `initialHandState` | Trump (or No-Trump) derived from the **contract** at auction-end |
| `currentPlayer` plays cards from **their own** hand; one seat = one actor | `applyPlay` (`engine.ts:242`), `LocalClient.isMyTurn` (`:138`), `InProcessServer.handleMove` (`:392`) | **Declarer plays the dummy's cards** — one controller, two seats |
| `projectHandFor` reveals **only the viewer's own** hand; spectators see no hand contents | `wire/view.ts:32` | After the opening lead, **the dummy's hand becomes public** to everyone (incl. spectators) |
| Per-seat scoring; partnerships are emergent only (Spades writes the same value to both partner seats) | `scoring.ts` + `matchWinners` (`engine.ts:403`) | The most complex scoring in the canon: contract trick points, part-score/game/slam bonuses, doubled/redoubled overtricks, the undertrick penalty **ladder**, the insult bonus — all keyed on **vulnerability** |

The good news, established by reading the kernel: **`determineWinner` already handles `trumpSuit: null`**
(`trickWinner.ts`), so No-Trump trick resolution is free; and the **partnership dual-write pattern**
Spades validated (`scoring.ts:166`) carries Bridge's asymmetric scoring without changing the
`SeatTuple<number>` contract or `matchWinners`.

---

## 2. Scope

### v1 (this plan, shipped behind the seams)
- Full **auction** (level/strain/pass/double/redouble, 3-pass termination, passed-out).
- **Contract** derivation incl. the subtle *declarer = first of the contract side to name the
  final strain* rule; dummy = declarer's partner; opening lead = left of declarer.
- **Play**: 13 tricks, follow-suit, trump-from-contract / NT, **declarer controls dummy**, dummy
  exposed after the opening lead.
- **Per-board contract scoring** via a single pure, exhaustively-tested `bridgeContractScore`.
  The scorer takes vulnerability as an explicit input; **v1 holds it constant at *None*** (decision
  below) so the MVP is the simplest correct thing. The match accumulates raw partnership points to a
  target (like every other game), with the board-number vulnerability cycle and authentic duplicate
  (IMPs/matchpoint) aggregation as a **planned later stage** (§14 Stage 7), not a "won't do".
- **Bots**: deliberately **basic** for v1 — the primary use case is *four humans playing online*,
  not beating expert AI. A compact rule-based `chooseCall` bidder gives legal, non-insane contracts,
  with a legal-random fallback so every bot survives the auction; trick play reuses the existing
  search with the dummy seated as *known*. (Stronger IS-MCTS declarer/defender search is Stage 6.)
- Local **UI** (auction box, exposed dummy, contract/vulnerability badges, bridge summary) and
  **remote/wire** parity (`WIRE_VERSION 2→3`, dummy-exposure projection, migration).

### Deferred to a later stage (planned, on the roadmap)
- **Duplicate scoring proper**: the board-number vulnerability cycle (§7) and IMPs/matchpoint
  cross-table aggregation. v1 ships constant-*None* vulnerability + raw point accumulation; the pure
  scorer is already parameterized on vulnerability so this is an additive layer (§14 Stage 7).

### Deferred (documented "deliberate scope cut", à la Spades sandbags/nil; no committed timeline)
Rubber bridge (below/above the line, rubber bonuses, honors); Chicago/4-deal carried part-scores;
claims/concessions; bidding conventions and alerts; the insufficient-bid / lead-out-of-turn law
adjustments; strong declarer/defender search.

---

## 3. Architectural decisions

These are the cross-cutting decisions the rest of the plan depends on. Each one keeps Bridge
behind additive, optional seams. The defaults (identity / null / absent) leave all seven existing
games **byte-identical**.

### D1 — The auction is a NEW `HandPhase` kind + NEW `Move` kind, not an overload of `bidding`/`Bid`
`Bid = number` is consumed as a scalar trick-count by `readBids`, `bidPayoffStage`,
`spadesPartnershipPayoff`, and `BiddingProtocol.payoff(tricks,bid)` (the Forecaster MC optimizer).
The `bidding` phase shape `{bidder, bids: SeatTuple<Bid|null>, hookForbidden}` plus
`applyBid`'s `bids.every(b!==null)` termination structurally encode *one bid per seat*. Overloading
them would either break five games or force `applyBid` to branch on Bridge-ness — the exact
invariant the kernel forbids. We add a distinct `auction` phase, a distinct `call` Move, and an
optional `auction?: AuctionProtocol` GameDef seam (mirroring `bidding?`/`passing?`). Transition
routing is already `phaseSequence`-driven (`advanceFromBidding` uses `phaseSequence.indexOf`), so a
parallel `advanceFromAuction` is purely additive and the legacy path can never fire for Bridge.

### D2 — Partnerships on GameDef; Contract on HandState
- `partnerships?: Partnerships` (`[[0,2],[1,3]]`) is **static rules data** → lives on `GameDef`.
  This also lets us retire the private `SPADES_PARTNERS` constant (`scoring.ts:150`) so there is
  **one** partnership source of truth (needed by the win-share fix, §9.2).
- `Contract { level, strain, doubling, declarer, dummy }` is written **once** at auction-end onto
  `HandState`. It must live on HandState because the scoring pipeline signature is
  `(HandState) => HandScoreResult` and **never receives MatchState** (`def.scoring(state)` at
  `engine.ts:309`). Storing the resolved Contract (vs lazily re-deriving from call history in five
  consumers) is justified because trump must be materialized for `determineWinner` regardless, and
  the *first-to-name-the-strain* declarer rule is subtle enough to run exactly once.

### D3 — Declarer-plays-dummy is a SERVER + CLIENT authorization concern. **The engine kernel does not change its turn check.**
This is the most important correction to the naive design. When it is dummy's turn,
`phase.currentPlayer === dummySeat`. The declarer's client/bot submits
`{ kind: 'play', seat: dummySeat, card: <a card from dummy's hand> }`. The engine's existing guard
`phase.currentPlayer !== move.seat` (`engine.ts:246`) **already accepts this** (`dummy === dummy`),
`legalMoves(state, dummy)` already computes dummy's legal cards, and the card is removed from
`hands[dummy]`. **No `applyPlay` change is required**, and `currentPlayer` keeps rotating normally
so MCTS rollouts and void inference stay correct.

`applyMove(def, state, move)` has **no submitter identity** — only the server knows which `playerId`
sent the move. So "who is *allowed* to submit for seat S" cannot live in the engine. It lives in:
- **`InProcessServer.handleMove`** (`:392`): replace `seatFor(playerId) !== move.seat` with
  `seatFor(playerId) !== controllerForSeat(def, hand, move.seat)`.
- **`LocalClient.isMyTurn`/`decide`** and **`useMatch`** bot/turn driver: a seat is "mine" when
  `controllerForSeat(def, state, currentPlayer) === mySeat`, and `decide` emits
  `{ kind:'play', seat: currentPlayer, card }` choosing from `state.hands[currentPlayer]` — **not**
  hardcoding `this.seat`.

`controllerForSeat?: (state, seat) => SeatIndex` is the single GameDef seam (default identity)
consumed by those two layers. Bridge:
`state.contract && seat === state.contract.dummy ? state.contract.declarer : seat`.

### D4 — Dummy exposure is a projection-only relaxation, gated on an engine-owned `exposedSeat`
To avoid three consumers (server projection, bots' determinize, UI) each re-deriving "is the dummy
exposed yet" and **desyncing**, the engine stamps a single concrete field at the moment the opening
lead lands:
```
HandState.exposedSeat?: SeatIndex | null   // = contract.dummy once ≥1 card of the play phase is down; else null
```
`applyPlay` sets it when the first card of the playing phase is played and `state.contract != null`.
This is a generic field (no game-id branch — the engine reads `state.contract?.dummy`, the same way
it reads `state.trump`). Then:
- **`view.ts`** reveals `state.hands[exposedSeat]` in **both** `PlayerView` and `SpectatorView`
  when `exposedSeat != null`. This is the **one** sanctioned relaxation of "never leak hidden hands"
  — scoped to the dummy seat, after the opening lead, in projection only. The other two concealed
  hands stay masked.
- **`reconstruct.ts`** fills the dummy seat with the **real** exposed cards (skipping the
  placeholder-id fill) so bots/UI see concrete cards.
- **`determinize.ts`** reads `state.exposedSeat`: adds those 13 card ids to the `known` set **and**
  excludes that seat from the `opponents` re-deal pool — generalizing the existing Whist
  flipped-card precedent. (See §8.2 for the short-pool hazard this must avoid.)

### D5 — Per-board contract scoring; **v1 vulnerability is constant *None***
Each board is scored **independently** by a pure function — the cleanest, most testable starting
point and no cross-hand state. The pure `bridgeContractScore` takes a `vulnerable: boolean` input, so
the vulnerability *source* is decoupled from the scorer. For the **MVP, vulnerability is constant
*None*** (`declarerVulnerable = false`) — the simplest correct thing, and it keeps `MatchState`
unchanged. Representations, wired now so the later cycle is a drop-in:
- `HandState.declarerVulnerable: boolean` (resolved at auction-end; the **only** thing the pure
  scoring stage reads, since it sees only HandState). v1 always resolves it to `false`.
- `MatchState.vulnerability?: { ns: boolean; ew: boolean }` and `MatchView` — surfaced for the UI
  badge; v1 reports `{ ns:false, ew:false }`.

**Stage 7 (planned):** replace the constant with `vulnerabilityForBoard(handNumber)` (canonical
16-board cycle, §7) and add IMPs/matchpoint aggregation. Only the resolution site and the match
aggregation change; the scorer and its tests do not.

### D6 — Bots: deliberately basic for v1 (the use case is humans, not AI-vs-AI)
The primary v1 use case is **four humans playing online**, so the bots only need to be *competent
seat-fillers*, not strong opponents. Add optional `chooseCall?(ctx) => Call` to `BotStrategy`.
Implement a compact `bridgeBidder` (HCP A=4/K=3/Q=2/J=1 + distribution points → legal, non-insane
contracts); even a near-trivial table is acceptable for v1. The auction driver (`nextMove`,
`simulator`) calls `bot.chooseCall?.(ctx) ?? randomCall(ctx)` so **every** bot (and the smoke matrix
over `ALL_GAMES`) works without each bot implementing bidding. Play reuses the existing search with
the dummy seated as known (D4). A per-side `bridgeReward` and IS-MCTS side-perspective (declarer owns
declarer+dummy decision nodes) is Stage 6 depth, explicitly **not** v1.

### D7 — Passed-out hands score 0–0 and advance (no redeal) in v1
A 4-pass auction yields no contract. `advanceFromAuction` routes straight to a `scoring` phase with a
zero `HandScoreResult` (no `startPlaying`). No redeal, no dealHand/finalizeHand change. Documented
simplification (real duplicate would re-table the board).

### D8 — v1 "match" = raw partnership points to a target; duplicate aggregation is Stage 7
Authentic duplicate scores boards via IMPs/matchpoints across tables, which a single-table app cannot
do directly. **v1** accumulates each board's signed partnership score into `cumulativeScores`
(dual-write, like Spades) and ends the match at a target — the same construct every other game uses.
This is the MVP. **Stage 7 (planned, in this plan):** add authentic duplicate aggregation
(IMPs via the standard table, or matchpoints against a datum) layered over the same per-board scorer,
plus the board-number vulnerability cycle (D5). The per-board `bridgeContractScore` is the stable
foundation both modes share.

---

## 4. Type-system changes (`src/core/types.ts`)

All additive. New union members and **optional** fields keep the seven games and their schemas valid.

```ts
// ── Calls, strains, contracts ──────────────────────────────────────────────
export type Strain = StandardSuit | 'notrump';          // notrump stays OUT of Suit
export type Level  = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type Doubling = 'none' | 'doubled' | 'redoubled';

export type Call =
  | { readonly kind: 'bid'; readonly level: Level; readonly strain: Strain }
  | { readonly kind: 'pass' }
  | { readonly kind: 'double' }
  | { readonly kind: 'redouble' };

export interface Contract {
  readonly level: Level;
  readonly strain: Strain;
  readonly doubling: Doubling;
  readonly declarer: SeatIndex;   // first of the contract side to NAME the strain
  readonly dummy: SeatIndex;      // partner of declarer (stored, not re-derived)
}

export type Partnerships =
  readonly [readonly [SeatIndex, SeatIndex], readonly [SeatIndex, SeatIndex]];

// ── New HandPhase member (alongside bidding/passing/playing/scoring) ────────
export type HandPhase =
  | /* …existing four… */
  | {
      readonly kind: 'auction';
      readonly toCall: SeatIndex;
      readonly calls: readonly { readonly seat: SeatIndex; readonly call: Call }[];
      readonly standingBid: { readonly level: Level; readonly strain: Strain; readonly by: SeatIndex } | null;
      readonly doubling: Doubling;          // state of the standing bid
      readonly consecutivePasses: number;   // since the last bid (or from auction start)
    };

// ── New Move member (alongside bid/passSelect/play) ─────────────────────────
export type Move =
  | /* …existing three… */
  | { readonly kind: 'call'; readonly seat: SeatIndex; readonly call: Call };

// ── HandState additions (optional ⇒ existing games & schemas unaffected) ────
//   readonly contract?: Contract | null;
//   readonly declarerVulnerable?: boolean;   // resolved at auction-end, for scoring
//   readonly exposedSeat?: SeatIndex | null; // dummy once the opening lead is down

// ── MatchState addition ─────────────────────────────────────────────────────
//   readonly vulnerability?: { readonly ns: boolean; readonly ew: boolean };

// ── FirstLeaderContext: required-nullable (every rule + startPlaying agree) ──
//   readonly contract: Contract | null;

// ── GameDef additions (all optional; absent/identity defaults ⇒ 7 games same)
export interface AuctionProtocol {
  readonly firstCaller: (ctx: { dealer: SeatIndex }) => SeatIndex;
  readonly isLegalCall: (phase: Extract<HandPhase, { kind: 'auction' }>, call: Call, callerSide: 0 | 1) => boolean;
  readonly isComplete: (phase: Extract<HandPhase, { kind: 'auction' }>) => boolean;
  readonly deriveContract: (
    calls: readonly { seat: SeatIndex; call: Call }[],
    partnerships: Partnerships,
  ) => Contract | null;   // null = passed out
}
//   readonly auction?: AuctionProtocol;
//   readonly partnerships?: Partnerships;
//   readonly controllerForSeat?: (state: HandState, seat: SeatIndex) => SeatIndex;
```

> **Note on exhaustiveness.** Adding members to `HandPhase` and `Move` ripples to every exhaustive
> `switch`/`never` check in the repo (engine `applyMove`, `wire/view.ts`, `reconstruct.ts`,
> `schema.ts`, UI `Table`/`HandFan`, bots phase dispatch, `simulator`, bench `nextMove`,
> `snapshotKey`). **Stage 0 is not a clean type-only landing** — it must add the new
> `case 'auction'`/`case 'call'` arms (even if some are temporary "not reachable for this game"
> stubs) to typecheck. This is mechanical but broad; it is part of the Stage-0 gate.

---

## 5. Engine changes (`src/core/engine.ts`)

1. **`applyMove` dispatch**: add `case 'call': return applyCall(def, state, move);`.
2. **`applyCall(def, state, move)`** (new): guard `phase.kind === 'auction'` and `def.auction`;
   guard `phase.toCall === move.seat`; validate via `def.auction.isLegalCall(phase, call, teamOf(seat))`;
   fold the call (append, update `standingBid`/`doubling`/`consecutivePasses`, rotate `toCall`); if
   `def.auction.isComplete(next)` → `advanceFromAuction(def, {…state, phase: next}, def.auction.deriveContract(next.calls, def.partnerships!))`.
3. **`advanceFromAuction(def, state, contract)`** (new):
   - `contract === null` (passed out) → return a `scoring` phase with a zero `HandScoreResult`
     (helper `zeroScoreResult()`), per **D7**.
   - else: set `state.trump = { suit: contract.strain === 'notrump' ? null : contract.strain, ineligible: null }`,
     stamp `state.contract`, resolve and stamp `state.declarerVulnerable` from
     `vulnerabilityForBoard(state.handNumber)` + the declaring side, then `startPlaying`.
4. **`startPlaying`**: pass `contract: state.contract ?? null` into `FirstLeaderContext` so
   `leftOfDeclarer` works. Existing dealer-based rules ignore the new field.
5. **`applyPlay`**: **turn check unchanged** (per **D3**). One addition: after applying the play, if
   this was the first card of the playing phase and `state.contract != null`, set
   `exposedSeat = state.contract.dummy` (per **D4**). (For non-Bridge games `contract` is null, so
   `exposedSeat` stays null.)
6. **Advance routing**: ensure the phase-sequence advance recognizes `'auction'` (Bridge's
   `phaseSequence` is `['auction','playing','scoring']`); leave the `'bidding'` path intact.
7. **`makeMatch`/`dealHand`**: stamp `MatchState.vulnerability = vulnerabilityForBoard(handNumber)`
   (or derive lazily in `projectMatch`). `dealHand` already rotates the dealer; no change beyond
   carrying the field.

> The two kernel edits that touch the hot path shared by all games are tiny and must be covered by
> regression tests proving byte-identical behavior: (a) threading `contract` into
> `FirstLeaderContext`, and (b) the `exposedSeat` stamp (null for every non-Bridge game).

---

## 6. New modules

### 6.1 `src/modules/auction.ts` (pure, dependency-free, testable first)
The auction analogue of `legalMoves`, backing `AuctionProtocol`:
```ts
const STRAIN_ORDER = ['clubs','diamonds','hearts','spades','notrump'] as const; // C<D<H<S<NT
export function legalCalls(phase: AuctionPhase, callerSide: 0|1): readonly Call[];
export function isLegalCall(phase: AuctionPhase, call: Call, callerSide: 0|1): boolean;
export function isAuctionComplete(phase: AuctionPhase): boolean; // 3 passes after a bid; or 4 opening passes
export function deriveContract(calls, partnerships): Contract | null;
```
Rules to encode exactly:
- A **bid** is legal iff `(level, strainRank)` **strictly exceeds** `standingBid`.
- **Pass** always legal.
- **Double** legal iff the standing bid was made by an **opponent** and is currently **undoubled**.
- **Redouble** legal iff the standing bid is the caller's **own side** and is currently **doubled**.
- A new bid resets `doubling` to `'none'`.
- **Termination**: `standingBid != null && consecutivePasses === 3`; or `standingBid == null && calls.length === 4` (all pass).
- **Declarer**: scan calls in order; among the contract side's two seats, the **first** to have bid
  the **final strain** is declarer (NT requires `strain === 'notrump'`). *This is the
  example-the-naive-implementation-gets-wrong* (4S where West bid 1S earlier but East bid 4S →
  declarer is **West**). Dummy = declarer's partner.

### 6.2 `src/modules/firstLeader.ts` — add `leftOfDeclarer`
```ts
export const leftOfDeclarer: FirstLeaderRule =
  ({ contract }) => (((contract!.declarer + 1) % 4) as SeatIndex);
```

### 6.3 `src/modules/scoring.ts` — `bridgeContractScore` + `bridgeScoring`
Single source of truth (consumed by the stage **and** the bot reward), mirroring
`wizardPayoff`/`spadesPartnerPayoff`:
```ts
export function bridgeContractScore(
  c: Contract, declarerTricks: number, vul: boolean,
): { side: number; defenders: number; breakdown: Record<string, unknown> };

export const bridgeScoring: ScoringStage; // reads state.contract + state.declarerVulnerable
```
`bridgeScoring`: if `!state.contract` (passed out) → all zeros. Else sum declarer-side tricks over
`def.partnerships`, call `bridgeContractScore`, **dual-write** the `side` value to both
declarer-side seats and the `defenders` penalty to both defender seats, writing a rich per-seat
`breakdown` (the full table below). Add `bridgeScoreRange(handSize)` for `botHints` reward
normalization (the redoubled-vulnerable extremes), analogous to `bidPayoffRange`.

---

## 7. The scoring table (the highest-density correctness surface — lock with KAV first)

Duplicate-style, all integers, awarded to the **declaring** side when made; penalties to defenders
when defeated; passed-out = 0. `N` = contract level (odd tricks), `book = 6 + N`,
`made = tricks ≥ book`, `overtricks = max(0, tricks - book)`, `undertricks = max(0, book - tricks)`.

**Trick score** (the contracted tricks, when made):
- Minor (C/D): 20 × N. Major (H/S): 30 × N. NT: 40 + 30 × (N − 1).
- Apply doubling to the trick score: undoubled ×1, doubled ×2, redoubled ×4.
- **The doubled trick score (not the base) decides game vs part-score**: `≥ 100` ⇒ game.

**Bonuses when made**:
- Part-score (`doubledTrickScore < 100`): **+50**.
- Game (`≥ 100`): **+300** non-vul, **+500** vul.
- Small slam (level 6 made): **+500** NV / **+750** Vul. Grand slam (level 7 made): **+1000** / **+1500**.
- Insult (made doubled): **+50**; made redoubled: **+100**.

**Overtricks**:
- Undoubled: per-trick suit value (minor 20, major 30, **NT 30** — *not* 40).
- Doubled: **100** NV / **200** Vul each (strain-independent). Redoubled: **200** / **400** each.

**Undertrick penalties** (to defenders; depend only on count, vulnerability, doubling — *not* strain/level):
- Undoubled: 50/trick NV, 100/trick Vul.
- Doubled NV ladder (cumulative): down1 100, down2 300, down3 500, down4 800, then +300/trick.
- Doubled Vul ladder: down1 200, down2 500, down3 800, then +300/trick.
- Redoubled = exactly **2×** the doubled total.

**Known-answer vectors to lock in `tests/bridgeScoring.test.ts`** (non-exhaustive):

| Contract | Vul | Result | Score (declaring side) |
|---|---|---|---|
| 4♠ making (10 tricks) | NV | made | **420** |
| 4♠ making | Vul | made | **620** |
| 3NT making (9 tricks) | NV | made | **400** |
| 3NT making | Vul | made | **600** |
| 6NT making | NV | small slam | **990** |
| 7NT making | Vul | grand slam | **2220** |
| 2♥ doubled making (game via ×2) | NV | made | **470** (120 + 300 game + 50 insult) |
| 1♣ doubled | NV | down 1 | **−100** (defenders +100) |
| 4♠ down 3 | NV | undoubled | **−150** |
| X NV | — | down 2 doubled | **−300** |
| XX Vul | — | down 3 redoubled | **−1600** |

Edge cases the tests must cover: passed-out = 0; exactly-making (zero overtricks); the NT
first-trick 40 / subsequent 30 asymmetry; doubled-into-game (2♥X=120=game, 1NT XX=160=game,
2♣X=80=part-score); slam requires the slam to **make**; vulnerability applies to the **declaring**
side only; the doubled/redoubled ladders for down 4+.

---

## 8. Bots (`src/bots/*`, `src/modules/{determinize,simulator,memory}.ts`)

### 8.1 Interface + bidder
- `BotStrategy.chooseCall?(ctx) => Call` (optional, additive — `bots/types.ts`).
- `src/bots/bridgeBidder.ts` (new): pure `highCardPoints` + `distributionPoints` + a compact
  decision table (opening 1-of-suit / 1NT 15–17 / weak-two / preempt; single-step responses; one
  rebid; minimal overcalls; conservative Pass/Double default), reading the auction from
  `ctx.state.phase` and filtering with `auction.legalCalls`. Goal: legal + non-insane, **not** expert.
- `src/bots/random.ts`: `randomCall(ctx)` (uniform over legal calls) for rollouts/baseline.
- `tacticianCall` delegates to `bridgeBidder`; Forecaster/Strategist set `chooseCall = bridgeBidder`.

### 8.2 Determinize the exposed dummy as *known* — and avoid the short-pool bug
`determinize.ts` reads `state.exposedSeat`. When non-null: add `state.hands[exposedSeat]` ids to
`known` **and exclude `exposedSeat` from the `opponents` fill list so it keeps its real 13 cards**.
The hazard (which produced a documented 100%-failure Whist bug, `determinize.ts:84-93`) is removing
13 cards from the unknown pool without re-seating them: for a **defender** perspective the dummy is
neither the perspective seat nor an opponent to fill, so it must retain `state.hands[dummy]`
verbatim while the unknown pool shrinks to exactly the two concealed hands' sizes. A targeted
determinize test (feasibility + card-conservation for each of declarer/defender perspective) is
mandatory.

### 8.3 Auction driver + reward
- `simulator.ts`: add `call?: (state, seat) => Call` policy; loop the `auction` phase until the
  engine transitions out (not the single-pass `bid` path); **raise `SAFETY_CAP` 250 → ~512** (an
  auction can run many rounds in pathological rollouts).
- **Stage 6**: per-side `bridgeReward(def, terminal, side)` (reads the dual-written `handScores`,
  negated for defenders; honors doubling/vulnerability) replaces `rewardFor` for Bridge; Strategist's
  perspective becomes a **side** (declarer owns declarer+dummy decision nodes). Set `botHints`
  `mctsRewardScale`/`negativeScoreShift` from `bridgeScoreRange` or the search degenerates.

### 8.4 Every bot must survive the auction (critical-path, not deferrable)
`smoke.test.ts` runs **every** bot in `BOTS` over `ALL_GAMES`. The instant Bridge enters
`ALL_GAMES`, any bot lacking a call path crashes. The fix is in the **driver**, not every bot:
`fixtures.nextMove`, `tournament.nextMove`, and `simulator` resolve the auction with
`bot.chooseCall?.(ctx) ?? randomCall(ctx)`. So `specialist`/`saboteur` etc. work via the fallback.

---

## 9. Cross-cutting fixes the analysis surfaced (do NOT skip — they fail silently)

### 9.1 Replay recorder (`src/ui/hooks/useReplayRecorder.ts`)
`snapshotKey` (`:52`) reads the numeric `state.bids` and only counts plays in `'playing'`. During an
auction there is no `state.bids` and no trick, so every call yields the same key
`auction|0|0|0|0` → the dedupe collapses the **entire auction to one snapshot**. `tests/replay.test.ts`
("changes on every move", "keys unique across the full hand") would fail. **Add an `auction` branch**
keyed on `phase.calls.length` (and surface the exposed dummy in the snapshot for the ReplayViewer).

### 9.2 Partnership win-share (`src/ui/data/tournament.ts`, `bench/empirical-ladder.ts`)
`winnerOf` (`:118`) returns `null` whenever >1 seat shares the max. Bridge (and **Spades today**)
dual-write the same score to both partner seats, so **every** partnership hand reports a tie:
`tiedHands = N`, `wins = 0`, and the bench `--strict` win-share gate breaks. Make per-hand winner
attribution **partnership-aware**: read `def.partnerships`, compute the winning *partnership* (or
credit both partner seats). This also fixes a latent Spades bug — do the `SPADES_PARTNERS →
def.partnerships` consolidation in the **same** change so there is one source of truth.

### 9.3 Test fixtures / bench drivers (`tests/fixtures.ts`, bench `nextMove`)
`nextMove` (`fixtures.ts:155`) has a hard phase switch with no `auction` case and assumes
`currentPlayer`'s own bot plays. Add the `auction` case (with the `chooseCall ?? randomCall`
fallback) and teach `playHand`/`nextMove` to **route dummy turns to the declarer's bot** (consult
`controllerForSeat`). `scoringState()` must be able to carry `contract`/`declarerVulnerable` for the
scoring tests. ~6 test files depend on these helpers.

### 9.4 Persistence / localStorage (`persistence.test.ts`, `e2e/persistence.spec.ts`)
New `HandState`/`MatchState`/view fields change the serialized shape. Ensure: (a) **pre-Bridge**
persisted blobs still deserialize (new fields optional / defaulted; zod strict + `exactOptionalPropertyTypes`
must tolerate their absence), and (b) an in-progress Bridge hand (mid-auction, or mid-play with
dummy exposed) survives a reload.

### 9.5 Bundle size (`bin/check-bundle-size.ts`)
The main `index` chunk budget is **100 KB gz** (with ~20% headroom). Per-game intro + scoreboard ship
eagerly in `index`, so the Bridge UI (`AuctionBox`, `DummyHand`, badges, `BridgeBreakdown`, the
scoring table) lands there. Run `npm run bundle:check` after the UI stage; if the gate is breached,
lazy-load the bridge-only components (the pattern already used for `SettingsModal`/`ReplayViewer`/
`TournamentSummary`).

---

## 10. Wire protocol (`src/wire/*`) — `WIRE_VERSION 2 → 3`

- **`types.ts`**: bump to 3 + history note. Add an `auction` arm to **both** `ProjectedPhase` and
  `SpectatorPhase` — *identical and fully public* (nothing to mask, unlike `passing`). Add to **both**
  `PlayerView` and `SpectatorView`: `contract: Contract | null`, `dummySeat: SeatIndex | null`,
  `dummyHand: readonly Card[] | null` (null until exposed), and `vulnerability`. Keep the existing
  `hand` field meaning the viewer's own concealed hand; dummy is a **separate, explicitly-public**
  channel so the type system keeps the invariant legible.
- **`schema.ts`**: add `callSchema` (`z.discriminatedUnion` over bid{level 1–7, strain enum}, pass,
  double, redouble) + `moveCallSchema`; add to `moveSchema`'s union. Keep the numeric `bidSchema` for
  the legacy games. Keep `WireErrorCode` in sync between `schema.ts` and `types.ts` (they duplicate
  the list).
- **`view.ts`** (the load-bearing change): `auction` pass-through in both phase projectors; reveal
  `state.hands[exposedSeat]` as `dummyHand` in both `projectHandFor` and `projectForSpectator` when
  `state.exposedSeat != null`. Centralize `partnerOf` in `core/types.ts` and reuse it.
- **`reconstruct.ts`**: `auction` phase case; when `dummyHand`/`dummySeat` present, populate that seat
  with the **real** cards instead of the placeholder fill (skip the counter for that seat to avoid id
  collisions); repopulate `contract`/`vulnerability`/`exposedSeat`.
- **`migrations/v2-to-v3.ts`** (new): register `2` in `SUPPORTED_SOURCE_VERSIONS`; client v2→v3 is
  largely identity (no Bridge existed at v2, old numeric `bid` moves still valid); server v2→v3
  defaults the new view fields to null so a v2 payload validates under the v3 decoder. Also migrate
  **persisted replays** (v2 snapshots lack the new fields) so old replays still render.
- **`validate.ts`**: extend `classify()` patterns for auction rejections (insufficient bid,
  double/redouble not available, auction closed). `serialize.ts`: re-confirm `MAX_WIRE_BYTES` (own 13
  + dummy 13 + tricks is well under 64 KB) and update the rationale comment.
- **Invariant to keep**: decoders stay total (any input → ok | error, never throw); the fuzz suite
  must still prove no-throw on the widened move/call union.

---

## 11. Server & client (`src/server/*`, `src/ui/hooks/*`)

- **`InProcessServer.handleMove`** (`:392`): authorization becomes
  `seatFor(playerId) === controllerForSeat(def, hand, move.seat)` (identity default ⇒ all games
  unchanged; Bridge ⇒ declarer's player may submit `move.seat === dummy`). `broadcastState` passes the
  state through `projectHandFor`, which now exposes dummy post-lead. Auction adds more state versions —
  the `seq`/`basedOnStateVersion` concurrency control is unaffected but bots must not re-fire on every
  rebroadcast.
- **`LocalClient.isMyTurn`/`decide`**: a seat is "mine" when `controllerForSeat(def, state, currentPlayer) === mySeat`;
  `decide` emits `{ kind:'play', seat: currentPlayer, card }` chosen from `state.hands[currentPlayer]`
  (dummy's exposed hand when controlling dummy) — separate `actorSeat` from `mySeat`. The `bidding`
  branch gains an `auction`/`call` branch (multi-round: the same client may be prompted to call
  several times).
- **`useMatch`/`useRemoteMatch`**: surface `{ contract, declarer, dummy, vulnerability }` and a
  `controllerForSeat` map; the bot/turn driver must **not** auto-play a human-controlled dummy seat
  (a human declarer's dummy turn waits for a click). `useRemoteMatch` derives the same from the
  reconstructed view and just needs `submit` to accept `{kind:'call'}` and dummy-seat plays.
- **`WsServer`/`WsClient`**: forward `ClientMessage` verbatim; verify only that larger
  auction/contract payloads stay under `maxPayloadBytes` (they do).

---

## 12. UI (`src/ui/*`)

- **Catalog-driven capabilities** (`gameCatalog.tsx`): add per-entry hints (`auctionKind: 'integer' |
  'bridge'`, `hasDummy: boolean`, `scoreboardKind: 'bridge'`) so `Table`/`App`/`RemoteApp` become
  Bridge-aware without new `gameId === …` literals (e.g. replacing the `Table.tsx:66` bidding literal).
- **`AuctionBox`** (new): a 7×5 level×strain grid + Pass/Double/Redouble, gating each control on the
  legal-call set (the same way `HandFan` gates cards), with a dealer-anchored call-history grid and a
  "current contract" readout. **Accessibility is a first-class requirement** (the most a11y-hostile
  widget in the app): keyboard navigation across the grid, focus order, ARIA enabled/disabled state on
  each cell, screen-reader announcement of the running auction, and `useKeyboardShortcuts` coverage.
- **Dummy + dual control**: extract a shared `CardFan` from `HandFan` parameterized by
  `seat`/`controllableSeats`/enabled-set. `DummyHand` = `CardFan` for the dummy seat, face-up, enabled
  only when `viewerIsDeclarer && currentPlayer === dummy`. `App.handleHumanPlay` accepts a play when
  `currentPlayer === viewerSeat` **or** (`currentPlayer === dummy && viewerSeat === declarer`).
- **Hot-seat handoff** (`data/handoff.ts`): the declarer controlling **two** seats on one device is a
  new handoff case (today `viewerSeat` rotates between distinct humans). The handoff overlay must keep
  the declarer in control across their own and the dummy's turns rather than rotating to the dummy
  player.
- **`ContractBadge` / `VulnerabilityBadge`** (new) reading from the views; `BridgeBreakdown`
  (`HandSummaryModal`) reads `result.breakdown` (contract, tricks, made/down, bonuses) like
  `BidBreakdowns`; `BridgeBoard` scoreboard shows contract / vulnerability / tricks-vs-needed.
- **Welcome copy** (`gameCatalog.tsx`) + `GameId`/`GAME_ORDER` gain `'bridge'`.

---

## 13. Test strategy

| Layer | New/changed tests | Asserts |
|---|---|---|
| Pure auction | `tests/auction.test.ts` | legality (sufficiency, double/redouble), 3-pass & 4-pass termination, **declarer = first-of-side-to-name-strain** (incl. the 4S/West-not-East vector) |
| Pure scoring | `tests/bridgeScoring.test.ts` | the full KAV table (§7), ladders, doubled-into-game, slam/insult, passed-out=0 |
| Engine | `tests/bridge.test.ts` | full auction→play→score completes; both declarer seats score equal; declarer plays dummy for all 13 tricks; trump-from-strain & NT; `exposedSeat` set on opening lead; passed-out=0-0 advance |
| Determinize | extend `tests/determinize.test.ts` | dummy seated known; card-conservation & feasibility for declarer **and** defender perspective (short-pool guard) |
| Wire | `tests/wire/view.test.ts`, schema/migration/fuzz | dummy hidden pre-lead, exposed post-lead in both views; spectator sees auction + dummy, never concealed hands; `call` move validates; v2→v3 round-trips; fuzz no-throw |
| Server | extend `tests/server*` | declarer authorized for dummy; non-controllers rejected; rejoin/spectate mid-auction |
| Replay | extend `tests/replay.test.ts` | auction produces a snapshot per call; dummy reveal renders |
| Tournament/bench | extend | partnership-aware win-share (no 100% ties) for Bridge **and** Spades |
| Smoke | existing `tests/smoke.test.ts` | every non-strategist bot × Bridge × 25 hands completes (via the `chooseCall ?? randomCall` fallback) |
| Persistence | extend `persistence.test.ts` | pre-Bridge blobs deserialize; in-progress Bridge hand survives reload |
| e2e | `e2e/bridge.spec.ts` | auction interaction (+ keyboard), dummy click by declarer, contract/vulnerability/score banner |

---

## 14. Staged rollout (green gate at every step)

Critical path: **types → (pure scoring ∥ pure auction) → engine wiring + drivers → (UI ∥ wire/remote)
→ stronger bots**. The two pure leaves are built and locked **first** (zero engine risk); UI and wire
are the **last** things to touch the 7-game parity surface.

- **Stage 0 — Types.** Add the §4 types and the new union arms; add `case 'auction'`/`case 'call'`
  stubs to every exhaustive switch so the repo typechecks. *Gate*: `npm run typecheck` + full existing
  suite green (additive optionals + identity defaults ⇒ 7 games byte-identical). *Risk*: low but
  **ripples broadly** (not a clean type-only landing).
- **Stage 1 — Pure scoring** (parallel with 2). `bridgeContractScore` + `bridgeScoring` + range
  helper. *Gate*: `tests/bridgeScoring.test.ts` KAV green. *Risk*: low, pure.
- **Stage 2 — Pure auction** (parallel with 1). `src/modules/auction.ts`. *Gate*: `tests/auction.test.ts`.
  *Risk*: low, pure.
- **Stage 3 — Engine wiring + drivers (MVP, headless).** `applyCall`/`advanceFromAuction`,
  `exposedSeat` stamp, `leftOfDeclarer`, `src/games/bridge.ts` + register; **and the
  not-deferrable** driver work: `nextMove`/`simulator`/bench `auction` case with `chooseCall ??
  randomCall`, dummy-turn routing, `bridgeBidder` (basic), determinize dummy-known, **replay
  snapshotKey fix**, **tournament/bench partnership win-share fix + SPADES_PARTNERS consolidation**.
  *Gate*: `tests/bridge.test.ts`, smoke over `ALL_GAMES`, replay, determinize, tournament/bench all
  green; existing engine/scoring/replay still green. *Risk*: **high** (the only integration step) —
  contained by identity-default `controllerForSeat` and null-default `contract`/`exposedSeat`.
- **Stage 4 — Local UI** (parallel with 5). `AuctionBox` (+a11y), `DummyHand`/`CardFan`, badges,
  catalog flags, hooks controller concept, handoff. *Gate*: `e2e/bridge.spec.ts` + `bundle:check`.
- **Stage 5 — Remote/wire** (parallel with 4). `WIRE_VERSION 2→3`, `call` schema, auction projection,
  dummy exposure in `view`/`reconstruct`, controller-aware server auth + `LocalClient` dummy dispatch,
  v2→v3 + replay/persistence migration. *Gate*: wire view/schema/migration/fuzz + server parity green.
- **Stage 6 — Stronger bots (non-blocking).** Per-side `bridgeReward` + side-perspective IS-MCTS;
  richer bidding; partnership-aware bench row. None gate the playable product.
- **Stage 7 — Authentic duplicate scoring (planned).** Replace constant-*None* vulnerability with
  `vulnerabilityForBoard(handNumber)` (the 16-board cycle, §7); add IMPs/matchpoint aggregation over
  the same per-board `bridgeContractScore`. Additive: only the vulnerability-resolution site and the
  match-aggregation layer change; the scorer and its KAV tests are untouched.
- **Later / no committed timeline.** Rubber & Chicago stateful scoring, honors, claims/concessions,
  bidding conventions, insufficient-bid law.

---

## 15. Risk register

| Risk | Severity | Mitigation |
|---|---|---|
| Scoring-table correctness (doubled/redoubled ladders, game-on-doubled-score, NT 40/30) | High | Lock the §7 KAV table **before** any integration; one pure function reused by the bot reward |
| Smoke breaks when Bridge enters `ALL_GAMES` (bots without a call path) | High | Driver-level `chooseCall ?? randomCall` fallback in Stage 3 (not deferred) |
| Replay silently collapses the auction | High (invisible until late) | `snapshotKey` auction branch in Stage 3 + a Bridge replay test |
| Partnership win-share reports 100% ties (Bridge **and** Spades) | Med-High | Partnership-aware `winnerOf`/`winnersOf` + single `def.partnerships` source, Stage 3 |
| Engine-vs-server authorization confusion (the `actorSeatSubmitting` mistake) | High | **D3**: engine turn-check unchanged; `controllerForSeat` lives in server + client only |
| Determinize short-unknown-pool (the Whist 100%-fail class) for the 13-card dummy | Med | Re-seat dummy correctly; conservation tests for declarer & defender perspectives |
| Dummy-exposure desync across consumers | Med | Single engine-owned `exposedSeat`; everyone reads it, no one re-derives |
| Bundle gate breach from eager Bridge UI | Low-Med | `bundle:check` in Stage 4; lazy-load bridge components if needed |
| `exactOptionalPropertyTypes` friction on new optional fields / migrations | Med | Required-nullable for `FirstLeaderContext.contract`; default-fill in v2→v3 |

## 16. Invariants this plan preserves
- The engine **never** branches on game identity — all Bridge behavior enters through optional
  declarative seams (`auction?`, `partnerships?`, `controllerForSeat?`) with identity/null/absent
  defaults; no `if (def.id === 'bridge')` anywhere in `engine.ts`/modules/wire.
- State is immutable / pervasively `readonly`; `applyCall`/`advanceFromAuction` return fresh state.
- Discriminated unions keep invalid states unrepresentable — `auction` is a **distinct** phase kind,
  `call` a **distinct** Move kind; the numeric `Bid` path is untouched.
- The server is the trust boundary and never leaks genuinely-hidden hands; **dummy after the opening
  lead is the single, scoped exception**, done in projection only.
- Cards are canonicalized by id on every move (the anti-forgery guarantee) — the `call` and dummy-play
  paths preserve it.
- Partner scoring writes equal per-team values to both partner seats so `matchWinners`' per-seat
  max-check still selects the winning partnership (the Spades-validated bet).

## 17. Resolved decisions (sign-off received)
1. **Match framing.** v1 ships raw partnership-points-to-a-target (D8); authentic duplicate
   (IMPs/matchpoints) is on the roadmap as **Stage 7**, layered over the same per-board scorer.
2. **Bidder ambition.** Bots are deliberately **basic** for v1 (D6) — the use case is four humans
   playing online, not challenging expert AI. Stronger search is Stage 6.
3. **Vulnerability.** v1 holds vulnerability **constant at *None*** (D5); the board-number cycle and
   duplicate aggregation land in **Stage 7**. The pure scorer is already parameterized on it.
4. **Doc placement.** This file is `STAGE6_BRIDGE_PLAN.md`, matching `PROJECT.md`'s "Stage 6+" framing
   for Bridge.
