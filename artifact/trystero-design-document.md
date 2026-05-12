# TRYSTERO

### A Design Document

*Compact trick-taking on a shared substrate.*

*Version 1 · May 2026*

> **Status note (May 2026, v3.0 update):** The shipped artifact is now at **Trystero v3.0**. v2.7 was the version where the GAMES registry actually became an abstraction; v2.8 extended that seam to the pass phase (MC pass-evaluation for Hearts) and added the bot personality layer. **v3.0 is the first version where the abstraction was tested by a fifth game with non-trivial new rules** — Wizard, with its 60-card deck (52 + 4 Wizards + 4 Jesters), always-win/always-lose special cards, jester-led-tricks-fix-on-next-non-special resolution, and bid payoff function with negative misses. The Wizard addition required three engine extensions, all behind clean seams: a `nextLeadSuit(currentLeadSuit, card)` helper applied at the five lead-setting sites; wizard/jester awareness in `determineWinner` and `explainTrickWinner`; a `wizardBidHeuristic` and `wizardBidMonteCarlo` pair routed through `pickBid` on `gameState.gameMode === 'wizard'`. **No game-specific branches added to the engine.** The four existing games (SS, Whist, Oh Hell, Hearts) are unaffected by these changes (verified: 30/30 smoke test clean). Empirically (1000 hands, vs 3×Tactician): **Strategist 45.1% wins, 47.4% bid-hit rate** (vs Tactician's 28%); **Forecaster 35.7% wins, 36.6% bid-hit**; Saboteur is a perfect floor at 0% wins / 0% bid-hits / −54.7 avg score, because in Wizard, extreme bids cost real points (not just zero out as in Oh Hell). v3.0 also redesigns the welcome modal as a **game-picker splash**: the cover is Trystero-branded with all five games as tiles (name + tagline + era), two-stage flow with per-game intro on click. The platform is no longer "extra Sloppy Seconds." The architecture in sections 2–5 below remains the forward-looking specification (TypeScript engine, modular phases, persistence, multiplayer); v2.7–v3.0 are the single-file React proof-of-concept that validated the registry seam through play, pass, and now special-card rule extensions.

---

## Document scope

This document captures the engine schema, module catalog, phase plan, and design rationale for the Trystero platform — a multi-game implementation of the trick-taking genre built on the principle that most popular trick-taking games are a small set of compositional rules over a shared substrate, not thirty separate engines.

It serves three purposes:

1. **Implementation specification.** The document a developer would read to build the engine, port Sloppy Seconds, and add subsequent games as data files. Sections 2–5 are the implementation core; Section 7 catalogs what is left undecided.
2. **Design rationale.** For the *Platform Principle* essay and any future writeups: why this architecture, what it buys, what it costs.
3. **Public design artifact.** Published alongside the playable Sloppy Seconds artifact as evidence that the design is real, not aspirational.

Each audience can navigate to its interest. Section 1 sets the vision. Sections 2–4 are the technical specification. Section 5 is the build roadmap. Section 6 is the leverage argument. Sections 7–8 cover open questions and prior art.

---

## Table of contents

1. Vision
2. Engine schema
3. Module catalog
4. Sloppy Seconds as spec
5. Phase plan
6. Sixty-seven-game leverage analysis
7. Open decisions
8. References and prior art

---

## 1. Vision

### What Trystero is

Trystero is a platform for trick-taking card games. The first game implemented is Sloppy Seconds — a Cheapass Games title by Peter Schell in which the player who scores the *second*-most points in each suit captures the suit. The platform is named for the underground postal network in Thomas Pynchon's *The Crying of Lot 49*. The brand mark is the muted post horn — the W.A.S.T.E. symbol from the same novel.

The goal is not "a Sloppy Seconds app." The goal is a substrate that runs Sloppy Seconds, then runs Hearts, Spades, Whist, Oh Hell, Wizard, and Euchre on the same engine without per-game reimplementation. The seven-game catalog is a proof: if these games — chosen for global popularity and mechanical diversity — fit cleanly into a single declarative format, the architecture has captured something real about the genre.

The seven-game scope is a deliberate cut, not an arbitrary one. Past Euchre, the next games (Pinochle, Bridge, Skat, 500, etc.) require new infrastructure subsystems — meld phases, contract typing, full auctions, cooperative engines — each of which roughly doubles the engineering investment for diminishing audience returns. The seven-game line is where the schema can stand without escape hatches. Section 5 develops this argument; Section 6 quantifies what the line buys.

### What Trystero is not

It is not Trickster's Table. The closest existing product is Dan Bravender's iOS/Android app, which ships approximately thirty modern designer trick-takers (Magic Trick, Cat in the Box, Yokai Septet, Stick 'em, Boast or Nothing, Splitter, and others) with reinforcement-learning-trained AI. But each game in Trickster's Table is hand-coded as a bespoke Dart engine. Trystero's claim is that this re-implementation is largely unnecessary — most trick-taking games are configurations of a shared substrate, not new substrates each time. Trickster's Table proves the audience exists; it does not refute that a unified engine could serve them.

It is not Ludii. The Maastricht University academic Game Description Language covers all finite games via "ludemes" (modular rule units) and was formally proven universal in 2022. A 2025 paper from Université catholique de Louvain extended Ludii specifically to card games. Ludii is genuinely universal, but it is verbose, AI-research-oriented, and not designed for developer or player ergonomics. Trystero specializes in trick-taking and trades universality for compactness within that specialty.

It is not Bridge Base Online, SkatStube, or any of the mature dedicated products serving competitive populations of specific games. Trystero deliberately stops short of competing with them; the high-complexity games at the top of the canon are out of scope precisely because those audiences are already well served.

It is not, primarily, a commercial product. It is a substrate-and-proof — useful as a playable artifact, useful as a design document, useful as evidence for an essay on what compact substrates buy you. Whether it ever has paying users is a question for after the architecture is built, not before.

### Why Pynchon

The Pynchon brand is not decorative. The platform principle — *the substrate is the work, the surface follows* — is the same principle as Trystero in *Lot 49*: a hidden network that makes the surface postal system look incidental. Sloppy Seconds is the W.A.S.T.E. drop site. The seven-game catalog is the network revealed. A reader who knows Pynchon recognizes the resonance immediately; a reader who doesn't gets a slightly mysterious name and a horn icon, which is fine.

The bot players draw from Pynchon's broader corpus — *V.*, *Gravity's Rainbow*, *Vineland*, *Mason & Dixon*, *Against the Day*, *Inherent Vice*, *Bleeding Edge* — not just *Lot 49*. A curated session-randomized pool of forty-four character names keeps the brand thread present without making it the foreground: Slothrop, Pirate, Geli, Yashmeen, Sportello, Sortilège, Tchitcherine, Pökler, Pudding, Bodine, Maxine, Frenesi, Stencil, and others. The names do their atmospheric work without explanation. A player who's read Gravity's Rainbow does a small double-take when they sit down across from Brigadier Pudding. That is the entire goal.

### Why Sloppy Seconds as the table-setter

Sloppy Seconds is mechanically interesting and strategically deep without being ornamental. Three properties make it the right centerpiece:

First, the "second-place captures the suit" rule is unusual enough to be genuinely instructive. It forces players to think about losing tactically — about *placing* in the standings rather than winning each trick. Most trick-taking games train one of two reflexes (take tricks, or avoid taking them); Sloppy Seconds trains a third (take some, but not too many).

Second, the emergent-trump-from-broken-suits mechanic is a cleaner version of Spades' "spades broken" rule and produces real mid-hand strategic decisions about when to break suits. It generates volatile, contingent gameplay where the same hand played in different orders can produce different trump suits.

Third, the hand-floor-at-5 rule prevents zero scoring and keeps games moving. It is a small mechanical choice that compounds: every hand contributes to every player's running total, which keeps the game-to-300 pacing tight.

Sloppy Seconds also has a property that distinguishes it from Hearts, Spades, and Wizard: it is a small-designer Cheapass Games title rather than a household name. That makes it the right kind of "discovery" game for a platform's centerpiece — the player who likes Trystero learns a new game while they're at it. The scarcity of online implementations makes the platform genuinely useful for Sloppy Seconds enthusiasts, of whom there are some, scattered.

And it is *finite*. The full rules fit on a single page. The implementation in the engine fits in twenty-three lines of declarative spec. It is the clean test case for the architecture: if Sloppy Seconds doesn't run cleanly on the engine, the engine is wrong.

---

## 2. Engine schema

The engine is structured as four layers:

1. **Runtime types** — what the engine reasons about while a game is being played.
2. **Game spec schema** — the data shape for game definitions.
3. **Module library** — named, parameterized rule fragments referenced by specs.
4. **Procedural escape hatches** — for games whose mechanics resist declaration. *None of the seven games in scope require this layer.* It is mentioned only because it would be necessary if the platform ever expanded to Bridge or Skat.

This section covers layers 1–2. Layer 3 has its own section. Layer 4 is acknowledged as a future extension point and not specified here.

### 2.1 Runtime types

These are the structures the engine maintains during play. All are TypeScript interfaces.

```typescript
export type SuitId = 'C' | 'D' | 'H' | 'S' | 'NT' | string;
export type CardId = string;
export type PlayerIdx = number;        // 0-indexed seat
export type TeamId = string;
export type PhaseId = string;
export type ScoreKey = TeamId | PlayerIdx;

export interface Card {
  id: CardId;
  rank: number;                  // 2-14 for standard (J=11, Q=12, K=13, A=14)
  suit: SuitId;                  // current effective suit
  printedSuit?: SuitId;          // physical suit (differs for bowers when trump)
  special?: SpecialCard;
}

export type SpecialCard =
  | { kind: 'wizard' }           // always wins trick (first played, if multiple)
  | { kind: 'jester' }           // always loses; sets no lead suit
  | { kind: 'joker'; id: string };

export interface Trick {
  leadSuit?: SuitId;
  plays: Array<{ playerIdx: PlayerIdx; card: Card }>;
  winnerIdx?: PlayerIdx;         // populated after resolution
}

export interface PlayerState {
  idx: PlayerIdx;
  name: string;
  team?: TeamId;
  hand: Card[];
  wonCards: Card[];              // cards captured in tricks this hand
  declared: Record<string, unknown>;   // game-specific declarations: alone-flag, void suits, melds
}

export interface Contract {
  declarerIdx?: PlayerIdx;
  declarerTeam?: TeamId;
  bid?: number;
  denomination?: SuitId;
  modifiers: string[];           // 'nil' | 'alone' | 'doubled' | etc.
  perPlayerBids?: number[];      // when every player bids individually
}

export interface GameState {
  spec: GameSpec;
  handNumber: number;
  phase: PhaseId;
  dealerIdx: PlayerIdx;
  currentPlayerIdx: PlayerIdx;
  players: PlayerState[];
  trick: Trick;
  trump: SuitId | null;
  contract: Contract | null;
  scores: Record<ScoreKey, number>;
  meta: Record<string, unknown>; // bag counts, broken flags, hand schedules, etc.
  history: HandSummary[];
}

export interface HandSummary {
  handNumber: number;
  contract: Contract | null;
  trump: SuitId | null;
  perTeamHandScore: Record<ScoreKey, number>;
  notes: string[];
}
```

A few of these warrant note.

**`Card.printedSuit`** is necessary for Euchre's bowers: the left bower (jack of the same color as trump) is *physically* printed as a different suit but plays *as if* it were trump. The engine resolves `card.suit` as the effective suit when evaluating follow-suit rules, while `card.printedSuit` is preserved for display. For all other games in scope, `printedSuit` equals `suit` and can be ignored.

**`PlayerState.declared`** is a generic per-player slot for game-specific declarations. Euchre uses it for the alone flag. In future expansions (Sticheln's pain suit, Pinochle's melds, The Crew's communicator state) it would carry that information. The engine treats it as opaque; modules read and write specific keys they understand.

**`Contract`** is shared across all games that have a bidding phase, but its fields are largely optional — Hearts and Whist leave it null; Spades populates `perPlayerBids`; Wizard populates `perPlayerBids` and `denomination`-as-trump; Euchre populates `declarerTeam`, `denomination`, and `modifiers: ['alone']`.

**`GameState.meta`** is the engine's general-purpose state slot for things that don't fit cleanly elsewhere: Spades' running bag counter per team, Hearts' broken-hearts boolean flag, Sloppy Seconds' first-broken and second-broken suit tracking. Modules document the keys they expect.

### 2.2 Game spec schema

This is the authoring schema — what is written when adding a game. Pure data, plus references to modules by id.

```typescript
import type { SuitId, PhaseId, PlayerIdx, TeamId } from './types';

export interface GameSpec {
  id: string;
  name: string;
  family: 'solo' | 'partnership_fixed';
  players: { count: number } | { range: [number, number]; default: number };
  teams?: TeamSpec[];

  deck: DeckRef | DeckSpec;
  hands: HandsSpec;
  phases: PhaseId[];               // ordered pipeline executed each hand

  trumpRule: TrumpRule;
  followSuit: FollowSuitMode;
  leadConstraints?: ModuleRef[];
  trickWinner: ModuleRef;

  passing?: PassingSpec;
  bidding?: BiddingSpec;

  scoring: ScoringSpec;
  victory: VictorySpec;
}

export interface TeamSpec { id: TeamId; seats: PlayerIdx[]; }

export type DeckRef = 'standard52' | 'euchre24' | 'wizard60';

export interface DeckSpec {
  base?: DeckRef;
  remove?: string[];              // card descriptors like '2C'
  add?: SpecialCardSpec[];
  rankOrder?: { default?: number[]; whenTrump?: TrumpAwareRankSpec };
}

export interface SpecialCardSpec {
  kind: 'wizard' | 'jester' | 'joker';
  count: number;
  id?: string;
}

export interface TrumpAwareRankSpec {
  // Used by Euchre. Cards reorder when trump is set.
  rules: Array<
    | { card: 'right_bower'; rank: 'highest_trump' }
    | { card: 'left_bower'; rank: 'second_highest_trump'; suitRedesignatedTo: 'trump' }
    | { thenSuit: number[] }
  >;
}

export interface HandsSpec {
  cardsPer:
    | { kind: 'fixed'; n: number }
    | { kind: 'schedule'; pattern: 'up' | 'down' | 'up_then_down'; max?: number | 'auto' };
  totalHands?: number | 'until_victory';
}

export type FollowSuitMode = 'required' | 'optional';

export type TrumpRule =
  | { kind: 'none' }
  | { kind: 'fixed'; suit: SuitId }
  | { kind: 'turn_top_of_remainder'; onSpecial?: TrumpFlipSpecial }
  | { kind: 'turn_dealer_last_card' }
  | { kind: 'two_round_call'; deckSource: 'upcard' }
  | { kind: 'emergent_breakable' };

export interface TrumpFlipSpecial {
  wizard?: 'dealer_chooses' | 'no_trump';
  jester?: 'no_trump';
}

export interface PassingSpec {
  count: number;
  rotation: ('left' | 'right' | 'across' | 'hold')[];   // cycles per hand
  visibility: 'hidden_until_received';
}

export type BiddingSpec =
  | { module: 'simple_tricks_per_player'; params: SimpleTricksParams }
  | { module: 'predict_tricks_with_hook'; params: PredictTricksParams }
  | { module: 'two_round_trump_call'; params: TwoRoundCallParams };

export interface SimpleTricksParams {
  range: [number, number];
  perTeamContract: 'sum_of_partners';
  specialBids?: Array<{ id: 'nil'; value: 0 }>;
  order: 'left_of_dealer';
}

export interface PredictTricksParams {
  range: [number, 'hand_size'];
  hookRule: boolean;
  order: 'left_of_dealer';
}

export interface TwoRoundCallParams {
  round1: { actions: ['pass', 'order_up']; ifOrderUp: 'dealer_picks_up_and_discards' };
  round2: { actions: ['pass', 'name_trump']; constraint: 'cannot_name_upcard_suit' };
  ifAllPass: 'redeal' | 'stick_dealer';
  alone: { allowed: true; module: 'going_alone' };
}

export interface ScoringSpec {
  perHand: ModuleRef;
  bonuses?: ModuleRef[];
  handFloor?: { value: number; condition: 'if_any_credit' };
}

export type VictorySpec =
  | { kind: 'first_to_reach'; target: number }
  | { kind: 'first_to_reach_loses'; target: number; winner: 'lowest_score' }
  | { kind: 'most_after_all_hands' }
  | { kind: 'rubber'; gameTarget: number; rubberTarget: number; rubberBonus: number };

export interface ModuleRef {
  module: string;
  params?: Record<string, unknown>;
}
```

### 2.3 Phase pipeline

The engine executes each hand as an ordered pipeline of phases. The seven-game catalog uses these phases:

| Phase | Purpose | Used by |
|---|---|---|
| `deal` | Distribute cards according to `hands.cardsPer` | All games |
| `pass` | Card-passing per `passing` spec | Hearts |
| `flip_trump` | Determine trump per `trumpRule` (top-of-remainder variant) | Oh Hell, Wizard |
| `flip_upcard` | Determine trump per `trumpRule` (upcard for two-round call) | Euchre |
| `flip_dealer_card` | Determine trump per `trumpRule` (dealer's last card) | Whist |
| `bid` | Run bidding per `bidding` spec | Spades, Oh Hell, Wizard, Euchre |
| `play` | Trick play loop | All games |
| `resolve_hand` | Compute per-hand scores, apply bonuses and hand floor, update totals, check victory | All games |

The pipeline is data: each game's `phases` array names the phases. The engine validates at load time that the phases are coherent (e.g. a `bid` phase requires a `bidding` block, an `flip_*` phase requires a matching `trumpRule.kind`) and dispatches each phase in sequence.

The `play` phase is itself a sub-loop: lead → follow N times → resolve trick → repeat. The engine tracks current player, applies follow-suit rules, applies lead constraints to each new lead, calls the trick-winner module to determine the winner, and credits captured cards to the winner's `wonCards` pile.

### 2.4 The Contract type, expanded

A `Contract` is a typed object representing what was bid or declared in the bid phase. It carries denomination (suit, NT, null), level (tricks bid, points), declarer information, and modifiers.

For the seven-game catalog, Contract usage is simple:

| Game | Contract behavior |
|---|---|
| Whist, Sloppy Seconds, Hearts | `contract = null` |
| Oh Hell, Wizard | `contract.perPlayerBids = [n0, n1, n2, n3]`; `contract.denomination` = trump from flip |
| Spades | `contract.perPlayerBids` populated; `contract.modifiers` may include `'nil'` for nil bidders |
| Euchre | `contract.declarerTeam`, `contract.denomination` (trump suit), `contract.modifiers` includes `'alone'` if applicable |

Contract is the type that *would* need to become polymorphic if the platform ever expanded to Skat (with its three contract families: Suit games, Grand games, Null games — each with different rank orders and scoring). Within the seven-game scope, a single Contract shape with nullable fields suffices.

---

## 3. Module catalog

The library has nineteen named modules across five categories: three trick-winners, two lead constraints, six per-hand scoring modules, five bonus modules, and three bidding modules. Trump-determination is handled as a discriminated union of `TrumpRule` kinds (six kinds in scope), not as modules. Together they cover every rule pattern in the seven-game catalog. Each module has a parameter type signature; the engine validates spec-to-module compatibility at load time.

### 3.1 Trick winners (3 modules)

**`highest_trump_or_led`** — the canonical. Highest trump card if any played; else highest of led suit.
- **Parameters:** none.
- **Used in:** Whist, Sloppy Seconds, Oh Hell, Spades, Euchre.

**`highest_of_led`** — used when no trump exists. Highest card of led suit.
- **Parameters:** none.
- **Used in:** Hearts.

**`special_priority`** — cascade resolution: ordered priority list of conditions, first match wins.
- **Parameters:** `{ priority: string[]; jesters_always_lose: boolean }`. Priority items include `'first_wizard_played'`, `'highest_trump'`, `'highest_of_led_suit'`.
- **Used in:** Wizard. The cascade for Wizard is `['first_wizard_played', 'highest_trump', 'highest_of_led_suit']` with `jesters_always_lose: true`.

### 3.2 Lead constraints (2 modules)

**`forced_first_lead`** — a specific card must lead the first trick of a hand.
- **Parameters:** `{ card: string; hand: number }`. E.g. `{ card: '2C', hand: 1 }`.
- **Used in:** Hearts.

**`lead_locked_until_broken`** — a suit cannot be led until it is "broken" by being played off-suit during a previous trick.
- **Parameters:** `{ suit: SuitId; brokenWhen: 'played_off_suit_following'; exception?: 'only_locked_remaining' }`.
- **Used in:** Hearts (suit: H), Spades (suit: S). The exception clause permits leading the locked suit when it is the only suit remaining in hand.

### 3.3 Scoring per hand (6 modules)

**`tricks_above_book`** — tricks taken minus the book size; negative results clip to zero.
- **Parameters:** `{ bookSize: number; perTeam: boolean }`. Whist uses `bookSize: 6, perTeam: true`.
- **Used in:** Whist.

**`penalty_cards`** — penalty point per card type captured; goal is minimization.
- **Parameters:** `{ cards: Array<{match: 'suit'|'card', value: SuitId|string, points: number}>; target: 'minimize' }`. Hearts uses cards = `[{match:'suit', value:'H', points:1}, {match:'card', value:'QS', points:13}]`.
- **Used in:** Hearts.

**`per_suit_second_place`** — for each suit, identify the player whose captured points-in-suit are second-highest; credit them with the sum of all ranks in that suit (104). Tied first-places result in the suit being skipped.
- **Parameters:** none.
- **Used in:** Sloppy Seconds.

**`exact_bid`** — bonus for hitting bid exactly; flat or proportional miss penalty.
- **Parameters:** `{ ifExact: { base: number; perTrick: number }; ifMiss: 'zero' | { perTrickOff: number } }`. Oh Hell typically uses `{ifExact:{base:10, perTrick:1}, ifMiss:'zero'}`; Wizard uses `{ifExact:{base:20, perTrick:10}, ifMiss:{perTrickOff:-10}}`.
- **Used in:** Oh Hell, Wizard.

**`bid_fulfillment`** — team makes contract → score = multiplier × bid; misses → -multiplier × bid; plus overtricks (bags) at a smaller value.
- **Parameters:** `{ multiplier: number; overtrickValue: number; missPenalty: 'negative_multiplier'; perTeamContract: 'sum_of_partners' }`. Spades uses `{multiplier:10, overtrickValue:1, ...}`.
- **Used in:** Spades.

**`euchre_outcomes`** — lookup table over (maker_team, alone_flag, tricks_taken). Specific values per Euchre standard rules:
- Maker takes 3-4 → +1 to maker team
- Maker takes all 5 (march) → +2 to maker team
- Maker alone takes 3-4 → +1 to maker team
- Maker alone takes all 5 → +4 to maker team
- Defenders take 3+ (euchred) → +2 to defender team
- **Parameters:** none (table is internal).
- **Used in:** Euchre.

### 3.4 Bonuses (5 modules)

**`shoot_the_moon`** — one player takes all penalty cards → that player scores 0, others share the total penalty points.
- **Parameters:** `{ condition: 'one_player_takes_all_penalties'; effect: 'shooter_zero_others_get_total' | 'shooter_subtracts_total' }`.
- **Used in:** Hearts.

**`honors`** — bonus for holding 3 or 4 of A-K-Q-J of trump in one hand.
- **Parameters:** `{ all4: number; threeOf4: number }`. Whist uses `{all4:4, threeOf4:2}`.
- **Used in:** Whist.

**`bag_overflow`** — accumulating overtricks trigger a penalty at threshold.
- **Parameters:** `{ threshold: number; penalty: number; reset: boolean }`. Spades uses `{threshold:10, penalty:-100, reset:true}`.
- **Used in:** Spades.

**`nil_bid`** — player bids 0 tricks; large bonus if exact, large penalty if not.
- **Parameters:** `{ successBonus: number; failPenalty: number; partnerHandling: 'separate' }`. Spades uses `{successBonus:100, failPenalty:-100, partnerHandling:'separate'}`.
- **Used in:** Spades.

**`going_alone`** — maker plays without partner; partner sits the hand. Bonus applies if a march is achieved alone.
- **Parameters:** `{ allowedFor: 'bid_winner'; bonusIfMarch: number }`. Euchre uses `{allowedFor:'bid_winner', bonusIfMarch:4}`.
- **Used in:** Euchre.

### 3.5 Trump rules (kinds, not modules)

Trump determination is a discriminated union of `TrumpRule` kinds rather than a module call. Six kinds cover the seven-game catalog:

- `none` — no trump (Hearts).
- `fixed` — a fixed trump suit, e.g. `{kind:'fixed', suit:'S'}` (Spades).
- `turn_top_of_remainder` — flip the top card of the undealt remainder; its suit becomes trump (Oh Hell, Wizard). Optional `onSpecial` field handles flipped wizards or jesters.
- `turn_dealer_last_card` — dealer flips their last card face-up; its suit becomes trump; the card returns to dealer's hand for play (Whist).
- `two_round_call` — Euchre's two-round trump-calling sequence with an upcard. First round: each player in turn passes or orders up the upcard's suit as trump. If all pass, second round: each player passes or names a different trump suit. Configured by the `bidding` block when used.
- `emergent_breakable` — Sloppy Seconds. No trump initially. The first off-suit card played "breaks" that suit and locks it out of trump. The second different suit broken becomes trump immediately, even mid-trick.

The `emergent_breakable` rule is unique to Sloppy Seconds in this catalog. The engine handles it by tracking the broken-suits state in `GameState.meta.brokenSuits` and updating `GameState.trump` when the second-broken condition fires.

### 3.6 Bidding (3 modules)

**`simple_tricks_per_player`** — each player bids a number of tricks; team contract is the sum of partners' bids.
- **Parameters:** `{ range: [min, max]; perTeamContract: 'sum_of_partners'; specialBids?: Array<{id:'nil', value:0}>; order: 'left_of_dealer' }`.
- **Used in:** Spades.

**`predict_tricks_with_hook`** — each player predicts tricks; the "hook rule" (sometimes called "screw the dealer") forbids the last bidder from bidding such that bids sum to the hand size.
- **Parameters:** `{ range: [0, 'hand_size']; hookRule: boolean; order: 'left_of_dealer' }`.
- **Used in:** Oh Hell, Wizard.

**`two_round_trump_call`** — Euchre's two-round bidding. See `TwoRoundCallParams` interface above.
- **Used in:** Euchre.

---

## 4. Sloppy Seconds as spec

This is the reference implementation. The single canonical expression of Sloppy Seconds in the schema. It is what every other game in the catalog is measured against for cleanliness — if a game's spec is more verbose than this, that signals the format isn't earning its keep on it.

```typescript
import type { GameSpec } from '../engine/spec';

export const sloppySeconds: GameSpec = {
  id: 'sloppy_seconds',
  name: 'Sloppy Seconds',
  family: 'solo',
  players: { count: 4 },

  deck: 'standard52',
  hands: { cardsPer: { kind: 'fixed', n: 13 } },
  phases: ['deal', 'play', 'resolve_hand'],

  trumpRule: { kind: 'emergent_breakable' },
  followSuit: 'required',
  trickWinner: { module: 'highest_trump_or_led' },

  scoring: {
    perHand: { module: 'per_suit_second_place' },
    handFloor: { value: 5, condition: 'if_any_credit' },
  },

  victory: { kind: 'first_to_reach', target: 300 },
};
```

Twenty-three lines. No bidding, no passing, no flip phase. The `emergent_breakable` trump rule and the `per_suit_second_place` scoring module are Sloppy-Seconds-specific within this catalog (no other game uses them) but they fit the schema cleanly without escape hatches.

In production, the spec would be authored as a TypeScript data file (above) or as YAML if a parser layer is added. The engine loads it, validates it against the schema and module catalog at load time, and produces a runnable game.

### Test cases

A canonical regression suite for Sloppy Seconds includes:

- **Trick-resolution edge cases** — twelve scenarios covering lead-only resolution, trump-overrides-lead, multiple-trumps-on-same-trick, off-suit-non-trump-loses, ace-high resolution, and specifically the bug found and fixed in the artifact's v0.5 (`determineWinner` must return the player index, not the plays-array index — the discrepancy caused trick credit to be assigned to the wrong player when seat order and play order differed). All twelve cases pass in the artifact's tested implementation.
- **Hand-floor application** — a player scoring 3 raw points should record 5 in their game total. A player scoring 0 raw points should record 0 (the floor only applies when there is *some* credit).
- **Tied first-place skip** — if two players tie for the most points in a suit, no second-place credit is awarded; the suit is "skipped" entirely. This is the canonical rule from the Cheapass Games rule sheet.
- **Emergent trump activation** — when the second-different-suit-broken condition fires mid-trick, the trump becomes active immediately for the remainder of that trick. Test: A leads ♠, B is void, B plays ♥. B has now broken hearts. C is void of spades, plays ♦. Diamonds is now broken (different suit from hearts), so trump is set to ♦ immediately. D's play is evaluated under the new trump rule. If D plays a low ♦, D wins despite ♠ being led.
- **200-hand random-vs-three-bots tournament** — the random player should win approximately 25% of hands against three identical heuristic bots. Significant deviation indicates a trick-logic bug.

These constitute the engine's correctness suite for the reference game. Subsequent games (Hearts, Whist, Oh Hell, Spades, Wizard, Euchre) need analogous suites; the work is bounded but not trivial.

### The shipped artifact (Trystero v2.5)

The reference games are already shipped, in single-file React form, as Trystero v2.5 — playable, themed (night and light), with **four games** (Sloppy Seconds, Whist, Oh Hell, Hearts) and **six bot strategies** (Random, Saboteur, Tactician, Specialist, Forecaster, Strategist), tournament mode (animated Run 10/50/200 plus fast-batched Run 1000), observation mode, and a Pynchon-named bot pool. The artifact serves as the engine's first concrete proof: every spec field, every module, and every phase pattern in this document has a working analog in the v2.x codebase. The Hearts addition (with its lead restriction, low-score-wins inversion, shoot-the-moon detection, and 2♣-leads-first lifecycle hook) is direct evidence that the registry seam supports the lifecycle generalizations claimed for Stage 4. Porting from the artifact's monolithic React file to the engine's modular TypeScript layout is translation work, not redesign work.

The v2.5 closure pass produced a fully mode-aware UI: per-game Welcome modal entries (with the muted post horn, the W.A.S.T.E. tagline, mode-specific intro paragraphs, and three concept cards each), per-game scoreboards, per-game HandSummary breakdowns (including shoot-the-moon callout for Hearts), and a "bot reasoning peek" toggle that surfaces the Strategist's top-N candidate moves with visit counts and reward estimates. These resolve the first-impression and brand-presence questions for the artifact across all four games.

---

## 5. Phase plan

The build proceeds in three phases, each gated on the previous one shipping cleanly.

### Phase A — Foundation (4 games, complexity 2-3) [v2.5: largely shipped]

These four prove the platform. Each spec is 25–40 lines. The engine validates that the architecture works under load.

- **Whist** — establishes the engine: deal, play, score, victory loop. The simplest possible competitive trick-taker. If Whist doesn't run cleanly, the engine is wrong. (Complexity 2.) **Shipped in v2.0.**
- **Hearts** — adds pass phase, two lead constraints (`forced_first_lead` for 2♣ on hand 1, `lead_locked_until_broken` for hearts), `penalty_cards` scoring, and the `shoot_the_moon` bonus. Massive audience win. (Complexity 3.) **Alpha shipped in v2.5 — lead constraints, scoring, shoot-the-moon working; passing phase deferred.**
- **Sloppy Seconds** — already running in the artifact. Adds the `emergent_breakable` trump rule and the `per_suit_second_place` scoring module. (Complexity 3.) **Shipped in v1.0.**
- **Oh Hell** — adds variable hand size, `predict_tricks_with_hook` bidding, and `exact_bid` scoring. (Complexity 3.) **Shipped in v2.0; hook rule deferred; Monte Carlo bid optimization added in v2.5.**

**Gate criteria for Phase A completion:** all four games run end-to-end against bots (heuristic + lookahead). Each game has a regression suite that passes. A 100-hand tournament run for each game completes without engine errors. Hot-seat / pass-and-play multiplayer works. *Status (v2.5): the four games run end-to-end against six bot strategies including Strategist (IS-MCTS); 1000-hand fast-batched tournaments complete without errors for all four games; the regression suite is in-artifact empirical comparison rather than a formal test harness; pass-and-play awaits Stage 2.*

**Estimated effort:** 2-3 months of focused work with Claude Code as primary executor and human review. *In practice the work happened collaboratively with Claude over a longer period of part-time iteration, with the empirical bot ladder and the Hearts addition being the v2.5 capstones.*

### Phase B — Partnerships and special cards (2 games, complexity 4)

- **Spades** — first partnership game. Validates team-aware scoring, bag accumulation across hands, nil bid handling. Adds `simple_tricks_per_player` bidding, `bid_fulfillment` scoring, `bag_overflow` and `nil_bid` bonuses. (Complexity 4.)
- **Wizard** — reuses 80% of Oh Hell. Adds the `wizard60` deck preset, the `special_priority` trick-winner module, and the trump-flip-special-handling for wizards (dealer chooses trump) and jesters (no trump). (Complexity 4.)

**Gate criteria for Phase B completion:** both games run end-to-end against partnership-aware bots. Spades scoring including bags and nil bids verified across multi-hand games. Wizard's special-card cascade resolves correctly in all permutations (multiple wizards in a trick, jester-led tricks, flipped-wizard-trump-choice scenarios).

**Estimated effort:** 1 month.

### Phase C — Stretch goal (1 game, complexity 5)

- **Euchre** — partnership reuse from Spades, but the bowers system is real new infrastructure. Adds `euchre24` deck preset with `whenTrump` rank reordering, `two_round_trump_call` bidding, `going_alone` bonus, `euchre_outcomes` scoring. The bower mechanic (left bower = J of same color counts as trump for both follow-suit and trick-winning purposes) is the most mechanically interesting addition in the catalog. (Complexity 5.)

**Gate criteria for Phase C completion:** Euchre runs end-to-end. Bowers behave correctly in all relevant scenarios (left bower follows as trump, ranks above all non-bower trumps, can win against a printed-trump-suit lead). Going-alone bonuses apply correctly. Stick-the-dealer variant configurable.

**Estimated effort:** 2-4 weeks.

### Phase D — Pitch family expansion (optional, ~10 games)

If after Phase C there is real user demand for additional games, the cheapest expansion target is the Pitch family — Pitch, Auction Pitch, Setback, All Fours, Seven Up, Pedro, Cinch, Auction 45s, Forty-Five, Spoil Five, Don, Kaiser, and several regional variants. These all share a "bid-for-trump-naming, then score for specific captured cards plus card-point majority" structure that requires one new scoring module (`pitch_points`) plus minor parameterization extensions (custom card-point values, target-threshold scoring mode).

**Estimated effort:** 1-2 months for the module plus the ten-ish games as data files.

This is the only phase deferred to "demand-driven." Phase E (trick-and-draw infrastructure for Briscola, Schnapsen, etc.), Phase F (meld system for Pinochle, Belote), Phase G (multi-contract for Skat, Solo Whist), and Phase H (cooperative + missions for The Crew) are explicitly out of scope until and unless a strong strategic reason emerges.

### Stop points

After each phase, the question is whether to continue to the next or stop. The criteria are:

- **After Phase A:** are there real users playing the four games? If not, the architecture stands as the design artifact and the work is complete. If yes, proceed to Phase B.
- **After Phase B:** is anyone asking for Euchre? If not, six games is a defensible final scope. If yes, proceed to Phase C.
- **After Phase C:** is there demand for any specific Pitch-family game (Pitch, Setback, All Fours, etc.)? If not, the seven-game catalog is the final scope. If yes, scope Phase D.
- **After Phase D:** stop. Beyond this point, every additional phase requires committing to a new infrastructure subsystem with cost roughly equal to all previous phases combined.

This phased gating prevents the classic "build everything because we can" trap. The schema generalizes; the implementations are demand-driven.

---

## 6. Sixty-seven-game leverage analysis

The argument: the seven-game schema, with one additional scoring module added in Phase D, supports approximately sixty-seven trick-taking games as parameter variations and family members rather than new implementations.

This section is the argument's evidence. It is organized by game family — collections of games that share mechanical DNA and therefore share most of their schema content.

### 6.1 Hearts family — penalty-card trick-avoidance games

All inherit Hearts' structure: no trump (or sometimes no contract), `lead_locked_until_broken`, `penalty_cards` scoring with different cards and values. Variations are pure parameter changes.

| Game | Region | Fit | Parameter change |
|---|---|---|---|
| Hearts | Global | drop-in | reference |
| Black Maria | UK | drop-in | passing rotation differs |
| Spot Hearts | US | trivial | hearts score by rank, not 1-each |
| Omnibus Hearts | US | trivial | adds 10♦ as -10 (beneficial) |
| Pink Lady | UK | trivial | Q♥ also penalty |
| Polignac | France (1700s) | drop-in | jacks penalty instead of hearts |
| Slobberhannes | Germany | trivial | J♣ + first trick + last trick penalties |
| Knaves | UK | drop-in | jacks penalty + per-player marked card |
| Hooligan Hearts | US | drop-in | penalty tweaks |
| Cancellation Hearts | US (6-7p) | borderline | two decks; identical-card ties cancel |

**Subtotal: ~10 games.** Any "avoid these specific cards" trick-taking game is essentially data on top of Hearts.

### 6.2 Whist family — straightforward trick-counting partnerships

These all use `tricks_above_book` or `bid_fulfillment` scoring with various trump-determination rules. Whist itself is the cheapest game in the schema; descendants pile on small additions.

| Game | Region | Fit | Notes |
|---|---|---|---|
| Whist (English) | UK | drop-in | reference |
| Long Whist / Short Whist | UK | drop-in | victory target differs |
| Bid Whist | US (esp. Black American) | trivial | bidding for tricks + denomination + uptown/downtown |
| Norwegian Whist | Norway | trivial | "grand" or "nullo" contract modes |
| Romanian Whist | Romania | drop-in | predict-tricks, partnership |
| Knockout Whist | UK | trivial | shrinking hand schedule + elimination |
| Sergeant Major (3-5-8) | UK military | trivial | 3 players with fixed targets |
| Russian Whist (Vint) | Russia | drop-in | rotating deal |
| Israeli Whist | Israel | trivial | bidding for trump + tricks |
| Dummy Whist | UK | borderline | needs dummy-hand support |

**Subtotal: ~9 games.** (Solo Whist has 5 contract types and is excluded as complexity 6+.)

### 6.3 Spades and named-trump-bidding family

| Game | Region | Fit | Notes |
|---|---|---|---|
| Spades | US | drop-in | reference |
| Whiz Spades | US | drop-in | bid forced to spade count or zero |
| Suicide Spades | US | drop-in | one partner must bid nil |
| Mirror Spades | US | drop-in | bid forced to spade count |
| Solo Spades (3p) | US | drop-in | minor adjustment |
| Tarneeb | Middle East | trivial | bidder names trump (any suit) |
| Hokm / Court Piece | Iran/Pakistan | trivial | trump declared by partner of dealer after partial deal |
| Twenty-Eight (28) | South Asia | trivial | 32-card deck, point-trick + bid for points |
| Twenty-Nine (29) | South Asia | trivial | variant of 28 |
| Mendikot | India | drop-in | capture all four 10s wins |

**Subtotal: ~10 games.**

### 6.4 Oh Hell / predict-tricks family

The cheapest expansion family. Oh Hell's `predict_tricks_with_hook` plus variable hand size handles a huge swath. Wizard adds `special_priority` which then powers more.

| Game | Region | Fit | Notes |
|---|---|---|---|
| Oh Hell / Oh Pshaw | UK/US | drop-in | reference |
| Up and Down the River | US | drop-in | same family |
| Blackout / Nomination Whist | UK | drop-in | same family |
| Wizard | US (commercial) | drop-in | reference |
| Tricky Wizards | US | drop-in | Wizard variant |
| Rage | US (commercial) | trivial | adds Rage card and Mad Wizard |
| Skull King | Commercial | borderline | Wizard family + Pirates, Mermaids, Tigress |
| Estimation | Levant (Egypt/Lebanon) | trivial | exact-tricks bid with constraint |
| Dealer's Dilemma | Modern | trivial | precise-bid 3-player |
| Boast or Nothing | Modern | trivial | bid "boast N" or "nothing" |
| 99 (Parlett) | UK (1968) | trivial | discard-cards bid |
| Fipsen | Germany | drop-in | simple ancestor |

**Subtotal: ~12 games.**

### 6.5 Pitch / All Fours family

This is the family that requires Phase D's `pitch_points` scoring module. With that one module added, the entire family unlocks.

| Game | Region | Fit | Notes |
|---|---|---|---|
| Auction Pitch / Setback / Smear | US | trivial | with pitch_points module |
| Pitch (Bid Pitch, Cinch) | US | trivial | varying bid ceilings |
| All Fours / Seven Up | England (1600s) | drop-in | the original ancestor |
| Pedro | US | trivial | adds 5 of trump named-card |
| Cinch (Razzle Dazzle, High Five) | US | trivial | adds Right/Left Pedros |
| Hi-Lo-Jack | US | drop-in | simpler Pitch variant |
| Auction 45s | Ireland/Atlantic Canada | trivial | weird trump rank order |
| Forty-Five | Ireland | drop-in | same family as 45s |
| Twenty-Five (Spoil Five) | Ireland | trivial | cousin with 5-card hands |
| Don | Wales | drop-in | Welsh cousin |
| Kaiser | Saskatchewan | trivial | bid for points; specific cards score |

**Subtotal: ~10 games.** (California Jack excluded for trick-and-draw mechanic.)

### 6.6 Euchre family

| Game | Region | Fit | Notes |
|---|---|---|---|
| Euchre | US/UK/Canada/Australia | drop-in | reference |
| Bid Euchre / Pepper / Hasenpfeffer | US | trivial | adds bidding (3-7 tricks) |
| Five Hundred Euchre | US | drop-in | variant scoring (not the same as 500) |
| Buck Euchre / Dirty Clubs | US | drop-in | solo (no partnerships) |
| Stick the Dealer Euchre | US/Canada | drop-in | parameter on `ifAllPass` |
| Six-Handed Euchre | US | drop-in | 6 players in 3 partnerships of 2 |

**Subtotal: ~6 games.**

### 6.7 Sloppy Seconds family

| Game | Fit | Notes |
|---|---|---|
| Sloppy Seconds | drop-in | reference |
| Extra Sloppy Seconds | drop-in | future variant: predict-position bidding, Sloppy Thirds suit, shutout bonus, etc. |

**Subtotal: 2 games.**

### 6.8 Modern designer games that fit

| Game | Designer | Fit | Notes |
|---|---|---|---|
| Yokai Septet | Muneyuki Yokouchi | trivial | partnership; capture 7 of trump; named-card-target scoring |
| Sticheln / Stick 'em | Klaus Palesch | trivial | custom 6-suit deck; pain-suit declaration |
| For Northwood! | modern | borderline | solo trick-taker with target tricks |
| Magic Trick | Chris Wray | borderline | hidden hands; some custom info-asymmetry |
| Splitter | Stefan Nikolic | trivial | recent Trickster's Table addition |

**Subtotal: ~5 games.**

### 6.9 Special card-point capture games

| Game | Region | Fit | Notes |
|---|---|---|---|
| Botifarra | Catalonia | trivial | 4-player partnership; target 36 card-points |
| Madrasso | Italy (Veneto) | trivial | 4-player partnership card-point capture |
| Tressette (no signaling) | Italy | borderline | partnership; partner-signaling stripped |
| Watten | Bavaria/Tyrol | borderline | strange "Critti" rules |
| Polish Whist (Kop) | Poland | drop-in | Hearts variant |

**Subtotal: ~5 games.**

### 6.10 The cumulative tally

| Family | Games |
|---|---|
| Hearts | 10 |
| Whist | 9 |
| Spades / named-trump | 10 |
| Oh Hell / predict-tricks | 12 |
| Pitch / All Fours | 10 |
| Euchre | 6 |
| Sloppy Seconds | 2 |
| Modern designers | 5 |
| Card-point captures | 5 |
| **Total** | **~69 games** |

The schema supports approximately seventy trick-taking games as parameter variations or family members of the seven core implementations. Some are direct drop-ins (no schema or module changes); others need trivial parameter additions; a small number are borderline and would push the schema if added.

The honest qualifications:

- Some "drop-ins" are abstract counts of regional variants. Knockout Whist counts as a Whist variant; in practice it has its own rule sheet that needs verification.
- Bot strategies are not free. Each game needs a competent bot to be playable for a single human; this is approximately as much work per game as the rules implementation, sometimes more.
- UI variations are not free. Hearts needs a pass-cards interface; Euchre needs alone declarations; Wizard needs a hand-size schedule display. Each is small but cumulative.
- Rule verification per game is real work. The above table is a *preliminary* fit assessment; some entries would graduate to "unfit" upon careful reading of canonical rules.

That said: the leverage is real. Seven implementations open the door to ~57 games via parameter tweaks. Phase D's one additional scoring module opens another ~10. **The architecture-level leverage is roughly 8-10× games per implementation**, which is the substrate-vs-surface argument empirically.

### 6.11 What is excluded and why

Briefly cataloged for completeness:

- **Trick-and-draw games** (Briscola, Schnapsen, Sixty-Six, Bezique, German Whist, Piquet) — require phase-loop infrastructure for hand replenishment.
- **Meld-phase games** (Pinochle, Belote, Klabberjass, Klaverjas, Tute, Tysiacha, Mariáš) — require declaration-phase infrastructure with parameterized meld matchers.
- **Multi-contract games** (Bridge, Skat, Préférence, Solo, Schafkopf, Solo Whist) — require a contract-typing system with polymorphic contract objects.
- **Cooperative games** (The Crew, The Crew Mission Deep Sea, future cooperative trick-takers) — require a cooperative game family with mission systems and communication actions.
- **Quantum-card games** (Cat in the Box) — require deferred-card-identity infrastructure.
- **Tarot-deck games** (French Tarot, German Tarock, Italian Tarocchi) — require separate-trump-suit-line infrastructure plus the Excuse card.
- **Climbing games** (Tichu, Big Two, Dou Dizhu, President / Asshole) — adjacent genre; the trick-taking mechanic is incidental rather than central.
- **Hidden / emergent partnership games** (Sheepshead, Doppelkopf) — require partnership-emergence infrastructure.

Each exclusion represents real infrastructure investment that has been deliberately not committed to. Each is a possible future expansion if and when the platform reaches a point where the additional games justify the build.

---

## 7. Open decisions

The following questions are deliberately deferred. Each is documented so that the implementation team (human or AI) knows what to ask and what to decide when the time comes.

### 7.1 Per-game bot strategies

Each game in the catalog needs at least three bot strategies (random baseline, heuristic, lookahead/Monte Carlo), and ideally per-game variations of each. As of v2.5, four games have working bot ladders (Sloppy Seconds, Whist, Oh Hell, Hearts) — though Whist and Oh Hell currently route Tactician and Specialist to identical play logic, since the Specialist's two-suit commitment is a Sloppy Seconds-specific concept. Hearts has dedicated Tactician/Saboteur/Forecaster implementations because its inverted objective requires entirely different play logic. Open questions:

- **Hearts:** does the heuristic bot avoid taking hearts greedily, or does it consider shoot-the-moon attempts opportunistically? At what hand state should it switch to shoot-the-moon mode?
- **Spades:** how does the heuristic bot decide whether to bid nil? How does it support a partner's nil bid? How does it account for accumulated bags?
- **Wizard:** how does the heuristic bot bid given trump and hand composition? How does it handle special cards in tricks (when to play wizards aggressively vs defensively)?
- **Euchre:** when to call alone? Bid Euchre adds further bidding decisions.
- **Oh Hell:** the hook rule creates an end-game dynamic where the last bidder is constrained; bots need to model this.

A plausible direction: implement the heuristic for each game as a parameterized rule-based agent (similar to Sloppy Seconds' v1 heuristic), then layer Monte Carlo rollouts using a simulation that respects the game's rules. The lookahead from Sloppy Seconds (determinization + simulation + best-action selection) is engine-generic and should reuse cleanly.

### 7.2 Multiplayer architecture details

Stage 3 of the broader Trystero plan is online multiplayer via Cloudflare Workers + Durable Objects. The high-level architecture is decided (server-authoritative game state, WebSocket connections per room, room codes for joining); the detailed open questions:

- **Reconnection handling:** if a player disconnects mid-hand, how long do partners wait? Is there a timeout-with-bot-replacement mode?
- **Spectator support:** can non-players observe a game? Does that match the artifact's observation mode?
- **Persistence:** are completed games stored? Can a player resume an interrupted game later?
- **Authentication:** anonymous play or accounts? Trade-off between friction and personalization.
- **Matchmaking:** open public games or invite-only rooms?

### 7.3 Settings persistence

The artifact has no localStorage (Claude artifact restriction). The real platform needs to persist user settings (theme preference, bot speed, target score, seat strategies, show-all-hands flag) across sessions. Decision needed: localStorage only, or sync to a user account?

### 7.4 Brand expansion

The Pynchon brand is established for Trystero. The v2.5 artifact resolves the first-impression question for all four shipped games — every game has its own Welcome modal entry (with the muted post horn, the W.A.S.T.E. tagline, mode-specific intro paragraph, three numbered concept cards, and a Pynchon credit) giving every new player a 30-second introduction to both the game and the brand. As the catalog expands further, the question is whether subsequent games inherit the same Welcome treatment by default (likely yes) or each gets bespoke framing (likely no). Hearts as "Hearts" is fine; "Trystero · Hearts" is also fine. The decision affects how the platform presents itself to a user looking for a specific game.

A related question: when a player loads Trystero for the first time in the multi-game era, do they see Sloppy Seconds by default (the artifact's choice), or a game-selection screen? The artifact's Welcome modal serves as one possible template — a single brand-forward landing per game — but a multi-game home page is also coherent.

### 7.5 Mobile and tablet UX

The artifact is desktop-only by design (artifact constraints). The real platform should support mobile and tablet. The card-row layout, hand-bar layout, and modal sizing all need responsive variants. The bot-panel positioning on the felt does not work on narrow screens.

### 7.6 Audio

The artifact stubs out audio code (the Audio settings tab is removed but the code is preserved). Decision deferred: what would Trystero sound like? Card placement, trick resolution, win/lose feedback. There is an obvious crossover with Laszlo Jamf — a Trystero ambient soundtrack would be on-brand and could be a meaningful aesthetic differentiator from Trickster's Table (which is silent).

### 7.7 The Extra Sloppy Seconds variant

Sloppy Seconds is a Cheapass Games title; Peter Schell (the designer) is presumably reachable. An Extra Sloppy Seconds variant — predict-position bidding, Sloppy Thirds for one designated suit, shutout bonus, renege-on-trump — is plausible and would be the platform's first original contribution to the trick-taking canon. Decision deferred until the platform has enough usage to warrant a variant.

### 7.8 What gets published openly

The schema, module catalog, and Sloppy Seconds spec are publishable as a design artifact regardless of whether the implementation ever ships. Decision: publish the design document on GitHub alongside the artifact when ready, or hold until Phase A ships? Holding lets the design document be illustrated by a working implementation; publishing now frames the conversation while the design is fresh.

---

## 8. References and prior art

This section credits the work that informs Trystero's architecture and acknowledges what already exists.

### 8.1 Trickster's Table

**Repo / app:** github.com/dbravender/magictrick (illustrative; full app is a private codebase) · iOS and Android.

Dan Bravender's mobile app is the closest existing product. It contains approximately thirty modern designer trick-takers (Magic Trick by Chris Wray, Cat in the Box by Muneyuki Yokouchi, Yokai Septet by Muneyuki Yokouchi, Stick 'em, Boast or Nothing, Splitter by Stefan Nikolic, and others) with reinforcement-learning AI trained per-game. The app is funded by Patreon and Ko-fi, with 50% of donations shared with game designers.

The crucial difference: each game in Trickster's Table is hand-coded as a bespoke Dart engine. There is no shared rules format. The released `magictrick` repository (Dan's reference implementation of Magic Trick) confirms this — Magic Trick is a hand-written `Game` class implementing a `GameState` interface, with its own move generators, encoders, and scoring.

Trickster's Table proves the audience for modern trick-takers exists and is willing to support designers. It does *not* refute the architectural argument — that a unified engine could serve the same audience with less per-game effort.

### 8.2 Ludii

**Paper:** Soemers, Piette, Stephenson, Browne (2022). "The Ludii Game Description Language is Universal." arXiv:2205.00451.

**Project:** ludii.games — Maastricht University.

Ludii is the major academic Game Description Language project. It uses "ludemes" (modular rule units) to construct game descriptions. A 2025 paper from Université catholique de Louvain (Eric Piette et al.) extended Ludii specifically to card games. Ludii was formally proven universal — capable of representing any finite, deterministic, fully observable extensive-form game — and the 2022 paper extended this to non-deterministic and imperfect-information games as well.

Ludii is the right reference for "universal description of games." It is also the right reference for *why universality has costs*: Ludii descriptions are verbose and learning-curve-intensive. Trystero deliberately specializes in trick-taking and trades universality for compactness within that specialty.

### 8.3 General Game Description Languages

**Paper:** Genesereth, Love, Pell (2005). "General Game Playing: Overview of the AAAI Competition." AI Magazine.

The Stanford GDL (S-GDL) is the original GDL that founded the General Game Playing research field. It is logic-based (Datalog), highly verbose, and primarily of historical interest at this point. Most subsequent work (Ludii, Regular Boardgames, Ludax) has moved toward more developer-friendly representations.

### 8.4 OpenSpiel

**Paper:** Lanctot et al. (2019). "OpenSpiel: A Framework for Reinforcement Learning in Games." arXiv:1908.09453.

DeepMind's OpenSpiel takes a code-centric approach — games are subclasses of `Game` written directly in C++/Python rather than expressed in a description language. Optimized for RL training. Cited here as a contrast: OpenSpiel sacrifices structural reasoning about rules in favor of execution speed. Trystero's data-driven approach is closer to Ludii's spirit than OpenSpiel's.

### 8.5 boardgame.io

**Project:** boardgame.io — open source.

A general-purpose JavaScript framework for turn-based games. Provides state management, multiplayer, and AI hooks. Not specific to trick-taking; each game still hand-codes its rules. Useful as a general framework reference; the Trystero Stage 3 multiplayer architecture (Cloudflare Workers + Durable Objects) plays a role similar to what boardgame.io provides on Node.js.

### 8.6 cards-ts

**Repo:** github.com/johnameyer/cards-ts.

A TypeScript framework for card games with bot support. Includes Hearts and Euchre. Single-implementation-per-game model; not a generalized rules format. Useful precedent for "TypeScript card game framework" but does not solve the substrate problem.

### 8.7 Pynchon, Thomas

**Novels referenced in the brand:**
- *V.* (1963) — the Stencil and Profane stories; minor character pool.
- *The Crying of Lot 49* (1966) — Trystero, the muted post horn, W.A.S.T.E., Oedipa Maas.
- *Gravity's Rainbow* (1973) — Slothrop, Pirate, Pökler, Pudding, Mexico, Säure Bummer, Geli Tripping, and others.
- *Vineland* (1990) — Frenesi, Prairie, Zoyd Wheeler.
- *Mason & Dixon* (1997) — Wicks Cherrycoke.
- *Against the Day* (2006) — Yashmeen Halfcourt, Cyprian Latewood, Webb Traverse, Padzhitnoff, Werfner, Scarsdale Vibe, Lindsay Noseworth, Miles Blundell, Chick Counterfly, Darby Suckling, Merle Rideout.
- *Inherent Vice* (2009) — Doc Sportello, Bigfoot Bjornsen, Mickey Wolfmann, Coy Harlingen, Sortilège.
- *Bleeding Edge* (2013) — Maxine Tarnow.

The forty-four-name pool draws from across the corpus. The platform's name and brand mark reference *Lot 49* specifically, but the bot identities draw the wider net.

### 8.8 Cheapass Games

**Designer:** Peter Schell.

**Game:** Sloppy Seconds. Originally published by Cheapass Games (James Ernest's small-press publisher). The rules sheet for Sloppy Seconds is the canonical specification. Permission for digital implementation is a question for the Project 1 implementation phase; the design document is preliminary work and does not require it.

---

## Document end

This document is version 1, dated May 2026. It captures the design of Trystero as of the conclusion of the conceptual-design phase. Subsequent versions will incorporate decisions made during implementation.

The document has three logical readers: an implementer (who needs Sections 2–5), an essayist (who needs Sections 1, 5, 6), and a design reviewer (who needs all of it). The implementer's path through the document is faster than the others'; the design reviewer's path is slower; the essayist needs to translate, not transcribe.

The implementation is the proof. The schema is the substrate. The seven games are the table. Whether Trystero ever has paying users is a separate question from whether the architecture is sound — and the architecture, this document argues, is sound.

*we await silent tristero's empire*

