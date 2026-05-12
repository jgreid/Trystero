# Trystero

> *"It's the only thing they leave us, the right to imagine."* — Pynchon, *The Crying of Lot 49*

A platform for trick-taking card games. Stage 2 of the project (the TypeScript engine port) lives here. The v3.0 single-file React artifact — the one that proved the architecture across five games — is preserved under [`artifact/`](./artifact/).

## Where the project stands

- **Stage 1 — shipped.** Single-file React artifact, five games on a true rules registry, six bots, IS-MCTS Strategist, tournament harness. Source: [`artifact/trystero.jsx`](./artifact/trystero.jsx), [`artifact/PROJECT.md`](./artifact/PROJECT.md), [`artifact/README.md`](./artifact/README.md).
- **Stage 2 — in progress, this directory.** Real repo, TypeScript engine, composable modules, deterministic PRNG. Plan: [`STAGE2_PLAN.md`](./STAGE2_PLAN.md).
- **Stage 3** — multiplayer (Cloudflare Workers + Durable Objects). Not started.

## Architecture

```
src/
├── core/
│   ├── types.ts        — GameDef, HandState, HandPhase (discriminated), Move
│   └── engine.ts       — dealHand, applyMove, finalizeHand, makeMatch
├── modules/
│   ├── prng.ts         — seeded mulberry32 + shuffle
│   ├── deck.ts         — declarative deck composition
│   ├── trickWinner.ts  — universal trick resolution (wizard > trump > lead)
│   ├── legalMoves.ts   — composable rules (mustFollowLead, cannotLeadHeartsUntilBroken, …)
│   ├── firstLeader.ts  — leftOfDealer, holderOfTwoOfClubs
│   ├── scoring.ts      — composable scoring stages (trickCount, ohHellBidPayoff, …)
│   ├── memory.ts       — table-memory inference (voids, points remaining)
│   ├── ssScoring.ts    — per-card scorers shared by Tactician and Saboteur
│   ├── determinize.ts  — void-respecting determinization for MC bots
│   └── simulator.ts    — simulateToScoring: drives applyMove with policies
├── games/
│   ├── sloppySeconds.ts — declarative GameDef, ~75 lines
│   ├── whist.ts         —          ”          ~50
│   ├── ohHell.ts        —          ”          ~65
│   ├── hearts.ts        —          ”          ~90
│   └── wizard.ts        —          ”          ~80
└── bots/
    ├── random.ts        — uniform legal pick (hook-aware bid)
    ├── saboteur.ts      — adversarial floor; shares ssScoring with Tactician
    ├── tactician.ts     — memory-aware, dispatches on def.tacticianStyle
    ├── specialist.ts    — SS two-suit commitment; defers to Tactician elsewhere
    ├── forecaster.ts    — Monte-Carlo: determinize + simulate, with MC bid + Hearts MC pass-eval
    └── strategist.ts    — IS-MCTS with tree reuse; reasoning-peek API
```

The engine never branches on game identity. It takes a `GameDef` and asks it questions: `def.legalMoves(state, seat)`, `def.scoring(state)`, `def.firstLeader({hands, dealer})`. Adding a game = writing a `GameDef` against the existing modules.

## Run

```sh
npm install
npm run typecheck      # tsc --noEmit
npm test               # 148 tests across 12 files
npm run bench          # empirical-ladder benchmark (~2min at N=100)
npm run bench -- 500   # tighter numbers (~10min)
```

## Test coverage

```
deck.test.ts           — deck composition for STANDARD_52 / WIZARD_60 / Pinochle-shaped doubles
trickWinner.test.ts    — wizard precedence, jester-led, effective lead
scoring.test.ts        — all five scoring pipelines, shoot-the-moon, hook-rule miss
legalMoves.test.ts     — Hearts 2♣ / hearts-broken, Wizard specials-always-legal
memory.test.ts         — void inference with and without special-card pollution
determinize.test.ts    — hand-size preservation, void respect, Wizard specials
simulator.test.ts      — reaches scoring per game, all cards consumed, idempotent
engine.test.ts         — full hand completion per game, scoring invariants, illegal-move rejection
smoke.test.ts          — every non-Strategist bot × every game × 25 hands (500 hands)
strategist.test.ts     — Strategist completes every game; reasoning peek; cache invalidation; reward inversion
botStrength.test.ts    — Tactician > Random (≥35%), Saboteur < Tactician (≤18%), Forecaster > Random (Whist)
serialization.test.ts  — HandState / MatchState JSON round-trip, mid-trick restore, Wizard specials preserve identity
```

Bot-strength regression numbers (CI sample sizes; full empirical ladder is a separate benchmark):

| Match-up                                | Win share |
|-----------------------------------------|-----------|
| SS:     Tactician vs 3×Random           | 47%       |
| Whist:  Tactician vs 3×Random           | 82%       |
| OhHell: Tactician vs 3×Random           | 60%       |
| Hearts: Tactician vs 3×Random           | 93%       |
| Wizard: Tactician vs 3×Random           | 40%       |
| SS:     Saboteur vs 3×Tactician         |  0%       |
| Whist:  Saboteur vs 3×Tactician         |  5%       |
| Hearts: Saboteur vs 3×Tactician         |  5%       |
| Whist:  Forecaster vs 3×Random          | 80%       |
| Hearts: Strategist (32 iter) vs 3×Random| 100%      |
| Whist:  Strategist (80 iter) vs 3×Tactician | 67%   |

## What's not here yet

The engine and all six bots are complete. Remaining work is application-layer (UI, persistence, pass-and-play) and Stage 3+ (multiplayer, new games). See [`STAGE2_PLAN.md`](./STAGE2_PLAN.md).

---

*Trystero is a side project by Jeff Reid (a.k.a. Laszlo Jamf), built with Claude.*
