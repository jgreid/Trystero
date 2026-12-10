# Trystero

> *"It's the only thing they leave us, the right to imagine."* — Pynchon, *The Crying of Lot 49*

A cardroom for trick-taking games. Twenty games, from Whist (1742) to
Contract Bridge, playable in the browser against bots of several strengths or
with friends over an invite link. Underneath is a platform: a TypeScript engine
that knows nothing about any particular game, a React UI, a server-authoritative
wire protocol, and a reference deployment on Cloudflare Workers and Durable
Objects.

The name is Pynchon's underground postal system; the bots are named for his
characters and the muted post horn is the logo.

## The games

| Game | Players | In one line |
|---|---|---|
| Whist | 4, partners | The 1742 original: partners, a turned trump, odd tricks. |
| Cutthroat Whist | 4 | Whist, every player for themselves. |
| Knockout Whist | 4 | Seven cards down to one. Take a trick or go home. |
| Oh Hell | 4 | Bid exactly; the dealer's bid makes sure someone misses. |
| Contract Whist | 4 | The British Oh Hell: seven down to one and back. |
| Romanian Whist | 4 | One card to eight and back; every miss costs. |
| Diminishing Whist | 4 | Hand sizes shrink, then start over. |
| Wizard | 4 | Oh Hell with Wizards that always win and Jesters that always lose. |
| Hearts | 4 | Avoid the queen, or take everything. |
| Black Maria | 3 | The British Hearts: the queen brought her king and her ace. |
| Spades | 4, partners | Spades are trump; bid your tricks, mind the bags. |
| Euchre | 4, partners | 24 cards, bowers, five tricks, ten points. |
| Five Hundred | 4, partners | An auction, a kitty, the joker, and misère. |
| Pitch (Setback) | 4, partners | Six cards, four points, one brave bid. |
| Bid Whist | 4, partners | Uptown, downtown, or no trump at all. |
| Pinochle | 4, partners | Count your meld, then go and earn the rest. |
| Ninety-Nine | 3 | Your discard is your bid. |
| Contract Bridge | 4, partners | The auction, the dummy, the contract. |
| Duplicate Bridge (IMPs) | 4, partners | Every board scored in IMPs against a field of nine bot tables. |
| Sloppy Seconds | 4 | The second-highest score wins. |

Each game's default follows its published rules; the popular variants are house
rules in Settings, and the Rules tab gives the game's history and sources.

## What is in the box

- **Six bots**, from Random and a deliberately bad Saboteur up through the
  rule-based Tactician and Specialist, a Monte-Carlo Forecaster and an IS-MCTS Strategist.
  Bridge has its own engines: a Standard American bidder (or the Forcing 1♣)
  that explains every call, and card play by a double-dummy solver over hands
  sampled to fit the auction.
- **A table that explains itself.** A goal bar says what you are trying to do,
  Learn / Play / Expert sets how much help is on the felt, every seat has a
  card, a slip can be taken back, and each hand ends with its story in a line.
  Phone first, keyboard playable, WCAG AA contrast.
- **Play with friends.** Create a table, send one link. The server holds the
  cards, so nobody's browser can peek; a dropped player gets a stand-in bot
  and their seat back when they return.
- **A daily Bridge board:** the same deal for everyone, scored against the
  field and against par, with a streak and private friends boards.
- **Tools for designing games:** the [Playtest Lab](#playtest-lab) measures
  skill, luck, seat advantage and how many decisions matter; the
  [Bot Arena](#bot-arena) says whether a bot change helped; the
  [text seat](#text-seat) plays any game from a terminal.

## Quick start

```sh
npm install        # Node 22.22.2 or newer
npm run dev        # http://localhost:5173
```

Pick a game and press **Begin**. Everything runs in the browser; no server is
needed to play the bots. Playing with friends needs the Worker: see
[`docs/RUNBOOK.md`](./docs/RUNBOOK.md) to deploy one, or `npm run worker:dev`
to run it locally. On Windows, start with
[`docs/QUICKSTART_WINDOWS.md`](./docs/QUICKSTART_WINDOWS.md).

## Where things are written down

- [`ROADMAP.md`](./ROADMAP.md): what is open. [`CHANGELOG.md`](./CHANGELOG.md): what changed and why.
- [`STAGE3_PROTOCOL.md`](./STAGE3_PROTOCOL.md): the wire protocol and the trust model.
- [`docs/TESTING.md`](./docs/TESTING.md): the tester kit. [`docs/RUNBOOK.md`](./docs/RUNBOOK.md): operating a deployment.
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) and [`CLAUDE.md`](./CLAUDE.md): how to work in the repository and the conventions that matter.
- [`lab/`](./lab/): Playtest Lab baselines and the log of bot experiments, kept and reverted.
- [`docs/history/`](./docs/history/): finished plans and audits, for why something is the way it is.
- [`artifact/`](./artifact/): the single-file React prototype (five games) the project grew from. Comments that say "the Stage 1 artifact" mean it.

## Architecture

```
src/
├── index.ts            — public barrel (pinned by tests/barrel.test.ts)
├── core/
│   ├── types.ts        — GameDef (incl. `houseRules`), HandState, HandPhase (discriminated), Move
│   ├── engine.ts       — dealHand, applyMove, finalizeHand, makeMatch (resolves house rules per match)
│   └── botMove.ts      — the one bot driver (chooseMoveForPhase) + its safety net:
│                         fallbackMove / legalizeBotMove
├── modules/
│   ├── prng.ts         — seeded mulberry32 + shuffle (the UI's unseededPrng lives in ui/data/)
│   ├── deck.ts         — declarative deck composition
│   ├── trickWinner.ts  — universal trick resolution (wizard > trump > lead) by the def's `ranking`
│   ├── legalMoves.ts   — composable rules (mustFollowLeadWith(ranking), cannotLeadHeartsUntilBroken,
│   │                     mustFollowTrumpAndHead, …)
│   ├── firstLeader.ts  — leftOfDealer, holderOfTwoOfClubs, leftOfDeclarer
│   ├── bowers.ts       — the Euchre card ranking (right bower > left bower > ace; the left bower is a trump)
│   ├── trumpSelection.ts — Euchre's order-up / name / discard phase: legal calls and the driver default
│   │                     (also Five Hundred's kitty exchange: the declarer discards three; and Bid Whist's
│   │                     bidder naming the trump suit or, after a no-trump bid, the direction)
│   ├── fiveHundred.ts  — Five Hundred's pieces: the 43-card deck with the joker, the joker-and-bowers
│   │                     ranking, the 6–10 auction where a pass is final, Avondale scoring, the 490 cap
│   ├── bidWhist.ts     — Bid Whist's pieces: 54 cards with two jokers, the uptown and downtown rankings
│   │                     (dead jokers at no trump), the one-round auction, books with the kitty as the first
│   ├── pinochle.ts     — Pinochle's pieces: the doubled 48-card pack (ten next below the ace), the auction in
│   │                     points, the meld table, the two-turn exchange, the count of the tricks, the scoring
│   ├── pitch.ts        — Pitch's pieces: the one-round auction (dealer's steal, stuck dealer), the four
│   │                     points (High, Low, Jack, Game), set-back scoring, going out only on a made bid
│   ├── scoring.ts      — composable scoring stages (trickCount, ohHellBidPayoff, bridge*, spades*, euchre*, …)
│   ├── memory.ts       — table-memory inference (voids, points remaining)
│   ├── ssScoring.ts    — Sloppy Seconds per-card scorers (Saboteur; the Tactician's rollout card)
│   ├── determinize.ts  — void-respecting determinization for MC bots
│   ├── simulator.ts    — simulateToScoring: drives applyMove with policies
│   ├── auction.ts      — Bridge auction state machine (legal calls, declarer); protocolLegalCalls for any auction
│   ├── doubleDummy.ts  — exact double-dummy solver (alpha-beta + Zobrist TT, allocated on first solve;
│                         its frozen reference oracle is tests/oracles/doubleDummyRef.ts)
│   └── ddsSolver.ts    — the DDS WebAssembly solver (npm `bridge-dds`, lazy `dds-*` chunk): best cards,
│                         the full DD table and par; loaded with the PIMC player, doubleDummy is the fallback
├── sim/
│   ├── runner.ts       — the one headless game loop (actorOf, standardRngPool, playHand, playMatch):
│                         real matches (dealer rotates, hand number advances) for tests, bench, tournament;
│                         withHouseRules / `--rule=` for the Lab and Arena
│   ├── lab.ts          — the Playtest Lab: game-health metrics per GameDef (skill, luck, seat edge,
│                         dead and consequential decisions, match shape) + report comparison
│   ├── arena.ts        — the Bot Arena: duplicate-format A/B of a candidate bot vs a baseline,
│                         sequential stop, keep / revert / no-difference verdict
│   └── textSeat.ts     — the text seat: one seat of any game in plain text (the wire's player view),
│                         one decision per call, bot narration and the Strategist's search shares
├── games/              — one declarative GameDef per game (40–170 lines each)
│   ├── index.ts        — GAMES registry (typed ids) + ALL_GAMES + gameById
│   ├── phases.ts       — shared phase constructors (fresh trick play, bidding, flipped-trump initial state)
│   ├── sloppySeconds.ts, whist.ts (classic partnership Whist + Cutthroat Whist), ohHell.ts, hearts.ts, wizard.ts
│   ├── diminishingWhist.ts — variable hand size, 7→1 cycle, trump turned from the stock
│                         (house rule: the dealer's last card)
│   ├── spades.ts       — partnerships, fixed trump, spades-broken, nil, sandbags
│   ├── bridge.ts       — auction, dummy, contract scoring, vulnerability; + Duplicate Bridge (IMPs) variant
│   ├── euchre.ts       — 24 cards, bowers (`ranking`), trump selection with stick-the-dealer, 1/2/euchred to 10;
│                         house rule: dealer's partner can't order up
│   ├── knockoutWhist.ts — 7→1 cards, unequal deals (`dealSizes`), the namer (a tie turns trump), dog's life,
│                         elimination
│   ├── ninetyNine.ts   — three players (`seatCount: 3`, seat 3 an empty chair), bid by discard
│                         (a `discard` pass), hidden bids, declare / reveal premiums
│   ├── fiveHundred.ts  — 43 cards with the joker, an auction (misère and open misère included), the kitty,
│   │                     Avondale scoring, win by a made bid
│   ├── blackMaria.ts   — three players, 51 cards, pass three to the right, hearts 1 and A♠ K♠ Q♠ 7/10/13;
│   │                     house rules: only the queen counts, pass left, shooting the moon
│   ├── romanianWhist.ts — 32 cards, the 1 → 8 → 1 series, no trump on eight-card hands, trump when void,
│   │                     5 + bid or minus the difference
│   ├── contractWhist.ts — the British Oh Hell: 7 → 1 → 7, trumps in rotation and exact-only scoring as house rules
│   ├── pitch.ts        — Pitch (Setback): six cards, bid 2 to Smudge, the first card led names trump,
│   │                     follow suit or trump; house rules: Low to the holder, no dealer's steal
│   ├── bidWhist.ts     — Bid Whist: bid 3 to 7 uptown, downtown or no trump, name trump, take a kitty of six;
│   │                     a per-hand ranking (`rankingFor`); house rules: no threes, downtown over uptown,
│   │                     defenders score
│   └── pinochle.ts     — Pinochle: bid from 250, name trumps, exchange four cards with partner, show meld
│                         (`GameDef.meld`), follow / head / trump; house rules: no passing, only trumps
│                         must be beaten, the 11-10-4-3-2 count
├── bots/                — six general strategies + Bridge-specific engines
│   ├── index.ts         — BOTS registry
│   ├── types.ts         — BotStrategy / BotContext
│   ├── styles.ts        — TacticianStyle archetypes
│   ├── reward.ts        — terminal reward for the search bots (per-seat / per-side)
│   ├── random.ts        — uniform legal pick (hook-aware bid)
│   ├── saboteur.ts      — adversarial floor; shares ssScoring with Tactician
│   ├── ssLookahead.ts   — the Sloppy Seconds Tactician: one trick ahead, scored by expected second places
│   ├── tactician.ts     — memory-aware, dispatches on botHints.tacticianStyle; partner-aware in
│   │                      partnership games (team bids, nil cover, bag ducking)
│   ├── partnership.ts   — both teams' contracts read off the table, for the rule-based bots
│   ├── specialist.ts    — SS two-suit commitment; defers to Tactician elsewhere
│   ├── botKits.ts       — game-specific bot code (Bridge, Five Hundred, Ninety-Nine bidding) as lazy
│   │                      chunks a bot's `prepare` loads; legal fallbacks until they arrive
│   ├── allBotKits.ts    — installs every kit statically (server, bench, tests; never browser code)
│   ├── bidByDiscard.ts  — Ninety-Nine: measured trick tables, the heuristic and search discards,
│   │                      exact-bid card play (Tactician style `exactBid`)
│   ├── penaltyAvoidance.ts — Black Maria: pass and play by a game's own penalty cards (`botHints.cardPenalty`)
│   ├── forecaster.ts    — Monte-Carlo: determinize + simulate, with MC bid + Hearts MC pass-eval
│   ├── strategist.ts    — IS-MCTS with tree reuse + optional timeBudgetMs; reasoning-peek API
│   ├── fiveHundredBidder.ts — Five Hundred bidding by expected score, and the kitty discard
│   ├── fiveHundredModel.ts  — its trick model, fitted by bench/five-hundred-calibrate.ts
│   ├── bidWhistBot.ts   — Bid Whist: the bid from a fitted books model (bench/bid-whist-calibrate.ts), the
│   │                      suit or direction to name, and the six discards
│   ├── pinochleBot.ts   — Pinochle: the bid from a fitted model of meld plus trick points
│   │                      (bench/pinochle-calibrate.ts), the suit to name, the four cards to pass, card play
│   ├── pitchBot.ts      — Pitch: the bid from an estimate of the four points, and card play for the points
│   ├── bridgeBidder.ts  — constructive Standard-American auction bidding (five-card majors, Rule of 20,
│   │                      Losing-Trick Count raises, Jacoby 2NT, splinters, Blackwood, a slam
│   │                      check on partner's shown range, overcalls / negative doubles / balancing);
│   │                      graded vs double dummy by bench/bridge-dd-eval.ts
│   ├── bridgePersona.ts — playing-style dials (Standard / Dasher / Anchor: aggression, preempts,
│   │                      sacrifices, how slams are valued)
│   ├── bridgeSystems.ts — bidding systems per partnership (Standard American, Forcing 1♣)
│   ├── bridgeForcingClub.ts — the Forcing 1♣: its bids and their explanations side by side
│   ├── bridgeExplain.ts — describeCall: what each call means, alerts on artificial calls; shownBy (what a
│   │                      seat has shown) and blackwoodTrump (what a 4NT asks), which the bidder reads too
│   ├── bridgeAuctionView.ts — the auction as one seat sees it (shared by the three above)
│   ├── bridgePlay.ts    — double-dummy PIMC card play (DDS when loaded, else modules/doubleDummy)
│   ├── bridgeInference.ts — what the auction and the play say about each hidden hand: ranges, the re-bid
│   │                      check, restricted choice, defenders' signals; PIMC and the bidder sample with it
│   ├── bridgeSimulate.ts — the Strategist's bidding review: final placements scored on sampled deals (DDS)
│   ├── bridgePlayLoader.ts — lazy import of bridgePlay and the DDS wasm (own chunks); the Strategist's `prepare`
│   ├── bridgeDeclarer.ts— declarer/defense heuristics layered on the solver
│   └── bridgeLead.ts    — opening-lead engine
├── wire/                — the wire format (see STAGE3_PROTOCOL.md)
│   ├── index.ts         — public wire API
│   ├── types.ts         — ClientMessage / ServerMessage / PlayerView / WIRE_VERSION
│   ├── schema.ts        — zod/mini schemas: strict ClientMessage, shape-only ServerMessage
│   ├── view.ts          — projectHandFor / projectForSpectator / projectMatch
│   ├── displayName.ts   — sanitizeDisplayName: what a seat name may be (server + UI)
│   ├── validate.ts      — validateMove (Result-typed, doesn't throw)
│   ├── serialize.ts     — encode / decode (JSON + version negotiation)
│   ├── reconstruct.ts   — PlayerView / SpectatorView → HandState (shared by Node + browser clients)
│   └── feedback.ts      — playtest feedback (not the game protocol): the submission, its validation,
│                          the per-game summary and CSV, shared by the UI and the Worker
├── server/              — Reference server + transports
│   ├── index.ts           — barrel (Node-only: re-exports the ws transports)
│   ├── InProcessServer.ts — canonical reducer: validate, apply, project, broadcast; snapshot/restore
│   ├── LocalClient.ts     — bot-driven client; consumes server PlayerView
│   ├── botFill.ts         — server-side bot fill: top a partial table up with bots (+ the paced bot client)
│   ├── seatSteward.ts     — away-seat policy: grace period, then a stand-in bot under the same playerId
│   ├── serverBots.ts      — which bot a server seats: the Tactician; the Strategist where the def plays
│   │                        double dummy (Bridge), decided without a clock
│   └── transport/
│       ├── WsServer.ts    — Node `ws` adapter for InProcessServer
│       └── WsClient.ts    — Node `ws` client wrapping LocalClient
└── ui/                  — Vite/React UI (see src/ui/README.md)
    ├── main.tsx         — entry: <StrictMode><ErrorBoundary><App/>
    ├── App.tsx          — thin router: local vs remote mode; LocalApp
    ├── RemoteApp.tsx    — full remote table driven by useRemoteMatch (lazy chunk)
    ├── DailyApp.tsx     — the daily Bridge board (`?daily`): one deal a day, IMPs vs a bot field
                           (lazy chunk; the pure half is data/dailyBoard.ts), the streak
                           (data/dailyStreak.ts) and friends boards (components/FriendsBoard.tsx,
                           data/dailyLeague.ts; `?daily&friends=CODE` joins one)
    ├── FeedbackAdmin.tsx — the playtest feedback page (`?feedback`, ADMIN_TOKEN): thumbs per game
                           and per table, the notes, CSV (lazy chunk)
    ├── styles/theme.css — Tailwind 4 @theme + the --t-* night/light variables
    ├── hooks/           — useMatch, useRemoteMatch, useSettings, useTournament,
    │                      useSpeechBus, useKeyboardShortcuts, useFocusTrap, useDialog,
    │                      useReplayRecorder, useTrickAnnouncer, useMediaQuery
    ├── workers/         — bot.worker.ts + botProtocol.ts: bot decisions off the main
    │                      thread (botRunner in data/ picks worker or in-thread)
    ├── components/      — table, hand fan, modals, scoreboards (Bridge: ContractBoard, the per-seat
    │                      BidCardModal over data/bidCard.ts, sources linked); CopyButton + ReportButton
    │                      (copy diagnostics / open a pre-filled issue); FeedbackPrompt (👍 👎)
    └── data/            — gameCatalog, persistence, names, botLines, tournament,
                           cardLabels, seatPosition, formatScore, handoff, tableCounts,
                           auctionLedger, strategyMeta, remoteTransport +
                           remoteView (WebSocket browser transport + projection),
                           lobby + inviteLink + share (create-match client, share links),
                           identity (per-room player ids), buildConfig (VITE_LOBBY_URL),
                           diagnostics + reportProblem (the diagnostics block; the new-issue URL),
                           feedback (the playtest thumbs' endpoint, tester id and send),
                           wireErrors (every wire error code in words),
                           botRunner (the local bots' worker, or in-thread),
                           unseededPrng (the UI's unseeded game PRNG)

worker/                  — the Cloudflare Workers deployment (see STAGE3_PROTOCOL.md)
├── src/index.ts         — the entry: the fetch handler, the Durable Object classes, the Bridge solver's install
├── src/ddsWasm.ts       — DDS inside a Worker: the solver's WebAssembly as an imported module (src/dds.wasm,
│                          written by bin/extract-dds-wasm.mjs before every wrangler dev / deploy)
├── src/app.ts           — lobby Worker: routes /match/:gameId/:matchId/ws to a DO;
│                          serves /healthz and /api/lobby/create-match (rate-limited); ALLOWED_ORIGINS gate;
│                          the ADMIN_TOKEN purge route (docs/RUNBOOK.md); POST /api/feedback and
│                          the ADMIN_TOKEN /admin/feedback read; /api/daily/leagues (friends boards)
├── src/FeedbackLog.ts   — the one Durable Object holding playtest feedback (thumbs + notes)
├── src/DailyLeague.ts   — one Durable Object per daily friends board (src/wire/dailyLeague.ts)
├── src/MatchRoom.ts     — per-match Durable Object wrapping InProcessServer; persists on every commit,
│                          hibernates between messages, restores on wake
├── src/log.ts           — structured one-line JSON events + the 8-hex player tag
├── wrangler.toml        — DO bindings + migrations
├── tsconfig.json        — typechecks worker/src + the engine/wire/server it imports
└── package.json         — independent workspace (wrangler + workers-types)
```

The engine never branches on game identity. It takes a `GameDef` and asks it questions: `def.legalMoves(state, seat)`, `def.scoring(state)`, `def.firstLeader({hands, dealer})`. Adding a game = writing a `GameDef` against the existing modules.

## Playing locally

The welcome modal opens on first visit; pick a game and click
**Begin**. Bots take their turns automatically; click a card in your fan
to play. To watch the AI play itself, open Settings (`,`) → Bots tab and
swap seat 0 from `human` to any bot. On a build that knows its server
(`VITE_LOBBY_URL`, set by the deploy workflow) the intro also offers **Play
with friends** (1–3) beside **Play the bots** → **create table**, which opens
a waiting room with one invite button; a friend's invite opens a join card
that asks their name. Add `?seed=N` to the URL for a reproducible local match; the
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
npm run bench -- 500 --strategist=full     # full adaptive Strategist budget (200/350/500); ~6× slower
npm run bench -- 500 --strict              # single seed: fail on drift > 8pp from the documented targets
npm run bench -- 500 --seeds=3 --strict --strategist=full --json bench-gate.json   # the weekly gate locally (~10 min on 4 cores; CI splits it per game)
npm run bench -- 50 --seeds=2 --only=Whist  # gate mode on a subset, for local iteration
npx tsx bench/dd-bench.ts                   # double-dummy solver benchmark (timings per cards/hand)
npx tsx bench/bridge-eval.ts               # Bridge bot evaluation (auction + double-dummy play)
npx tsx bench/bridge-dd-eval.ts 1200 --seed=2   # Bridge bidding vs DDS: games/slams reached, IMPs vs par;
                                           # --baseline=<other bridgeBidder.ts> for a duplicate A/B
npx tsx bench/bridge-play-ab.ts 300        # Bridge card play: PIMC over DDS vs over the in-house solver, duplicate IMPs
npx tsx bench/bridge-play-audit.ts 60      # Bridge card play, card by card: tricks given away vs double dummy on the
                                           # real layout, per role and seat of the trick; --bot=tactician|forecaster,
                                           # --no-dds, --worlds=N, --examples=10 prints the costly cards
npm run demo           # in-process server + 4 bot clients, whist
npm run demo -- hearts # any game id from src/games/index.ts (hearts, spades, bridge, euchre, fiveHundred, …)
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
2026-09-27 for the gate, 2026-09-30 for its Spades row, 2026-12-04 for
Diminishing Whist, 2026-12-05 for Euchre, Knockout Whist, Ninety-Nine and Five
Hundred, 2026-12-07 for Black Maria), not "the bots are as strong as the Stage 1 artifact".
CI runs it as one job per game. Runs are fully seeded, so unchanged code reproduces the
baseline exactly and a red gate always means the bots' play changed. On a
failure CI opens or updates a "Weekly bench gate failed" issue.

## Playtest Lab

`npm run lab` measures what a designer asks of a game, with bots standing in
for players (`src/sim/lab.ts`, `bin/lab.ts`; a few minutes for most games, longer for Sloppy Seconds and Duplicate Bridge (IMPs),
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

A React/Vite UI sits on top of the engine. A compass-rotating table, every game end-to-end:

- **Game picker** with per-game intro pages and `?` keyboard shortcut.
- **Phase widgets** for seat 0 (or the active human seat in hot-seat mode):
  `BidPicker` with hook-rule disable, `PassPicker` for Hearts, `TrumpPicker` for Euchre (and Five Hundred's kitty discard), `AuctionBox` laid out from the game's own calls, `HandFan` with
  legal-move gating and Tab + Enter/Space keyboard play.
- **Scoreboards** dispatched on `gameId`: `TricksBoard`, `SuitsBoard +
  SuitPulse`, `HeartsBoard` with moon watch; partnership games get `ScorePad` (a row a side, Spades' bags in a column) and every game `ScoreLine`.
- **Pass-and-play hot-seat** — any subset of seats can be human; `HandoffOverlay`
  hides the device between two humans' turns.
- **Settings** modal with Rules / Game / Bots / Visual / Network tabs; `,` shortcut.
- **Persistence** via `trystero:v1` localStorage blob — settings + an
  in-progress match resume after reload.
- **Speech bubbles** — each bot's personality lines, gated on the settings toggle.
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

`tests/` holds the vitest suite: flat for the engine, games, bots and the
`src/sim` tools, `tests/{wire,server,ui,worker}` for those layers. `npm run
test:fast` runs the `engine` and `ui` projects, `npm run test:slow` the heavy
files (smoke, bot strength, Strategist, double-dummy), `npm test` both.
`e2e/` holds the Playwright specs, run against the production bundle on
desktop and iPhone-sized Chromium; a nightly workflow (`e2e-repeat.yml`) runs
each three times with no retries and tallies the flake rate.

Every test file opens with a comment saying what it covers, so the index is
the files themselves:

```sh
head -n 3 tests/*.test.ts tests/*/*.test.ts* e2e/*.spec.ts
```

There is deliberately no hand-kept list or count here: those drifted every
time a test was added. Bot-strength bars (`tests/botStrength.test.ts`) are
regression floors set under every measured seed; the shares they were set
against are in the file's header comment, and the current skill numbers per
game come from `npm run lab`.

## What's next

[`ROADMAP.md`](./ROADMAP.md) has the open list: Euchre's going alone and the
other rules still missing, stronger expert bots in a few games, Bridge
matchpoints, and tables of five or more seats
([`docs/N_SEAT_PLAN.md`](./docs/N_SEAT_PLAN.md)).

## Changelog

See [`CHANGELOG.md`](./CHANGELOG.md).

## License

[MIT](./LICENSE) for Trystero's own code and text. What is not ours (the DDS
solver, fonts, and the designers and sources of the games) is credited in
[`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md). To report a security problem, see [`SECURITY.md`](./SECURITY.md).

---

*Trystero is a side project by Jeff Reid (a.k.a. Laszlo Jamf), built with Claude.*
