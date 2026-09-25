# Roadmap

*Written 2026-09-25 at 2.4.0. Sequenced by value per unit of effort and by
dependency; each item is scoped so it can ship as one PR with its own tests.
Historical plan docs (`STAGE2_PLAN.md`, `STAGE3_PROTOCOL.md`,
`STAGE6_BRIDGE_PLAN.md`, `DD_SOLVER_PLAN.md`, `GAME_IMPROVEMENTS.md`) remain
the design rationale; this file is the ordered to-do list.*

## Where 2.4.0 leaves us

- Nine games, six bots, exact double-dummy Bridge, a full game-rules audit
  with every finding closed.
- Remote play works end-to-end against the Cloudflare Worker: connect, bot
  fill, invite links. It is *playable*, not yet *comfortable* — the table
  never pauses between tricks or hands, and a Worker restart drops the match.
- CI is green on every job, including (as of 2.4.0) the weekly bench gate.
- The dev toolchain is one to three majors behind on every axis.

The two threads that matter most now are **remote play you would actually sit
down to** (item 3) and **a toolchain that stays maintainable** (item 4). Both
are prerequisites for the game-content work after them, because new games and
bots land on remote play too and every PR pays the toolchain cost.

---

## 3. Remote play: pacing, persistence, and an e2e test

Three sub-items, shippable as three PRs in this order. Together they take
remote mode from "demonstrably works" to "the way you play with friends".

### 3a. Pacing — the beats server pushes erase

> **Status: shipped** (after 2.4.0, see CHANGELOG "Unreleased"). Implemented
> as designed below, with one refinement: the next hand is dealt eagerly at
> the hand-ending move and only its commit + broadcast is deferred, so the
> timer can never throw and the RNG order is identical to the synchronous
> path.

**Problem.** Local play has two pauses the engine imposes: a ~1.4 s hold on a
completed trick (`useMatch.trickHoldActive`) and a modal hand summary that
waits for *Continue*. Remote play has neither: `InProcessServer.handleMove`
finalizes the hand and deals the next one inside a single move, so clients
never see a `scoring` phase, and each `state` push repaints the felt the
instant it arrives.

**Design.**

- *Trick-hold, client side.* `useRemoteMatch` keeps the last `state` whose
  trick just completed for `TRICK_HOLD_MS` before applying the next push.
  Implementation: a one-slot deferred-state buffer in the hook; a push that
  arrives during the hold is queued and applied when the timer fires, later
  pushes replace the queued one (only the newest matters; the server's
  `stateVersion` guards moves). Expose `trickHoldActive` on the hook result
  and pass it to `Table` in `RemoteApp.tsx` (today hard-coded `false`). No
  wire change. Own moves are never delayed — only rendering is.
- *Hand summary, server side.* Split the auto-advance into two pushes: after
  a hand-ending move the server broadcasts the `scoring` state, arms a
  server-side timer (`HAND_SUMMARY_MS`, ~4 s; configurable so tests use 0),
  then finalizes + deals and broadcasts again. During the pause `validateMove`
  already rejects everything (no legal moves in `scoring`), so no new
  concurrency case arises. Bot fill must not fire on a `scoring` state (it
  already keys off "is it my turn", which is false). The `stateVersion`
  contract is unchanged: one bump for the move, one for the deal, just
  separated in time.
- *Client rendering of `scoring`.* `RemoteApp` already routes
  `hand.phase.kind === 'scoring'` to the announcer; add the existing
  `HandSummaryModal` in read-only form (no *Continue* — the server advances)
  fed by `finalizeHand(def, hand, match)` projected locally, exactly as local
  mode now does post-audit. The wire already carries everything the modal
  reads (`result`, cumulative scores, `aux` for Spades bags).
- *Spectator entry point.* Invite links carry `#join?ws=…&game=…`. Add
  `&role=spectator`; `App.tsx`'s fragment parser (already validates scheme
  and game id) sets `RemoteRole` to `'spectator'` and `useRemoteMatch` sends
  `spectate` instead of `join`. The waiting panel's copy affordance gains a
  second "spectator link" button. Everything downstream is already wired.

**Files.** `src/server/InProcessServer.ts` (timer + split broadcast; options
`handSummaryMs`), `worker/src/MatchRoom.ts` (stop the timer on eviction, as
bot fill does), `src/ui/hooks/useRemoteMatch.ts`, `src/ui/RemoteApp.tsx`,
`src/ui/data/inviteLink.ts`, `src/ui/App.tsx`.

**Tests.** `server/inProcessServer.test.ts`: a hand-ending move yields a
`scoring` push then, after the timer, a fresh `bidding`/`playing` push with
version +2 total; moves during the pause bounce; `matchOver` path unchanged.
`ui/remoteMatch*.test.tsx`: the hold defers rendering but not own moves;
newest-wins queueing. `ui/inviteLink.test.ts`: spectator role round-trip and
rejection of unknown roles. Existing `botFill` tests must still pass with
`handSummaryMs: 0`.

**Acceptance.** A solo remote Hearts match against three server Tacticians
has a visible trick beat and a readable hand summary; `npm run wsdemo` still
completes; no change to `WIRE_VERSION`.

**Effort.** 1–2 days.

### 3b. Worker state persistence (then hibernation)

> **Status: phases 1–2 shipped** (snapshot/restore + Durable Object
> integration, see CHANGELOG "Unreleased"). Two refinements over the design
> below: restore happens lazily in `fetch` (the first connection after a
> restart) rather than in the constructor, which also serves the idle-evicted
> case; and the idle sweep keeps the record (purged after 24 h of silence)
> instead of deleting it, so "back after dinner" resumes. The hold in
> progress is snapshotted and re-armed. **Phase 3, hibernation, is not
> done**: the room's timers (paced bot moves, the hand-summary pause) don't
> survive hibernation and would need re-deriving on wake.

**Problem.** `MatchRoom` holds `InProcessServer` in memory only. A deploy, an
idle eviction, or any DO restart restarts the match from a fresh deal for
everyone. The file header documents this as acceptable "for short matches";
it isn't once friends are actually playing.

**Design.** Two phases in one PR, the second gated on the first.

1. *Snapshot/restore on `InProcessServer`.* Add `snapshot(): ServerSnapshot`
   and `static restore(opts, snap)`. The snapshot is the five private fields
   that constitute match identity: `match`, `hand`, `stateVersion`,
   `seatBindings` (Map → array of pairs), `lastSeqByPlayer`. Sinks and
   spectators are transport state and are *not* persisted — a reconnecting
   client re-binds via `rejoin`/`spectate`, which already works on a live
   server and must work identically on a restored one. `HandState` and
   `MatchState` already JSON round-trip (`serialization.test.ts`), including
   Wizard specials, `passLog`, and `aux`. The PRNG must be persisted too:
   `mulberry32` is a closure over one 32-bit word, so expose its state
   (`prng.ts`: `state()`/`fromState()`) — otherwise a restored room re-deals
   the same sequence the players already saw, the exact leak 2.3.0 fixed at
   boot.
2. *DO integration.* `MatchRoom` writes the snapshot to
   `this.state.storage.put('snapshot', …)` after every successful
   `handleMove` (and after join/rejoin, since seat bindings change). The
   constructor uses `blockConcurrencyWhile` to read it back and `restore`
   before serving any `fetch`. Bot fill re-arms from the restored seat
   bindings (which seats are bots is derived from the `bots=N` room config,
   already in the URL). The alarm-based idle eviction now *deletes* the
   snapshot when it evicts, so an abandoned room does not persist forever;
   a room that ends (`matchOver`) deletes it immediately.
3. *Hibernation (same PR only if 1–2 land cleanly; otherwise the next).*
   Switch `MatchRoom` to the Hibernation WebSocket API
   (`state.acceptWebSocket`, `webSocketMessage`, `webSocketClose`), stash
   `playerId` in the socket attachment, and route messages to the restored
   server. Keepalive pings from the browser then no longer keep the DO
   billed-awake. The header comment in `MatchRoom.ts` already lists these
   exact steps.

**Files.** `src/server/InProcessServer.ts`, `src/modules/prng.ts`,
`worker/src/MatchRoom.ts`, `worker/wrangler.toml` (no migration needed —
`new_sqlite_classes` is already declared).

**Tests.** `server/snapshot.test.ts`: snapshot → restore → identical
projections for every seat and the spectator; a move on the restored server
produces the same next state as on the original (PRNG continuity); rejoin
after restore returns `resumed: true`. Worker: the existing `worker/routing`
tests stay unit-level; add a `MatchRoom` test under Miniflare only if
`wrangler`'s test harness can be added without pulling `nodejs_compat` (check
first; otherwise document the manual `wrangler dev` check in the PR).

**Acceptance.** Kill `wrangler dev` mid-hand, restart it, reconnect both
browsers: same hand, same cards, same turn. Idle eviction of a finished or
abandoned room leaves no storage rows.

**Effort.** 2–3 days. Risk: the DO storage write per move is the cost
(~1 ms, one row); snapshot size is a few KB. No wire change.

### 3c. One remote-mode Playwright spec

> **Status: shipped** with 3a. Implemented as a per-test-room server
> (`bin/e2e-room-server.ts`) rather than a single `WsServer` room, so retries
> never collide with a stale seat binding; it mirrors the Worker's URL and
> playerId contract, which is the deployment being tested.

**Problem.** Playwright covers local play only; every remote regression so
far was caught by unit tests or by hand. Items 3a and 3b change remote
behavior and need a browser-level check.

**Design.** Add `e2e/remote.spec.ts`. Playwright's `webServer` accepts an
array: keep `vite preview` and add a tiny Node script
(`bin/e2e-ws-server.ts`) that starts `WsServer` on a fixed port with a
`bots=3` Whist room and a `/api/lobby/create-match`-compatible stub (or
simply a fixed room URL, since the spec can paste it into Settings →
Network). The test: open the app, switch to remote, point at the room, join,
assert the felt renders with three bot seats and a hand fan, play one card,
assert the trick resolves and the badge advances. Reuse the `startMatch`
helpers pattern from `e2e/smoke.spec.ts`.

**Acceptance.** Runs in the existing `e2e` CI job in under a minute; fails if
the handshake, projection, or pacing regresses.

**Effort.** Half a day, best done as the last commit of 3a so the spec
asserts the trick beat.

---

## 4. Dependency refresh

> **Status: 4.1 and 4.2 shipped** (see CHANGELOG "Unreleased"). One
> refinement: the lockfile had to be regenerated for the runner majors to
> resolve together (npm resolved against the stale tree otherwise), and the
> Node-only `ws` transports are excluded from the Worker tsconfig under
> `@cloudflare/workers-types` 5. jsdom 30 needs Node ≥ 22.22, so the Node 20
> CI leg (end-of-life April 2026) was retired for Node 22 + 24 and
> `engines.node` declared. **4.3 is open**: React 19, Tailwind 4, TypeScript
> 7 — plus zod 4 (under `src/wire` schemas), which this plan had not listed.
> **React 19 shipped** (types-only code changes; React's runtime split into a
> `vendor-react` chunk with its own budget). **Tailwind 4 shipped** (official
> upgrade tool + the Vite plugin; config moved into `theme.css`).
> **TypeScript 7 shipped** as the native `tsc` for type checking, with
> TypeScript 6 kept beside it for typescript-eslint's compiler-API needs
> until that project supports 7. zod 4 remains.

**Problem.** `npm outdated`: Vite 5 → 8, Vitest 2 → 5, ESLint 9 → 10 (with
`@eslint/js` 10 and typescript-eslint 8.70), jsdom 25 → 30, Playwright 1.60
→ 1.63, Testing Library minors, `@types/node` 22 → 26, TypeScript 5.9 → 7.
Twelve `npm audit` findings, all dev-only (runtime deps are clean). GitHub
Actions warns that `actions/checkout@v4` and `actions/setup-node@v4` run on a
deprecated Node 20 runtime.

**Design.** Three PRs, smallest blast radius first. Each runs the full local
suite plus `npm run ui:build && npm run bundle:check` before pushing; the
bundle budget is the tripwire for a bundler change silently growing the main
chunk (currently 91 % of budget).

1. *Tooling, no rendering impact.* ESLint 10 + `@eslint/js` 10 +
   typescript-eslint latest (flat config is already in use, so this is
   mostly rule renames), Playwright 1.63, Testing Library patch bumps,
   `@types/node` 22 → 22.latest (the runtime major CI uses), `tsx`,
   `ws`, `autoprefixer`, `postcss`. Bump `actions/checkout` and
   `actions/setup-node` to v5. Also bump `wrangler` in `worker/`.
   Expected: zero source changes, audit count drops sharply.
2. *Build + test runners.* Vite 8 + `@vitejs/plugin-react` 6, Vitest 5,
   jsdom 30. Vitest 5 renames `environmentMatchGlobs` (used in
   `vitest.config.ts` to give `tests/ui/**/*.tsx` a DOM) to workspace/project
   config — that is the one known migration. Vite 8 changes the default
   chunking heuristics; re-check `bin/check-bundle-size.ts` patterns still
   match the emitted file names. Re-baseline budgets only if the gz sizes
   actually move.
3. *Framework majors.* React 19 (`@types/react` 19, `react-dom/client`
   already used; check `act()` import in RTL tests and any `forwardRef`
   usage) and Tailwind 4 (config moves from `tailwind.config.js` to CSS
   `@theme`; the `--t-*` theme-variable scheme in `src/ui/styles` is
   independent of Tailwind and should survive untouched). TypeScript 7
   last, on its own, because it is a compiler rewrite: run `typecheck` and
   the worker typecheck; expect only stricter inference nits.

**Acceptance per PR.** `typecheck`, `worker:typecheck`, `lint`, `test`,
`ui:build`, `bundle:check`, and `test:e2e` all green; `npm audit` reports
only findings with no upstream fix.

**Effort.** PR 1: half a day. PR 2: one day. PR 3: one to two days.

---

## 5. Bots: partner-aware Spades and Bridge Tactician

**Problem.** `GAME_IMPROVEMENTS.md` calls this the "real strength win, no
engine change". Today the Tactician's partnership awareness is a single rule
(don't over-trump partner's winning trick, `tactician.ts` `partnered` gate).
Partners do not coordinate bids or plan play around each other's contracts.

**Design.**

- *Spades bidding.* A team-aware bid: estimate own tricks as now, then bias
  toward the team total the pair needs (`partner's bid` is visible in
  `phase.bids` when partner has bid; dealer's partner has bid first half the
  time). Under-bid when the pair would otherwise leave a bag-heavy margin;
  never bid nil into a partner who already bid nil.
- *Spades play.* Two heuristics with big empirical payoffs: cover partner's
  nil (win tricks partner would otherwise take: lead high, don't underplay
  when partner is void-signalling), and once the team contract is made,
  dump losers to avoid bags (the engine's `aux.bags` is readable by bots).
- *Bridge play.* The PIMC solver already sees dummy; the gap is the
  Tactician (used for server-side bot fill, where the solver is too slow).
  Reuse the Spades "partner holds the trick → discard low" rule (already
  there) and add "third hand high, second hand low" as a default when no
  better information exists.
- *Reward for search bots.* `bots/reward.ts` `terminalReward` reads hand
  scores only, so Forecaster/Strategist value every Spades bag at +1 (audit
  note 34). Add the sandbag penalty to the per-hand reward as an expected
  cost per bag (`−10 × bags/10` smoothed), so MC bots stop hunting bags.

**Tests.** Extend `botStrength.test.ts` with a Spades partnership row
(team-aware Tactician pair vs plain Tactician pair, ≥ 60 % match-win share at
N=30) and a nil-cover scenario test on a fixed deal. Bench: add a Spades row
to `empirical-ladder.ts` with a fresh baseline (no v3.0 target exists).

**Effort.** 2–3 days. Ships as one PR; the reward change is a separate
commit so its bench effect is attributable.

## 6. Euchre

**Why.** Highest single-game appeal on the roadmap, and the first real test
of the engine's game-agnostic claim: the bowers change *which suit a card
belongs to*, which `trickWinner` and `mustFollowLead` currently take from
`card.suit` directly.

**Design.** One new seam, then a declarative game.

- *Seam.* `GameDef.effectiveSuit?: (card, trump) => Suit` (default: identity).
  `trickWinner.determineWinner`, `effectiveLeadSuit`, and
  `legalMoves.mustFollowLead` call it instead of reading `card.suit`. Rank
  ordering needs a companion `GameDef.rankValue?: (card, trump) => number`
  so the right bower outranks the left bower outranks the ace. Both default
  to today's behavior, so the eight existing games are byte-identical
  (assert via the existing smoke + serialization suites, and a new
  differential test that runs every existing game's fixtures through the
  seam-aware path and the frozen old path).
- *Game.* 24-card deck (`deck.ts` is already declarative: ranks 9–A),
  partnerships `[[0,2],[1,3]]`, five-card hands, a `trumpSelection` phase
  that is new to the engine: turn-up card, order-up round, then name-trump
  round, dealer discard. Model it as a bidding-shaped phase (`HandPhase`
  gains `'trumpSelection'`), with moves `orderUp | pass | nameTrump(suit) |
  discard(card)`. "Going alone" (partner sits out) is the one rule that
  fights the fixed-4-seat kernel; ship without it, document it, and revisit
  with Knockout Whist's variable-seat work.
- *Scoring.* 1/2/4 points (makers 3–4 tricks / march / euchred), first to 10.
  Rides `finalizeMatch` sum-to-target.
- *Bots.* Tactician: order-up on two trump + an off-ace; play via the
  existing trick-maximize once `effectiveSuit` is in place. Forecaster and
  Strategist work unchanged (they call `def.legalMoves` and `applyMove`).
- *Wire/UI.* Wire: the new phase kind is additive (`WIRE_VERSION` bump with
  a migration shim per `wire/migrations/`). UI: a small `TrumpPicker`
  widget; the table, fan, and scoreboards are generic.

**Tests.** Bower ranking table, follow-suit with the left bower, all-pass
redeal, euchre/march scoring, 25-hand smoke for every bot, wire round-trip
of the new phase.

**Effort.** 4–6 days. The seam PR first (small, zero behavior change), the
game PR second.

## 7. Smaller game-content items (any order, each a half-day to a day)

- **Spades blind nil** — bid becomes `{ tricks, blind }`; ±200; a UI toggle
  in `BidPicker` before the hand is revealed. Touches wire (`Bid` shape), so
  pair it with Euchre's `WIRE_VERSION` bump.
- **Live sandbag counter** in the Spades scoreboard from `match.aux.bags`.
- **Hearts variants** as settings-gated scoring stages: Omnibus (J♦ = −10,
  interacts with the moon check) and shoot-the-sun.
- **Tournament harness realism** — the harness plays every hand as hand #1
  (audit note 31), so dealer never rotates and Diminishing Whist only ever
  plays 7-card hands. Drive full matches instead; report per-match wins.
- **Double-dummy solver Phases 2–4** (`DD_SOLVER_PLAN.md`): quick-tricks
  bounds, rank normalization, move ordering. Only worth it if Bridge bot
  fill is switched from Tactician to PIMC on the server, where solve time
  is the constraint.

## 8. Larger, deferred

- **Knockout Whist / variable seat count** — every `SeatTuple<T>` and the
  wire's `SeatIndex` generalize from fixed-4. Do this only after Euchre
  confirms the other abstractions hold; it touches every layer.
- **Bridge matchpoints / par-IMPs** — needs a simulated field or a par
  solver. The swing-IMP variant is the single-table substitute.
- **Hosting** — the UI has no deploy target in CI (`vite build` runs, the
  bundle goes nowhere). A Cloudflare Pages job alongside `worker:deploy`,
  with `ALLOWED_ORIGINS` set on the Worker, is the natural pairing once
  item 3 makes remote play worth sharing.

---

## Sequencing summary

| # | Item | Depends on | Effort |
|---|------|-----------|--------|
| 3a | Remote pacing + spectator link — **shipped** | — | 1–2 d |
| 3b | Worker persistence — **shipped**; hibernation open | 3a (timer lifecycle) | 2–3 d |
| 3c | Remote Playwright spec — **shipped** | 3a | 0.5 d |
| 4.1 | Tooling deps + Actions v5 — **shipped** | — | 0.5 d |
| 4.2 | Vite 8 / Vitest 5 / jsdom 30 (Node 22 + 24 matrix) — **shipped** | 4.1 | 1 d |
| 4.3 | React 19, Tailwind 4, TypeScript 7 — **shipped**; zod 4 open | 4.2 | 1–2 d |
| 5 | Partner-aware bots + bag-aware reward | — | 2–3 d |
| 6 | Euchre (seam PR, then game PR) | 5 optional | 4–6 d |
| 7 | Small content items | 6 for the wire bump | 0.5–1 d each |
| 8 | Deferred | 6 | — |

Items 3 and 4 are independent and can run in parallel branches; 4.1 is
cheap enough to go first regardless.
