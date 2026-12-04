# Trystero

> *"It's the only thing they leave us, the right to imagine."* — Pynchon, *The Crying of Lot 49*

A platform for trick-taking card games. TypeScript engine + Vite/React UI + a server-authoritative wire protocol with a reference Cloudflare Workers + Durable Objects deployment. The Stage 1 single-file React artifact (artifact v3.0) — the one that proved the architecture across five games — is preserved under [`artifact/`](./artifact/).

## Where the project stands (3.0.0)

- **Stage 1 — shipped.** Single-file React artifact, five games on a true rules registry, six bots, an IS-MCTS Strategist, tournament harness. Source: [`artifact/trystero.jsx`](./artifact/trystero.jsx), [`artifact/PROJECT.md`](./artifact/PROJECT.md), [`artifact/README.md`](./artifact/README.md).
- **Stage 2 — shipped.** TypeScript engine + Vite/React UI at feature parity with the Stage 1 artifact, then beyond it: the original five games, plus Diminishing Whist for variable-hand-size and Spades for partnerships, six bots, settings, persistence, pass-and-play hot-seat, speech bubbles, Strategist reasoning peek, tournament harness, replay viewer. Plan: [`STAGE2_PLAN.md`](./STAGE2_PLAN.md).
- **Stage 3 — wire format + reference deployment shipped.** Wire protocol (v4: rejoin, spectate, leave / abandon / rematch, presence, seat names, Euchre's trump selection, zod-validated) lives in `src/wire`. Reference in-process server + Node WebSocket transport in `src/server`. Cloudflare Workers + Durable Objects reference deployment in [`worker/`](./worker/). Browser-side `useRemoteMatch` hook + Settings → Network tab. Spec: [`STAGE3_PROTOCOL.md`](./STAGE3_PROTOCOL.md).
- **Stage 3 — remote play shipped end-to-end.** `RemoteApp` renders the full felt (table, hand fan, bid/pass/play widgets, scoreboards) driven by `useRemoteMatch` server pushes, reusing the same presentational components as local mode. The browser connects to the Worker with the `?playerId=` handshake, Settings → Network creates a match with **server-side bot fill** (a lone browser plays three server-side Tacticians at once), and an **invite link** drops friends straight at the table. Since 2.4.0 (see [`CHANGELOG.md`](./CHANGELOG.md)): trick and hand-summary pacing, spectator links, Durable Object persistence and hibernation (a restart or an eviction no longer drops a live table), seat presence with a 90 s grace and a stand-in bot for an absent seat (the table waits instead when nobody else is there), leave / abandon / rematch, a reconnect that never gives up and stops only when another tab takes the seat, seat names, a phone layout, friendly error copy, copy-diagnostics and a report-a-problem link, bots off the main thread, a locked-down Worker with a deploy workflow.
- **3.0.0 — hardening for user testing.** A full review of the code and documents and the sequenced workstreams that made remote play survive real people: [`V3_HARDENING_PLAN.md`](./V3_HARDENING_PLAN.md) (A–F shipped; G is the testing programme). The 2026-09-28 readiness review and its four gates to the tag: [`V3_RELEASE_READINESS.md`](./V3_RELEASE_READINESS.md). The tester kit: [`docs/TESTING.md`](./docs/TESTING.md). Released 2026-10-02 with the content that landed on the way: a partner-aware Spades Tactician and a bag-charged search-bot reward, the card-ranking seam, **Euchre** as the tenth game (wire v4) and a live sandbag counter. [`ROADMAP.md`](./ROADMAP.md) keeps what is left (the rest of item 7, item 8); the beta runs on the release.
- **Game-rules audit — closed.** The nine games of 2.4.0 (Euchre came later) were audited rule-by-rule against the engine, UI gating, and wire enforcement ([`GAME_RULES_AUDIT.md`](./GAME_RULES_AUDIT.md)): 616 rules verified, no critical findings, and all 35 peripheral findings remediated in 2.4.0.
- **Contract Bridge — shipped.** The canon reached **nine games** with Bridge (ten with Euchre, 3.0.0): the auction, the exposed dummy played by the declarer, duplicate contract scoring, and the 16-board vulnerability cycle — plus a **Bridge (IMPs)** swing-IMP variant. Bridge plays local and online. Card play uses an exact **double-dummy solver** (`modules/doubleDummy.ts`) driving a Perfect-Information Monte-Carlo player (PIMC, `bots/bridgePlay.ts`): it samples layouts consistent with the seat's knowledge — the exposed dummy already seated as known — and solves each exactly, while the auction runs the constructive `bridgeBidder` (with optional playing-style personas). Every other game keeps IS-MCTS. 1.0.0 also added Hearts' no-points-on-the-first-trick rule and completed Spades scoring (nil + sandbags, the latter on a new engine `finalizeMatch` accumulator seam). Reviews + roadmap: [`STAGE6_BRIDGE_PLAN.md`](./STAGE6_BRIDGE_PLAN.md), [`GAME_IMPROVEMENTS.md`](./GAME_IMPROVEMENTS.md), [`DD_SOLVER_PLAN.md`](./DD_SOLVER_PLAN.md).

## Architecture

```
src/
├── index.ts            — public barrel (pinned by tests/barrel.test.ts)
├── core/
│   ├── types.ts        — GameDef, HandState, HandPhase (discriminated), Move
│   ├── engine.ts       — dealHand, applyMove, finalizeHand, makeMatch
│   └── botMove.ts      — the one bot driver (chooseMoveForPhase) + its safety net:
│                         fallbackMove / legalizeBotMove
├── modules/
│   ├── prng.ts         — seeded mulberry32 + shuffle (the UI's unseededPrng lives in ui/data/)
│   ├── deck.ts         — declarative deck composition
│   ├── trickWinner.ts  — universal trick resolution (wizard > trump > lead) by the def's `ranking`
│   ├── legalMoves.ts   — composable rules (mustFollowLeadWith(ranking), cannotLeadHeartsUntilBroken, …)
│   ├── firstLeader.ts  — leftOfDealer, holderOfTwoOfClubs, leftOfDeclarer
│   ├── bowers.ts       — the Euchre card ranking (right bower > left bower > ace; the left bower is a trump)
│   ├── trumpSelection.ts — Euchre's order-up / name / discard phase: legal calls and the driver default
│   ├── scoring.ts      — composable scoring stages (trickCount, ohHellBidPayoff, bridge*, spades*, euchre*, …)
│   ├── memory.ts       — table-memory inference (voids, points remaining)
│   ├── ssScoring.ts    — per-card scorers shared by Tactician and Saboteur
│   ├── determinize.ts  — void-respecting determinization for MC bots
│   ├── simulator.ts    — simulateToScoring: drives applyMove with policies
│   ├── auction.ts      — Bridge auction state machine (legal calls, declarer)
│   └── doubleDummy.ts  — exact double-dummy solver (alpha-beta + Zobrist TT, allocated on first solve;
│                         its frozen reference oracle is tests/oracles/doubleDummyRef.ts)
├── sim/
│   ├── runner.ts       — the one headless game loop (actorOf, standardRngPool, playHand, playMatch):
│                         real matches (dealer rotates, hand number advances) for tests, bench, tournament
│   ├── lab.ts          — the Playtest Lab: game-health metrics per GameDef (skill, luck, seat edge,
│                         dead and consequential decisions, match shape) + report comparison
│   ├── arena.ts        — the Bot Arena: duplicate-format A/B of a candidate bot vs a baseline,
│                         sequential stop, keep / revert / no-difference verdict
│   └── textSeat.ts     — the text seat: one seat of any game in plain text (the wire's player view),
│                         one decision per call, bot narration and the Strategist's search shares
├── games/              — one declarative GameDef per game (40–170 lines each)
│   ├── index.ts        — GAMES registry (typed ids) + ALL_GAMES + gameById
│   ├── phases.ts       — shared phase constructors (fresh trick play, bidding, flipped-trump initial state)
│   ├── sloppySeconds.ts, whist.ts, ohHell.ts, hearts.ts, wizard.ts
│   ├── diminishingWhist.ts — variable hand size, 7→1 cycle
│   ├── spades.ts       — partnerships, fixed trump, spades-broken, nil, sandbags
│   ├── bridge.ts       — auction, dummy, contract scoring, vulnerability; + bridgeImps variant
│   └── euchre.ts       — 24 cards, bowers (`ranking`), trump selection with stick-the-dealer, 1/2/euchred to 10
├── bots/                — six general strategies + Bridge-specific engines
│   ├── index.ts         — BOTS registry
│   ├── types.ts         — BotStrategy / BotContext
│   ├── styles.ts        — TacticianStyle archetypes
│   ├── reward.ts        — terminal reward for the search bots (per-seat / per-side)
│   ├── random.ts        — uniform legal pick (hook-aware bid)
│   ├── saboteur.ts      — adversarial floor; shares ssScoring with Tactician
│   ├── tactician.ts     — memory-aware, dispatches on botHints.tacticianStyle; partner-aware in
│   │                      partnership games (team bids, nil cover, bag ducking; ROADMAP 5)
│   ├── partnership.ts   — both teams' contracts read off the table, for the rule-based bots
│   ├── specialist.ts    — SS two-suit commitment; defers to Tactician elsewhere
│   ├── forecaster.ts    — Monte-Carlo: determinize + simulate, with MC bid + Hearts MC pass-eval
│   ├── strategist.ts    — IS-MCTS with tree reuse + optional timeBudgetMs; reasoning-peek API
│   ├── bridgeBidder.ts  — constructive Standard-American auction bidding
│   ├── bridgePersona.ts — playing-style dials (Standard / Dasher / Anchor)
│   ├── bridgePlay.ts    — double-dummy PIMC card play (uses modules/doubleDummy)
│   ├── bridgePlayLoader.ts — lazy import of bridgePlay (its own chunk); the Strategist's `prepare`
│   ├── bridgeDeclarer.ts— declarer/defense heuristics layered on the solver
│   └── bridgeLead.ts    — opening-lead engine
├── wire/                — Stage 3 wire format (see STAGE3_PROTOCOL.md)
│   ├── index.ts         — public wire API
│   ├── types.ts         — ClientMessage / ServerMessage / PlayerView / WIRE_VERSION
│   ├── schema.ts        — zod/mini schemas: strict ClientMessage, shape-only ServerMessage
│   ├── view.ts          — projectHandFor / projectForSpectator / projectMatch
│   ├── displayName.ts   — sanitizeDisplayName: what a seat name may be (server + UI)
│   ├── validate.ts      — validateMove (Result-typed, doesn't throw)
│   ├── serialize.ts     — encode / decode (JSON + version negotiation)
│   ├── reconstruct.ts   — PlayerView / SpectatorView → HandState (shared by Node + browser clients)
│   └── migrations/      — typed slot for a migration shim (none needed so far: v2→v3 and v3→v4 reload)
├── server/              — Reference server + transports
│   ├── index.ts           — barrel (Node-only: re-exports the ws transports)
│   ├── InProcessServer.ts — canonical reducer: validate, apply, project, broadcast; snapshot/restore
│   ├── LocalClient.ts     — bot-driven client; consumes server PlayerView
│   ├── botFill.ts         — server-side bot fill: top a partial table up with bots (+ the paced bot client)
│   ├── seatSteward.ts     — away-seat policy: grace period, then a stand-in bot under the same playerId
│   └── transport/
│       ├── WsServer.ts    — Node `ws` adapter for InProcessServer
│       └── WsClient.ts    — Node `ws` client wrapping LocalClient
└── ui/                  — Vite/React UI (see src/ui/README.md)
    ├── main.tsx         — entry: <StrictMode><ErrorBoundary><App/>
    ├── App.tsx          — thin router: local vs remote mode; LocalApp
    ├── RemoteApp.tsx    — full remote table driven by useRemoteMatch (lazy chunk)
    ├── styles/theme.css — Tailwind 4 @theme + the --t-* night/light variables
    ├── hooks/           — useMatch, useRemoteMatch, useSettings, useTournament,
    │                      useSpeechBus, useKeyboardShortcuts, useFocusTrap, useDialog,
    │                      useReplayRecorder, useTrickAnnouncer, useMediaQuery
    ├── workers/         — bot.worker.ts + botProtocol.ts: bot decisions off the main
    │                      thread (botRunner in data/ picks worker or in-thread)
    ├── components/      — table, hand fan, modals, scoreboards; CopyButton + ReportButton
    │                      (copy diagnostics / open a pre-filled issue)
    └── data/            — gameCatalog, persistence, names, botLines, tournament,
                           cardLabels, seatPosition, formatScore, handoff, tableCounts,
                           auctionLedger, strategyMeta, remoteTransport +
                           remoteView (WebSocket browser transport + projection),
                           lobby + inviteLink + share (create-match client, share links),
                           identity (per-room player ids), buildConfig (VITE_LOBBY_URL),
                           diagnostics + reportProblem (the diagnostics block; the new-issue URL),
                           wireErrors (every wire error code in words),
                           botRunner (the local bots' worker, or in-thread),
                           unseededPrng (the UI's unseeded game PRNG)

worker/                  — Stage 3 Cloudflare Workers deployment (see STAGE3_PROTOCOL.md)
├── src/index.ts         — lobby Worker: routes /match/:gameId/:matchId/ws to a DO;
│                          serves /healthz and /api/lobby/create-match (rate-limited); ALLOWED_ORIGINS gate;
│                          the ADMIN_TOKEN purge route (docs/RUNBOOK.md)
├── src/MatchRoom.ts     — per-match Durable Object wrapping InProcessServer; persists on every commit,
│                          hibernates between messages, restores on wake
├── src/log.ts           — structured one-line JSON events + the 8-hex player tag
├── wrangler.toml        — DO binding + migration
├── tsconfig.json        — typechecks worker/src + the engine/wire/server it imports
└── package.json         — independent workspace (wrangler + workers-types)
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
swap seat 0 from `human` to any bot. On a build that knows its server
(`VITE_LOBBY_URL`, set by the deploy workflow) the intro also offers **Play
online with 1–3 friends → create table**, which opens a remote table with a
share link. Add `?seed=N` to the URL for a reproducible local match; the
deal seed of every hand is in Settings → Rules → copy diagnostics.

### Keyboard shortcuts (in-app)

| Key      | Action                              |
|----------|-------------------------------------|
| `?`      | Open the welcome / game picker      |
| `,`      | Open settings                       |
| `Esc`    | Close the open modal                |
| `Tab` / `Shift+Tab` | Move focus across the legal cards in your fan |
| `Enter` / `Space` | Play the focused card       |

### Playtest checklists

The manual passes live in one place, [`docs/TESTING.md`](./docs/TESTING.md):
a 20-minute solo checklist over the surface no headless test covers, and the
30-minute four-device remote script (with the second-tab, sleeping-phone and
lone-player steps), plus how to report — Settings → Rules → **report a
problem** opens a pre-filled issue. The app's welcome screen links the same
page.

### All scripts

```sh
npm run check             # everything "before pushing" asks: typecheck, worker typecheck, lint,
                          # test:fast, ui:build and bundle:check (~1 min; CI also runs the slow project)
npm run typecheck         # TypeScript 7 native tsc --noEmit (engine, UI, and e2e + root configs)
npm run worker:typecheck  # same, for the Cloudflare Worker project
npm run lint              # eslint src tests bench bin e2e worker/src and the root configs
npm run build             # emit the engine to dist/ (declarations + maps)
npm test                  # vitest run — every project (the slow project dominates; timings in CLAUDE.md)
npm run test:fast         # the engine and ui Vitest projects (~40 s)
npm run test:slow         # the `slow` project: smoke, botStrength, strategist, bridgeBotStrength, doubleDummy*
npm run test:coverage     # the whole suite under v8 coverage → coverage/ (src/ + worker/src, per-directory floors)
npm run test:watch        # vitest in watch mode
npm run test:e2e          # Playwright against the existing dist/ (run `npm run ui:build` first; `npm run test:e2e:install` once)
npm run bench                              # empirical-ladder, N=100, Strategist iter=80 (~2min)
npm run bench -- 500                       # tighter numbers (~10min)
npm run bench -- 1000                      # the Stage 1 artifact's sample size (~30-60min)
npm run bench -- 500 --strategist=full     # full adaptive Strategist budget (200/350/500); ~6× slower
npm run bench -- 500 --strict              # single seed: fail on drift > 8pp from the documented targets
npm run bench -- 500 --seeds=3 --strict --strategist=full --json bench-gate.json   # the weekly gate locally (~10 min on 4 cores; CI splits it per game)
npm run bench -- 50 --seeds=2 --only=Whist  # gate mode on a subset, for local iteration
npx tsx bench/dd-bench.ts                   # double-dummy solver benchmark (timings per cards/hand)
npx tsx bench/bridge-eval.ts               # Bridge bot evaluation (auction + double-dummy play)
npm run demo           # in-process Stage 3 server + 4 bot clients, whist
npm run demo -- hearts # other games: sloppySeconds | whist | ohHell | hearts | wizard | diminishingWhist | spades | bridge | bridgeImps | euchre
npm run wsdemo                       # WebSocket transport: 4 bots over real ws frames
npm run wsdemo -- hearts             # other game
npm run wsdemo -- whist --spectate   # add a read-only spectator client
npm run dev            # Vite dev server for the React UI (http://localhost:5173)
npm run ui:build       # Production bundle into dist/
npm run bundle:check   # Gate dist/assets against per-pattern gzipped size budgets
npm run ui:preview     # Serve the production bundle on http://localhost:4173
npm run worker:dev     # `wrangler dev` with DEV_MODE=1 (any origin, ad-hoc rooms), http://127.0.0.1:8787
npm run worker:deploy  # `wrangler deploy` by hand (one-time `wrangler login`; pass the `--var`s, see docs/RUNBOOK.md); CI deploys `main` to staging and `v*` tags to production
```

The weekly gate (`bench/ladder-stats.ts`, V3_HARDENING_PLAN F9) pools N hands
over several seeds per row and fails a row only when its recorded baseline lies
outside the observed 95 % confidence interval by more than a tolerance (3pp;
18 points/board for the Bridge row, Forecaster vs Random). Both it and the
single-seed `knownDeltaPct` offsets measure **drift**: "the bots still play the
way they did when the baseline was recorded" (May 2026 for the offsets,
2026-09-27 for the gate, 2026-09-30 for its Spades row — a Tactician pair vs a
Random pair, the one partnership row), not "the bots are as strong as the Stage 1 artifact
(artifact v3.0)". Runs are fully seeded, so unchanged code reproduces the
baseline exactly and a red gate always means the bots' play changed. On a
failure CI opens or updates a "Weekly bench gate failed" issue.

## Playtest Lab

`npm run lab` measures what a designer asks of a game, with bots standing in
for players (`src/sim/lab.ts`, `bin/lab.ts`; ~5 min for all ten games,
`--quick` for a rough pass in ~30 s). Per game:

- **Skill** — hand-win share of Random, Tactician and Forecaster (and, with
  `--strategist`, the Strategist) each seated against three Tacticians, seat
  rotated; the **spread** says how much better play shows at all.
- **Luck** — how often four slightly noisy Tacticians replaying the same deal
  all hand it to the same seat (against the chance level).
- **Seat** — hand-win share by position from the dealer.
- **Decisions** — forced plays (one legal card) and consequential plays
  (a different card would have changed the player's own hand score).
- **Match shape** — hands per match, lead changes, comebacks, wire-to-wire
  wins, winning margin.

Every number carries its sample size and standard error. `lab/baselines/`
holds one report per game; `npm run lab -- --check` fails when a metric moves
by more than three combined standard errors (CI runs it weekly with the bench
gate), and `--write-baseline` re-records after a deliberate change. A rule
variant is just another `GameDef`: `runLab` both and `compareReports` them.

## Bot Arena

`npm run arena -- <game> --candidate=<bot> --baseline=<bot>` answers "is this
bot better?" (`src/sim/arena.ts`, `bin/arena.ts`). It plays **duplicate**:
every deal is played with the candidate in a seat (or, in a partnership game,
a pair of seats) against baseline opponents, and again with the baseline in
that same seat, same cards, same RNG streams. The paired difference cancels
the luck of the deal, which cuts the deals needed for a verdict by roughly
5–15× against comparing unpaired results. It stops as soon as the 3-SE
interval excludes zero (or at 1,000 deals) and prints **keep**, **revert** or
**no detectable difference** with the effect size; exit code 1 on revert.

`--baseline-ref=<git ref>` takes the baseline bot from another commit (a
temporary `git worktree`), so `--candidate=tactician --baseline-ref=main` is
the A/B for a change to the Tactician. `--log "<note>"` appends the verdict to
`lab/bot-experiments.md`, the append-only log of bot ideas tried, kept and
reverted, so a dead end is never retried blind.

## Text seat

`npm run play -- new <game>` deals a match with you as South against bots
(`src/sim/textSeat.ts`, `bin/play.ts`), then `npm run play -- <choice>` takes
one decision at a time: an option number or its name (`qs`, `bid 4`, `1nt`,
`order up`, `qs 10h ad` for a Hearts pass), `next` after a scored hand, `show`
to reprint. Each prompt is built from the same per-seat projection the wire
sends a player, so it shows exactly what that seat may see: what the bots did
since your last move, who won each trick, the table, your hand and your legal
choices, and a summary when a hand ends. `--bots=strategist --explain` adds the
Strategist's search share and average outcome for its top candidate cards.
`-i` runs it as an interactive prompt. Because every decision is one command
and the session is a JSON file (`.play/session.json`), an agent with a shell
can playtest a game the way a person does.

First-time Playwright setup: `npm run test:e2e:install` downloads
Chromium (~150MB). Skip this if you only run the vitest unit suite.

## UI (`src/ui/`)

A React/Vite UI sits on top of the engine. Compass-rotating table, card-art
parity with the Stage 1 artifact, all ten games end-to-end:

- **Game picker** with per-game intro pages and `?` keyboard shortcut.
- **Phase widgets** for seat 0 (or the active human seat in hot-seat mode):
  `BidPicker` with hook-rule disable, `PassPicker` for Hearts, `TrumpPicker` for Euchre, `HandFan` with
  legal-move gating and Tab + Enter/Space keyboard play.
- **Scoreboards** dispatched on `gameId`: `TricksBoard`, `SuitsBoard +
  SuitPulse`, `HeartsBoard` with moon watch; Spades adds a live `BagsBadge`.
- **Pass-and-play hot-seat** — any subset of seats can be human; `HandoffOverlay`
  hides the device between two humans' turns.
- **Settings** modal with Rules / Game / Bots / Visual / Network tabs; `,` shortcut.
- **Persistence** via `trystero:v1` localStorage blob — settings + an
  in-progress match resume after reload.
- **Speech bubbles** — verbatim port of the Stage 1 artifact's personality lines + frequency
  table, gated on the settings toggle.
- **Strategist reasoning peek** — live MCTS top-5 candidates for the playing
  seat when running the Strategist strategy.
- **Tournament harness** (observation mode, no human seats): Run 10 / 50 /
  200 / 1000 with progress + ETA + Stop; per-run + cumulative stats modal
  with strict / shared-best / shared-worst, means, medians, streaks.
- **Themes** — night (default) + light, swap by `--t-*` CSS variable scope.
- **a11y** — every dialog traps focus, returns it on close and closes on Esc
  (`useDialog`); WCAG AA text contrast in both themes (an axe e2e pass); hidden `aria-live` announcer for
  trick winners and phase changes, full keyboard navigation of seat 0's hand.
- **Remote mode** — Settings → Network toggles `local` ↔ `remote`. Point it at
  a lobby server (the deployed Worker, or `wrangler dev`) and click **Create
  match**: pick how many seats the server fills with bots (a lone browser
  plays three server-side Tacticians immediately), then share the generated
  **invite link** — friends who open it land straight at the table (`#join`
  fragment, parsed at mount). A raw room URL can still be pasted by hand. The
  transport appends this browser's per-room `playerId` (localStorage, so a
  reopened invite reclaims the seat) to the socket URL, which the Worker
  requires at the upgrade. The header has **leave table** (a stand-in bot
  takes the seat mid-match) and **end match** (confirmed inline; ends it for
  everyone); a finished match offers **play again** — a fresh room on the same
  lobby with the same bots, whose invite shows in the waiting panel. The `useRemoteMatch` hook mirrors
  `useMatch`'s surface, so `RemoteApp` renders the full table — felt, hand
  fan, bid/pass/play widgets, scoreboards — from server pushes using the same
  presentational components as local mode (plus a thin `data/remoteView.ts`
  view-model for the inputs the wire protocol doesn't carry). The table keeps
  local mode's beats: a 1.4 s hold on the resolved trick (client-side, pushes
  buffered meanwhile) and a hand summary while the server pauses before the
  next deal. A dropped socket reconnects indefinitely (backoff capped at 15 s,
  immediately when the network comes back, the tab becomes visible, or
  **Reconnect now** is pressed — also when an attempt has stalled while
  connecting), re-handshakes by role (`rejoin` seated, `spectate` spectating)
  and falls back to a fresh `join` if the server has forgotten the seat. The
  action dock is inert while the socket is down; a card sent just before a
  drop keeps the dock gated until the resumed welcome shows it applied or the
  5 s fallback re-enables it. Every push also carries who is behind each seat
  (**presence**): the seat panels mark an **away** player or a **bot**, the
  felt says "Seat 3 is away…", and an absent player's seat is given 90 s and
  then a stand-in bot under the same id until they return, so one closed
  laptop no longer stalls the other three. A second, read-only **spectator link** seats nobody; **Join as**
  in the Network tab picks player vs. spectator. Lazy-loaded, rendered only
  when remote mode is active.

## Test coverage

`npm test` runs 115 vitest files (1210 tests) under `tests/` (flat for the engine, games and bots; `tests/{wire,server,ui,worker}` for those layers)
(the `engine` and `ui` projects are `npm run test:fast`, the six heavy files are
`test:slow`); `npm run test:e2e` runs 9 Playwright specs against the production bundle; a nightly
workflow (`e2e-repeat.yml`) runs each of them three times with no retries and
tallies the flake rate.
Grouped by area (one line per file where it isn't obvious from the name):

```
Engine & modules
  deck            — deck composition for STANDARD_52 / WIZARD_60 / Pinochle-shaped doubles
  trickWinner     — wizard precedence, jester-led, effective lead
  cardRanking     — the ranking seam: a bower ranking end to end, the frozen pre-seam code as oracle
  legalMoves      — Hearts 2♣ / hearts-broken, Wizard specials-always-legal
  scoring         — the base scoring pipelines, shoot-the-moon, hook-rule miss
  engine          — full hand completion per game, scoring invariants, illegal-move rejection
  engineHardening — integer-only bids, hook rule at the dealer, the deal's hook-rule invariant
  serialization   — HandState / MatchState JSON round-trip, mid-trick restore, Wizard identity
  prng            — mulberry32 state capture resumes the exact stream
  memory, passMemory        — void inference; MC bots remember their own Hearts pass
  determinize, determinizeBridge — hand-size preservation, void respect, specials; dummy/declarer knowledge;
                    the Whist flipped card over a reconstructed wire view, every seat
  simulator       — reaches scoring per game, all cards consumed, idempotent
  lab             — the Playtest Lab: statistics, hand credit, the noisy bot, a report end to end,
                    determinism, partnership seating, report comparison
  arena           — the Bot Arena: relative score (low-score games, partners), a bot vs itself is exactly
                    zero, keep and revert verdicts, partnership pairs, determinism
  textSeat        — the text seat: two hands of every game through text with no hidden card in any
                    prompt, input parsing, Bridge declarer plays the dummy, JSON round-trip replay,
                    Euchre's left bower marked, team trick counts
  runner          — the shared loop: whose turn, the standard RNG pool, matches that rotate the dealer and
                    deal Hearts' pass rotation and Diminishing Whist's 7→1 cycle in order
  diminishingWhist — 7-6-5-4-3-2-1 cycle, 1-card hand completion, match termination
  spades, spadesSandbags    — partnership payoff, nil, spades-broken rule, the bag accumulator
  euchre          — trump selection through the engine (order up, discard, turn-down, stick the dealer), bowers,
                    1/2/euchred scoring, every bot's calls legal, the phase and move on the wire
  botMove         — chooseMoveForPhase defaults; fallbackMove / legalizeBotMove per phase
  botTrajectory   — 111 golden fixed-seed trajectories across drivers (Euchre's 11 included); a bid-less dealer bids 1 in every driver
  barrel          — the public export surface of src/index.ts
  version, bench-ladder-stats, e2eFlakeReport — the Worker's version tracks the root; the bench gate's
                    confidence intervals; the nightly e2e flake tally
Bridge
  auction         — the auction state machine (legality, declarer derivation)
  bridge, bridgeVulnerability, bridgeScoring, bridgeImpScoring — deal/contract flow, the 16-board cycle,
                    duplicate scoring ladders, the IMP table + swing awards
  bridgeConventions, bridgeGameBidding, bridgeSlamConventions — the constructive bidder
  bridgeLead, bridgeDeclarer, bridgeCardPlay, bridgePersona, bridgeReward — play engines + per-side reward
  bridgeBotStrength — Forecaster partnership outscores Random over 24 boards
  doubleDummy, doubleDummyDifferential — solver exactness (special suits refused); differential test
                    against the frozen oracle (tests/oracles/)
  doubleDummyTable — no solver memory before the first solve (4 MB after); bridgePlay loads lazily
Bots
  smoke           — every non-Strategist bot × every game × 25 hands (1250 hands across 10 games)
  strategist, strategistReasoning — completes every game; reasoning peek; cache invalidation;
                    reward inversion; timeBudgetMs early-exit
  botStrength     — Tactician > Random (≥35%; a Euchre pair ≥80%), Saboteur < Tactician (< 18%), Forecaster > Random (Whist, 20 matches),
                    a Spades Tactician pair > a Random pair and > the pre-ROADMAP-5 pair
  spadesPartnerBot — the partner-aware Tactician: team bids and nil, covering a nil, ducking bags, Bridge unchanged
  spadesReward    — the search bots' Spades reward charges each bag 10; terminalReward stays in [0, scale]
Wire (tests/wire/)
  messages, schema, view (incl. the viewer's own Hearts pass), bridgeView, validate, fuzz (decoder
  is total), reconstruct, migrations, pushSize (every game's largest push vs the 64 KB cap),
  displayName (what a seat name may be)
Server (tests/server/)
  inProcessServer — handshake, validation, full match via wire
  rejoin, spectator, wsServer (real frames), botFill, localClientFallback
  handSummary     — scoring push then deal (+2), moves rejected meanwhile, rejoin, dispose()
  snapshot        — snapshot/restore: identical views, PRNG continuity, re-armed hold, onCommit cadence
  presence        — per-seat presence on welcome/state; presence-only pushes; bot marks
  seatSteward     — grace then stand-in; a mid-match leave skips the grace; return cancels or
                    supersedes; restore re-arms (expired seats taken over at once); no takeover
                    while nobody else is at the table; stop()
  abandon         — wire v3 abandon: final state + matchOver{abandoned}, replays, the scored hand's
                    totals when a hold was in progress, snapshot
  botErrors       — a throwing strategy plays the fallback; a throwing sink never cuts a broadcast short
  seatNames       — display names per seat on every push: sanitized, renamed by a handshake, kept for a
                    stand-in, dropped with a freed seat, in the snapshot
  hostileMoves    — the engine-hardening cases through the reducer: the error code to the sender only,
                    no push to any other seat, forged cards canonicalized for every seat
Worker (tests/worker/)
  routing         — catalog mapping; lobby path regex; bot-count parsing
  fetchHandler    — the Worker's fetch: fail-closed origins, DEV_MODE, create-match issuing the room,
                    per-IP limits, the structured upgrade line, /healthz, the admin purge
  matchRoom       — the Durable Object under a fake runtime: persist, restore, sweep, purge, away-seat stand-in,
                    leave → join on one socket, mid-match leave, abandon, post-match release,
                    unissued rooms refused, DEV_MODE ad-hoc rooms, seat-less rooms unsaved, purge,
                    hibernation (wake without a handshake, watchers kept, keepalive, idle sockets)
UI, node (tests/ui/ + tests/{handoff,persistence,replay,tournament})
  handoff, persistence (structural validation, migrate chain, bad game keeps settings), replay (deal-splice), tournament (partnerships)
  inMemoryRemoteTransport, remoteTransport (withPlayerId), webSocketTransport (reconnect/backoff),
  remoteView, inviteLink (hostile fragments), lobby (address normalization, create-match, room helpers),
  auctionLedger, gameCatalog (the picker's "coming next" never names a shipped game), identity (per-room player ids), buildConfig (the VITE_LOBBY_URL fallback),
  share (share sheet / clipboard / execCommand / localhost), wireErrors (every code has copy or is silent),
  reportProblem (the pre-filled new-issue URL)
UI, jsdom (tests/ui/*.tsx)
  components      — LiveAnnouncer ARIA, SpeechBubble, ShortcutsHint, PostHorn, show-all-hands warning
  networkTab, remoteTrickHold, remoteMatchReconnect, remoteAppStrictMode, remoteAppConnection,
  remoteAppConnectionLost, remoteAppRecovery (superseded by another tab; a room that never answers),
  remoteApp (leave / end match / play again / identity), remotePassResubmit,
  remoteAppUx (error copy + actions, queued move, remote Settings, copy diagnostics),
  seatNames (names on the felt, the saved name on join, a rename without a reconnect, the Network field),
  localUx (deal seeds, crash screen + its report link, the tester-guide link, Play online, theme in remote mode),
  localLoop (useMatch pacing / hold / pause-step / reset / advance, useSettings, keyboard paths, StrictMode App),
  botWorker (worker protocol = in-thread move for a fixed seed, BotRunner fallbacks, useMatch via a Worker),
  tableShell (useTrickAnnouncer, Sidebar, PhasePickers, ActionDock's Bridge dummy wiring, Header, tableCounts),
  robustness (throwing / stalled bot, surface error boundary, Welcome skip, invalid invite),
  dialogs (useDialog trap + Esc + focus return + backdrop, replay single-step keys), replayRecorder
e2e (Playwright on Chromium, production preview; projects `chromium` desktop + `mobile` iPhone 13)
  smoke, games (all ten reach the table), persistence, bridge (auction → dummy → play),
  remote (invite link → bot-filled table → a card round-trips; spectator link; offline mid-hand,
  reload mid-match and a room restart mid-hand all resume the same hand; a second tab takes the
  seat and the first can take it back; a socket that dies without a close frame is noticed after a
  wake; Bridge over the wire, and a seeded deal where the browser is the dummy),
  local (hot-seat hand-off, settings across a reload, Run 10, replay viewer, next hand, match end),
  mobile (no horizontal scroll, four trick cards apart at 390 and 320 px, fan in reach, 44 px
  tap targets, Settings fits on every tab, the trick area and the fan on screen together, a
  phone held sideways, a remote table at phone width),
  a11y (axe: no serious violations on picker / intro / table / Settings, both themes),
  botWorker (four Strategists at 6× CPU throttle leave the main thread free)
```

Bot-strength regression numbers (`tests/botStrength.test.ts`: 30 matches to
target score for Tactician vs Random, 20 for Saboteur, 20 for Forecaster, all
on fixed seeds — determinism checks rather than statistics; the empirical
ladder is a separate per-hand benchmark). These are *match*-win share, not
per-hand — Wizard's negative-score variance makes match-play noisier than
per-hand stats, so its row asserts score-lead share instead. See
`STAGE2_PLAN.md` for the per-hand empirical ladder, which targets the Stage 1
artifact's PROJECT.md §9.1 numbers directly.

| Match-up                                | Match-win share |
|-----------------------------------------|----------------:|
| SS:     Tactician vs 3×Random           |       37%       |
| Whist:  Tactician vs 3×Random           |       77%       |
| OhHell: Tactician vs 3×Random           |       47%       |
| Hearts: Tactician vs 3×Random           |      100%       |
| Wizard: Tactician vs 3×Random           | score-lead share ≥ 60% |
| SS:     Saboteur vs 3×Tactician         |       15%       |
| Whist:  Saboteur vs 3×Tactician         |        0%       |
| Hearts: Saboteur vs 3×Tactician         |       10%       |
| Whist:  Forecaster vs 3×Random          |       53% (10.5/20; the bar is 35%) |
| Spades: Tactician pair vs Random pair   |      100% (the bar is 80%)        |
| Spades: partner-aware vs legacy pair    |    66% combined (the bar is 58%)  |
| DimWhist: Tactician vs 3×Random         |       43% (the bar is 35%)        |
| Euchre: Tactician pair vs Random pair   |       90% (the bar is 80%)        |

## What's next

**3.0.0** is the hardening release for user testing; it also carries the
content that landed on the way (Euchre, a partner-aware Spades Tactician, the
sandbag counter). [`V3_HARDENING_PLAN.md`](./V3_HARDENING_PLAN.md) has the
review findings and the workstreams, all of A–F shipped, and
[`V3_RELEASE_READINESS.md`](./V3_RELEASE_READINESS.md) the 2026-09-28
readiness review; its gates 1, 2, 4.1–4.3 and 4.5 are in the tree. The tag
precedes the beta by the owner's decision, so what is left is people, not
code:

- **Gate 3 — deployed and exercised, on 3.0.0 as released.** The one-time
  Cloudflare setup (`docs/RUNBOOK.md` "Before the first deploy"), the
  `v3.0.0` deploy, the runbook's checks, and the four-device remote script in
  [`docs/TESTING.md`](./docs/TESTING.md) run once with the host watching only
  the log.
- **The testing cycle.** Two-week cycles of friends playing; the severity
  scale, the exit criteria and the tally table are in
  [`docs/TESTING.md`](./docs/TESTING.md) ("For the host"). What it finds
  ships as 3.0.x.

The 3.1 content roadmap (Spades blind nil, Hearts variants, tournament
realism, solver phases; then Knockout Whist and Bridge matchpoints) is
[`ROADMAP.md`](./ROADMAP.md) items 7–8. See [`STAGE2_PLAN.md`](./STAGE2_PLAN.md) and §10 of [`artifact/PROJECT.md`](./artifact/PROJECT.md) for the architectural rationale.

## Changelog

See [`CHANGELOG.md`](./CHANGELOG.md).

## License

[MIT](./LICENSE). To report a security problem, see [`SECURITY.md`](./SECURITY.md).

---

*Trystero is a side project by Jeff Reid (a.k.a. Laszlo Jamf), built with Claude.*
