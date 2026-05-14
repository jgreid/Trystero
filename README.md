# Trystero

> *"It's the only thing they leave us, the right to imagine."* — Pynchon, *The Crying of Lot 49*

A platform for trick-taking card games. Stage 2 of the project (the TypeScript engine port) lives here. The v3.0 single-file React artifact — the one that proved the architecture across five games — is preserved under [`artifact/`](./artifact/).

## Where the project stands

- **Stage 1 — shipped.** Single-file React artifact, five games on a true rules registry, six bots, IS-MCTS Strategist, tournament harness. Source: [`artifact/trystero.jsx`](./artifact/trystero.jsx), [`artifact/PROJECT.md`](./artifact/PROJECT.md), [`artifact/README.md`](./artifact/README.md).
- **Stage 2 — in this directory.** TypeScript engine + Vite/React UI at feature parity with the v3.0 artifact: seven games (the original five, plus Diminishing Whist for variable-hand-size, plus Spades for partnerships), six bots, settings, persistence, pass-and-play hot-seat, speech bubbles, Strategist reasoning peek, tournament harness, replay viewer. Plan: [`STAGE2_PLAN.md`](./STAGE2_PLAN.md).
- **Stage 3** — multiplayer. Wire format (v2: rejoin + spectate, zod-validated), reference in-process server, and a Node WebSocket transport live in `src/wire` and `src/server`. Cloudflare Workers + Durable Objects deployment is the next target.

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
│   ├── sloppySeconds.ts    — declarative GameDef, ~75 lines
│   ├── whist.ts            —          ”          ~50
│   ├── ohHell.ts           —          ”          ~65
│   ├── hearts.ts           —          ”          ~90
│   ├── wizard.ts           —          ”          ~80
│   └── diminishingWhist.ts —          ”          ~60  (variable hand size, 7→1 cycle)
├── bots/
│   ├── random.ts        — uniform legal pick (hook-aware bid)
│   ├── saboteur.ts      — adversarial floor; shares ssScoring with Tactician
│   ├── tactician.ts     — memory-aware, dispatches on botHints.tacticianStyle
│   ├── specialist.ts    — SS two-suit commitment; defers to Tactician elsewhere
│   ├── forecaster.ts    — Monte-Carlo: determinize + simulate, with MC bid + Hearts MC pass-eval
│   └── strategist.ts    — IS-MCTS with tree reuse; reasoning-peek API
├── wire/                — Stage 3 wire format (see STAGE3_PROTOCOL.md)
│   ├── types.ts         — ClientMessage / ServerMessage / PlayerView / WIRE_VERSION
│   ├── view.ts          — projectHandFor / projectMatch (hide other seats' hands)
│   ├── validate.ts      — validateMove (Result-typed, doesn't throw)
│   └── serialize.ts     — encode / decode (JSON + version negotiation)
└── server/              — Reference server + transports
    ├── InProcessServer.ts — canonical reducer: validate, apply, project, broadcast
    ├── LocalClient.ts     — bot-driven client; reconstructs HandState from PlayerView
    └── transport/
        ├── WsServer.ts    — Node `ws` adapter for InProcessServer
        └── WsClient.ts    — Node `ws` client wrapping LocalClient
```

The engine never branches on game identity. It takes a `GameDef` and asks it questions: `def.legalMoves(state, seat)`, `def.scoring(state)`, `def.firstLeader({hands, dealer})`. Adding a game = writing a `GameDef` against the existing modules.

## Quick Start (playtesting)

```sh
npm install
npm run dev
# open http://localhost:5173
```

That's it. The welcome modal opens on first visit; pick a game and click
**Begin**. Bots take their turns automatically; click a card in your fan
to play. To watch the AI play itself, open Settings (`,`) → Bots tab and
swap seat 0 from `human` to any bot.

### Keyboard shortcuts (in-app)

| Key      | Action                              |
|----------|-------------------------------------|
| `?`      | Open the welcome / game picker      |
| `,`      | Open settings                       |
| `Esc`    | Close the open modal                |
| `←`/`→`  | Move focus across cards in your fan |
| `Enter`  | Play the focused card               |

### Playtest checklist

A 20-minute manual pass covers the surface area no headless test can:

1. Cycle each game from the welcome modal, play one full hand each.
2. Hot-seat: Settings → Bots → swap **two** seats to `human` and confirm
   the **HandoffOverlay** appears between turns.
3. Replay: finish a hand, click **Replay** on the summary modal, scrub
   through tricks.
4. Tournament: Settings → Bots → set all four seats to bots, then click
   **Run 50**. Confirm the cumulative stats modal opens.
5. Settings persistence: change theme to **light**, reload — theme stays.
6. Strategist reasoning: Settings → Bots → seat 0 = `strategist`,
   Visual tab → enable **Show bot reasoning**, watch the panel update
   per turn.
7. Speech bubbles: leave bot seats with default strategies, watch the
   per-personality lines fire across plays / passes / queens.

### All scripts

```sh
npm run typecheck      # tsc --noEmit (engine + UI projects)
npm test               # vitest run — engine + UI unit tests
npm run test:watch     # vitest in watch mode
npm run test:e2e       # Playwright browser smoke (needs `npm run test:e2e:install` first)
npm run bench                              # empirical-ladder, N=100, Strategist iter=80 (~2min)
npm run bench -- 500                       # tighter numbers (~10min)
npm run bench -- 1000                      # full v3.0 sample size (~30-60min)
npm run bench -- 500 --strategist=full     # full adaptive Strategist budget (200/350/500); ~6× slower
npm run demo           # in-process Stage 3 server + 4 bot clients, whist
npm run demo -- hearts # other games: sloppySeconds | whist | ohHell | hearts | wizard | diminishingWhist
npm run wsdemo                       # WebSocket transport: 4 bots over real ws frames
npm run wsdemo -- hearts             # other game
npm run wsdemo -- whist --spectate   # add a read-only spectator client
npm run dev            # Vite dev server for the React UI (http://localhost:5173)
npm run ui:build       # Production bundle into dist/
npm run ui:preview     # Serve the production bundle on http://localhost:4173
```

First-time Playwright setup: `npm run test:e2e:install` downloads
Chromium (~150MB). Skip this if you only run the vitest unit suite.

## UI (`src/ui/`)

A React/Vite UI sits on top of the engine. Compass-rotating table, card-art
parity with the v3.0 artifact, all six games end-to-end:

- **Game picker** with per-game intro pages and `?` keyboard shortcut.
- **Phase widgets** for seat 0 (or the active human seat in hot-seat mode):
  `BidPicker` with hook-rule disable, `PassPicker` for Hearts, `HandFan` with
  legal-move gating and arrow-key + Enter navigation.
- **Scoreboards** dispatched on `gameId`: `TricksBoard`, `SuitsBoard +
  SuitPulse`, `HeartsBoard` with moon watch.
- **Pass-and-play hot-seat** — any subset of seats can be human; `HandoffOverlay`
  hides the device between two humans' turns.
- **Settings** modal with Rules / Game / Bots / Visual tabs; `,` shortcut.
- **Persistence** via `trystero:v1` localStorage blob — settings + an
  in-progress match resume after reload.
- **Speech bubbles** — verbatim port of the v3.0 personality lines + frequency
  table, gated on the settings toggle.
- **Strategist reasoning peek** — live MCTS top-5 candidates for the playing
  seat when running the Strategist strategy.
- **Tournament harness** (observation mode, no human seats): Run 10 / 50 /
  200 / 1000 with progress + ETA + Stop; per-run + cumulative stats modal
  with strict / shared-best / shared-worst, means, medians, streaks.
- **Themes** — night (default) + light, swap by `--t-*` CSS variable scope.
- **a11y** — modal `aria-modal`, focus traps, hidden `aria-live` announcer for
  trick winners and phase changes, full keyboard navigation of seat 0's hand.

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
wire/messages.test.ts  — wire-message round-trip per kind, wire-version negotiation, malformed-input rejection
wire/schema.test.ts    — zod schemas: strict ClientMessage validation, ServerMessage shape, error-code enum
wire/view.test.ts      — PlayerView hides opponents' hands; SpectatorView has no hand; passing-phase selection masking
wire/validate.test.ts  — validateMove rejection codes (not-your-turn / illegal-move)
wire/fuzz.test.ts      — decoder is total: never throws on arbitrary input
diminishingWhist.test.ts — variable hand size: 7-6-5-4-3-2-1 cycle, 1-card hand completion, match termination
server/inProcessServer.test.ts — Stage 3 reference server: handshake, validation, full match via wire
server/rejoin.test.ts  — seat survives disconnect; rejoin returns resumed=true + current state
server/spectator.test.ts — spectator subscribes without consuming a seat; never sees opponent cards
server/wsServer.test.ts — WebSocket transport integration: real frames, rejoin after socket drop, bad-input handling
```

Bot-strength regression numbers (`tests/botStrength.test.ts`, MATCHES=30 to
target score; full empirical ladder is a separate per-hand benchmark). These
are *match*-win share, not per-hand — Wizard's negative-score variance makes
match-play noisier than per-hand stats. See `STAGE2_PLAN.md` for the per-hand
empirical ladder, which targets v3.0's PROJECT.md §9.1 numbers directly.

| Match-up                                | Match-win share |
|-----------------------------------------|----------------:|
| SS:     Tactician vs 3×Random           |       50%       |
| Whist:  Tactician vs 3×Random           |       87%       |
| OhHell: Tactician vs 3×Random           |       50%       |
| Hearts: Tactician vs 3×Random           |       97%       |
| Wizard: Tactician vs 3×Random           |       10%       |
| SS:     Saboteur vs 3×Tactician         |        0%       |
| Whist:  Saboteur vs 3×Tactician         |        5%       |
| Hearts: Saboteur vs 3×Tactician         |        5%       |
| Whist:  Forecaster vs 3×Random          |       50%       |

## What's not here yet

The engine, all six bots, the React UI (at v3.0 feature parity, including pass-and-play hot-seat), the Stage 3 wire format (v2: rejoin + spectate, zod-validated), the reference in-process server, and a Node WebSocket transport are complete. Remaining work:

- **Cloudflare Workers + Durable Objects deployment** — reference deployment under [`worker/`](./worker). One `MatchRoom` Durable Object per match wraps `InProcessServer` with the WebSocket Hibernation API; the lobby Worker routes `/match/:gameId/:matchId/ws` to its DO. Deploy with `cd worker && npx wrangler deploy`. See [`STAGE3_PROTOCOL.md`](./STAGE3_PROTOCOL.md#cloudflare-deployment-worker) for full deployment notes.
- **UI multiplayer mode** — `useRemoteMatch` hook + `RemoteApp` shell now ship; the Settings → Network tab toggles `local` ↔ `remote` and accepts a server URL. Full table-rendering parity in remote mode (card play UI driven by server pushes) is the next chunk of UI work.
- **New games** — Euchre (bowers), Knockout Whist (variable seat count — bigger lift, requires generalizing `SeatTuple<T>` from fixed-4 to variable length). Spades shipped with v1 partnerships; sandbag tracking + nil bonus + a partner-aware Tactician are the natural follow-ups. See [`STAGE2_PLAN.md`](./STAGE2_PLAN.md) and §10 in `artifact/PROJECT.md`.

---

*Trystero is a side project by Jeff Reid (a.k.a. Laszlo Jamf), built with Claude.*
