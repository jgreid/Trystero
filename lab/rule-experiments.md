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

---

## 2026-12-25 · `e195872` · under-the-rose-rules (underTheRose)

Hunch: A rule that pays the caller more, or lets them call more, brings more bluffs caught and more callers fooled without catching more honest bids.

100 deals on each of 2 seeds, the same deals under every rule; 35,200 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts, habits as shipped

| Rule | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.40 ± 0.08 | 0.15 ± 0.05 | 41.9 % ± 3.5 | 29.3 % ± 5.0 | 34.1 % ± 3.3 | 2.05 ± 0.11 | 73.4 % ± 3.9 | 61.3 % ± 3.3 | 8.62 ± 0.47 | 30.5 % ± 6.4 |
| Every stake halved | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 4.31 ± 0.23 (**down** −4.31 ± 0.23) | 22.5 % ± 5.8 (**down** −8.0 % ± 3.8) |
| Every call stakes 3 | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 6.15 ± 0.32 (**down** −2.46 ± 0.27) | 20.0 % ± 5.6 (**down** −10.5 % ± 4.3) |
| A wrong call loses two stakes | 0.21 ± 0.06 (**down** −0.19 ± 0.06) | 0.04 ± 0.03 (**down** −0.11 ± 0.05) | 22.0 % ± 3.2 (**down** −19.9 % ± 3.8) | 15.4 % ± 3.8 (**down** −13.9 % ± 4.6) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 0.92 ± 0.10 (**down** −1.13 ± 0.13) | 85.9 % ± 4.9 (**up** +12.5 % ± 4.7) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 2.4) | 3.88 ± 0.55 (**down** −4.74 ± 0.61) | 23.5 % ± 5.9 (no difference seen: −7.0 % ± 7.7) |
| A wrong call loses three stakes | 0.13 ± 0.05 (**down** −0.28 ± 0.07) | 0.01 ± 0.01 (**down** −0.14 ± 0.05) | 14.6 % ± 2.9 (**down** −27.3 % ± 3.7) | 9.2 % ± 3.2 (**down** −20.1 % ± 5.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 0.58 ± 0.09 (**down** −1.47 ± 0.13) | 87.9 % ± 6.2 (**up** +14.5 % ± 5.9) | 62.1 % ± 3.3 (no difference seen: +0.9 % ± 2.5) | 2.48 ± 0.53 (**down** −6.14 ± 0.63) | 14.5 % ± 4.9 (**down** −16.0 % ± 7.4) |
| A call at the opening lead | 0.39 ± 0.08 (no difference seen: −0.02 ± 0.05) | 0.18 ± 0.06 (no difference seen: +0.03 ± 0.04) | 43.8 % ± 3.6 (no difference seen: +1.9 % ± 2.7) | 28.2 % ± 5.0 (no difference seen: −1.1 % ± 3.4) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.15 ± 0.10 (no difference seen: +0.10 ± 0.10) | 71.6 % ± 4.1 (no difference seen: −1.8 % ± 3.3) | 61.5 % ± 3.2 (no difference seen: +0.2 % ± 2.5) | 10.20 ± 0.55 (**up** +1.58 ± 0.46) | 40.0 % ± 6.8 (**up** +9.5 % ± 5.5) |
| No call before the third lead | 0.38 ± 0.08 (no difference seen: −0.02 ± 0.04) | 0.14 ± 0.05 (no difference seen: −0.02 ± 0.03) | 38.5 % ± 3.4 (no difference seen: −3.4 % ± 2.5) | 27.8 % ± 4.9 (no difference seen: −1.5 % ± 3.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 1.91 ± 0.11 (**down** −0.14 ± 0.09) | 73.0 % ± 4.3 (no difference seen: −0.4 % ± 2.9) | 60.4 % ± 3.4 (no difference seen: −0.9 % ± 2.2) | 6.93 ± 0.38 (**down** −1.68 ± 0.39) | 29.5 % ± 6.3 (no difference seen: −1.0 % ± 6.1) |
| A made bid scores 5 and a point a trick | 0.59 ± 0.10 (**up** +0.19 ± 0.08) | 0.27 ± 0.06 (**up** +0.12 ± 0.05) | 42.2 % ± 4.7 (no difference seen: +0.2 % ± 3.7) | 29.2 % ± 4.1 (no difference seen: −0.1 % ± 4.1) | 50.5 % ± 3.6 (**up** +16.4 % ± 2.5) | 2.06 ± 0.11 (no difference seen: +0.01 ± 0.10) | 69.2 % ± 4.1 (no difference seen: −4.2 % ± 3.3) | 62.4 % ± 3.1 (no difference seen: +1.1 % ± 3.0) | 8.64 ± 0.48 (no difference seen: +0.03 ± 0.39) | 40.5 % ± 6.8 (no difference seen: +10.0 % ± 6.9) |
| A made bid scores 15 and a point a trick | 0.30 ± 0.07 (**down** −0.10 ± 0.05) | 0.13 ± 0.05 (no difference seen: −0.03 ± 0.03) | 41.4 % ± 3.1 (no difference seen: −0.6 % ± 1.8) | 27.9 % ± 5.9 (no difference seen: −1.4 % ± 3.7) | 26.9 % ± 3.1 (**down** −7.3 % ± 1.8) | 2.04 ± 0.11 (no difference seen: −0.01 ± 0.05) | 74.2 % ± 3.9 (no difference seen: +0.8 % ± 1.8) | 61.6 % ± 3.4 (no difference seen: +0.4 % ± 1.9) | 8.55 ± 0.48 (no difference seen: −0.06 ± 0.22) | 28.5 % ± 6.3 (no difference seen: −2.0 % ± 4.4) |
| 10 and two points a trick | 0.38 ± 0.08 (no difference seen: −0.02 ± 0.04) | 0.15 ± 0.05 (no difference seen: −0.01 ± 0.02) | 40.1 % ± 3.3 (no difference seen: −1.8 % ± 1.6) | 30.5 % ± 5.5 (no difference seen: +1.2 % ± 3.3) | 31.1 % ± 3.2 (**down** −3.0 % ± 1.4) | 2.02 ± 0.11 (no difference seen: −0.02 ± 0.05) | 73.3 % ± 4.1 (no difference seen: −0.1 % ± 1.4) | 62.3 % ± 3.3 (no difference seen: +1.0 % ± 1.7) | 8.49 ± 0.47 (no difference seen: −0.12 ± 0.18) | 25.5 % ± 6.1 (no difference seen: −5.0 % ± 4.6) |
| 5 and three points a trick | 0.51 ± 0.09 (no difference seen: +0.11 ± 0.07) | 0.30 ± 0.07 (**up** +0.14 ± 0.05) | 37.5 % ± 3.9 (no difference seen: −4.5 % ± 3.0) | 30.6 % ± 4.5 (no difference seen: +1.3 % ± 4.7) | 41.6 % ± 3.5 (**up** +7.5 % ± 2.5) | 2.06 ± 0.11 (no difference seen: +0.02 ± 0.08) | 67.1 % ± 4.2 (**down** −6.3 % ± 3.0) | 62.1 % ± 3.3 (no difference seen: +0.9 % ± 2.9) | 8.75 ± 0.48 (no difference seen: +0.13 ± 0.32) | 29.0 % ± 6.3 (no difference seen: −1.5 % ± 7.3) |
| A made bid never named right scores 3 more | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 8.62 ± 0.47 (no difference seen: +0.00 ± 0.00) | 25.0 % ± 6.0 (no difference seen: −5.5 % ± 4.6) |
| A made bid never named right scores 5 more | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 8.62 ± 0.47 (no difference seen: +0.00 ± 0.00) | 21.0 % ± 5.7 (**down** −9.5 % ± 5.1) |
| Five cards each | 0.28 ± 0.07 (no difference seen: −0.12 ± 0.10) | 0.11 ± 0.05 (no difference seen: −0.04 ± 0.07) | 37.8 % ± 3.2 (no difference seen: −4.1 % ± 4.6) | 25.2 % ± 5.8 (no difference seen: −4.1 % ± 7.3) | 28.2 % ± 3.1 (**down** −5.9 % ± 3.8) | 1.80 ± 0.10 (**down** −0.24 ± 0.15) | 75.9 % ± 4.6 (no difference seen: +2.5 % ± 6.2) | 63.6 % ± 3.3 (no difference seen: +2.4 % ± 4.7) | 5.25 ± 0.29 (**down** −3.37 ± 0.56) | 25.0 % ± 6.0 (no difference seen: −5.5 % ± 8.2) |
| Nine cards each | 0.35 ± 0.08 (no difference seen: −0.05 ± 0.11) | 0.13 ± 0.05 (no difference seen: −0.02 ± 0.07) | 40.0 % ± 3.5 (no difference seen: −1.9 % ± 5.0) | 22.7 % ± 4.5 (no difference seen: −6.6 % ± 7.1) | 38.5 % ± 3.4 (no difference seen: +4.4 % ± 3.9) | 1.91 ± 0.11 (no difference seen: −0.14 ± 0.15) | 69.9 % ± 4.8 (no difference seen: −3.5 % ± 6.1) | 60.6 % ± 3.3 (no difference seen: −0.6 % ± 4.4) | 10.86 ± 0.64 (**up** +2.24 ± 0.78) | 40.5 % ± 6.8 (no difference seen: +10.0 % ± 9.4) |
| Ten cards each | 0.34 ± 0.08 (no difference seen: −0.06 ± 0.11) | 0.12 ± 0.05 (no difference seen: −0.04 ± 0.07) | 37.1 % ± 3.8 (no difference seen: −4.9 % ± 4.8) | 21.8 % ± 4.5 (no difference seen: −7.5 % ± 7.2) | 39.6 % ± 3.7 (no difference seen: +5.5 % ± 4.1) | 1.79 ± 0.11 (**down** −0.26 ± 0.16) | 69.3 % ± 4.5 (no difference seen: −4.1 % ± 6.0) | 61.9 % ± 3.3 (no difference seen: +0.6 % ± 4.6) | 11.39 ± 0.76 (**up** +2.78 ± 0.91) | 36.0 % ± 6.7 (no difference seen: +5.5 % ± 9.0) |

**The bots did not react to "Every stake halved"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
**The bots did not react to "Every call stakes 3"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
Under "A wrong call loses two stakes" 13 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A wrong call loses two stakes"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A wrong call loses three stakes" 5 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A wrong call loses three stakes"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A call at the opening lead" 53 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A call at the opening lead"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "No call before the third lead" 44 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "No call before the third lead"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A made bid scores 5 and a point a trick" 47 % of deals were played card for card as under the shipped rules.
Under "A made bid scores 15 and a point a trick" 74 % of deals were played card for card as under the shipped rules.
Under "10 and two points a trick" 81 % of deals were played card for card as under the shipped rules.
Under "5 and three points a trick" 51 % of deals were played card for card as under the shipped rules.
**The bots did not react to "A made bid never named right scores 3 more"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
**The bots did not react to "A made bid never named right scores 5 more"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
Under "Five cards each" 0 % of deals were played card for card as under the shipped rules.
Under "Nine cards each" 0 % of deals were played card for card as under the shipped rules.
Under "Ten cards each" 0 % of deals were played card for card as under the shipped rules.

### One Expert among three Standard bots

| Rule | Hero’s score against the rest | Hands the hero wins | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.02 ± 0.04 | 23.7 % ± 5.7 | 0.06 ± 0.03 | 0.01 ± 0.02 | 30.9 % ± 2.5 | 14.6 % ± 7.7 | 10.3 % ± 1.7 | 1.48 ± 0.10 | 79.3 % ± 4.6 | 61.4 % ± 3.4 | 5.81 ± 0.46 | 28.0 % ± 6.2 |
| Every stake halved | 0.01 ± 0.04 (no difference seen: −0.02 ± 0.01) | 24.3 % ± 5.8 (no difference seen: +0.6 % ± 2.6) | 0.06 ± 0.03 (no difference seen: +0.00 ± 0.00) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 30.9 % ± 2.5 (no difference seen: +0.0 % ± 0.0) | 14.6 % ± 7.7 (no difference seen: +0.0 % ± 0.0) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.48 ± 0.10 (no difference seen: +0.00 ± 0.00) | 79.3 % ± 4.6 (no difference seen: +0.0 % ± 0.0) | 61.4 % ± 3.4 (no difference seen: +0.0 % ± 0.0) | 2.90 ± 0.23 (**down** −2.90 ± 0.23) | 22.0 % ± 5.8 (**down** −6.0 % ± 3.3) |
| Every call stakes 3 | 0.01 ± 0.04 (no difference seen: −0.02 ± 0.01) | 25.5 % ± 5.9 (no difference seen: +1.8 % ± 2.5) | 0.06 ± 0.03 (no difference seen: +0.00 ± 0.00) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 30.9 % ± 2.5 (no difference seen: +0.0 % ± 0.0) | 14.6 % ± 7.7 (no difference seen: +0.0 % ± 0.0) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.48 ± 0.10 (no difference seen: +0.00 ± 0.00) | 79.3 % ± 4.6 (no difference seen: +0.0 % ± 0.0) | 61.4 % ± 3.4 (no difference seen: +0.0 % ± 0.0) | 4.42 ± 0.31 (**down** −1.38 ± 0.25) | 22.0 % ± 5.8 (**down** −6.0 % ± 3.6) |
| A wrong call loses two stakes | 0.02 ± 0.04 (no difference seen: −0.01 ± 0.03) | 27.2 % ± 5.9 (no difference seen: +3.5 % ± 5.1) | 0.01 ± 0.01 (**down** −0.06 ± 0.03) | 0.00 ± 0.00 (no difference seen: −0.01 ± 0.02) | 13.1 % ± 2.3 (**down** −17.8 % ± 2.6) | 1.2 % ± 2.4 (**down** −13.4 % ± 7.4) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 0.51 ± 0.09 (**down** −0.97 ± 0.11) | 93.1 % ± 6.4 (**up** +13.8 % ± 6.2) | 63.2 % ± 3.3 (no difference seen: +1.9 % ± 1.9) | 1.93 ± 0.40 (**down** −3.88 ± 0.50) | 9.0 % ± 4.0 (**down** −19.0 % ± 6.4) |
| A wrong call loses three stakes | 0.02 ± 0.04 (no difference seen: −0.01 ± 0.03) | 27.4 % ± 5.9 (no difference seen: +3.8 % ± 5.1) | 0.01 ± 0.01 (**down** −0.06 ± 0.03) | 0.00 ± 0.00 (no difference seen: −0.01 ± 0.02) | 8.6 % ± 1.9 (**down** −22.3 % ± 2.6) | 1.2 % ± 2.4 (**down** −13.4 % ± 7.4) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 0.33 ± 0.07 (**down** −1.15 ± 0.11) | 95.5 % ± 5.0 (**up** +16.1 % ± 5.6) | 63.9 % ± 3.2 (no difference seen: +2.5 % ± 2.2) | 1.27 ± 0.30 (**down** −4.54 ± 0.46) | 6.5 % ± 3.4 (**down** −21.5 % ± 6.6) |
| A call at the opening lead | 0.03 ± 0.04 (no difference seen: +0.00 ± 0.01) | 24.7 % ± 5.8 (no difference seen: +1.0 % ± 1.4) | 0.06 ± 0.03 (no difference seen: +0.00 ± 0.00) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 31.1 % ± 2.5 (no difference seen: +0.1 % ± 0.3) | 14.6 % ± 7.7 (no difference seen: +0.0 % ± 0.0) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.48 ± 0.11 (no difference seen: +0.00 ± 0.01) | 79.4 % ± 4.6 (no difference seen: +0.1 % ± 0.1) | 61.5 % ± 3.4 (no difference seen: +0.1 % ± 0.7) | 5.87 ± 0.47 (no difference seen: +0.06 ± 0.06) | 29.5 % ± 6.3 (no difference seen: +1.5 % ± 1.7) |
| No call before the third lead | 0.01 ± 0.04 (no difference seen: −0.01 ± 0.03) | 23.7 % ± 5.6 (no difference seen: +0.0 % ± 3.3) | 0.07 ± 0.03 (no difference seen: +0.01 ± 0.02) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 28.6 % ± 2.6 (**down** −2.4 % ± 1.5) | 15.9 % ± 7.9 (no difference seen: +1.2 % ± 4.1) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.36 ± 0.10 (**down** −0.11 ± 0.07) | 80.1 % ± 4.6 (no difference seen: +0.8 % ± 2.7) | 62.9 % ± 3.3 (no difference seen: +1.5 % ± 1.7) | 4.86 ± 0.40 (**down** −0.95 ± 0.35) | 25.0 % ± 6.0 (no difference seen: −3.0 % ± 4.6) |
| A made bid scores 5 and a point a trick | 0.05 ± 0.04 (no difference seen: +0.03 ± 0.03) | 25.9 % ± 5.8 (no difference seen: +2.3 % ± 3.8) | 0.07 ± 0.04 (no difference seen: +0.01 ± 0.02) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 30.7 % ± 2.5 (no difference seen: −0.2 % ± 1.0) | 14.0 % ± 6.6 (no difference seen: −0.6 % ± 3.5) | 13.4 % ± 1.7 (**up** +3.1 % ± 1.1) | 1.43 ± 0.10 (no difference seen: −0.05 ± 0.04) | 79.7 % ± 4.7 (no difference seen: +0.4 % ± 1.3) | 60.4 % ± 3.4 (no difference seen: −1.0 % ± 1.7) | 5.63 ± 0.45 (no difference seen: −0.17 ± 0.15) | 36.0 % ± 6.7 (no difference seen: +8.0 % ± 5.3) |
| A made bid scores 15 and a point a trick | 0.01 ± 0.05 (no difference seen: −0.01 ± 0.02) | 24.2 % ± 5.8 (no difference seen: +0.5 % ± 2.7) | 0.04 ± 0.03 (no difference seen: −0.01 ± 0.02) | 0.01 ± 0.01 (no difference seen: −0.01 ± 0.01) | 30.4 % ± 2.4 (no difference seen: −0.5 % ± 0.9) | 14.1 % ± 8.5 (no difference seen: −0.6 % ± 4.2) | 8.0 % ± 1.6 (**down** −2.2 % ± 1.0) | 1.47 ± 0.11 (no difference seen: −0.01 ± 0.03) | 79.5 % ± 4.6 (no difference seen: +0.2 % ± 1.9) | 62.1 % ± 3.4 (no difference seen: +0.7 % ± 1.0) | 5.76 ± 0.47 (no difference seen: −0.04 ± 0.14) | 27.0 % ± 6.2 (no difference seen: −1.0 % ± 3.7) |
| 10 and two points a trick | 0.02 ± 0.04 (no difference seen: −0.00 ± 0.01) | 25.5 % ± 5.9 (no difference seen: +1.8 % ± 2.9) | 0.06 ± 0.03 (no difference seen: −0.00 ± 0.01) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 30.7 % ± 2.5 (no difference seen: −0.2 % ± 0.5) | 14.3 % ± 7.8 (no difference seen: −0.3 % ± 2.3) | 9.6 % ± 1.7 (no difference seen: −0.6 % ± 0.6) | 1.47 ± 0.10 (no difference seen: −0.01 ± 0.02) | 79.3 % ± 4.6 (no difference seen: −0.1 % ± 0.8) | 61.6 % ± 3.4 (no difference seen: +0.2 % ± 0.7) | 5.78 ± 0.46 (no difference seen: −0.03 ± 0.05) | 25.0 % ± 6.0 (no difference seen: −3.0 % ± 3.1) |
| 5 and three points a trick | 0.04 ± 0.03 (no difference seen: +0.01 ± 0.02) | 27.4 % ± 6.0 (no difference seen: +3.8 % ± 4.3) | 0.07 ± 0.04 (no difference seen: +0.01 ± 0.02) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 31.2 % ± 2.5 (no difference seen: +0.2 % ± 0.8) | 14.9 % ± 7.2 (no difference seen: +0.3 % ± 5.0) | 11.8 % ± 1.7 (no difference seen: +1.5 % ± 1.2) | 1.47 ± 0.10 (no difference seen: −0.01 ± 0.03) | 79.9 % ± 4.5 (no difference seen: +0.5 % ± 1.1) | 60.9 % ± 3.4 (no difference seen: −0.5 % ± 1.4) | 5.78 ± 0.46 (no difference seen: −0.03 ± 0.14) | 24.0 % ± 5.9 (no difference seen: −4.0 % ± 5.4) |
| A made bid never named right scores 3 more | 0.04 ± 0.05 (no difference seen: +0.01 ± 0.01) | 23.9 % ± 5.8 (no difference seen: +0.3 % ± 1.5) | 0.06 ± 0.03 (no difference seen: +0.00 ± 0.00) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 30.9 % ± 2.5 (no difference seen: +0.0 % ± 0.0) | 14.6 % ± 7.7 (no difference seen: +0.0 % ± 0.0) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.48 ± 0.10 (no difference seen: +0.00 ± 0.00) | 79.3 % ± 4.6 (no difference seen: +0.0 % ± 0.0) | 61.4 % ± 3.4 (no difference seen: +0.0 % ± 0.0) | 5.81 ± 0.46 (no difference seen: +0.00 ± 0.00) | 20.5 % ± 5.6 (**down** −7.5 % ± 4.6) |
| A made bid never named right scores 5 more | 0.04 ± 0.06 (no difference seen: +0.02 ± 0.02) | 23.2 % ± 5.8 (no difference seen: −0.5 % ± 2.2) | 0.06 ± 0.03 (no difference seen: +0.00 ± 0.00) | 0.01 ± 0.02 (no difference seen: +0.00 ± 0.00) | 30.9 % ± 2.5 (no difference seen: +0.0 % ± 0.0) | 14.6 % ± 7.7 (no difference seen: +0.0 % ± 0.0) | 10.3 % ± 1.7 (no difference seen: +0.0 % ± 0.0) | 1.48 ± 0.10 (no difference seen: +0.00 ± 0.00) | 79.3 % ± 4.6 (no difference seen: +0.0 % ± 0.0) | 61.4 % ± 3.4 (no difference seen: +0.0 % ± 0.0) | 5.81 ± 0.46 (no difference seen: +0.00 ± 0.00) | 18.0 % ± 5.3 (**down** −10.0 % ± 4.4) |
| Five cards each | 0.02 ± 0.05 (no difference seen: −0.01 ± 0.07) | 25.7 % ± 5.9 (no difference seen: +2.0 % ± 7.9) | 0.04 ± 0.03 (no difference seen: −0.02 ± 0.04) | 0.01 ± 0.01 (no difference seen: −0.01 ± 0.02) | 26.4 % ± 2.5 (no difference seen: −4.5 % ± 3.5) | 13.0 % ± 9.0 (no difference seen: −1.7 % ± 11.4) | 6.8 % ± 1.5 (**down** −3.5 % ± 1.9) | 1.31 ± 0.10 (no difference seen: −0.16 ± 0.15) | 77.6 % ± 4.9 (no difference seen: −1.8 % ± 6.5) | 66.8 % ± 3.2 (no difference seen: +5.4 % ± 4.5) | 3.56 ± 0.30 (**down** −2.25 ± 0.54) | 20.0 % ± 5.6 (no difference seen: −8.0 % ± 8.6) |
| Nine cards each | 0.05 ± 0.05 (no difference seen: +0.02 ± 0.07) | 31.1 % ± 6.3 (no difference seen: +7.5 % ± 8.8) | 0.04 ± 0.03 (no difference seen: −0.02 ± 0.04) | 0.01 ± 0.01 (no difference seen: −0.00 ± 0.02) | 29.5 % ± 2.6 (no difference seen: −1.4 % ± 3.6) | 10.1 % ± 6.7 (no difference seen: −4.5 % ± 10.5) | 9.9 % ± 1.7 (no difference seen: −0.4 % ± 2.2) | 1.43 ± 0.10 (no difference seen: −0.05 ± 0.15) | 77.5 % ± 4.6 (no difference seen: −1.8 % ± 6.6) | 60.4 % ± 3.3 (no difference seen: −1.0 % ± 4.5) | 7.67 ± 0.61 (**up** +1.86 ± 0.75) | 33.0 % ± 6.5 (no difference seen: +5.0 % ± 9.4) |
| Ten cards each | 0.01 ± 0.05 (no difference seen: −0.01 ± 0.06) | 26.8 % ± 6.0 (no difference seen: +3.1 % ± 8.2) | 0.05 ± 0.03 (no difference seen: −0.01 ± 0.05) | 0.02 ± 0.02 (no difference seen: +0.01 ± 0.03) | 28.0 % ± 3.0 (no difference seen: −2.9 % ± 3.9) | 12.0 % ± 7.0 (no difference seen: −2.6 % ± 10.8) | 10.4 % ± 1.7 (no difference seen: +0.1 % ± 2.0) | 1.37 ± 0.11 (no difference seen: −0.10 ± 0.16) | 77.0 % ± 4.9 (no difference seen: −2.3 % ± 6.5) | 58.0 % ± 3.4 (no difference seen: −3.4 % ± 4.9) | 8.19 ± 0.70 (**up** +2.38 ± 0.84) | 24.5 % ± 6.0 (no difference seen: −3.5 % ± 8.3) |

**The bots did not react to "Every stake halved"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
**The bots did not react to "Every call stakes 3"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
Under "A wrong call loses two stakes" 24 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A wrong call loses two stakes"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A wrong call loses three stakes" 13 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A wrong call loses three stakes"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A call at the opening lead" 98 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A call at the opening lead"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "No call before the third lead" 70 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "No call before the third lead"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A made bid scores 5 and a point a trick" 87 % of deals were played card for card as under the shipped rules.
Under "A made bid scores 15 and a point a trick" 91 % of deals were played card for card as under the shipped rules.
Under "10 and two points a trick" 96 % of deals were played card for card as under the shipped rules.
Under "5 and three points a trick" 86 % of deals were played card for card as under the shipped rules.
**The bots did not react to "A made bid never named right scores 3 more"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
**The bots did not react to "A made bid never named right scores 5 more"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
Under "Five cards each" 0 % of deals were played card for card as under the shipped rules.
Under "Nine cards each" 0 % of deals were played card for card as under the shipped rules.
Under "Ten cards each" 0 % of deals were played card for card as under the shipped rules.

### Every seat on the habit that settled under each rule

| Rule | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.40 ± 0.08 | 0.15 ± 0.05 | 41.9 % ± 3.5 | 29.3 % ± 5.0 | 34.1 % ± 3.3 | 2.05 ± 0.11 | 73.4 % ± 3.9 | 61.3 % ± 3.3 | 8.62 ± 0.47 | 30.5 % ± 6.4 |
| Every stake halved | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 4.31 ± 0.23 (**down** −4.31 ± 0.23) | 22.5 % ± 5.8 (**down** −8.0 % ± 3.8) |
| Every call stakes 3 | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 6.15 ± 0.32 (**down** −2.46 ± 0.27) | 20.0 % ± 5.6 (**down** −10.5 % ± 4.3) |
| A wrong call loses two stakes | 0.21 ± 0.06 (**down** −0.19 ± 0.06) | 0.04 ± 0.03 (**down** −0.11 ± 0.05) | 22.0 % ± 3.2 (**down** −19.9 % ± 3.8) | 15.4 % ± 3.8 (**down** −13.9 % ± 4.6) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 0.92 ± 0.10 (**down** −1.13 ± 0.13) | 85.9 % ± 4.9 (**up** +12.5 % ± 4.7) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 2.4) | 3.88 ± 0.55 (**down** −4.74 ± 0.61) | 23.5 % ± 5.9 (no difference seen: −7.0 % ± 7.7) |
| A wrong call loses three stakes | 0.13 ± 0.05 (**down** −0.28 ± 0.07) | 0.01 ± 0.01 (**down** −0.14 ± 0.05) | 14.6 % ± 2.9 (**down** −27.3 % ± 3.7) | 9.2 % ± 3.2 (**down** −20.1 % ± 5.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 0.58 ± 0.09 (**down** −1.47 ± 0.13) | 87.9 % ± 6.2 (**up** +14.5 % ± 5.9) | 62.1 % ± 3.3 (no difference seen: +0.9 % ± 2.5) | 2.48 ± 0.53 (**down** −6.14 ± 0.63) | 14.5 % ± 4.9 (**down** −16.0 % ± 7.4) |
| A call at the opening lead | 0.39 ± 0.08 (no difference seen: −0.02 ± 0.05) | 0.18 ± 0.06 (no difference seen: +0.03 ± 0.04) | 43.8 % ± 3.6 (no difference seen: +1.9 % ± 2.7) | 28.2 % ± 5.0 (no difference seen: −1.1 % ± 3.4) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.15 ± 0.10 (no difference seen: +0.10 ± 0.10) | 71.6 % ± 4.1 (no difference seen: −1.8 % ± 3.3) | 61.5 % ± 3.2 (no difference seen: +0.2 % ± 2.5) | 10.20 ± 0.55 (**up** +1.58 ± 0.46) | 40.0 % ± 6.8 (**up** +9.5 % ± 5.5) |
| No call before the third lead | 0.38 ± 0.08 (no difference seen: −0.02 ± 0.04) | 0.14 ± 0.05 (no difference seen: −0.02 ± 0.03) | 38.5 % ± 3.4 (no difference seen: −3.4 % ± 2.5) | 27.8 % ± 4.9 (no difference seen: −1.5 % ± 3.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 1.91 ± 0.11 (**down** −0.14 ± 0.09) | 73.0 % ± 4.3 (no difference seen: −0.4 % ± 2.9) | 60.4 % ± 3.4 (no difference seen: −0.9 % ± 2.2) | 6.93 ± 0.38 (**down** −1.68 ± 0.39) | 29.5 % ± 6.3 (no difference seen: −1.0 % ± 6.1) |
| A made bid scores 5 and a point a trick | 0.59 ± 0.10 (**up** +0.19 ± 0.08) | 0.27 ± 0.06 (**up** +0.12 ± 0.05) | 42.2 % ± 4.7 (no difference seen: +0.2 % ± 3.7) | 29.2 % ± 4.1 (no difference seen: −0.1 % ± 4.1) | 50.5 % ± 3.6 (**up** +16.4 % ± 2.5) | 2.06 ± 0.11 (no difference seen: +0.01 ± 0.10) | 69.2 % ± 4.1 (no difference seen: −4.2 % ± 3.3) | 62.4 % ± 3.1 (no difference seen: +1.1 % ± 3.0) | 8.64 ± 0.48 (no difference seen: +0.03 ± 0.39) | 40.5 % ± 6.8 (no difference seen: +10.0 % ± 6.9) |
| A made bid scores 15 and a point a trick | 0.30 ± 0.07 (**down** −0.10 ± 0.05) | 0.13 ± 0.05 (no difference seen: −0.03 ± 0.03) | 41.4 % ± 3.1 (no difference seen: −0.6 % ± 1.8) | 27.9 % ± 5.9 (no difference seen: −1.4 % ± 3.7) | 26.9 % ± 3.1 (**down** −7.3 % ± 1.8) | 2.04 ± 0.11 (no difference seen: −0.01 ± 0.05) | 74.2 % ± 3.9 (no difference seen: +0.8 % ± 1.8) | 61.6 % ± 3.4 (no difference seen: +0.4 % ± 1.9) | 8.55 ± 0.48 (no difference seen: −0.06 ± 0.22) | 28.5 % ± 6.3 (no difference seen: −2.0 % ± 4.4) |
| 10 and two points a trick | 0.38 ± 0.08 (no difference seen: −0.02 ± 0.04) | 0.15 ± 0.05 (no difference seen: −0.01 ± 0.02) | 40.1 % ± 3.3 (no difference seen: −1.8 % ± 1.6) | 30.5 % ± 5.5 (no difference seen: +1.2 % ± 3.3) | 31.1 % ± 3.2 (**down** −3.0 % ± 1.4) | 2.02 ± 0.11 (no difference seen: −0.02 ± 0.05) | 73.3 % ± 4.1 (no difference seen: −0.1 % ± 1.4) | 62.3 % ± 3.3 (no difference seen: +1.0 % ± 1.7) | 8.49 ± 0.47 (no difference seen: −0.12 ± 0.18) | 25.5 % ± 6.1 (no difference seen: −5.0 % ± 4.6) |
| 5 and three points a trick | 0.51 ± 0.09 (no difference seen: +0.11 ± 0.07) | 0.30 ± 0.07 (**up** +0.14 ± 0.05) | 37.5 % ± 3.9 (no difference seen: −4.5 % ± 3.0) | 30.6 % ± 4.5 (no difference seen: +1.3 % ± 4.7) | 41.6 % ± 3.5 (**up** +7.5 % ± 2.5) | 2.06 ± 0.11 (no difference seen: +0.02 ± 0.08) | 67.1 % ± 4.2 (**down** −6.3 % ± 3.0) | 62.1 % ± 3.3 (no difference seen: +0.9 % ± 2.9) | 8.75 ± 0.48 (no difference seen: +0.13 ± 0.32) | 29.0 % ± 6.3 (no difference seen: −1.5 % ± 7.3) |
| A made bid never named right scores 3 more | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 8.62 ± 0.47 (no difference seen: +0.00 ± 0.00) | 25.0 % ± 6.0 (no difference seen: −5.5 % ± 4.6) |
| A made bid never named right scores 5 more | 0.40 ± 0.08 (no difference seen: +0.00 ± 0.00) | 0.15 ± 0.05 (no difference seen: +0.00 ± 0.00) | 41.9 % ± 3.5 (no difference seen: +0.0 % ± 0.0) | 29.3 % ± 5.0 (no difference seen: +0.0 % ± 0.0) | 34.1 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 2.05 ± 0.11 (no difference seen: +0.00 ± 0.00) | 73.4 % ± 3.9 (no difference seen: +0.0 % ± 0.0) | 61.3 % ± 3.3 (no difference seen: +0.0 % ± 0.0) | 8.62 ± 0.47 (no difference seen: +0.00 ± 0.00) | 21.0 % ± 5.7 (**down** −9.5 % ± 5.1) |
| Five cards each | 0.28 ± 0.07 (no difference seen: −0.12 ± 0.10) | 0.11 ± 0.05 (no difference seen: −0.04 ± 0.07) | 37.8 % ± 3.2 (no difference seen: −4.1 % ± 4.6) | 25.2 % ± 5.8 (no difference seen: −4.1 % ± 7.3) | 28.2 % ± 3.1 (**down** −5.9 % ± 3.8) | 1.80 ± 0.10 (**down** −0.24 ± 0.15) | 75.9 % ± 4.6 (no difference seen: +2.5 % ± 6.2) | 63.6 % ± 3.3 (no difference seen: +2.4 % ± 4.7) | 5.25 ± 0.29 (**down** −3.37 ± 0.56) | 25.0 % ± 6.0 (no difference seen: −5.5 % ± 8.2) |
| Nine cards each | 0.35 ± 0.08 (no difference seen: −0.05 ± 0.11) | 0.13 ± 0.05 (no difference seen: −0.02 ± 0.07) | 40.0 % ± 3.5 (no difference seen: −1.9 % ± 5.0) | 22.7 % ± 4.5 (no difference seen: −6.6 % ± 7.1) | 38.5 % ± 3.4 (no difference seen: +4.4 % ± 3.9) | 1.91 ± 0.11 (no difference seen: −0.14 ± 0.15) | 69.9 % ± 4.8 (no difference seen: −3.5 % ± 6.1) | 60.6 % ± 3.3 (no difference seen: −0.6 % ± 4.4) | 10.86 ± 0.64 (**up** +2.24 ± 0.78) | 40.5 % ± 6.8 (no difference seen: +10.0 % ± 9.4) |
| Ten cards each | 0.34 ± 0.08 (no difference seen: −0.06 ± 0.11) | 0.12 ± 0.05 (no difference seen: −0.04 ± 0.07) | 37.1 % ± 3.8 (no difference seen: −4.9 % ± 4.8) | 21.8 % ± 4.5 (no difference seen: −7.5 % ± 7.2) | 39.6 % ± 3.7 (no difference seen: +5.5 % ± 4.1) | 1.79 ± 0.11 (**down** −0.26 ± 0.16) | 69.3 % ± 4.5 (no difference seen: −4.1 % ± 6.0) | 61.9 % ± 3.3 (no difference seen: +0.6 % ± 4.6) | 11.39 ± 0.76 (**up** +2.78 ± 0.91) | 36.0 % ± 6.7 (no difference seen: +5.5 % ± 9.0) |

**The bots did not react to "Every stake halved"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
**The bots did not react to "Every call stakes 3"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
Under "A wrong call loses two stakes" 13 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A wrong call loses two stakes"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A wrong call loses three stakes" 5 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A wrong call loses three stakes"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A call at the opening lead" 53 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "A call at the opening lead"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "No call before the third lead" 44 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "No call before the third lead"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A made bid scores 5 and a point a trick" 47 % of deals were played card for card as under the shipped rules.
Under "A made bid scores 15 and a point a trick" 74 % of deals were played card for card as under the shipped rules.
Under "10 and two points a trick" 81 % of deals were played card for card as under the shipped rules.
Under "5 and three points a trick" 51 % of deals were played card for card as under the shipped rules.
**The bots did not react to "A made bid never named right scores 3 more"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
**The bots did not react to "A made bid never named right scores 5 more"**: 100 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.
Under "Five cards each" 0 % of deals were played card for card as under the shipped rules.
Under "Nine cards each" 0 % of deals were played card for card as under the shipped rules.
Under "Ten cards each" 0 % of deals were played card for card as under the shipped rules.

### Were the bots settled under each rule?

- **As shipped**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.04, bluffing six hands in ten whatever it holds −0.00 ± 0.04, calling at even money −0.01 ± 0.01, calling only when very sure −0.04 ± 0.02. Settled on the shipped habits.
- **Every stake halved**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.04, bluffing six hands in ten whatever it holds −0.01 ± 0.03, calling at even money −0.01 ± 0.01, calling only when very sure −0.03 ± 0.02. Settled on the shipped habits.
- **Every call stakes 3**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.04, bluffing six hands in ten whatever it holds −0.01 ± 0.03, calling at even money −0.01 ± 0.01, calling only when very sure −0.03 ± 0.02. Settled on the shipped habits.
- **A wrong call loses two stakes**: against a table of the shipped habits, a lone seat gains: never bluffing −0.02 ± 0.04, bluffing six hands in ten whatever it holds −0.02 ± 0.04, calling at even money +0.01 ± 0.01, calling only when very sure −0.00 ± 0.02. Settled on the shipped habits.
- **A wrong call loses three stakes**: against a table of the shipped habits, a lone seat gains: never bluffing −0.02 ± 0.04, bluffing six hands in ten whatever it holds −0.04 ± 0.04, calling at even money −0.01 ± 0.01, calling only when very sure −0.01 ± 0.01. Settled on the shipped habits.
- **A call at the opening lead**: against a table of the shipped habits, a lone seat gains: never bluffing −0.02 ± 0.04, bluffing six hands in ten whatever it holds +0.01 ± 0.05, calling at even money −0.00 ± 0.01, calling only when very sure −0.02 ± 0.03. Settled on the shipped habits.
- **No call before the third lead**: against a table of the shipped habits, a lone seat gains: never bluffing −0.02 ± 0.04, bluffing six hands in ten whatever it holds −0.03 ± 0.04, calling at even money −0.00 ± 0.01, calling only when very sure −0.01 ± 0.02. Settled on the shipped habits.
- **A made bid scores 5 and a point a trick**: against a table of the shipped habits, a lone seat gains: never bluffing −0.04 ± 0.05, bluffing six hands in ten whatever it holds +0.00 ± 0.03, calling at even money −0.00 ± 0.01, calling only when very sure −0.01 ± 0.03. Settled on the shipped habits.
- **A made bid scores 15 and a point a trick**: against a table of the shipped habits, a lone seat gains: never bluffing −0.00 ± 0.04, bluffing six hands in ten whatever it holds −0.01 ± 0.04, calling at even money −0.01 ± 0.02, calling only when very sure −0.03 ± 0.02. Settled on the shipped habits.
- **10 and two points a trick**: against a table of the shipped habits, a lone seat gains: never bluffing −0.02 ± 0.04, bluffing six hands in ten whatever it holds −0.00 ± 0.03, calling at even money −0.01 ± 0.01, calling only when very sure −0.03 ± 0.02. Settled on the shipped habits.
- **5 and three points a trick**: against a table of the shipped habits, a lone seat gains: never bluffing −0.04 ± 0.03, bluffing six hands in ten whatever it holds −0.02 ± 0.03, calling at even money −0.01 ± 0.01, calling only when very sure −0.01 ± 0.02. Settled on the shipped habits.
- **A made bid never named right scores 3 more**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.05, bluffing six hands in ten whatever it holds −0.00 ± 0.05, calling at even money −0.01 ± 0.02, calling only when very sure −0.04 ± 0.03. Settled on the shipped habits.
- **A made bid never named right scores 5 more**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.05, bluffing six hands in ten whatever it holds −0.00 ± 0.05, calling at even money −0.01 ± 0.02, calling only when very sure −0.05 ± 0.03. Settled on the shipped habits.
- **Five cards each**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.03, bluffing six hands in ten whatever it holds −0.02 ± 0.05, calling at even money +0.00 ± 0.01, calling only when very sure −0.03 ± 0.02. Settled on the shipped habits.
- **Nine cards each**: against a table of the shipped habits, a lone seat gains: never bluffing −0.00 ± 0.04, bluffing six hands in ten whatever it holds −0.01 ± 0.04, calling at even money −0.00 ± 0.02, calling only when very sure −0.03 ± 0.03. Settled on the shipped habits.
- **Ten cards each**: against a table of the shipped habits, a lone seat gains: never bluffing −0.02 ± 0.04, bluffing six hands in ten whatever it holds +0.01 ± 0.04, calling at even money +0.01 ± 0.02, calling only when very sure −0.02 ± 0.03. Settled on the shipped habits.

A table is settled only among the habits it was offered: a habit nobody tried may still beat it.

No finding changed once the bots had settled.

### Verdict

- **Every stake halved: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; The bots played 100 % of deals card for card as under the shipped rules: they did not react to this rule; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **Every call stakes 3: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; The bots played 100 % of deals card for card as under the shipped rules: they did not react to this rule; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **A wrong call loses two stakes: the bots speak against it.** Bluffs caught a hand: went down, hoped up; Callers fooled a hand: went down, hoped up; Plain bids caught: went down, hoped unchanged.
- **A wrong call loses three stakes: the bots speak against it.** Bluffs caught a hand: went down, hoped up; Callers fooled a hand: went down, hoped up; Plain bids caught: went down, hoped unchanged.
- **A call at the opening lead: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **No call before the third lead: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **A made bid scores 5 and a point a trick: the bots support it.** Bluffs caught a hand: up, as hoped; Callers fooled a hand: up, as hoped; Plain bids caught: unchanged, as hoped (to within the interval).
- **A made bid scores 15 and a point a trick: the bots cannot say: try it with people.** Bluffs caught a hand: went down, hoped up; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **10 and two points a trick: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **5 and three points a trick: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; Callers fooled a hand: up, as hoped; Plain bids caught: unchanged, as hoped (to within the interval).
- **A made bid never named right scores 3 more: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; The bots played 100 % of deals card for card as under the shipped rules: they did not react to this rule; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **A made bid never named right scores 5 more: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; The bots played 100 % of deals card for card as under the shipped rules: they did not react to this rule; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **Five cards each: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **Nine cards each: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).
- **Ten cards each: the bots cannot say: try it with people.** Bluffs caught a hand: no difference seen, hoped up; Callers fooled a hand: no difference seen, hoped up; Plain bids caught: unchanged, as hoped (to within the interval).

Note: The fifteen rules not run on 2026-12-25's first entry.

Run: `npm run experiment -- under-the-rose-rules --only=half,flat3,wrong2,wrong3,first1,first3,made5,made15,trick2,trick3,kept3,kept5,cards5,cards9,cards10 --deals=100 --json /tmp/rose-rest.json`

---

## 2026-12-25 · `e195872` · oh-hell-control (ohHell)

Hunch: Control: without the dealer’s rule more bids are made, the dealer’s most of all.

200 deals on each of 2 seeds, the same deals under every rule; 1,600 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts (Forecaster)

| Rule | Bids made | Dealer’s bid made | Hands where every bid is made | Tricks bid for, of 7 |
| --- | --- | --- | --- | --- |
| As shipped (bids may not add up) | 56.3 % ± 1.9 | 55.3 % ± 4.9 | 0.0 % ± 0.0 | 5.89 ± 0.15 |
| The dealer may bid anything | 57.7 % ± 2.2 (no difference seen: +1.4 % ± 1.5) | 57.5 % ± 4.9 (no difference seen: +2.2 % ± 3.4) | 9.0 % ± 2.8 (**up** +9.0 % ± 2.8) | 5.90 ± 0.15 (no difference seen: +0.00 ± 0.05) |

Under "The dealer may bid anything" 77 % of deals were played card for card as under the shipped rules.

### Four Standard bots (Tactician)

| Rule | Bids made | Dealer’s bid made | Hands where every bid is made | Tricks bid for, of 7 |
| --- | --- | --- | --- | --- |
| As shipped (bids may not add up) | 43.9 % ± 1.9 | 46.8 % ± 4.9 | 0.0 % ± 0.0 | 4.17 ± 0.11 |
| The dealer may bid anything | 43.8 % ± 1.9 (no difference seen: −0.1 % ± 0.2) | 47.0 % ± 4.9 (no difference seen: +0.2 % ± 0.5) | 0.0 % ± 0.0 (no difference seen: +0.0 % ± 0.0) | 4.16 ± 0.11 (no difference seen: −0.01 ± 0.01) |

**The bots did not react to "The dealer may bid anything"**: 99 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.

### Verdict

- **The dealer may bid anything: the bots cannot say: try it with people.** Bids made: no difference seen, hoped up; Dealer’s bid made: no difference seen, hoped up.

Note: Control: the classic nearest to Under the Rose, and a rule that acts through bids the bots search.

Run: `npm run experiment -- oh-hell-control --deals=200`

---

## 2026-12-25 · `e195872` · oh-hell-control (ohHell)

Hunch: Control: without the dealer’s rule more bids are made, the dealer’s most of all.

2000 deals on each of 2 seeds, the same deals under every rule; 16,000 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts (Forecaster)

| Rule | Bids made | Dealer’s bid made | Hands where every bid is made | Tricks bid for, of 7 |
| --- | --- | --- | --- | --- |
| As shipped (bids may not add up) | 58.4 % ± 0.6 | 56.2 % ± 1.5 | 0.0 % ± 0.0 | 5.90 ± 0.05 |
| The dealer may bid anything | 59.7 % ± 0.7 (**up** +1.2 % ± 0.4) | 59.4 % ± 1.5 (**up** +3.2 % ± 1.0) | 8.2 % ± 0.8 (**up** +8.2 % ± 0.8) | 5.90 ± 0.05 (no difference seen: +0.00 ± 0.02) |

Under "The dealer may bid anything" 78 % of deals were played card for card as under the shipped rules.

### Four Standard bots (Tactician)

| Rule | Bids made | Dealer’s bid made | Hands where every bid is made | Tricks bid for, of 7 |
| --- | --- | --- | --- | --- |
| As shipped (bids may not add up) | 44.2 % ± 0.6 | 45.1 % ± 1.5 | 0.0 % ± 0.0 | 4.24 ± 0.04 |
| The dealer may bid anything | 44.2 % ± 0.6 (no difference seen: −0.0 % ± 0.1) | 45.1 % ± 1.5 (no difference seen: +0.0 % ± 0.3) | 0.1 % ± 0.1 (no difference seen: +0.1 % ± 0.1) | 4.22 ± 0.03 (**down** −0.02 ± 0.00) |

**The bots did not react to "The dealer may bid anything"**: 98 % of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.

### Verdict

- **The dealer may bid anything: the bots support it.** Bids made: up, as hoped; Dealer’s bid made: up, as hoped.

Note: The same control at ten times the deals: the first entry was too small to see the dealer's gain.

Run: `npm run experiment -- oh-hell-control --deals=2000`

---

## 2026-12-25 · `48c55fa` · under-the-rose-rules (underTheRose)

Hunch: A rule that pays the caller more, or lets them call more, brings more bluffs caught and more callers fooled without catching more honest bids.

100 deals on each of 2 seeds, the same deals under every rule; 6,600 hands in all. A difference is given with its 95 % interval and counted only when it clears 3 standard errors on all the deals and points the same way on every seed.

### Four Experts, habits as shipped

| Rule | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.36 ± 0.08 | 0.16 ± 0.05 | 38.6 % ± 3.6 | 26.6 % ± 5.0 | 34.3 % ± 3.4 | 1.98 ± 0.11 | 69.7 % ± 4.5 | 61.8 % ± 3.2 | 8.43 ± 0.49 | 29.0 % ± 6.3 |
| Two calls a seat | 0.52 ± 0.09 (**up** +0.16 ± 0.06) | 0.23 ± 0.07 (**up** +0.07 ± 0.04) | 47.7 % ± 3.7 (**up** +9.1 % ± 2.9) | 38.0 % ± 5.5 (**up** +11.3 % ± 4.5) | 34.3 % ± 3.4 (no difference seen: +0.0 % ± 0.0) | 2.63 ± 0.15 (**up** +0.65 ± 0.12) | 67.5 % ± 3.9 (no difference seen: −2.2 % ± 2.8) | 60.3 % ± 3.2 (no difference seen: −1.5 % ± 2.0) | 8.14 ± 0.72 (no difference seen: −0.28 ± 0.66) | 29.5 % ± 6.3 (no difference seen: +0.5 % ± 5.6) |
| A made bid scores 5 and a point a trick | 0.52 ± 0.09 (**up** +0.15 ± 0.07) | 0.25 ± 0.06 (**up** +0.09 ± 0.06) | 40.6 % ± 4.4 (no difference seen: +2.0 % ± 3.3) | 25.7 % ± 4.0 (no difference seen: −1.0 % ± 4.1) | 50.1 % ± 3.7 (**up** +15.9 % ± 2.7) | 2.04 ± 0.12 (no difference seen: +0.06 ± 0.10) | 65.1 % ± 4.5 (no difference seen: −4.6 % ± 3.6) | 61.3 % ± 3.2 (no difference seen: −0.5 % ± 2.7) | 8.44 ± 0.52 (no difference seen: +0.01 ± 0.38) | 39.5 % ± 6.8 (no difference seen: +10.5 % ± 6.9) |

Under "Two calls a seat" 36 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "Two calls a seat"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A made bid scores 5 and a point a trick" 51 % of deals were played card for card as under the shipped rules.

### One Expert among three Standard bots

| Rule | Hero’s score against the rest | Hands the hero wins | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | -0.01 ± 0.05 | 20.2 % ± 5.5 | 0.05 ± 0.03 | 0.01 ± 0.01 | 31.3 % ± 2.7 | 16.1 % ± 9.2 | 7.8 % ± 1.6 | 1.53 ± 0.11 | 78.8 % ± 4.7 | 63.6 % ± 3.3 | 6.05 ± 0.48 | 20.5 % ± 5.6 |
| Two calls a seat | -0.02 ± 0.05 (no difference seen: −0.01 ± 0.03) | 20.1 % ± 5.5 (no difference seen: −0.1 % ± 3.9) | 0.06 ± 0.03 (no difference seen: +0.01 ± 0.02) | 0.01 ± 0.01 (no difference seen: +0.01 ± 0.01) | 38.5 % ± 3.2 (**up** +7.2 % ± 1.9) | 19.4 % ± 9.9 (no difference seen: +3.2 % ± 6.3) | 7.8 % ± 1.6 (no difference seen: +0.0 % ± 0.0) | 1.93 ± 0.14 (**up** +0.40 ± 0.09) | 76.7 % ± 4.5 (no difference seen: −2.1 % ± 2.7) | 62.5 % ± 3.3 (no difference seen: −1.1 % ± 1.2) | 6.40 ± 0.62 (no difference seen: +0.35 ± 0.40) | 26.5 % ± 6.1 (no difference seen: +6.0 % ± 4.5) |
| A made bid scores 5 and a point a trick | -0.00 ± 0.05 (no difference seen: +0.01 ± 0.03) | 21.2 % ± 5.6 (no difference seen: +1.0 % ± 3.4) | 0.09 ± 0.04 (no difference seen: +0.04 ± 0.03) | 0.02 ± 0.02 (no difference seen: +0.01 ± 0.02) | 31.5 % ± 2.7 (no difference seen: +0.2 % ± 1.3) | 19.6 % ± 8.1 (no difference seen: +3.4 % ± 6.1) | 11.5 % ± 1.7 (**up** +3.8 % ± 1.2) | 1.54 ± 0.11 (no difference seen: +0.01 ± 0.05) | 78.0 % ± 4.6 (no difference seen: −0.8 % ± 2.0) | 63.5 % ± 3.3 (no difference seen: −0.1 % ± 1.7) | 6.10 ± 0.49 (no difference seen: +0.05 ± 0.17) | 27.0 % ± 6.2 (no difference seen: +6.5 % ± 4.6) |

Under "Two calls a seat" 56 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "Two calls a seat"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A made bid scores 5 and a point a trick" 84 % of deals were played card for card as under the shipped rules.

### Every seat on the habit that settled under each rule

| Rule | Bluffs caught a hand | Callers fooled a hand | Plain bids caught | Odd bids caught | Bids that are odd | Calls a hand | Calls right | Bids made | Points the calls move a hand | Hands whose winner the calls changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As shipped | 0.36 ± 0.08 | 0.16 ± 0.05 | 38.6 % ± 3.6 | 26.6 % ± 5.0 | 34.3 % ± 3.4 | 1.98 ± 0.11 | 69.7 % ± 4.5 | 61.8 % ± 3.2 | 8.43 ± 0.49 | 29.0 % ± 6.3 |
| Two calls a seat | 0.52 ± 0.09 (**up** +0.16 ± 0.06) | 0.23 ± 0.07 (**up** +0.07 ± 0.04) | 47.7 % ± 3.7 (**up** +9.1 % ± 2.9) | 38.0 % ± 5.5 (**up** +11.3 % ± 4.5) | 34.3 % ± 3.4 (no difference seen: +0.0 % ± 0.0) | 2.63 ± 0.15 (**up** +0.65 ± 0.12) | 67.5 % ± 3.9 (no difference seen: −2.2 % ± 2.8) | 60.3 % ± 3.2 (no difference seen: −1.5 % ± 2.0) | 8.14 ± 0.72 (no difference seen: −0.28 ± 0.66) | 29.5 % ± 6.3 (no difference seen: +0.5 % ± 5.6) |
| A made bid scores 5 and a point a trick | 0.52 ± 0.09 (**up** +0.15 ± 0.07) | 0.25 ± 0.06 (**up** +0.09 ± 0.06) | 40.6 % ± 4.4 (no difference seen: +2.0 % ± 3.3) | 25.7 % ± 4.0 (no difference seen: −1.0 % ± 4.1) | 50.1 % ± 3.7 (**up** +15.9 % ± 2.7) | 2.04 ± 0.12 (no difference seen: +0.06 ± 0.10) | 65.1 % ± 4.5 (no difference seen: −4.6 % ± 3.6) | 61.3 % ± 3.2 (no difference seen: −0.5 % ± 2.7) | 8.44 ± 0.52 (no difference seen: +0.01 ± 0.38) | 39.5 % ± 6.8 (no difference seen: +10.5 % ± 6.9) |

Under "Two calls a seat" 36 % of deals were played card for card as under the shipped rules.
**The bots bid as before under "Two calls a seat"**: 100 % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.
Under "A made bid scores 5 and a point a trick" 51 % of deals were played card for card as under the shipped rules.

### Were the bots settled under each rule?

- **As shipped**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.03, bluffing six hands in ten whatever it holds +0.03 ± 0.05, calling at even money +0.01 ± 0.02, calling only when very sure −0.03 ± 0.03. Settled on the shipped habits.
- **Two calls a seat**: against a table of the shipped habits, a lone seat gains: never bluffing −0.00 ± 0.04, bluffing six hands in ten whatever it holds +0.01 ± 0.05, calling at even money +0.01 ± 0.03, calling only when very sure −0.03 ± 0.03. Settled on the shipped habits.
- **A made bid scores 5 and a point a trick**: against a table of the shipped habits, a lone seat gains: never bluffing −0.01 ± 0.04, bluffing six hands in ten whatever it holds −0.01 ± 0.04, calling at even money +0.00 ± 0.02, calling only when very sure −0.02 ± 0.03. Settled on the shipped habits.

A table is settled only among the habits it was offered: a habit nobody tried may still beat it.

No finding changed once the bots had settled.

### Verdict

- **Two calls a seat: the bots cannot say: try it with people.** Bluffs caught a hand: up, as hoped; Callers fooled a hand: up, as hoped; Plain bids caught: went up, hoped unchanged.
- **A made bid scores 5 and a point a trick: the bots support it.** Bluffs caught a hand: up, as hoped; Callers fooled a hand: up, as hoped; Plain bids caught: unchanged, as hoped (to within the interval).

Note: Fresh seeds: does 'a made bid worth 5' repeat, beside 'two calls a seat'?

Run: `npm run experiment -- under-the-rose-rules --only=made5,calls2 --deals=100 --seed=11 --json /tmp/rose-confirm.json`
