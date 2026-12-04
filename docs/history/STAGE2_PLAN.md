# Stage 2 plan — TypeScript engine port

> **Naming.** Throughout this document "v3.0" means the Stage 1 single-file
> React artifact (artifact v3.0, under `artifact/`) — not the 3.0.0 release of
> this repository, and not wire protocol version 3.

> **Historical planning doc.** This captures Stage 2 (the TypeScript engine port) as it stood at
> the time and is preserved for context — its game/bot/test counts are frozen at that era. The
> project has since shipped Stage 3 (wire/server/worker), partnerships, **Contract Bridge** and a
> **Bridge (IMPs)** variant, Spades nil/sandbags, and more — **ten games** in all (Euchre in 3.0.0).
> Everything below is as of May 2026; where a belief was later tested, the outcome is noted inline. For the current
> state see [`CHANGELOG.md`](../../CHANGELOG.md), [`README.md`](../../README.md), and
> [`GAME_IMPROVEMENTS.md`](./GAME_IMPROVEMENTS.md).

> **Status (May 2026):** Stage 2 is shipped. The TypeScript engine + React UI
> are at v3.0 feature parity (six games — five v3 + bonus `diminishingWhist`
> — six bots, pass-and-play hot-seat, settings, persistence, speech bubbles,
> Strategist reasoning peek, tournament harness, replay viewer, themes,
> a11y). 243 unit tests, GitHub Actions CI (lint + typecheck + test + build +
> bench + Playwright e2e), hardening pass (error boundary, wire size guards,
> determinizer failure counter + Whist flipped-trump fix, Strategist cache
> LRU bound). Stage 3 (transport) shipped next; see
> `STAGE3_PROTOCOL.md`.

This document tracks the port from the v3.0 single-file React artifact to a real TypeScript engine. It cross-references [`artifact/PROJECT.md`](../../artifact/PROJECT.md) (the project log) and the code-review feedback that kicked off this stage.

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
- **Strict TypeScript.** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`. All six games declared via the modules with zero `any`.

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

All six strategies ported:

- **Random.** Uniform legal pick / uniform bid / uniform pass selection. Hook-aware bidding (skips the dealer's forbidden value).
- **Saboteur.** Game-aware adversarial floor. SS: argmin of Tactician's per-card score (shares `ssLeadScore`/`ssFollowScore` with Tactician — no code duplication). Trick-maximize: always lowest rank. Hearts: greedy point-taker. Bids extreme values; passes Tactician-style (FE-3 from PROJECT.md — inverse-pass enables moon-shoots).
- **Tactician.** Memory-aware heuristic. Dispatches on `def.tacticianStyle` (`'suitPointsSecond'` / `'trickMaximize'` / `'pointAvoidance'`). One implementation, three archetypes; replaces v3.0's three near-duplicate functions.
- **Specialist.** SS two-suit commitment with memory-aware viable-target filtering; defers to Tactician outside SS.
- **Forecaster.** Monte-Carlo lookahead. For each legal card: K determinizations × full-hand simulation with Tactician policy × reward from def's scoring pipeline. Includes MC bid optimizer for Oh Hell / Wizard via `def.bidding.payoff` and MC pass-eval for Hearts (adversarial pass-modeling — opponents pass via Tactician on their determinized hands).
- **Strategist.** Information-Set Monte-Carlo Tree Search. Determinizes each iteration; SELECT/EXPAND via UCB1 (`def.mctsRewardScale` normalizes); SIMULATE via random rollout (Tactician-policy rollout would bias UCB1); BACKPROPAGATE on the path. Reward respects `def.lowScoreWins` (Hearts: invert) and `def.negativeScoreShift` (Wizard: shift). Tree reuse across plays in the same hand via a per-seat cache keyed by `(defId, handNumber, playIds)`. Returns the most-visited child of the root (standard IS-MCTS recommendation). Reasoning-peek API exposes top-5 candidates with visits and mean value. Factory `makeStrategistBot({iterations, exploration})` for tournaments and tests with a custom budget.

### Infrastructure

- **`modules/determinize.ts`** — void-respecting determinization. Sorts opponents by void count desc; fills the most constrained first; retries up to 16× before throwing (no unconstrained fallback — MC callers catch and skip). Whist's flipped trump card is reserved for the dealer's hand before the constrained fill (bucket 3 fix). Wizard specials are exempt from void filters (they're always legal off any suit).
- **`modules/simulator.ts`** — `simulateToScoring(def, state, policies)`. **Drives `applyMove` with policy calls; zero duplication of trick resolution or phase logic.** This is the v3.0 review-finding (B7, simulator dedup) closed.
- **`modules/ssScoring.ts`** — `ssLeadScore` / `ssFollowScore` extracted from Tactician so Saboteur consumes the same scorers via argmin.
- **`BiddingProtocol.payoff(tricks, bid)`** — pure function on the def; the MC bid optimizer evaluates candidate bids without re-running the scoring pipeline.

### Tests

128 tests, 11 files, all passing. Coverage:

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
- Strategist: completes hands cleanly across all six games (tiny iteration budget); reasoning peek populated with visit counts; cache invalidates on hand boundary; reward inversion correct (Hearts 100% vs Random); 80-iteration Strategist beats Tactician at Whist

## What's deferred — and why

### Full Strategist empirical-ladder validation

Strategist is implemented. Quick sanity-check numbers from the test suite (small N, small iteration counts):

| Match-up | Iterations | N matches | Win share |
|---|---:|---:|---:|
| Hearts: Strategist vs 3×Random | 32 | 5 | 100% |
| Whist: Strategist vs 3×Tactician | 80 | 3 | 67% |

Both numbers strongly suggest the IS-MCTS implementation is correct (reward inversion for `lowScoreWins`, tree exploration via UCB1, determinization per iteration). The full v3.0 baselines (1000 hands per match-up, default iteration budget) should be validated as a follow-up benchmark when CI budget allows. Targets from `artifact/PROJECT.md` §9:

- SS Strategist vs 3×Tactician: ~52%
- Whist Strategist vs 3×Tactician: ~29%
- Oh Hell Strategist vs 3×Tactician (with MC bidding): ~44%
- Hearts Strategist vs 3×Tactician (with MC pass-eval): ~27%
- Wizard Strategist vs 3×Tactician (with MC bidding): ~46%

Any regression beyond ±3pp at N=1000 should be investigated as a bug.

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
| **Saboteur duplicates Tactician scoring** | Saboteur is deferred; when it lands, it'll consume `scoreCard(...)` (TBD) and negate. *(Outcome: Saboteur shipped as an argmin over the shared `ssScoring` scorers.)* |
| **No bot-strength regression test** | `tests/botStrength.test.ts` runs Tactician vs. Random on every game and asserts win-share thresholds. The full Strategist-vs-Tactician ladder lands with Strategist. |

## How to continue this work

The engine is complete. Six bots ported. The remaining work is application-layer:

1. **UI scaffold.** Requires no engine changes; the public API is stable. React, Vue, or Svelte all viable. Reasoning-peek API (`makeStrategistBot().lastReasoning`) ready for the Strategist deliberation panel.
2. **Persistence.** `MatchState` and `HandState` are serializable. localStorage for settings + in-progress matches.
3. **Pass-and-play / hot-seat.** Single device, multiple humans. No new engine work.
4. **Multiplayer (Stage 3).** Cloudflare Workers + Durable Objects. The engine is server-authoritative-ready; `applyMove` is the sole reducer.
5. **Full empirical-ladder benchmark.** Run the v3.0 baselines (1000 hands per match-up) to confirm Strategist hits within ±3pp of v3.0's numbers across all five games. This is computationally substantial (~hour at N=1000) so warrants its own bench script outside the test suite.
6. **New games (Stage 4).** Knockout Whist, Spades, Euchre per PROJECT.md §10. Each will exercise a different abstraction (variable hand size, partnerships, alt deck + bowers).

## Known architectural debt (documented; defer until needed)

The post-Stage-2 cleanup pass closed the highest-priority items from a fresh
code review. The following are known limitations that didn't warrant a fix
in the current scope but should be revisited when their context arrives:

1. **~~MCTS/Tactician metadata couples `GameDef` to specific bot implementations.~~**
   *Addressed:* MCTS reward normalization and Tactician archetype now live
   on `GameDef.botHints: BotHints` — a single grouped field. A new bot that
   needs a new hint extends BotHints, not GameDef proper.
2. **Game variants are not expressible.** Q♠ = 13 (Hearts) and SS floor = 5
   are constants embedded in modules, not parameters on the def. Fine for
   the six shipped games; awkward for variants. Either add a
   `gameConstants` field to `GameDef` or accept that variants are factory
   functions (`heartsVariant({queenValue: 13})`).
3. **`phaseSequence` is static.** No way to express "skip passing on hold
   hands" — currently handled inside `startPassing` by treating direction
   = 'none' as a no-op. Works for Hearts; would need rework for games with
   genuinely-conditional phases.
4. **`OnCardPlayedContext` naming is implicit.** The context carries
   *updated* fields (new plays array, updated leadSuit) and returns a
   *delta* (new trump, new break). Not a bug; readers may stumble on the
   pre/post distinction. Rename to `OnCardPlayedAfterContext` / `Result`
   if/when this trips up a future maintainer.
5. **Strategist tree cache memory.** Per-seat cache holds the last hand's
   tree until the next hand replaces it. Bounded by ~one tree per seat per
   instance; negligible for typical use, but bears watching for long
   automated tournaments.
6. **~~Wizard `mctsRewardScale` is implicit.~~** *Addressed:* derived at
   load time via `bidPayoffRange(wizardPayoff, 7)` so changes to the
   payoff formula propagate automatically.

## G-1 — variable hand size: closed

`def.handSize` is now `(handNumber: number) => number`. The engine threads
the resolved hand size through `DealContext`; all bot bid/play paths read
the current hand size from `state.hands[seat].length` rather than the def.

Demonstrated by `diminishingWhist`: 7→6→5→4→3→2→1 cards across the deal
cycle (then repeats from 7). Cumulative tricks, first to 14 wins.

Knockout Whist (full version, with seat elimination on lowest tricks) is
deferred — it needs variable *seat count*, which is a bigger engine
generalization. The variable-hand-size piece is in.

## Empirical-ladder benchmark

`bench/empirical-ladder.ts` runs the documented v3.0 match-ups at a
configurable N and compares observed win share against PROJECT.md §9
targets. Per-hand win share (matching v3.0's "1000 hands per scenario"
methodology), not per-match.
*(Outcome: the ladder's gate now measures drift from recorded baselines
(`GATE_BASELINES`, 19 rows with Spades and Bridge); README "Benchmarks" is
current.)*

```sh
npm run bench          # N=100 hands per row, ~2min
npm run bench -- 500   # tighter numbers, ~10min
npm run bench -- 1000  # full v3.0 sample size
```

### Bench methodology (post-fix)

The N=1000 run above used the port's pre-fix harness, which (a) hardcoded
seat 0 as the dealer every hand and (b) reported "strict winner" share —
both diverging from v3.0's per-hand reporting in PROJECT.md §9. After
fixing the bench (`bench/empirical-ladder.ts`) to:

- **Randomize the dealer per hand** (v3.0's `simulateOneHandPure` does
  `Math.floor(Math.random() * 4)`; the port now uses a seeded
  `mulberry32(seed ^ 0xa11ce)` for reproducibility).
- **Randomize the Hearts pass direction** independently (v3.0 picks one
  of `{left, right, across}` uniformly per hand; the port lands on the
  same direction via a `passOffset` seed.
- **Use partial-credit (1/N) on ties**, which empirically matches v3.0's
  PROJECT.md numbers (Hearts at 59% only makes sense as partial-credit;
  strict-only Tactician share in Hearts is ~46% because tied-at-zero is
  common across multiple seats).

…plus two real Tactician fixes uncovered while investigating:

- **Wizard bid heuristic split.** v3.0 ships two distinct heuristics
  (`ohHellBidHeuristic` and `wizardBidHeuristic`) with the Wizard table
  systematically ~0.05 lower per card. The port previously used one
  table for both, biasing Wizard bids upward by ~0.1/hand and producing
  more over-bids than v3.0. Now split.
- **Hearts pass order.** v3.0 prioritizes Q♠ (conditional on <3 lower
  spades) over A♥; the port reversed those slots, meaning the bot held
  Q♠ in mixed hands where v3.0 would dump it.
- **OhHell hook-direction.** When the dealer's natural bid equals the
  forbidden hook value, v3.0 shifts UP unless at max (matching the
  trickMax play policy which tends to overshoot); the port shifted DOWN.

Observed at N=500 (May 2026 port, post-fix):

| Match-up                       | N=500  | v3.0 target | Δ       |
|--------------------------------|-------:|------------:|--------:|
| SS:     Tactician  vs Random   | 28.7%  |        37%  | −8.3pp  |
| Whist:  Tactician  vs Random   | 36.4%  |        37%  | −0.6pp ✓|
| OhHell: Tactician  vs Random   | 22.4%  |        32%  | −9.6pp  |
| Hearts: Tactician  vs Random   | 58.4%  |        59%  | −0.6pp ✓|
| Wizard: Tactician  vs Random   | 46.6%  |        36%  | +10.6pp |

(Forecaster / Strategist / Saboteur rows from N=1000 above remain
informative directionally but should be re-run with the new bench
harness when N=1000 budget allows.)

**Bucket 1 status: 2 of 5 Tactician rows on target; 1 partly closed; 2
remain.**

1. **Whist (−0.6pp)** and **Hearts (−0.6pp)** — on target.
2. **Wizard (+10.6pp)** — closed from +11.6pp pre-fix. The bid-table
   split helped (Wizard hits target on strict-only credit at −1.4pp).
   The remaining +10pp under partial-credit is a tie-counting artifact:
   Wizard's negative-score-on-miss creates many multi-seat ties at the
   same negative score, which partial-credit over-counts vs v3.0's
   "strict-implied 36%" reading. PROJECT.md likely measured Wizard
   strict; Hearts partial. Document and accept.
3. **SS (−8.3pp)** and **OhHell (−9.6pp)** — real, unexplained gaps.
   Tactician's OhHell bid distribution and hit rate (~30% in port,
   avg bid 1.08) are consistent with the heuristic; play logic matches
   v3.0 byte-for-byte. SS Tactician's chooseLead / chooseFollow are
   identical to v3.0 `chooseLead` / `chooseFollow`. The most likely
   explanations: v3.0's reported numbers were aspirational targets
   (no empirical reproduction has been recovered) or measured under a
   subtly different methodology than its own `simulateOneHandPure` would
   support. These two rows are left as open questions; investigate next
   by instrumenting the v3.0 artifact directly if a copy is runnable.

### Bucket 3 — Whist determinizer flipped-trump bug

While investigating bucket 2, the new `getDeterminizeFailures()` counter
surfaced a real bug: the Whist determinizer was failing on 100% of
attempts when the perspective seat was not the dealer (~75% of hands
under the random-dealer bench). Root cause: the flipped trump card was
added to `known` (excluded from the unknown pool) but `state.hands[dealer]`
still includes the flipped card, so opponents needed 3 × 13 = 39 cards
from a pool of only 38. Constraint-aware dealing dead-ended every
attempt; the Forecaster's MC loop caught the throws and ran on **zero
valid samples** for 3 out of 4 Whist hands, degenerating to picking
essentially the first legal card.

Fix (`src/modules/determinize.ts`): still mark the flipped card as known
(it IS publicly visible), but reserve a slot for it in the dealer's
hand via a new `flippedAssignment` step in `tryDeal`. OhHell/Wizard
(flipped is a top-of-deck reveal, in no hand) take the null branch and
behave unchanged.

Validation:
- Whist determinizer failure count over 50 Forecaster hands:
  **28,749 → 86 (333× reduction)**.
- All 241 tests pass; two flipped-card invariant tests added.
- Two Strategist Whist tests that had silently been failing the
  `random: no legal cards` path now pass because the Strategist
  actually has a tree to descend.

Bench delta (N=500, partial-credit):

| Row                              | Pre-fix | Post-fix | Δ      |
|----------------------------------|--------:|---------:|-------:|
| Whist Forecaster vs Tactician    |  21.5%  |   28.7%  | +7.2pp |
| Whist Strategist vs Tactician    |  19.8%  |   24.2%  | +4.4pp |

The Whist Strategist row crossed into the ±5pp target band (−9.2 →
−4.8pp ✓). Whist Forecaster moved further from v3.0's 8%, consistent
with the bucket 2 finding that the port's MC infrastructure is
stronger than v3.0's when the samples are honest.

### Bucket 5 — Strategist iteration budget

The bench's default Strategist iteration budget is 80 (gives directional
numbers fast). v3.0's reported numbers (PROJECT.md §9.1) were measured
at the adaptive 200/350/500-by-cards-left budget. Opt in via:

```
npm run bench -- 500 --strategist=full
```

The bench header prints which budget was used, so output is
self-documenting. The Strategist rows dominate runtime at the full
budget (~6× slower than iter=80).

**Validation at N=300, --strategist=full, post-bucket-3:**

| Strategist row              | iter=80 (Δ) | Full budget (Δ) |
|-----------------------------|------------:|----------------:|
| SS Strategist vs Tactician  |  −6.7       |  −6.5           |
| Whist Strategist            |  −9.5       |  **+1.6 ✓**     |
| OhHell Strategist           |  −8.7       |  **−4.1 ✓**     |
| Hearts Strategist           |  +0.8       |  **−0.3 ✓**     |
| Wizard Strategist           |  −6.7       |  **−3.2 ✓**     |

**4 of 5 Strategist rows hit target at the full budget**, confirming
the iter=80 default's Strategist drift was budget-only. SS Strategist
remains slightly under target (−6.5pp) — the only Strategist row that
doesn't clear ±5pp, and a candidate for SS-specific investigation
alongside the bucket-1 SS Tactician gap.

### Bucket 2 — Forecaster overperformance investigation

The Forecaster rows in the May-2026 N=1000 bench were +29 to +32pp over
v3.0 targets in SS/Whist/OhHell. Bucket 1's bench fixes (random dealer,
random Hearts pass, partial-credit ties) collapsed some of that
(Whist Forecaster: +29 → +13.3pp; OhHell: +20 → +17pp; Hearts: +4.5 →
+1.6pp ✓). The remaining over-performance has three identified causes,
all of which are **port improvements, not bugs**:

1. **Stricter determinizer.** v3.0's determinize.js falls back to an
   unconstrained shuffle when the constrained deal dead-ends; the
   resulting "world" violates inferred voids (an opponent we know is
   void in clubs gets dealt a club anyway), and the MC sample is
   biased. The port throws on infeasibility and the MC bot catches +
   skips the iteration. Measurement (via the new
   `getDeterminizeFailures()` counter shipped in bucket 1's hardening
   pass): SS ~3.4 failures/hand; Whist ~575/hand (late-trick CSPs are
   genuinely tight under must-follow); OhHell/Wizard 0/hand. Retry
   count bumped from 4 → 16 in this bucket (SS failure rate from ~11
   → ~3.4/hand at no meaningful cost; Whist barely moved because most
   Whist failures are real infeasibility, not greedy dead-ends).
   Result: port MC samples are unbiased where v3.0's were
   slightly-biased; better samples → better Forecaster.

2. **Direct bid-payoff scoring for OhHell/Wizard.** v3.0
   `whistForecasterChoose` scores its MC samples by tricks-taken
   even for OhHell and Wizard — v3.0 explicitly notes that
   "for Oh Hell, this is a proxy" and that "a bid-aware score function
   was tried but empirically regressed." The port's `forecasterChooseCard`
   uses the def's full scoring pipeline (bid-payoff), which sidesteps
   the v3.0 implementation's step-function failure mode by computing
   the actual reward. More-informative signal → stronger Forecaster.

3. **Engine-canonical simulator.** v3.0's `simulateHandWithPolicy`
   duplicates trick-resolution from the main `applyMove` (the B7 bug
   note in v3.0 PROJECT.md); the port's `simulateToScoring` drives
   `applyMove` directly, so there's zero risk of the two
   implementations drifting. No current divergence — but the port's
   structure is a real improvement.

**Decision: accept the over-performance.** The v3.0 Forecaster numbers
are historical artifacts; reversing any of (1), (2), (3) to chase them
would re-introduce known weaknesses. New baseline as of this bucket:

| Match-up                       | N=500  | Post-fix Δ vs v3.0 | Status                 |
|--------------------------------|-------:|-------------------:|------------------------|
| SS:     Forecaster vs Tactician| ~48%   | +31pp              | Port stronger by design|
| Whist:  Forecaster vs Tactician| ~21%   | +13pp              | Port stronger by design|
| OhHell: Forecaster vs Tactician| ~43%   | +17pp              | Port stronger by design|
| Hearts: Forecaster vs Tactician| 25.6%  | +1.6pp ✓           | On target              |
| Wizard: Forecaster vs Tactician| ~47%   | +14pp              | Port stronger by design|

The Hearts row was on target before the bench harness fixes and stays
on target after — Hearts Forecaster uses the same scoring direction in
both ports, and Hearts determinizations rarely dead-end (pass-phase
state has full info). That's a clean cross-check on the diagnosis.

### Bucket 4 — bench PRNG reset bug (Random opponents weren't random)

While chasing the SS Tactician gap, I noticed that `bench/empirical-ladder.ts`
and `tests/fixtures.ts` both reseeded a fresh `mulberry32(seed + seat)` PRNG
on every `nextMove` call. With the seed-based PRNG reset every turn,
`randomBot.chooseCard` produced a deterministic function of
`(seed, seat, legalLen)` rather than a uniform draw — same first card every
turn for the same legal-set size.

Fix: bench holds an `RngPool` per hand (keyed by `(phase, seat)`) whose
state advances across moves; `tests/fixtures.ts` mirrors with a
`Map<string, mulberry32>` cleared between hands by `playHand`. v3.0
uses `Math.random()` which naturally advances, so the port now matches
that behavior.

Bench delta (N=200 spot check, prior vs. post-fix):

| Row                      | Pre-fix | Post-fix |
|--------------------------|--------:|---------:|
| SS Tactician vs Random   |  28.7%  |  ~32.8%  |
| Whist Tactician          |  36.4%  |  37.8%   |
| Wizard Tactician         |  46.6%  |  49.2%   |

At N=500 the SS Tactician number settles back to ~28% — the apparent
4pp gain at N=200 was sample variance. So the PRNG fix tightens
short-N runs (less correlation) without materially shifting the
long-N picture; SS/OhHell Tactician gaps remain real and
methodology-bound. See "What's left" below.

### What's left after the four buckets

| Match-up                | Δ vs v3.0 | Notes |
|-------------------------|----------:|-------|
| **SS Tactician**        | −8.3 to −8.8 | Tactician + scoring + memory implementations byte-equivalent to v3.0; ties methodology checked (strict/partial/shared all converge ~29%). v3.0's "37%" is unreproducible from the artifact. Leaving as an open historical anomaly. |
| **OhHell Tactician**    | −9.6 to −9.8 | Same conclusion: heuristic bid + trickMax play match v3.0; observed Tactician hit rate (~30%, avg bid 1.08) is exactly what the heuristic predicts. v3.0's "32%" appears similarly aspirational. |
| **Wizard Tactician**    | +10–12pp | Strict-credit (the methodology v3.0 likely used for Wizard) is −1.4pp; partial-credit overcounts negative-score ties. Documented in bucket 1. |
| **SS / Whist Saboteur** | +9 to +13pp | Downstream of SS/Whist Tactician strength. |
| **Forecaster rows**     | +14 to +32pp | Documented in bucket 2 as port-improvement-not-bug. |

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

1. **The phase pipeline can absorb Spades and Euchre without engine changes.** Partnerships (G-2) will need new state fields, but the phase machinery should stay put. *(Outcome: Spades needed none; Bridge's auction and Euchre's trump selection each added a phase kind with a generic engine handler, never a game-id branch.)*
2. **Trick resolution is universal.** The `determineWinner` here handles SS / Whist / Oh Hell / Hearts / Wizard without per-game branches. Bowers (Euchre's left-jack-becomes-trump) is the first real test of this — probably one new module (`bowerTrumpPromotion`) bolted onto trick resolution. *(Outcome, 3.0.0: a `CardRanking` seam on `GameDef.ranking` — `effectiveSuit` and `rankValue`, default the printed card — read by trick resolution, follow-suit and the Tactician; `modules/bowers.ts` is Euchre's. No `bowerTrumpPromotion` module.)*
3. **One Tactician dispatches across all games.** v3.0 had three separate implementations because the objective differs; one suffices here because `tacticianStyle` is on the def. If a sixth style is needed for partnership games (e.g. `'partnerAware'`), that's an enum extension, not a rewrite. *(Outcome: partner-awareness is a `makeTactician({ partnerAware })` option gated on `def.partnerships`, not a style; Spades and Euchre keep `trickMaximize`.)*
4. **`computeTableMemory` is the right shape.** It's pure, cheap, and consulted by every memory-aware bot. The post-v3.0 fix (skip special cards when counting and inferring voids) is preserved.

Disconfirming evidence — for any of these — should be surfaced loudly during the next phase, not papered over. If Spades needs an engine-level branch, the abstraction broke and needs a redesign, not a workaround.
