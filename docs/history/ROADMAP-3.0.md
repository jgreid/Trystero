# Roadmap, 2.4.0 to 3.1.0 (archived)

> Moved here from `ROADMAP.md` when 3.1.0 was released (2026-12-08); every
> numbered item below shipped, and what was still open is in the current
> [`ROADMAP.md`](../../ROADMAP.md). Not updated. Code comments that cite
> "ROADMAP 5", "ROADMAP 6" or "ROADMAP 7" mean the items here.

*Written 2026-09-25 at 2.4.0. Sequenced by value per unit of effort and by
dependency; each item is scoped so it can ship as one PR with its own tests.
Historical plan docs (`docs/history/`: Stage 2, Bridge, the double-dummy
solver, game improvements, the 3.0 plans) remain
the design rationale; this file is the ordered to-do list. Items 1–2 (the
browser ↔ Worker connection and the game-rules audit) shipped in 2.4.0 and
were removed; numbering starts at 3 so CHANGELOG references stay valid.*

> **Update 2026-09-25.** Items 3 and 4 have shipped (status notes below).
> The next release is **3.0.0**, a hardening release for user testing; its
> plan lives in [`V3_HARDENING_PLAN.md`](./V3_HARDENING_PLAN.md) and takes
> precedence over the sequencing here. Items 5–8 below are the 3.1+ content
> roadmap. *(Superseded by the 2026-10-02 update below.)*

> **Update 2026-10-02, 3.0.0 cut.** The owner chose to tag before the beta.
> 3.0.0 (dated in the CHANGELOG; the `v3.0.0` tag follows the release PR's
> merge and gate 3.1's Cloudflare setup, see `V3_RELEASE_READINESS.md` gate
> 3 for the order) carries the hardening plan's A–F, the readiness review's
> gates 1, 2, 4.1–4.3 and 4.5, seat names (readiness review R23), and the
> content that landed on the way — items 5 and 6 (a partner-aware Spades
> Tactician, the card-ranking seam, Euchre on wire v4) and the first of
> item 7 (the live sandbag counter). Gate 3's deployed four-device run and
> the testing cycle run on the release, tracked in
> [`docs/TESTING.md`](../TESTING.md); what they find is 3.0.x. The rest
> of item 7 and item 8 are the **3.1** content roadmap.

## Where 3.0.0 leaves us

- Ten games (Euchre the tenth, on the card-ranking seam), six bots (in
  Spades the Tactician plays for its partner and the search bots charge each
  bag its cost), exact double-dummy Bridge, a full game-rules audit with
  every finding closed.
- Remote play works end-to-end against the Cloudflare Worker: connect, bot
  fill, invite links — and, since 2.4.0, it has the beats of the local table
  (trick hold, hand summary), spectator links, and Durable Object persistence
  and hibernation, so a Worker restart no longer drops a live table.
- CI is green on every job; the bench gate last ran by hand on 2026-12-05
  with all 23 rows on their baselines, and gained six rows for Knockout Whist,
  Ninety-Nine and Five Hundred, two for Black Maria, four for Romanian
  Whist and Contract Whist, then two each for Pitch and Bid Whist (39 rows, one CI job per game); the toolchain is
  current (ESLint 10, Vite 8, Vitest 5, React 19, Tailwind 4, TypeScript 7,
  zod 4, Node 22/24).

What remote play lacked at 2.4.0 was *survivability* with real people — an
absent seat stalled the table, spectators couldn't reconnect, phones couldn't
use the layout. The 3.0.0 hardening plan tracked that work, and all of its
code workstreams have shipped: B (reconnect that never gives up, seat
presence, a stand-in for an away seat, and — with wire v3 — leave / abandon /
rematch, a per-room identity and silent pass resubmits), C (the Whist
wire-path determinization, the lazy solver table, one bot driver), D (a deploy
workflow, a locked-down and hibernating Worker, structured logs), E (the phone
layout, failure states with a way forward, bots off the main thread) and F
(honest e2e, tiered CI, the bench gate). The 2026-09-28 readiness review
(`V3_RELEASE_READINESS.md`) added the second-tab, sleeping-phone and
lone-player fixes, the tester kit (`docs/TESTING.md`) and the report-a-problem
link. Items 3–6 below are shipped and kept for their design notes; the rest
of item 7 and item 8 are the 3.1 content roadmap.

---

## 3. Remote play: pacing, persistence, and an e2e test

Three sub-items, shippable as three PRs in this order. Together they take
remote mode from "demonstrably works" to "the way you play with friends".

### 3a. Pacing — the beats server pushes erase

> **Status: shipped** (after 2.4.0, see CHANGELOG 3.0.0). Implemented
> as designed below, with one refinement: the next hand is dealt eagerly at
> the hand-ending move and only its commit + broadcast is deferred, so the
> timer can never throw and the RNG order is identical to the synchronous
> path. Tests: `tests/server/handSummary.test.ts` (not `inProcessServer`),
> `tests/ui/remoteTrickHold.test.tsx` (not `remoteMatch*`).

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
> integration, see CHANGELOG 3.0.0). Two refinements over the design
> below: restore happens lazily in `fetch` (the first connection after a
> restart) rather than in the constructor, which also serves the idle-evicted
> case; and the idle sweep keeps the record (purged after 24 h of silence)
> instead of deleting it, so "back after dinner" resumes. The hold in
> progress is snapshotted and re-armed. Tests: `tests/server/snapshot.test.ts`
> and `tests/worker/matchRoom.test.ts` (the real Durable Object class under a
> fake runtime — no Miniflare needed). **Phase 3, hibernation, shipped as
> `V3_HARDENING_PLAN.md` D9**: sockets are hibernatable with a per-socket
> attachment, a wake restores from the record and re-attaches every open
> socket without a handshake, and the keepalive is a constant pair the
> runtime answers itself. The room's short timers stay `setTimeout`s (a
> pending one keeps the object awake) and are re-derived if it is evicted
> anyway.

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
> playerId contract, which is the deployment being tested. Spec:
> `e2e/remote.spec.ts`.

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

> **Status: shipped in full** (see CHANGELOG 3.0.0): tooling (4.1),
> runners (4.2), and the framework majors (4.3) — React 19, Tailwind 4,
> TypeScript 7 and zod 4, one PR each. Deviations from the plan below: the
> lockfile had to be regenerated for the runner majors to resolve together;
> the Node-only `ws` transports are excluded from the Worker tsconfig under
> `@cloudflare/workers-types` 5; jsdom 30 needs Node ≥ 22.22, so the Node 20
> CI leg (end-of-life April 2026) was retired for 22 + 24 and `engines.node`
> declared; React's runtime got its own budgeted chunk; TypeScript 7 (no JS
> compiler API) runs `tsc` while TypeScript 6 stays for typescript-eslint;
> zod 4 went in as `zod/mini` for bundle size.

**Problem.** `npm outdated`: Vite 5 → 8, Vitest 2 → 5, ESLint 9 → 10 (with
`@eslint/js` 10 and typescript-eslint 8.70), jsdom 25 → 30, Playwright 1.60
→ 1.63, Testing Library minors, `@types/node` 22 → 26, TypeScript 5.9 → 7.
Twelve `npm audit` findings, all dev-only (runtime deps are clean). GitHub
Actions warns that `actions/checkout@v4` and `actions/setup-node@v4` run on a
deprecated Node 20 runtime.

**Design.** Three PRs, smallest blast radius first. Each runs the full local
suite plus `npm run ui:build && npm run bundle:check` before pushing; the
bundle budget is the tripwire for a bundler change silently growing the main
chunk (91 % of budget before the refresh; 78 % of a smaller budget after the
React runtime was split into its own chunk).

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

> **Shipped 2026-09-30** for Spades (the bidding and play below, on a
> `partnerAware` Tactician option that is on for any def declaring
> `partnerships`); measured 64-73 % against the old pair, 100 % against a
> Random pair. The Bridge item was tried and measured neutral over 400
> Tactician-pair matches, so it was not kept: the PIMC solver is the Bridge
> card player that matters. The bag-aware reward for the search bots shipped
> the same day as a separate commit: `spadesSeatReward` charges each bag this
> hand its expected sandbag cost (10), hand-local by design (`BotContext`
> carries no match state, so the running count is not read). Measured over 80
> Forecaster-pair matches to 500 (40 per seating): the pair on the charged
> reward beat a pair on the old per-seat reward 87.5 % and 82.5 % of the
> time, by about 300 points a match; the per-hand bag count itself barely
> moves (4.63 → 4.50 over 40 hands). The bench ladder gained a Spades row
> (Tactician pair vs Random pair, 94.9 % pooled, its baseline dated
> 2026-09-30).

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
  scores only, so Forecaster/Strategist value every Spades bag at +1
  (GAME_RULES_AUDIT note 34). Add the sandbag penalty to the per-hand reward as an expected
  cost per bag (`−10 × bags/10` smoothed), so MC bots stop hunting bags.

**Tests.** Extend `botStrength.test.ts` with a Spades partnership row
(team-aware Tactician pair vs plain Tactician pair, ≥ 60 % match-win share at
N=30) and a nil-cover scenario test on a fixed deal. Bench: add a Spades row
to `empirical-ladder.ts` with a fresh baseline; the Stage 1 artifact
published no Spades target.

**Effort.** 2–3 days. Ships as one PR; the reward change is a separate
commit so its bench effect is attributable.

## 6. Euchre

> **Seam shipped 2026-09-30** (part 1, no behaviour change): `GameDef.ranking`
> (`CardRanking`: `effectiveSuit` + `rankValue`, default `STANDARD_RANKING`),
> read by the engine's trick resolution, `mustFollowLeadWith(ranking)` and the
> Tactician's trick play; a frozen copy of the pre-seam code is the test's
> oracle. **Game shipped 2026-09-30** (part 2): `src/games/euchre.ts` on a
> `trumpSelection` phase the engine orchestrates generically
> (`modules/trumpSelection.ts`: order up, the dealer's pick-up and discard,
> turn-down, name, stick the dealer — no redeal, since `applyMove` has no
> PRNG), the `trumpCall` move, `maker` on the hand state, wire v4, a
> `TrumpPicker`, and the Tactician's "two trumps and an off-ace" call shared
> by the search bots. Shipped as one `ranking` field rather than the two
> below, one `trumpCall` move, no redeal, and no v3 → v4 shim (a v3 client
> cannot read v4; it reloads). Not in v1: going alone, and the bots' table
> memory still counts the left bower in its printed suit and assumes 13
> cards a suit. **House rule shipped 2026-12-05:** "dealer's partner can't
> order up" (off by default) on the new `GameDef.houseRules` seam; the
> dealing side's ~64 % share of hands is the real game's (online data puts
> 62 % of trump calls with the dealing side) and alternates every hand.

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
  to today's behavior, so the nine existing games are byte-identical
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
  in `BidPicker` before the hand is revealed. Touches wire (`Bid` shape): it
  needs its own bump (v5), which once 3.0.0 is deployed means a reload for
  open tables.
- **Live sandbag counter** in the Spades scoreboard from `match.aux.bags` —
  *shipped 2026-09-30* (`BagsBadge` in the score column).
- **Hearts variants** as settings-gated scoring stages: Omnibus (J♦ = −10,
  interacts with the moon check) and shoot-the-sun.
- **Tournament harness realism** — the harness plays every hand as hand #1
  (GAME_RULES_AUDIT note 31), so dealer never rotates and Diminishing Whist only ever
  plays 7-card hands. Drive full matches instead; report per-match wins.
  *Half shipped 2026-12-04:* the harness, the test fixtures' matches and the
  bench share `src/sim/runner.ts`; tournament hands are dealt in real match
  order (dealer rotating, hand number advancing). The stats are still per
  hand; per-match wins in the summary modal remain open.
- **Double-dummy solver Phases 2–4** (`DD_SOLVER_PLAN.md`): quick-tricks
  bounds, rank normalization, move ordering. *Superseded in the browser
  2026-12-05:* the DDS WebAssembly solver (`modules/ddsSolver.ts`) solves a
  full deal in ~20 ms, so the PIMC player searches from the opening lead.
  The in-house solver stays as the fallback and for server-side code.

## 8. Larger, deferred

- **Bid Whist** — **shipped** 2026-12-07 (wire v12): the 54-card game as
  pagat.com gives it. One round of bids, 3 to 7 uptown, downtown or no trump;
  the bidder names trump (or the direction) and takes a kitty of six, which
  is its first book; jokers are the top trumps and dead at no trump; books
  over six or minus the bid, doubled at no trump; 7 wins and −7 loses. House
  rules: no bids of three, downtown over uptown, defenders score. Open: a
  match at 7 is about three hands (11 and 21 are offered); sporting the
  kitty; the Boston bonus; bots that bid by the match score; the Tactician's
  card play as bidder (the Forecaster beats it by more than a point a hand).
- **Pitch (Setback)** — **shipped** 2026-12-07 (wire v11): the partnership
  game as pagat.com gives it. One round of suitless bids (2, 3, 4, Smudge),
  the dealer may steal and is stuck when all pass, the pitch names trump,
  follow suit or trump, High-Low-Jack-Game, set back by the bid, out at 21
  only on a made bid. House rules: Low to the holder, no dealer's steal. The
  hand carries the match scores (`HandState.standing`), so the search bots
  play to go out. Open: the off-jack and jokers (ten-point Pitch), cutthroat
  for three, a tamer novice bidder (Random bids Smudge one time in five).
- **Five Hundred** — **shipped** 2026-12-05 (wire v7): the auction where a
  pass is final, the kitty, the joker over the bowers, Avondale scoring, only
  a made bid wins. Misère, open misère and the joker leader naming a suit at
  no-trumps **shipped** 2026-12-07 (wire v10). Open: bidding to the match
  score (the bots see only the hand, so they bid for the best hand score).
- **Black Maria** — **shipped** 2026-12-07 (wire v9): the British Hearts for
  three on Ninety-Nine's empty fourth chair. 51 cards, pass three to the
  right, hearts 1 and the A♠ K♠ Q♠ 7 / 10 / 13. House rules: only the queen
  counts, pass left, shooting the moon. Open: a match counted in deals (the
  books' ending) rather than to a score.
- **Romanian Whist and Contract Whist** — **shipped** 2026-12-07 on Oh Hell's
  series pieces (a hand-count match, the hook). Open for Romanian Whist: the
  streak bonuses and the blind or forehead one-card hands some tables play.
- **Knockout Whist / variable seat count** — Phase 1 **shipped** (unequal
  deals, Knockout Whist at four, dog's life on; wire v5). Balance pass
  2026-12-05: a tie for most tricks turns trump (the tied seat that won a
  trick last leads) instead of going to the first tied seat from the
  dealer's left, so the one-card hand, which only follows a 1–1 split, is a
  turned-trump showdown.
  Phase 2 (3–7
  seats; Oh Hell and Wizard player counts) is planned in
  [`docs/N_SEAT_PLAN.md`](../N_SEAT_PLAN.md), for when a game asks for it.
  Three seats **shipped** without it (Ninety-Nine, an empty fourth chair;
  wire v6).
- **Bridge matchpoints / par-IMPs** — needs a simulated field or a par
  solver. *Teams shipped 2026-12-04:* Bridge (Teams) compares each board with
  an other table of bots playing the same cards (IMPs on the difference) and
  replaces the swing-IMP variant. *Call explanations shipped 2026-12-05:*
  every call in the auction and the call picker says what it means, with
  alerts, and a partnership can play the Forcing 1♣ instead of Standard
  American. *DDS solver and par shipped 2026-12-05* (`modules/ddsSolver.ts`:
  best cards, the DD table, par). *Daily board shipped 2026-12-05* (`?daily`,
  linked from the game picker): one deal a day for everyone, played from South
  with Strategist bots, scored in IMPs against par, with a line to share.
  *Field scoring shipped 2026-12-05:* Teams and the daily board play every
  deal at nine bot tables (one per pairing of the three bidding personas) and
  cross-IMP the result against all of them; par stays on the daily card.
  *Bidding vs double dummy and bid cards shipped 2026-12-06:* the bidder
  graded against DDS (`bench/bridge-dd-eval.ts`) stopped underbidding (+0.49
  IMPs a board), every seat has a bid card with sources, and a player can fill
  in their own (saved in the browser).
  *Slams, competition and styles shipped 2026-12-06:* Blackwood that
  knows the agreed suit, Jacoby 2NT, splinters and a slam check that reads
  partner's shown range doubled the slams bid (6 % → 12 % of DD-makeable,
  77 % of them make); five-card overcalls, weak jump and 1NT overcalls,
  negative doubles, balancing and penalty doubles; the three personas now
  differ in preempts, sacrifices and how they value slams (+0.45 IMPs a board
  over the previous bidder on fresh deals).
  *Card play reads the auction shipped 2026-12-06:* PIMC imagines only hidden
  hands that fit what each seat bid (`bots/bridgeInference.ts`), +0.48 IMPs a
  board over auction-blind play.
  *Best-practice pass shipped 2026-12-07:* the re-bid check on sampled layouts,
  restricted choice and defenders' signals in the play (+0.29 IMPs a board),
  and the Strategist's bidding by simulation (+0.26 IMPs a board). Open: signals
  on discards and suit preference, simulation in competitive decisions
  (doubles, sacrifices), grand slams.
  *Daily streak and friends boards shipped 2026-12-07:* the daily board keeps
  a streak (playing counts, not winning; every 7 days in a row bank a rest day
  that covers a missed one) and friends boards: start one, send the link, and
  see each other's results on the day's deal once you've played it, plus a
  Monday-to-Sunday IMP table (`DailyLeague` Durable Object).
  Open: matchpoints over the same field, the DD table after play; sharing a player's own bid card with the
  other humans at a remote table (needs a wire field); personas at the
  player's own table (today only the field's tables use them); transfers and
  Stayman over 2NT, cue-bid control showing, Michaels / Unusual 2NT; the
  Arena's `--baseline-ref` runs Bridge too fast to exercise the bidder (most
  likely it never installs the baseline's Bridge bot kit), so Bridge bidder
  A/Bs go through `bench/bridge-dd-eval.ts --baseline`.

---

## Sequencing summary

| # | Item | Depends on | Effort |
|---|------|-----------|--------|
| 3a | Remote pacing + spectator link — **shipped** | — | 1–2 d |
| 3b | Worker persistence and hibernation — **shipped** | 3a (timer lifecycle) | 2–3 d |
| 3c | Remote Playwright spec — **shipped** | 3a | 0.5 d |
| 4.1 | Tooling deps + Actions v5 — **shipped** | — | 0.5 d |
| 4.2 | Vite 8 / Vitest 5 / jsdom 30 (Node 22 + 24 matrix) — **shipped** | 4.1 | 1 d |
| 4.3 | React 19 / Tailwind 4 / TypeScript 7 / zod 4 — **shipped** | 4.2 | 1–2 d |
| 5 | Partner-aware bots + bag-aware reward — **shipped** (Spades Tactician, `spadesSeatReward`, the Spades bench row) | — | 2–3 d |
| 6 | Euchre — **shipped** (seam, then the game; wire v4) | 5 optional | 4–6 d |
| 7 | Small content items — sandbag counter **shipped**; blind nil, Hearts variants, harness realism, DD phases open | blind nil needs its own wire bump | 0.5–1 d each |
| 8 | Deferred (Knockout Whist Phase 1 **shipped**; three seats **shipped** with Ninety-Nine; Phase 2 N-seat planned, `docs/N_SEAT_PLAN.md`) | 6 | — |

