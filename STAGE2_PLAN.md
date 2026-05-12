# Stage 2 plan — TypeScript engine port

This document tracks the port from the v3.0 single-file React artifact to a real TypeScript engine. It cross-references [`artifact/PROJECT.md`](./artifact/PROJECT.md) (the project log) and the code-review feedback that kicked off this stage.

## What "Stage 2" means

From the v3.0 README:

> Real repo, TypeScript engine, pass-and-play and hot-seat for local multiplayer. Persistence via localStorage. Handoff to Claude Code. The single-file artifact has validated every architectural decision; porting is translation work, and the registry abstraction makes the port straightforward.

The code-review pushed back on "porting is translation work." Several known weaknesses in the v3.0 artifact would carry forward if ported line-for-line:

1. **`simulateHandWithPolicy` duplicates trick resolution** (PROJECT.md bug B7).
2. **Game-mode strings leak into engine code** (`s.gameMode === 'sloppySeconds'`, B19).
3. **`gameMode` threading is inconsistent** (B6: `pickCard` takes it as arg, `pickBid` reads from state — three Wizard functions silently mis-routed).
4. **Registry has 23 fields growing ad-hoc** with 10+ optional/conditional.
5. **Phase model is hardcoded** — five phases as a string field, no pipeline.

Stage 2 is therefore not a translation. It is a refactor whose goal is to remove these foot-guns before Spades / Euchre / Pinochle land. The five v3.0 games are the proof-set: if the new engine handles all five with the same empirical baselines, the abstractions hold.

## What this commit ships

### Architecture decisions

- **`GameDef` is immutable; the engine takes a def parameter and never branches on game identity.** All game-specific logic is reached through the def's composed modules. There are zero occurrences of `gameMode === 'sloppySeconds'` (or any other game string) in `src/core/`.
- **`HandPhase` is a discriminated union, not a string field.** Each phase variant carries its own shape: `bidding` has `bidder` / `bids` / `hookForbidden`; `passing` has `pass.direction` / `pass.selections`; `playing` has `trick` / `currentPlayer` / `tricksPlayed`; `scoring` carries the result. The compiler enforces phase-correct field access.
- **`Move` is a tagged union** — `bid | passSelect | play` — so the engine has one entry point (`applyMove`) across all phases.
- **Composable modules.** Legal moves, scoring, and trick winners are composed from small named pieces (`mustFollowLead`, `cannotLeadHeartsUntilBroken`, `ohHellBidPayoff`, `secondPlaceSuitPoints`, …). Each is one short function. A game def picks and composes; the engine never sees them individually.
- **Seeded PRNG.** `mulberry32` everywhere in core. Tests are fully deterministic; `Math.random` is banned outside of `unseededPrng()` at the application boundary.
- **Strict TypeScript.** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`. All five games declared via the modules with zero `any`.

### Games (declarative, in module-composition form)

| Game           | LOC | Modules used                                                                          |
|----------------|-----|---------------------------------------------------------------------------------------|
| Sloppy Seconds | 75  | `STANDARD_52` · `mustFollowLead` · `leftOfDealer` · `secondPlaceSuitPoints` · `minimumFloor` |
| Whist          | 50  | `STANDARD_52` · `mustFollowLead` · `leftOfDealer` · `trickCount`                       |
| Oh Hell        | 65  | `STANDARD_52` · `mustFollowLead` · `leftOfDealer` · `ohHellBidPayoff` · bidding w/ hook |
| Hearts         | 90  | `STANDARD_52` · `mustLeadTwoOfClubsFirstTrick` ∧ `mustFollowLead` ∧ `cannotLeadHeartsUntilBroken` · `holderOfTwoOfClubs` · `heartsPoints` · passing |
| Wizard         | 80  | `WIZARD_60` · `mustFollowLeadOrSpecial` · `leftOfDealer` · `wizardBidPayoff` · bidding (no hook) |

Adding a sixth non-partnership game is mostly the same shape: pick a deck, pick legal-move rules, pick a scoring pipeline, declare phases.

### Bots

Five strategies ported:

- **Random.** Uniform legal pick / uniform bid / uniform pass selection. Hook-aware bidding (skips the dealer's forbidden value).
- **Saboteur.** Game-aware adversarial floor. SS: argmin of Tactician's per-card score (shares `ssLeadScore`/`ssFollowScore` with Tactician — no code duplication). Trick-maximize: always lowest rank. Hearts: greedy point-taker. Bids extreme values; passes Tactician-style (FE-3 from PROJECT.md — inverse-pass enables moon-shoots).
- **Tactician.** Memory-aware heuristic. Dispatches on `def.tacticianStyle` (`'suitPointsSecond'` / `'trickMaximize'` / `'pointAvoidance'`). One implementation, three archetypes; replaces v3.0's three near-duplicate functions.
- **Specialist.** SS two-suit commitment with memory-aware viable-target filtering; defers to Tactician outside SS.
- **Forecaster.** Monte-Carlo lookahead. For each legal card: K determinizations × full-hand simulation with Tactician policy × reward from def's scoring pipeline. Includes MC bid optimizer for Oh Hell / Wizard via `def.bidding.payoff` and MC pass-eval for Hearts (adversarial pass-modeling — opponents pass via Tactician on their determinized hands).

### Infrastructure

- **`modules/determinize.ts`** — void-respecting determinization. Sorts opponents by void count desc; fills the most constrained first; retries up to 4× before unconstrained fallback. Wizard specials are exempt from void filters (they're always legal off any suit).
- **`modules/simulator.ts`** — `simulateToScoring(def, state, policies)`. **Drives `applyMove` with policy calls; zero duplication of trick resolution or phase logic.** This is the v3.0 review-finding (B7, simulator dedup) closed.
- **`modules/ssScoring.ts`** — `ssLeadScore` / `ssFollowScore` extracted from Tactician so Saboteur consumes the same scorers via argmin.
- **`BiddingProtocol.payoff(tricks, bid)`** — pure function on the def; the MC bid optimizer evaluates candidate bids without re-running the scoring pipeline.

### Tests

118 tests, 10 files, all passing. Coverage:

- Deck composition (STANDARD_52, WIZARD_60, Pinochle-shaped doubles)
- Trick resolution (wizard precedence, jester-led, effective lead, all-jesters fallback)
- All five scoring pipelines, including shoot-the-moon and hook-rule miss
- Hearts legal moves (2♣ first-trick, hearts-broken)
- Wizard legal moves (specials-always-legal, jester-led-then-fixed)
- Table memory inference (with the post-v3.0 special-card skip)
- End-to-end hand completion per game
- Smoke: every game × every bot × 25 hands, no exceptions (5 × 5 × 25 = 625 hands)
- Determinize: hand sizes preserved, voids respected, Wizard specials, Hearts passing-phase determinization
- Simulator: reaches scoring from initial state, all cards consumed, idempotent at scoring
- Bot strength: Tactician beats Random in every game (≥35%); Saboteur loses to Tactician (≤18%); Forecaster beats Random in Whist (≥35%)

## What's deferred — and why

### Strategist (IS-MCTS)

The biggest deferred piece. Requires:

- **Tree-node type** (immutable; UCB1 picks via `def.mctsRewardScale` and `def.negativeScoreShift`).
- **Determinization on every iteration**, not once per turn (this is the "IS" in IS-MCTS).
- **Tree reuse across plays within a hand** (v3.0:2800–2815).
- **Reward function** that knows about `lowScoreWins` (Hearts: `scale - raw`) and `negativeScoreShift` (Wizard: `raw + shift`).

The reward-shape metadata is already on `GameDef` (`lowScoreWins`, `mctsRewardScale`, `negativeScoreShift`) so the Strategist will not need to branch on game identity. This is one of the architectural prerequisites the current commit lands.

**Validation target (from artifact/PROJECT.md §9):** Strategist vs. 3×Tactician should hit:
- SS ~52%, Whist ~29%, Oh Hell ~44%, Hearts ~27%, Wizard ~46%
- All within ±3pp at N=1000.

If any baseline regresses by more than 3pp, that's a bug in either the port or the abstraction. Both warrant investigation before more games land.

### UI

Not in scope for Stage 2 engine port. The current `src/` exports a clean API (`dealHand`, `applyMove`, `finalizeHand`, `makeMatch`, plus the bots and game registry) that a React/Vue/Svelte front-end can drive without engine modifications.

Pass-and-play and persistence (the original Stage 2 deliverables) become trivial once the UI lands — `MatchState` and `HandState` are both serializable.

## Specific concerns from the code review, and how they're addressed

| Concern | Resolution |
|---|---|
| **Two simulators drifted apart (B7, simulator dedup)** | One engine. `applyMove` is the sole reducer. The future Forecaster simulator drives `applyMove` with bot moves; it doesn't re-implement trick resolution. |
| **Game-mode strings leak into engine** | `src/core/` contains zero references to game ids. `applyMove` takes `(def, state, move)` and routes through the def's modules. |
| **`gameMode` threading inconsistency (B6)** | `GameDef` is carried as a parameter to every entry point. There's no `gameMode` field at all — it would be redundant. The compiler enforces this. |
| **Registry growing ad-hoc** | Registry split: `GameDef` is the immutable definition (rules, scoring, phase sequence); state lives elsewhere. Each game is a `GameDef` literal. UI metadata (themes, etc.) will live separately when the UI lands. |
| **Phase model hardcoded** | `HandPhase` is a discriminated union. `phaseSequence` is a per-def array. The engine walks it. New phase kinds (meld, declare, exchange) can be added as union variants without engine surgery. |
| **Saboteur duplicates Tactician scoring** | Saboteur is deferred; when it lands, it'll consume `scoreCard(...)` (TBD) and negate. |
| **No bot-strength regression test** | `tests/botStrength.test.ts` runs Tactician vs. Random on every game and asserts win-share thresholds. The full Strategist-vs-Tactician ladder lands with Strategist. |

## How to continue this work

The next session should pick one of:

1. **Saboteur + Specialist + Forecaster.** ~3-4 hours of focused work. Establishes the deterministic simulator that Strategist needs.
2. **Strategist (IS-MCTS).** ~5-6 hours. Bigger lift, but the highest-value piece — proves the registry abstraction handles the most complex bot.
3. **UI scaffold** with one of the three front-ends. Requires no engine changes; engine API is stable.

I'd recommend (1) → (2) → (3) in that order. (1) builds the simulator infrastructure (2) reuses, and (2) is the most important architectural validation. (3) can land in parallel with either since it depends only on the public API.

## Empirical baselines to validate during the rest of Stage 2

From `artifact/PROJECT.md` §9. Every claim here must hold after the relevant bot lands:

| Game | Tactician vs 3×Random | Forecaster vs 3×Tactician | Strategist vs 3×Tactician |
|------|----------------------|---------------------------|---------------------------|
| Sloppy Seconds | ~37% | ~17% | ~52% |
| Whist | ~37% | ~8% | ~29% |
| Oh Hell | ~32% | ~26% (with MC bid) | ~44% (with MC bid) |
| Hearts | ~59% (Random can't avoid points) | ~24% (with MC pass-eval) | ~27% (with MC pass-eval) |
| Wizard | ~36% | ~33% (with MC bid) | ~46% (bid-hit 61%, MC bid) |

If the Forecaster port hits Hearts at <22% or Wizard at <30%, investigate before continuing — that signals the MC pass-eval or bid optimizer didn't translate cleanly.

## Architectural beliefs being tested

This Stage 2 implementation bets on several things:

1. **The phase pipeline can absorb Spades and Euchre without engine changes.** Partnerships (G-2) will need new state fields, but the phase machinery should stay put.
2. **Trick resolution is universal.** The `determineWinner` here handles SS / Whist / Oh Hell / Hearts / Wizard without per-game branches. Bowers (Euchre's left-jack-becomes-trump) is the first real test of this — probably one new module (`bowerTrumpPromotion`) bolted onto trick resolution.
3. **One Tactician dispatches across all games.** v3.0 had three separate implementations because the objective differs; one suffices here because `tacticianStyle` is on the def. If a sixth style is needed for partnership games (e.g. `'partnerAware'`), that's an enum extension, not a rewrite.
4. **`computeTableMemory` is the right shape.** It's pure, cheap, and consulted by every memory-aware bot. The post-v3.0 fix (skip special cards when counting and inferring voids) is preserved.

Disconfirming evidence — for any of these — should be surfaced loudly during the next phase, not papered over. If Spades needs an engine-level branch, the abstraction broke and needs a redesign, not a workaround.
