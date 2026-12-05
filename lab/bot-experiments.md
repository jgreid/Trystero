# Bot experiments — append-only log

Every bot change that was tried, kept or reverted, with the Bot Arena's
evidence (`npm run arena -- <game> --candidate=… --baseline=… --log "…"`).
Never edit or delete an entry: a reverted idea stays here so nobody retries
it blind. The three dead ends recorded before the arena existed are in the
decisions log of the 2.x project doc and repeated here for the same reason.

- pre-3.0 · CRN (common random numbers) at play time — failed, do not retry (reasons in the 2.x PROJECT.md decisions log).
- pre-3.0 · bid-aware play-time scoring — failed, do not retry (same log).
- pre-3.0 · Saboteur inverse pass in Hearts — failed, do not retry (same log).

## Entries

- 2026-12-04 · `145b2b8` · **euchre** tactician vs tactician@main → **keep** (score +0.0900 ± 0.0840, 75 deals). Euchre order-up by seat: dealer +1 for the turned card at 3, partner 3 with no credit, opponents 3.5 (was 2.5 for all, +1 for the dealer's side). Own 3,200-hand paired sim: +0.128 ± 0.017 points/hand; round two reached on 41% of hands instead of 1%. A right-bower bonus on top added only +0.013 ± 0.009, not taken.
- 2026-12-04 · `145b2b8` · **sloppySeconds** greedy second-place-credit play (each card scored by the change in this seat's credit if the hand ended after the trick) vs tactician → **revert** (score −0.119 ± 0.115, 325 deals; programmatic `runArena`, not kept in the tree). Forecaster vs tactician → keep (+0.763 ± 0.349, 50 deals): Sloppy Seconds now recommends the Forecaster instead.
- 2026-12-05 · `bridge-systems` · **bridge** Forcing 1♣ (balanced club) partnership vs Standard American, duplicate teams (`tsx bench/bridge-systems.ts`) → **keep as an option** (Standard American stays the default): +0.19 ± 0.10 IMPs/board over 2,000 boards with Tactician play; +0.36 ± 0.27 over 300 boards with PIMC play; contracts differ on 21–23 % of boards. Opening balanced 12s is a small part of it (without them: +0.16 ± 0.09). A note for anyone re-measuring: `impsFromDiff` is unsigned, so a bench must restore the sign.
- 2026-12-05 · `bridge-play-ab` · **bridge** PIMC over the DDS wasm solver (search on every card) vs PIMC over the in-house solver (search only in the last 7 cards, Tactician before) → **keep** (+2.31 ± 0.51 IMPs/board, 300 boards duplicate, 20 worlds, seed 1, `tsx bench/bridge-play-ab.ts 300`); 78 ms vs 39 ms a decision.
- 2026-12-05 · `a192c6b` · **ninetyNine** forecaster vs tactician → **keep** (score +0.0496 ± 0.0415, 50 deals). Ninety-Nine ships: is the search discard (Forecaster, measured hit rate over 16 samples x 8 candidate discards) worth its cost over the heuristic discard (Tactician)?
- 2026-12-05 · `9c81cdc` · **ninetyNine** strategist vs forecaster → **no-difference** (score +0.0065 ± 0.0308, 120 deals). Ninety-Nine ships: does the Strategist's deeper search (12 candidates x 32 samples, MCTS play) beat the Forecaster, now that determinize resamples hidden discards?
- 2026-12-05 · `9c81cdc` · **ninetyNine** Tactician exact-bid play, tuned by 300-match Tactician self-play sweeps (bid hit rate) → **kept**: measured per-card trick tables (3,000 deals) for the discard, the lowest trump when ruffing, leading low from length, ducking once the surplus passes 0.9 trick: hit rate 39% → 44.6%. Tried and **reverted**: a sure/doubtful-card play controller (hit rate 30–32%); a zero variance weight in the discard score (premiums made on wild hands).
- 2026-12-05 · `five-hundred` · **fiveHundred** bidder design (own paired sims, 2,000 deals each, Tactician play): a rule-count bidder threw in 26 % of hands and bid almost only 6s → replaced by an expected-score bidder over a fitted trick model. Its first version escalated wars to the 10 level (partner's tricks counted twice; opponents assumed to always make) → fixed. Then each of partnerBidMargin, partnerPassedTricks, opponentBidMargin, declarerEdge and a positive hurdle varied ±: none better than the defaults, kept. Arena: tactician vs random → keep (+0.86); forecaster vs tactician → keep (+0.0873 ± 0.0683, 50 deals); strategist vs tactician → keep (+0.057 ± 0.054); strategist vs forecaster → no difference (+0.004 ± 0.033, 150 deals). Forecaster recommended.
- 2026-12-05 · `five-hundred` · **euchre** forecaster vs forecaster@main after the effective-suit fix to void inference in memory/determinize → **no detectable difference** (+0.0013 ± 0.0201, 600 deals).
