# Rule experiments — append-only log

Every rule idea that was measured, with the report of the run that measured
it (`npm run experiment -- <spec> --log "note"`; `src/sim/experiment.ts` says
what each line means). Never edit or delete an entry: a rule that the bots
spoke against, or could not judge, stays here with its reasons so nobody
tries it blind a second time. Rule tests from before this log are in
`lab/under-the-rose.md` and `lab/muted-horn.md`.

Read every entry with its limits: the numbers belong to the bots named over
each table, a table is settled only among the habits it was offered, and
"the bots cannot say" is an answer, not a failure.

---

## 2026-12-24 · `4b776e0` · black-maria-moon (blackMaria)

Hunch: Switching the moon on gives Black Maria a comeback play without turning every strong hand into an attempt.

100 deals on each of 2 seeds, the same deals under every rule; 3,600 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Three Experts (Forecaster), tuned nerve

| Rule | Hands with a moon | Penalty cards’ worth taken by the worst-hit seat | Points between best and worst seat |
| --- | --- | --- | --- |
| As shipped (no moon) | 0.0 % ± 0.0 | 30.32 ± 1.03 | 28.33 ± 1.34 |
| Shooting the moon | 9.5 % ± 4.1 (**up** +9.5 % ± 4.1) | 29.00 ± 1.07 (no difference seen: −1.32 ± 1.39) | 26.02 ± 1.46 (no difference seen: −2.31 ± 1.80) |

Under "Shooting the moon" 1 % of deals were played card for card as under the shipped rules.

### One Expert among Standard bots (Tactician)

| Rule | Hero’s score against the rest | Hands the hero wins | Hands with a moon | Penalty cards’ worth taken by the worst-hit seat | Points between best and worst seat |
| --- | --- | --- | --- | --- | --- |
| As shipped (no moon) | 0.18 ± 0.05 | 40.5 % ± 6.5 | 0.0 % ± 0.0 | 31.14 ± 1.05 | 29.25 ± 1.38 |
| Shooting the moon | 0.22 ± 0.05 (no difference seen: +0.04 ± 0.06) | 47.0 % ± 6.8 (no difference seen: +6.5 % ± 5.7) | 6.5 % ± 3.4 (**up** +6.5 % ± 3.4) | 29.96 ± 1.09 (no difference seen: −1.18 ± 1.10) | 27.30 ± 1.48 (no difference seen: −1.95 ± 1.45) |

Under "Shooting the moon" 7 % of deals were played card for card as under the shipped rules.

### Every seat on the habit that settled under each rule

| Rule | Hands with a moon | Penalty cards’ worth taken by the worst-hit seat | Points between best and worst seat |
| --- | --- | --- | --- |
| As shipped (no moon) | 0.0 % ± 0.0 | 30.32 ± 1.03 | 28.33 ± 1.34 |
| Shooting the moon | 9.5 % ± 4.1 (**up** +9.5 % ± 4.1) | 29.00 ± 1.07 (no difference seen: −1.32 ± 1.39) | 26.02 ± 1.46 (no difference seen: −2.31 ± 1.80) |

Under "Shooting the moon" 1 % of deals were played card for card as under the shipped rules.

### Were the bots settled under each rule?

- **As shipped (no moon)**: against a table of the tuned nerve, a lone seat gains: a bold nerve +0.00 ± 0.00, a cautious nerve +0.00 ± 0.00, never planning a moon +0.00 ± 0.00. Settled on the tuned nerve.
- **Shooting the moon**: against a table of the tuned nerve, a lone seat gains: a bold nerve +0.01 ± 0.04, a cautious nerve +0.01 ± 0.02, never planning a moon +0.00 ± 0.03. Settled on the tuned nerve.

A table is settled only among the habits it was offered: a habit nobody tried may still beat it.

No finding changed once the bots had settled.

### Verdict

- **Shooting the moon: the bots cannot say: try it with people.** Hands with a moon: up, as hoped; Points between best and worst seat: no difference seen, hoped up; Hero’s score against the rest: no difference seen, hoped up.

Note: First entry, to prove the settle check on a rule with habits behind it. The moon is planned about one hand in ten by Experts and no nerve on offer beats the tuned one (gains within ± 0.04), so the tuning carried over from Hearts. It does not widen the gap between best and worst seat (if anything −2.3 ± 1.8), which the hunch hoped for: whether a moon feels like a comeback is for people.

Run: `npm run experiment -- black-maria-moon --deals=100`
