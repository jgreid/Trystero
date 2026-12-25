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

---

## 2026-12-25 · `3f9df85` · under-the-rose-rules (underTheRose)

Hunch: A rule that pays the caller more, or lets them call more, brings more bluffs caught and more callers fooled without catching more honest bids.

100 deals on each of 2 seeds, the same deals under every rule; 8,800 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts, habits as shipped

| Rule | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.40 ± 0.08 | 0.15 ± 0.05 | 41.9 % ± 3.5 | 29.3 % ± 5.0 | 34.1 % ± 3.3 | 2.05 ± 0.11 | 73.4 % ± 3.9 | 61.3 % ± 3.3 | 8.62 ± 0.47 | 30.5 % ± 6.4 |
| A right call wins two stakes | 0.52 ± 0.09 (**up** +0.11 ± 0.07) | 0.21 ± 0.06 (no difference seen: +0.05 ± 0.04) | 49.3 % ± 3.5 (**up** +7.4 % ± 3.1) | 37.7 % ± 5.7 (**up** +8.4 % ± 4.8) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.85 ± 0.10 (**up** +0.80 ± 0.12) | 63.7 % ± 3.5 (**down** −9.7 % ± 3.3) | 62.0 % ± 3.1 (no difference seen: +0.7 % ± 2.8) | 20.46 ± 0.59 (**up** +11.85 ± 0.69) | 49.5 % ± 6.9 (**up** +19.0 % ± 7.8) |
| Two calls a seat | 0.52 ± 0.10 (**up** +0.11 ± 0.05) | 0.20 ± 0.06 (no difference seen: +0.05 ± 0.03) | 50.7 % ± 3.8 (**up** +8.7 % ± 2.6) | 37.7 % ± 5.9 (**up** +8.4 % ± 3.8) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.59 ± 0.14 (**up** +0.54 ± 0.10) | 71.4 % ± 3.5 (no difference seen: −2.0 % ± 2.4) | 60.8 % ± 3.4 (no difference seen: −0.5 % ± 1.9) | 7.79 ± 0.63 (no difference seen: −0.83 ± 0.61) | 32.0 % ± 6.5 (no difference seen: +1.5 % ± 5.3) |
| Every stake doubled | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 17.23 ± 0.94 (**up** +8.62 ± 0.47) | 44.5 % ± 6.9 (**up** +14.0 % ± 4.8) |

Under "A right call wins two stakes" 30 % of deals were played card for card as under the shipped rules.
Under "Two calls a seat" 37 % of deals were played card for card as under the shipped rules.
**The bots did not react to "Every stake doubled"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.

### One Expert among three Standard bots

| Rule | Hero’s score against the rest | Hands the hero wins | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.02 ± 0.04 | 23.7 % ± 5.7 | 0.06 ± 0.03 | 0.01 ± 0.02 | 30.9 % ± 2.5 | 14.6 % ± 7.7 | 10.3 % ± 1.7 | 1.48 ± 0.10 | 79.3 % ± 4.6 | 61.4 % ± 3.4 | 5.81 ± 0.46 | 28.0 % ± 6.2 |
| A right call wins two stakes | 0.07 ± 0.07 (no difference seen: +0.05 ± 0.06) | 24.5 % ± 5.9 (no difference seen: +0.8 % ± 6.8) | 0.14 ± 0.05 (**up** +0.08 ± 0.04) | 0.06 ± 0.03 (no difference seen: +0.04 ± 0.03) | 43.6 % ± 2.8 (**up** +12.7 % ± 2.9) | 35.4 % ± 10.4 (**up** +20.7 % ± 10.0) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 2.46 ± 0.10 (**up** +0.98 ± 0.12) | 69.5 % ± 4.0 (**down** −9.8 % ± 4.2) | 61.5 % ± 3.7 (no difference seen: +0.1 % ± 2.7) | 18.75 ± 0.71 (**up** +12.94 ± 0.72) | 55.5 % ± 6.9 (**up** +27.5 % ± 7.9) |
| Two calls a seat | 0.06 ± 0.05 (**up** +0.04 ± 0.02) | 28.3 % ± 6.0 (no difference seen: +4.6 % ± 3.8) | 0.06 ± 0.03 (no difference seen: +0.00 ± 0.01) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 39.0 % ± 3.1 (**up** +8.1 % ± 1.9) | 14.6 % ± 7.7 (no difference seen: +0.0 % ± 3.4) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.84 ± 0.13 (**up** +0.36 ± 0.08) | 79.3 % ± 3.9 (no difference seen: +0.0 % ± 2.3) | 61.6 % ± 3.4 (no difference seen: +0.2 % ± 1.2) | 5.96 ± 0.57 (no difference seen: +0.15 ± 0.36) | 29.0 % ± 6.3 (no difference seen: +1.0 % ± 4.2) |
| Every stake doubled | 0.06 ± 0.06 (no difference seen: +0.03 ± 0.03) | 25.9 % ± 5.9 (no difference seen: +2.3 % ± 4.1) | 0.06 ± 0.03 (no difference seen: +0.00 ± 0.00) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 30.9 % ± 2.5 (no difference seen: +0.0 % ± 0.0) | 14.6 % ± 7.7 (no difference seen: +0.0 % ± 0.0) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.48 ± 0.10 (no difference seen: +0.00 ± 0.00) | 79.3 % ± 4.6 (no difference seen: +0.0 % ± 0.0) | 61.4 % ± 3.4 (no difference seen: +0.0 % ± 0.0) | 11.62 ± 0.93 (**up** +5.81 ± 0.46) | 41.5 % ± 6.8 (**up** +13.5 % ± 4.7) |

Under "A right call wins two stakes" 14 % of deals were played card for card as under the shipped rules.
Under "Two calls a seat" 56 % of deals were played card for card as under the shipped rules.
**The bots did not react to "Every stake doubled"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.

### Every seat on the habit that settled under each rule

| Rule | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.40 ± 0.08 | 0.15 ± 0.05 | 41.9 % ± 3.5 | 29.3 % ± 5.0 | 34.1 % ± 3.3 | 2.05 ± 0.11 | 73.4 % ± 3.9 | 61.3 % ± 3.3 | 8.62 ± 0.47 | 30.5 % ± 6.4 |
| A right call wins two stakes | 0.52 ± 0.09 (**up** +0.11 ± 0.07) | 0.21 ± 0.06 (no difference seen: +0.05 ± 0.04) | 49.3 % ± 3.5 (**up** +7.4 % ± 3.1) | 37.7 % ± 5.7 (**up** +8.4 % ± 4.8) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.85 ± 0.10 (**up** +0.80 ± 0.12) | 63.7 % ± 3.5 (**down** −9.7 % ± 3.3) | 62.0 % ± 3.1 (no difference seen: +0.7 % ± 2.8) | 20.46 ± 0.59 (**up** +11.85 ± 0.69) | 49.5 % ± 6.9 (**up** +19.0 % ± 7.8) |
| Two calls a seat | 0.52 ± 0.10 (**up** +0.11 ± 0.05) | 0.20 ± 0.06 (no difference seen: +0.05 ± 0.03) | 50.7 % ± 3.8 (**up** +8.7 % ± 2.6) | 37.7 % ± 5.9 (**up** +8.4 % ± 3.8) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.59 ± 0.14 (**up** +0.54 ± 0.10) | 71.4 % ± 3.5 (no difference seen: −2.0 % ± 2.4) | 60.8 % ± 3.4 (no difference seen: −0.5 % ± 1.9) | 7.79 ± 0.63 (no difference seen: −0.83 ± 0.61) | 32.0 % ± 6.5 (no difference seen: +1.5 % ± 5.3) |
| Every stake doubled | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 17.23 ± 0.94 (**up** +8.62 ± 0.47) | 44.5 % ± 6.9 (**up** +14.0 % ± 4.8) |

Under "A right call wins two stakes" 30 % of deals were played card for card as under the shipped rules.
Under "Two calls a seat" 37 % of deals were played card for card as under the shipped rules.
**The bots did not react to "Every stake doubled"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.

### Were the bots settled under each rule?

- **As shipped**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.04, bluffing six hands in ten whatever it holds −0.00 ± 0.04, calling at even money −0.01 ± 0.01, calling only when very sure −0.04 ± 0.02. Settled on the shipped habits.
- **A right call wins two stakes**: against a table of the shipped habits, a lone seat gains: never bluffing +0.02 ± 0.05, bluffing six hands in ten whatever it holds +0.02 ± 0.05, calling at even money +0.00 ± 0.01, calling only when very sure +0.01 ± 0.03. Settled on the shipped habits.
- **Two calls a seat**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.04, bluffing six hands in ten whatever it holds +0.01 ± 0.04, calling at even money +0.00 ± 0.01, calling only when very sure −0.07 ± 0.03. Settled on the shipped habits.
- **Every stake doubled**: against a table of the shipped habits, a lone seat gains: never bluffing −0.02 ± 0.05, bluffing six hands in ten whatever it holds +0.02 ± 0.06, calling at even money −0.02 ± 0.02, calling only when very sure −0.07 ± 0.04. Settled on the shipped habits.

A table is settled only among the habits it was offered: a habit nobody tried may still beat it.

No finding changed once the bots had settled.

### Verdict

- **A right call wins two stakes: the bots cannot say: try it with people.** Bluffs caught a hand: up, as hoped; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: went up, hoped unchanged.
- **Two calls a seat: the bots cannot say: try it with people.** Bluffs caught a hand: up, as hoped; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: went up, hoped unchanged.
- **Every stake doubled: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; The bots played 100 % of deals card for card as under the shipped rules: they did not react to this rule; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).

Note: The three rules lab/under-the-rose.md singled out, on the shared core. It finds again what the hand-made runs found: a right call that wins two stakes brings 2.85 calls a hand of which 64 % are right and moves 20 points a hand; two calls a seat catches half of all honest bids; and doubled stakes change nothing these bots do (played card for card as shipped), only the points. New here: paired deal by deal, the shipped habits are settled under all four rules among the five habits tried (no lone seat gains more than 0.02 ± 0.06), which they were not before the Expert was set to bluff a hand in three. Both live rules catch more bluffs and more honest bids together, so the verdict is a trade for players, as the write-up said.

Run: `npm run experiment -- under-the-rose-rules --only=right2,calls2,double --deals=100`

---

## 2026-12-25 · `a84090b` · spades-control (spades)

Hunch: Control: without the sandbag penalty, sides take more overtricks and nothing else about a hand of Spades changes much.

100 deals on each of 2 seeds, the same deals under every rule; 800 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts (Forecaster)

| Rule | Overtricks a hand | Contracts made | Tricks bid for, of 13 | Nil bids a hand | Nil bids made |
| --- | --- | --- | --- | --- | --- |
| As shipped | 4.02 ± 0.16 | 95.0 % ± 2.1 | 9.10 ± 0.17 | 0.57 ± 0.08 | 63.2 % ± 8.6 |
| No sandbag penalty | 4.02 ± 0.16 (no difference seen: +0.00 ± 0.06) | 94.5 % ± 2.2 (no difference seen: −0.5 % ± 2.7) | 9.10 ± 0.17 (no difference seen: +0.00 ± 0.00) | 0.57 ± 0.08 (no difference seen: +0.00 ± 0.00) | 71.1 % ± 8.4 (no difference seen: +7.9 % ± 9.2) |

Under "No sandbag penalty" 1 % of deals were played card for card as under the shipped rules.

### Four Standard bots (Tactician)

| Rule | Overtricks a hand | Contracts made | Tricks bid for, of 13 | Nil bids a hand | Nil bids made |
| --- | --- | --- | --- | --- | --- |
| As shipped | 5.69 ± 0.09 | 99.8 % ± 0.5 | 7.32 ± 0.09 | 0.12 ± 0.04 | 91.3 % ± 11.5 |
| No sandbag penalty | 5.69 ± 0.09 (no difference seen: +0.00 ± 0.00) | 99.8 % ± 0.5 (no difference seen: +0.0 % ± 0.0) | 7.32 ± 0.09 (no difference seen: +0.00 ± 0.00) | 0.12 ± 0.04 (no difference seen: +0.00 ± 0.00) | 91.3 % ± 11.5 (no difference seen: +0.0 % ± 0.0) |

**The bots did not react to "No sandbag penalty"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.

### Verdict

- **No sandbag penalty: the bots cannot say: try it with people.** Overtricks a hand: no difference seen, hoped up; Contracts made: unchanged, as hoped (to within the interval).

Note: Control: a loved game and a rule whose point every table knows.

Run: `npm run experiment -- spades-control --deals=100`

---

## 2026-12-25 · `a84090b` · hearts-control (hearts)

Hunch: Control: the jack of diamonds changes how Hearts is played and spreads a hand’s scores, and leaves the moon alone.

100 deals on each of 2 seeds, the same deals under every rule; 800 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts (Forecaster)

| Rule | Points between best and worst seat | Hands where one seat takes 13 or more | Hands with a moon | Q♠ taken by the seat that held it | J♦ taken by the seat that held it |
| --- | --- | --- | --- | --- | --- |
| As shipped | 17.70 ± 0.68 | 100.0 % ± 0.0 | 13.0 % ± 4.7 | 37.5 % ± 6.7 | 43.0 % ± 6.9 |
| Jack of diamonds −10 | 18.77 ± 1.30 (no difference seen: +1.06 ± 1.41) | 69.5 % ± 6.4 (**down** −30.5 % ± 6.4) | 14.0 % ± 4.8 (no difference seen: +1.0 % ± 6.2) | 40.5 % ± 6.8 (no difference seen: +3.0 % ± 8.1) | 49.0 % ± 6.9 (no difference seen: +6.0 % ± 9.6) |

Under "Jack of diamonds −10" 0 % of deals were played card for card as under the shipped rules.

### Four Standard bots (Tactician)

| Rule | Points between best and worst seat | Hands where one seat takes 13 or more | Hands with a moon | Q♠ taken by the seat that held it | J♦ taken by the seat that held it |
| --- | --- | --- | --- | --- | --- |
| As shipped | 16.84 ± 0.64 | 100.0 % ± 0.0 | 5.5 % ± 3.2 | 31.5 % ± 6.5 | 47.0 % ± 6.9 |
| Jack of diamonds −10 | 19.07 ± 1.20 (**up** +2.23 ± 1.07) | 76.5 % ± 5.9 (**down** −23.5 % ± 5.9) | 4.0 % ± 2.7 (no difference seen: −1.5 % ± 2.6) | 34.0 % ± 6.6 (no difference seen: +2.5 % ± 3.8) | 56.0 % ± 6.9 (no difference seen: +9.0 % ± 8.0) |

Under "Jack of diamonds −10" 15 % of deals were played card for card as under the shipped rules.

### Verdict

- **Jack of diamonds −10: the bots cannot say: try it with people.** Points between best and worst seat: no difference seen, hoped up; J♦ taken by the seat that held it: no difference seen, hoped up; Hands with a moon: unchanged, as hoped (to within the interval).

Note: Control: a loved game and a familiar rule change.

Run: `npm run experiment -- hearts-control --deals=100`

---

## 2026-12-25 · `a84090b` · hearts-control (hearts)

Hunch: Control: the jack of diamonds changes how Hearts is played and spreads a hand’s scores, and leaves the moon alone.

200 deals on each of 2 seeds, the same deals under every rule; 1,600 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts (Forecaster)

| Rule | Points between best and worst seat | Hands where one seat takes 20 or more | Hands with a moon | Q♠ taken by the seat that held it | J♦ taken by the seat that held it |
| --- | --- | --- | --- | --- | --- |
| As shipped | 18.06 ± 0.48 | 36.5 % ± 4.7 | 14.0 % ± 3.4 | 37.8 % ± 4.8 | 39.8 % ± 4.8 |
| Jack of diamonds −10 | 18.85 ± 0.92 (no difference seen: +0.79 ± 0.98) | 25.3 % ± 4.3 (**down** −11.2 % ± 6.1) | 11.8 % ± 3.2 (no difference seen: −2.3 % ± 4.3) | 38.5 % ± 4.8 (no difference seen: +0.8 % ± 5.6) | 49.8 % ± 4.9 (no difference seen: +10.0 % ± 6.7) |

Under "Jack of diamonds −10" 0 % of deals were played card for card as under the shipped rules.

### Four Standard bots (Tactician)

| Rule | Points between best and worst seat | Hands where one seat takes 20 or more | Hands with a moon | Q♠ taken by the seat that held it | J♦ taken by the seat that held it |
| --- | --- | --- | --- | --- | --- |
| As shipped | 16.86 ± 0.43 | 29.5 % ± 4.5 | 3.5 % ± 1.8 | 29.3 % ± 4.5 | 49.0 % ± 4.9 |
| Jack of diamonds −10 | 18.84 ± 0.82 (**up** +1.98 ± 0.78) | 21.0 % ± 4.0 (**down** −8.5 % ± 4.3) | 3.5 % ± 1.8 (no difference seen: +0.0 % ± 1.6) | 30.5 % ± 4.5 (no difference seen: +1.3 % ± 2.7) | 53.8 % ± 4.9 (no difference seen: +4.7 % ± 5.6) |

Under "Jack of diamonds −10" 15 % of deals were played card for card as under the shipped rules.

### Verdict

- **Jack of diamonds −10: the bots cannot say: try it with people.** Points between best and worst seat: no difference seen, hoped up; J♦ taken by the seat that held it: no difference seen, hoped up; Hands with a moon: unchanged, as hoped (to within the interval).

Note: Control, run again at twice the deals; the first entry's 'takes 13 or more' count was always true (the Q♠ is 13) and now reads 20 or more.

Run: `npm run experiment -- hearts-control --deals=200`

---

## 2026-12-25 · `bdd3af8` · spades-control (spades)

Hunch: Control: without the sandbag penalty, sides bid lower and take more overtricks.

100 deals on each of 2 seeds, the same deals under every rule; 800 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts (Forecaster)

| Rule | Overtricks a hand | Contracts made | Tricks bid for, of 13 | Nil bids a hand | Nil bids made |
| --- | --- | --- | --- | --- | --- |
| As shipped | 4.02 ± 0.16 | 95.0 % ± 2.1 | 9.10 ± 0.17 | 0.57 ± 0.08 | 63.2 % ± 8.6 |
| No sandbag penalty | 4.02 ± 0.16 (no difference seen: +0.00 ± 0.06) | 94.5 % ± 2.2 (no difference seen: −0.5 % ± 2.7) | 9.10 ± 0.17 (no difference seen: +0.00 ± 0.00) | 0.57 ± 0.08 (no difference seen: +0.00 ± 0.00) | 71.1 % ± 8.4 (no difference seen: +7.9 % ± 9.2) |

Under "No sandbag penalty" 1 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "No sandbag penalty"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.

### Four Standard bots (Tactician)

| Rule | Overtricks a hand | Contracts made | Tricks bid for, of 13 | Nil bids a hand | Nil bids made |
| --- | --- | --- | --- | --- | --- |
| As shipped | 5.69 ± 0.09 | 99.8 % ± 0.5 | 7.32 ± 0.09 | 0.12 ± 0.04 | 91.3 % ± 11.5 |
| No sandbag penalty | 5.69 ± 0.09 (no difference seen: +0.00 ± 0.00) | 99.8 % ± 0.5 (no difference seen: +0.0 % ± 0.0) | 7.32 ± 0.09 (no difference seen: +0.00 ± 0.00) | 0.12 ± 0.04 (no difference seen: +0.00 ± 0.00) | 91.3 % ± 11.5 (no difference seen: +0.0 % ± 0.0) |

**The bots did not react to "No sandbag penalty"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.

### Verdict

- **No sandbag penalty: cannot judge yet: the bots do not know how to answer this rule.** Overtricks a hand: no difference seen, hoped up; The bots bid 100 % of deals exactly as under the shipped rules, and this rule is meant to change the bidding: it has not been tested; Contracts made: unchanged, as hoped (to within the interval).

Note: Control, run again now that bids are read apart from play: the rule is marked as one meant to move the bidding.

Run: `npm run experiment -- spades-control --deals=100`
