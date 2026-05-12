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
│   └── memory.ts       — table-memory inference (voids, points remaining)
├── games/
│   ├── sloppySeconds.ts — declarative GameDef, ~75 lines
│   ├── whist.ts         —          ”          ~50
│   ├── ohHell.ts        —          ”          ~65
│   ├── hearts.ts        —          ”          ~90
│   └── wizard.ts        —          ”          ~80
└── bots/
    ├── random.ts        — uniform legal pick / uniform bid / uniform pass
    └── tactician.ts     — memory-aware, dispatches on def.tacticianStyle
```

The engine never branches on game identity. It takes a `GameDef` and asks it questions: `def.legalMoves(state, seat)`, `def.scoring(state)`, `def.firstLeader({hands, dealer})`. Adding a game = writing a `GameDef` against the existing modules.

## Run

```sh
npm install
npm run typecheck      # tsc --noEmit
npm test               # 77 tests across 8 files
```

## Test coverage

```
deck.test.ts           — deck composition for STANDARD_52 / WIZARD_60 / Pinochle-shaped doubles
trickWinner.test.ts    — wizard precedence, jester-led, effective lead
scoring.test.ts        — all five scoring pipelines, shoot-the-moon, hook-rule miss
legalMoves.test.ts     — Hearts 2♣ / hearts-broken, Wizard specials-always-legal
memory.test.ts         — void inference with and without special-card pollution
engine.test.ts         — full hand completion per game, scoring invariants, illegal-move rejection
smoke.test.ts          — every game × every bot × 25 hands, no exceptions (port of v3.0 smoke24)
botStrength.test.ts    — Tactician beats Random in every game (≥35% win share)
```

Bot-strength regression numbers (30 matches per game, Tactician in seat 0 vs. Random in seats 1–3):

| Game            | Tactician win share |
|-----------------|---------------------|
| Sloppy Seconds  | 46.7%               |
| Whist           | 81.7%               |
| Oh Hell         | 60.0%               |
| Hearts          | 93.3%               |
| Wizard          | 40.0%               |

(Uniform-random baseline: 25%. v3.0's Strategist-vs-3×Tactician numbers are higher because Strategist is much stronger than Tactician; those will be re-validated when Strategist ports.)

## What's not here yet

See [`STAGE2_PLAN.md`](./STAGE2_PLAN.md) for the full plan, but in short: Saboteur, Specialist, Forecaster (MC), Strategist (IS-MCTS), and the UI all live in subsequent phases. The current code is the engine substrate they'll bolt onto.

---

*Trystero is a side project by Jeff Reid (a.k.a. Laszlo Jamf), built with Claude.*
