# Optimized double-dummy solver — plan

> **Historical (2.0).** Phases 0–1 shipped in 2.0; since 3.0.0 the transposition
> table is allocated on the first solve (4 MB); Phases 2–4 are ROADMAP item 7,
> worth it only if Bridge bot fill moves from the Tactician to PIMC on the
> server, where solve time is the constraint.
>
> The double-dummy solver (`src/modules/doubleDummy.ts`) is the engine under the
> Strategist's Bridge card play (PIMC) and the yardstick this project keeps
> wanting for grading. Its speed was the binding constraint on both. This is a
> costed plan to make it ~10–100× faster while preserving exactness.
>
> **As-shipped status:** Phase 0 (differential harness + frozen oracle in
> `tests/oracles/doubleDummyRef.ts`) and Phase 1 (incremental Zobrist key into a
> generation-stamped, set-associative typed-array transposition table) landed in
> 2.0. The "string-keyed Map" bottleneck described in §2 and the imperative
> "replace the string key" steps in §3–§4 describe the *pre-optimization*
> baseline and are kept as design rationale; Phases 2–4 remain future work.

## 1. Why this is the next lever

Everything downstream is gated on solve speed:

- **Card-play strength.** PIMC only solves the endgame — `ddMaxCards = 7` in
  `bots/bridgePlay.ts` — because a deeper solve is too slow. The first ~6 tricks
  (opening lead, early declarer play) fall back to rule-based heuristics. Trump
  management and opening leads recovered some of that, but the clean, correct fix
  is to *play more of the hand with the exact solver*. A faster solver raises
  `ddMaxCards` to 9–11, so most of every hand — declarer **and** defence — is
  played double-dummy-optimally instead of heuristically.
- **Honest par grading.** `bench/bridge-eval.ts` grades bidding against an HCP+fit
  yardstick, and `modules/scoring.ts` estimates pass-out par from an HCP ladder,
  both explicitly *because a full-deal solve is infeasible today*. A fast solver
  unlocks true double-dummy par — the gold-standard bidding yardstick — and
  removes those approximations.
- **Play stability.** PIMC samples `maxWorlds` layouts and solves each. Cheaper
  solves mean more worlds inside the same wall-clock budget → less variance and
  stronger, steadier play.

## 2. The pre-optimization solver (1.x): architecture and measured cost

`class Solver` (bitmask board: four 16-bit rank masks per seat), alpha-beta with
zero-window probing driven by a binary search on the trick total (`value()` →
`canGet(target)` → `search()`), equivalence collapsing of touching cards in
`moves()`, and a transposition table stored at trick boundaries.

Measured solve time (mean over 20 random positions, `nodeCap` 2M), truncating a
deal to N cards/hand, trump = ♠:

| Cards/hand | Total cards | Mean | Worst | Notes |
| --- | --- | --- | --- | --- |
| 6 | 24 | 13 ms | 38 ms | today's bench `ddMaxCards` |
| 7 | 28 | 96 ms | 474 ms | today's interactive `ddMaxCards` |
| 8 | 32 | 487 ms | 1357 ms | |
| 9 | 36 | 1597 ms | 2773 ms | overflows 2M nodes on 8/20 |

PIMC runs ~`maxWorlds` (≈20) solves per card, so at 8 cards/hand a single card
decision is already ~10 s — the same wall that made full-deal (13-card) par
infeasible. The cost roughly **5×'s per extra card**, which is the signature of
weak pruning and a slow transposition table, not of the problem being
fundamentally huge (DDS-class C solvers do full deals in ~1 ms).

### Bottleneck analysis (where the time goes)

1. **String-keyed transposition table** (`key(toMove)`, `tt = new Map<string, number>()`).
   Every trick-boundary node builds a ~40-character string by concatenating 16
   suit masks + `toMove`, then hashes/compares it in a `Map`. This is enormous
   allocation + GC + hashing overhead on the hottest path, and it is rebuilt from
   scratch every node.
2. **No cheap bounds (quick tricks).** `search()` always recurses; it never
   short-circuits a node by counting the sure winners/losers for the side to
   move. DDS's speed comes largely from a per-node lower bound (top cards that
   must win) + upper bound that prune most nodes before any recursion.
3. **No rank normalization.** The TT keys on *absolute* ranks, so positions that
   are identical up to relabeling of dead ranks (holding A K Q vs K Q J against
   the same layout of live cards) are treated as distinct → far fewer TT hits
   than achievable.
4. **Shallow move ordering.** `orderMoves()` scores by wins-trick / trump / rank
   only. No TT best-move, killer, or history heuristic, so alpha-beta cuts later
   than it could.
5. **Allocation per node.** `moves()` returns a fresh array; `trick` uses
   push/pop of `{seat,card}` objects. Minor next to (1)–(2) but real.

The solver is **correct** (exercised by `tests/doubleDummy.test.ts`), so this is
a pure performance rewrite behind the same `ddSolve` / `ddBestMoves` /
`ddMoveValues` API.

## 3. Target architecture (optimizations, ranked by ROI)

Ordered by expected speedup per unit effort. Each is exactness-preserving.

**A. Incremental Zobrist key + typed-array transposition table.** *(biggest win)*
Replace the string key with a numeric Zobrist hash updated incrementally in
`play()`/`unplay()` (XOR a precomputed random word per (seat,suit,rank); XOR
`toMove`). Store the TT in a custom open-addressing table backed by typed arrays
(key + packed value/flag/best-move), not a `Map<string>`. Eliminates the
per-node string build, the Map overhead, and most GC. Expect a large constant-
factor win on its own.

**B. Quick-tricks bounds + partition/immediate-value cutoffs.** At each
trick-boundary node compute a cheap lower bound (count the run of top live cards
the side to move holds in each suit that must win — "quick tricks") and an upper
bound (remaining tricks − opponents' quick tricks). Return immediately when the
bound settles the zero-window probe. This is the classic DDS pruning and is
usually the difference between exponential and near-linear node counts on quiet
positions.

**C. Rank normalization (relative ranks).** Canonicalize each solve — and each TT
key — to *relative* ranks: compress out dead ranks so only the order among live
cards matters. Dramatically raises TT hit rate (equivalent shapes collapse) and
composes with (A). This is the single biggest *node-count* reducer after (B).

**D. Move ordering upgrades.** Store the best move in the TT entry and try it
first; add killer moves (per ply) and a history/butterfly table. Keep the
existing equivalence collapse. Better ordering ⇒ earlier cutoffs ⇒ fewer nodes.

**E. Allocation & micro-opt.** Preallocate the trick as parallel typed arrays
(seat/card), reuse move buffers per depth, avoid closures on the hot path. Cleanup
pass after A–D.

Secondary / optional: a small suit-symmetry transposition (two suits with
identical void/length structure collapse). Threading is **out of scope**
(single-threaded; PIMC already parallelizes across worlds at the call site).

## 4. Phased plan

Each phase is independently shippable and gated on the differential test (§5).

- **Phase 0 — Harness + oracle (0.5 day). — DONE in 2.0.** Add a micro-benchmark (positions ×
  timing, reusing the `_ddprobe` approach) and a **differential test**: generate
  thousands of random legal positions at 4–13 cards/hand and assert the new
  solver returns the *identical* trick count and an equivalent best-move set to
  the current solver. Keep the current solver in-tree as the oracle until Phase 4.
- **Phase 1 — TT rewrite (A) (1–1.5 days). — DONE in 2.0.** Zobrist key + typed-array table.
  Target: ≥3–5× at 7–8 cards, no behaviour change. Gate on differential test +
  the existing `doubleDummy.test.ts`.
- **Phase 2 — Quick-tricks bounds (B) (1.5–2 days).** The pruning core. Target:
  another 3–10× and node counts that stop exploding with depth; 8-card solves
  into the low-tens-of-ms.
- **Phase 3 — Rank normalization (C) + ordering (D) (1–2 days).** TT hit-rate and
  cutoff improvements. Target: full 13-card solves in single-digit-to-low-tens ms
  on typical deals.
- **Phase 4 — Wire-up + cleanup (E) (0.5–1 day).** Raise `ddMaxCards` (bench and
  interactive) to the new sweet spot; re-measure PIMC make-rates; enable a true
  double-dummy **par** mode in `bench/bridge-eval.ts` and (optionally) replace the
  HCP pass-out-par estimate in `modules/scoring.ts`. Remove the oracle if desired.

## 5. Correctness strategy (non-negotiable)

Double-dummy results are exact by definition; a "fast but slightly wrong" solver
is worthless. So:

- **Differential testing** against the current solver as oracle: for K thousand
  random positions (varied trump/NT, seats, sizes 4–13), assert identical
  `value()` and that every reported best move preserves the value. Run it in CI at
  a modest K and locally at a large K per phase.
- **Keep `tests/doubleDummy.test.ts`** (known positions, equivalence, budget) and
  extend with any position that ever diverges during development.
- **PIMC regression**: the bench make-rate / mean-result should not move at equal
  `ddMaxCards` (same answers, faster), then *improve* when `ddMaxCards` is raised.

## 6. Payoff and effort

- **Effort:** ~5–8 focused days for Phases 0–4, most of the win landing in Phases
  1–2 (~3 days) which alone should make `ddMaxCards = 8–9` interactive-viable.
- **Payoff:** more of every hand played exactly (stronger declarer *and* defence,
  no new heuristics); true double-dummy par grading for bidding; lower PIMC
  variance. It was the highest-leverage remaining bridge-strength work (ROADMAP 7 now makes it conditional on server-side PIMC), and unlike
  more play heuristics its gains are provably correct and benefit both sides of
  the table.

## 7. Not doing (and why)

- **Multithreading / WASM.** Single-threaded JS with the above is expected to hit
  the targets; PIMC already fans out across worlds. Revisit only if Phase 4
  measurements fall short.
- **A from-scratch DDS port.** Reuse the existing correct move-gen / equivalence
  machinery and the `ddSolve`/`ddBestMoves` API; optimize in place behind the
  differential test rather than risk a big-bang rewrite.
