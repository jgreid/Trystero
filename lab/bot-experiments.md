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
- 2026-12-04 · `145b2b8` · **sloppySeconds** greedy second-place-credit play (each card scored by the change in this seat's credit if the hand ended after the trick) vs tactician → **revert** (score −0.119 ± 0.115, 325 deals; programmatic `runArena`, not kept in the tree). Forecaster vs tactician → keep (+0.763 ± 0.349, 50 deals): Sloppy Seconds now recommends the Forecaster instead.
