# Trystero 3.0 — hardening plan

*Written 2026-09-25 against `main` at `0e8f7ab` (2.4.0 plus the unreleased
remote-pacing, persistence and toolchain work). This is the ordered plan to
take the platform from "works for its author" to **3.0.0: ready for robust
user testing** — friends on laptops and phones, on real networks, without the
author at the keyboard. It supersedes the sequencing in `ROADMAP.md` for the
3.0 line; ROADMAP items 5–8 (new games, stronger partnership bots) move to
3.1+.*

> **Update 2026-10-02.** A–F and G1, G2, G5 shipped. 3.0.0 was cut before
> the beta by the owner's choice, and also carries ROADMAP 5, 6 and the
> sandbag counter (wire v4). G3 and G4 — the testing cycle — run on the
> release; their live home is `docs/TESTING.md`, and what they find ships as
> 3.0.x. The §8 checklists below are the plan as written; the order that
> holds now is in `V3_RELEASE_READINESS.md` gate 3.

> **Update 2026-09-28.** 52 of the 59 items below have shipped. The
> readiness review that measures this head, records the residual findings
> (R1–R30) and sequences the remaining work to the tag is
> [`V3_RELEASE_READINESS.md`](./V3_RELEASE_READINESS.md); it takes
> precedence over §7–§8 here for what happens next.

**Naming.** `3.0.0` is the platform's semver release (package.json is 2.4.0
today). The single-file React artifact under `artifact/` is also called
"v3.0" throughout the historical docs; from here on prose says **"the Stage 1
artifact (artifact v3.0)"** for that, **"wire v3"** for `WIRE_VERSION = 3`,
and **"3.0.0"** for the release. Where this plan says "v3.0" it means the
release.

---

## 0. Summary

The review found a codebase that is in unusually good shape at its core and
soft at its edges:

- **Engine, rules, scoring, wire projection, server reducer: correct.** All
  checks are green on the current head (engine + UI typecheck, worker
  typecheck, lint, 741 tests in 72 files, production build, bundle budgets).
  The game-rules audit's verdict still holds. One real engine defect surfaced
  (determinization over a reconstructed Whist view, K5 below), and it does not
  affect any shipped path today.
- **Remote play is playable, not survivable.** One dropped phone stalls the
  table for the other three forever; spectators can never reconnect; the
  browser stops retrying after ~32 s; remote mode does not work under
  `npm run dev` at all (React StrictMode closes the transport). None of this
  is visible in the current tests because every server test uses the
  Tactician and every e2e test uses the production preview.
- **The UI is desktop-only.** At phone width the trick area is ~55 px wide and
  the fan wraps to four rows. There is no build id, no way to copy a
  diagnostic, no default server to point at, and errors are raw wire codes.
- **Deployment is manual and open.** Nothing deploys the UI; the Worker's
  origin allowlist is unset by default; any `/match/…/ws` request can spawn a
  Durable Object and a 24-hour record.
- **The docs drifted in their copies.** Every fact that is stated in more than
  one place has fallen behind somewhere (50 itemised drift points; the
  mechanical ones are fixed in the PR that adds this file). The authoritative
  sources are sound.

The plan is seven workstreams in three milestones. **A** (foundations) and
**B** (remote survivability) are the critical path; **C** (engine fixes and
compaction) is cheap and can go in parallel; **D** (deploy, security, ops) and
**E** (phones, failure states, diagnostics) make the beta shareable; **F**
(tests and CI) hardens what B–E add; **G** is the user-testing programme
itself. Roughly 35–45 focused days, or about eight weeks at a side-project
cadence.

| Milestone | Means | Workstreams | Gate |
|---|---|---|---|
| **3.0.0-alpha** | "It doesn't fall over" — internal, author + one friend | A, B, C | §8 alpha checklist |
| **3.0.0-beta.1** | "Usable on a phone by people I'm not sitting next to" | D, E, F (part) | §8 beta checklist |
| **3.0.0** | Open user testing, tagged release | F (rest), G | §8 release checklist |

---

## 1. Definition of done for "robust user testing"

3.0.0 is done when all of the following are true and each is backed by a test
or a documented manual check in §8:

1. **Reachability.** A tester opens one public URL on a laptop or a phone and
   is playing a local match within two taps. The build shows its version and
   git SHA. "Play online" needs no server address typed.
2. **Remote survivability.** Four people on different networks finish a
   remote match. During it: one drops for two minutes and returns to the same
   seat with the same hand; one leaves for good and the table keeps playing
   (a bot takes the seat); a spectator's connection blips and recovers; the
   host ends the match and the room URL can host a new one.
3. **Every failure has a face and a way forward.** Connection loss shows a
   banner with a Reconnect action, a protocol-version mismatch says "reload",
   a full table offers "watch instead", a crash screen offers "copy
   diagnostics". Nothing silently discards a move.
4. **Phones.** No horizontal page scroll at 375 px; four played cards never
   overlap; the fan is reachable without scrolling; tap targets are ≥ 44 px.
5. **One-action deploy, locked down.** A tag deploys the UI and the Worker;
   the Worker only accepts the UI's origin; abuse guards exist on every public
   route; the logs answer "who could not join and why".
6. **Docs match code, once.** Every fact has one authoritative home; the
   copies either link to it or are generated from it.
7. **CI is fast and honest.** A PR gets a signal in under five minutes; the
   full suite, e2e (desktop + mobile) and bench run on `main`; no test uses
   wall-clock sleeps as synchronisation; flaky retries are counted, not hidden.

---

## 2. Where the code stands (verified on this head)

| Check | Result |
|---|---|
| `npm run typecheck` (engine + UI, TS 7 native) | clean, ~2 s |
| `npm run worker:typecheck` | clean |
| `npm run lint` | clean |
| `npm test` | 72 files, 741 tests, all pass, 134 s wall (smoke.test.ts alone 117 s) |
| `npm run ui:build && npm run bundle:check` | 8 files within budget: app chunk 50.7 KB gz of 65, React vendor 65.9 of 75, RemoteApp (lazy) 15.4 of 30, CSS 6.6 of 8 |
| e2e | 5 specs / 15 tests, Chromium desktop only, production preview (not run here; CI runs them) |

Per layer, one line each:

- **Engine / modules / games** — correct against the stated rules; no
  game-id branching in core, wire, server or worker; no `Math.random` outside
  the documented `unseededPrng`; hidden information is projected
  field-by-field with no leak. Defects: K5 (wire-path determinization), K6
  (16 MB solver table allocated at import), one convention smell (K13).
- **Wire / server** — reducer sound: exact optimistic concurrency, seq reset
  on rejoin, atomic hand-end transition, snapshot/restore/dispose consistent;
  largest push measured 8.5 KB against a 64 KB cap. Gaps are policy, not
  correctness: no presence, no absent-seat handling, no abandon/rematch.
- **Worker** — connection cap, frame cap, idle sweep, purge, create-match rate
  limit and persistence all present. Gaps: origin allowlist unset by default,
  upgrade route unguarded, error-only logging, no deploy path.
- **UI** — local play is polished (keyboard play, ARIA live region, validated
  saves, lazy chunks). Gaps: phones, remote failure states, StrictMode,
  diagnostics, and ~40 % duplication between `App.tsx` and `RemoteApp.tsx`.
- **Tests / CI** — broad and deterministic; zero `.skip`/`.only`. Gaps: the
  local game loop (`useMatch`), the Worker's `fetch` handler, the
  drop→rejoin path and everything on a phone are untested; the suite runs
  twice per CI run; the weekly bench gate was red for months unnoticed.
- **Docs** — authoritative files are right; copies drifted (README test list
  missed 29 unit files and 4 e2e specs; ROADMAP intro predates the work it
  tracks; the UI shows "v4.0").

---

## 3. Findings register

IDs are referenced by the workstreams. Severity: **B** blocker for user
testing, **H** high, **M** medium, **L** low. "Verified" means reproduced or
re-read during this review, not just reported.

### 3.1 Correctness (code behaves wrongly)

| ID | Sev | Finding | Where | Fix in |
|---|---|---|---|---|
| K1 | B | An absent player stalls the table forever. `disconnect()` keeps the seat bound by design, nothing broadcasts presence, no grace timer or takeover exists, and the UI never sends `leave` (verified: `RemoteApp` does not use it). New ids get `table-full`; the record persists 24 h. | `src/server/InProcessServer.ts:202-214`, `worker/src/MatchRoom.ts:602-611`, `src/ui/RemoteApp.tsx:148-158` | B1–B3 |
| K2 | B | Spectators can never reconnect; seated clients strand on `rejoin-failed`. The reconnect handshake sends `rejoin` regardless of role (verified: unconditional at `useRemoteMatch.ts:308`), and the hook has no handling for `rejoin-failed`/`unknown-player` — the error becomes a banner and the board is dead until reload. | `src/ui/hooks/useRemoteMatch.ts:300-323`, `InProcessServer.ts:386-394` | B5 |
| K3 | B | Reconnect gives up after 8 attempts (~32 s) with no manual retry; meanwhile the action dock stays enabled, a tap queues a move, and 5 s later `cancelPending()` discards it silently. Only an 8 px dot changes. | `src/ui/data/remoteTransport.ts:52-57,224-237`, `RemoteApp.tsx:175-185,465-523` | B5, E3 |
| K4 | B | Remote mode is dead under `npm run dev`: StrictMode's simulated unmount runs the cleanup that closes the transport (terminal) and nulls the ref; the remount never rebuilds it (verified with a StrictMode component render: one socket created and closed, transport `closed`). Production preview is unaffected, which is why e2e never saw it. | `src/ui/RemoteApp.tsx:115-140`, `useRemoteMatch.ts:341-353`, `remoteTransport.ts:119-121` | B6 |
| K5 | H | Whist / Diminishing Whist determinization is wrong for every non-dealer seat fed from the wire: the flipped trump card is removed from the unknown pool and then searched for in opponents' *real* hands, which a reconstructed view fills with placeholders. Verified: Whist non-dealer seats fail 0/40 samples; Diminishing Whist samples never seat the flipped card with the dealer. Local play is unaffected; today's server-side fill is the Tactician, so nothing shipped hits it — but any `LocalClient`/`WsClient` running Forecaster or Strategist degenerates to `legal[0]`. | `src/modules/determinize.ts:85-97,150-163`, `src/wire/reconstruct.ts:117-120` | C1 |
| K6 | H | The double-dummy solver allocates four `Int32Array(1<<20)` at module scope — 16.0 MB of ArrayBuffers on import (verified) — and it is on the first-paint import chain (`App` → `useMatch` → `BOTS` → `strategist` → `bridgePlay` → `doubleDummy`). Invisible to the gzip budget; paid by every visitor. | `src/modules/doubleDummy.ts:149-157` | C2 |
| K7 | H | Hearts passing is serialised by exact optimistic concurrency, so the second human to pass sees a red `stale-state: …` banner and must re-click. | `InProcessServer.ts:559-572`, `RemoteApp.tsx:162-165` | B8 |
| K8 | M | `MatchRoom` and the e2e room server register the sink once per socket; `handleLeave` deletes it, so `leave` then `join` on one socket seats a player with no sink (`WsServer` fixes and tests this; the DO does not). Latent until B3 makes `leave` common. | `worker/src/MatchRoom.ts:457`, `InProcessServer.ts:486`, `bin/e2e-room-server.ts:97` | B9 |
| K9 | M | "Play again" at the same URL is impossible while anyone is connected: the record is deleted at `matchOver` but the live DO keeps the concluded server with four bound seats, and the 45 s keepalive keeps it from idling. | `MatchRoom.ts:412-418`, `useRemoteMatch.ts:109,422-426` | B4, D8 |
| K10 | M | A bot that throws wedges the local table silently: the turn runs inside a timer with no try/catch; the boundary only sees render errors. | `src/ui/hooks/useMatch.ts:321-358` | E7 |
| K11 | M | After a redeploy a stale hashed chunk 404s into the root `ErrorBoundary`; "Try again" re-imports the same rejected chunk. No `vite:preloadError` listener. | `src/ui/App.tsx:55-72`, `ErrorBoundary.tsx:27-29` | E7 |
| K12 | M | Persistence has no migration path (any `SCHEMA_VERSION` bump wipes settings, lobby URL and the match) and a bad *game* blob wipes the settings too (the test codifies the wipe). | `src/ui/data/persistence.ts:11-12,145-147,177-188` | E7 |
| K13 | M | `tactician.ts` branches on `defId === 'wizard'` — the one game-identity branch in the tree; a future special-deck game silently gets the Oh Hell bid table. | `src/bots/tactician.ts:262-264` | C3 |
| K14 | M | The bot-move driver is duplicated five times and three copies (`tournament.ts`, `empirical-ladder.ts`, `tests/fixtures.ts`) still use the bare-`0` bid fallback that `fallbackBid` was introduced to remove. Latent (every shipped bot has `chooseBid`). | `src/server/LocalClient.ts:173-201`, `useMatch.ts:397-425`, `src/ui/data/tournament.ts:75-113`, `bench/empirical-ladder.ts:60-98`, `tests/fixtures.ts:150-185` | C4 |
| K15 | L | `encodeCard` casts `c.suit as StandardSuit`; a special card would decode to `undefined` behind a `!`. Unreachable while `useDoubleDummy` is Bridge-only. | `src/modules/doubleDummy.ts:39-43` | C7 |
| K16 | L | `ReplayViewer` handles ArrowLeft/Right on `window` while the focused range input handles them natively: two steps per key. | `src/ui/components/ReplayViewer.tsx:28-38,181-189` | E8 |
| K17 | L | West/East seat panels are fixed at 380 px while the felt's middle track is 280 px; the panels likely overflow into the South strip (verify visually). | `src/ui/components/BotPanel.tsx:58`, `Table.tsx:99` | E1 |
| K18 | L | Five of six modals declare `aria-modal` but do not trap or move focus; only Settings closes on Esc. | `SettingsModal.tsx:79-83`, `HandSummaryModal.tsx:51-55`, `ReplayViewer.tsx:56-60`, `TournamentSummary.tsx:34-38`, `HandoffOverlay.tsx:16-22` | E8 |

### 3.2 Security and abuse surface (production guards)

| ID | Sev | Finding | Where | Fix in |
|---|---|---|---|---|
| S1 | H | `ALLOWED_ORIGINS` unset ⇒ CORS `*` and an open WebSocket path. `wrangler.toml` has no `[vars]`; the deploy recipe never mentions it. | `worker/src/index.ts:23-32,38-50`, `worker/wrangler.toml` | D2 |
| S2 | H | Any `/match/<game>/<anything>/ws` upgrade spawns a Durable Object, arms an alarm, and on close persists a record (even with zero joins) that lives 24 h. Only `create-match` is rate-limited. | `index.ts:144-192`, `MatchRoom.ts:193-196,403-429,610` | D3 |
| S3 | M | Per-socket message floods and outbound backpressure are unbounded in the DO (`WsServer` has a `bufferedAmount` guard; `MatchRoom` has none); `playerId`/`displayName` have no length cap and `playerId` is persisted. | `MatchRoom.ts:477-562`, `src/wire/schema.ts:59,124,138` | D4 |
| S4 | M | The 64-socket room cap can be filled by anyone holding the link; late friends get 503. | `MatchRoom.ts:66,215-220` | D5 |
| S5 | L | `playerId` is the only credential (documented). Practical risk is low: it never leaves the owner's socket. Client ids come from `Math.random` (~41 bits). | `RemoteApp.tsx:97-104`, `STAGE3_PROTOCOL.md` "Known limitations" | B7 |
| S6 | L | A failed `storage.put` is logged and dropped; clients believe state is durable when it is not. | `MatchRoom.ts:403-429` | D7 |
| S7 | L | Lazy boot is serialised only by DO input gates around `storage.get`; a future non-storage await there would double-boot. | `MatchRoom.ts:180-196` | D7 |
| S8 | L | `compatibility_date = "2025-04-01"` is ~18 months old. | `worker/wrangler.toml:26` | D7 |

### 3.3 Tester-facing gaps (missing, not broken)

| ID | Sev | Finding | Where | Fix in |
|---|---|---|---|---|
| U1 | B | Phone layout unusable: fixed 3-column felt (two 120–170 px side columns, 12 px gaps) leaves ~55 px for the trick area at 375 px; four 72×100 cards overlap; the 13-card fan wraps to four rows below a 420 px-minimum felt; Settings inputs have `minWidth: 320` inside a ~287 px modal; no breakpoints anywhere in `theme.css`; no safe-area inset, favicon, manifest or `theme-color`. | `Table.tsx:94-107`, `TrickArea.tsx:21-26,317`, `HandFan.tsx:59`, `NetworkTab.tsx:12-18`, `SettingsModal.tsx:76-141`, `index.html` | E1 |
| U2 | B | No server to point at: `lobbyUrl`/`remoteUrl` default to `''`, no `VITE_*` env is read anywhere, and "Create match" is disabled until a Worker address is typed into Settings → Network. | `persistence.ts:121-135`, `NetworkTab.tsx:129-163` | E2, D1 |
| U3 | H | Errors are raw wire codes; a `wire-version-mismatch` after a deploy is a dead end; the error banner is cleared by the 45 s `pong`. | `RemoteApp.tsx:162-166`, `remoteTransport.ts:195-201` | E4 |
| U4 | H | A fresh tab is a new identity (`sessionStorage`), so reopening an invite from a messaging app returns `table-full` while the old seat stays bound. | `RemoteApp.tsx:97-104` | B7 |
| U5 | M | Remote mode has no Settings, shortcuts or theme: the theme/reduced-motion classes are applied only by `LocalApp`'s effects, so a session that boots into remote mode never gets its theme. | `App.tsx:215-224,296`, `RemoteApp.tsx:217-248` | E6 |
| U6 | M | Bot search runs on the main thread. Bridge's recommended Strategist (PIMC, 500 ms budget checked only between worlds) freezes input for ≥ 0.5 s on each of ~39 bot plays per hand; other games' Strategist has no time budget at all. No Web Worker exists. | `useMatch.ts:321-358`, `src/bots/bridgePlay.ts:59-64,144-151`, `strategist.ts:188-192` | E9 |
| U7 | H | No build id anywhere; the Welcome modal hard-codes "v4.0" (package.json is 2.4.0); remote Diagnostics has no copy button and local mode has none; local deals are unseeded so a "weird hand" cannot be reproduced. | `WelcomeModal/Brand.tsx:33`, `RemoteApp.tsx:652-701`, `useMatch.ts:119` | A3, E5 |
| U8 | M | Hover-only affordances (`hover:-translate-y-3` legal cue, `onMouseEnter` styling that sticks after a tap) and sub-44 px targets (header buttons ~26 px, unpadded StatsPanel reset, replay scrubber). | `PlayingCard.tsx:132`, `Header.tsx:61-68`, `StatsPanel.tsx:80-93`, `ReplayViewer.tsx:163-207` | E8 |
| U9 | M | Copy-invite is silent on `http://` origins (`navigator.clipboard` undefined), no share sheet, and a `localhost` invite is built without warning. | `RemoteApp.tsx:608-618`, `NetworkTab.tsx:92-103` | E2 |
| U10 | L | The Welcome modal opens on every mount, over a resumed match; phone testers reload often. | `App.tsx:136-139` | E11 |
| U11 | L | An invalid or expired invite fragment is silently ignored. | `App.tsx:101-102` | E11 |
| U12 | H | No hosting for the UI (CI builds and discards the bundle); Worker logging is error-only with no request id; `/healthz` reports no version. | `.github/workflows/ci.yml`, `MatchRoom.ts` (8 `console.error` sites), `index.ts` | D1, D6 |

### 3.4 Consistency and currency (documentation)

The full 50-item list is in the PR that adds this file; the mechanical items
are fixed there. What remains for the workstreams:

| ID | Finding | Fix in |
|---|---|---|
| D1 | Facts stated in several places drift: the script list (4 copies), test inventory (3), project-state summary (3), remaining-work list (4), hibernation status (5). Every drift item found was a copy behind its source. | A1 |
| D2 | "v3.0" means three things (the artifact, wire version 3, Tailwind 3) in ~90 places including ~25 source comments. | A2 |
| D3 | `worker/package.json` is `0.5.0`, mentioned nowhere. | A4 |
| D4 | Bench timings appear in three docs with no source; the weekly gate is "~8 min" in two places and "~10 min" in two others. | A1 |
| D5 | Header comments that describe behaviour the code no longer has: `determinize.ts:85-97` (self-contradicting flipped-card paragraph), `saboteur.ts:80-90` ("identical to Tactician" — it is a third heuristic), `spades.ts:104-105` and `tactician.ts:84-88` (the partner-trust gate already applies to Spades), `scoring.ts:7-13` (stage list incomplete), `bridgeBidder.ts:145-164` (docstring describes an unused count), `LocalClient.ts:7-8` (false for Whist, see K5). | C6 |
| D6 | `artifact/legacy-tests/*.js` is run by nothing and referenced by nothing. | A5 |
| D7 | README's bot-strength table has a Wizard row (10 %) that no longer corresponds to any assertion (the test asserts score-lead share > 60 %). | A1 (fixed) |

### 3.5 Compactness (duplication and dead code)

| ID | Finding | Est. saving | Fix in |
|---|---|---|---|
| P1 | `App.tsx` (777) and `RemoteApp.tsx` (795) duplicate the trick/phase announcer effect, the sidebar stack, the action dock incl. Bridge dummy wiring, the page shell, `passReceiverName`; `countTricks` exists four times. | RemoteApp roughly halves | E10 |
| P2 | Bot-move driver ×5 (see K14). | ~80 lines | C4 |
| P3 | `specialist.ts:69-110` is a verbatim copy of `ssScoring.ts:35-100` with biases appended. | ~35 | C5 |
| P4 | `randomCall` re-enumerates the 38 calls `auction.legalCalls` already produces; `strainRank` is declared twice. | ~15 | C5 |
| P5 | `GAMES: Record<string, GameDef>` loses key typing; `ALL_GAMES` is a hand-maintained copy; the unknown-id lookup is repeated in four places. | ~15 | C5 |
| P6 | The cross-table pairing is hard-wired in five places while `Partnerships` is threaded as if configurable. | ~6 | C5 |
| P7 | Dead exports: `pickRandomLegal` (0 callers), `DeterminizeError`, `activeSeatOf`, `getCatalogEntry`, `SEAT_POSITION`, `PYNCHON_NAMES`, `DEFAULT_RECONNECT_CONFIG`, `leave`/`ping` from `useRemoteMatch`, ~40 exported symbols referenced nowhere. | ~30 + noise | C5, E10 |
| P8 | `src/modules/doubleDummyRef.ts` (454 lines) is a test oracle imported only by a test and a bench; it lives in `src/` and is kept out of the bundle by the import graph alone. | 454 out of the product tree | C5 |
| P9 | `unseededPrng` (`Math.random`) lives in `src/modules`, inside the directory CLAUDE.md forbids it in. | — | C5 |
| P10 | Hot paths: `intersectLegalMoves` with one rule builds two `Set`s per call inside every rollout; `determinize` rebuilds the deck per sample. | perf, not lines | C10 |

### 3.6 Tests and CI

| ID | Finding | Fix in |
|---|---|---|
| T1 | Untested and user-critical: `useMatch` (the whole local loop), `useSettings`, `ErrorBoundary`, every interactive component, `worker/src/index.ts`'s `fetch` handler (CORS, 403/426/400/404/429). | F2, F3 |
| T2 | No test drives drop → reconnect → `rejoin` → `welcome{resumed}` → play continues; no e2e goes offline mid-match; no spectator reconnect test. | F1 |
| T3 | 13 wall-clock sleeps used as synchronisation in `wsServer.test.ts`; a 300 ms wall-clock assertion in `strategist.test.ts`; global `testTimeout` 120 s. | F4 |
| T4 | Bot-strength tests are fixed-seed determinism checks with thin margins (Forecaster "≥ 2 of 5", Bridge single 24-hand total with zero margin); any change in PRNG consumption order shifts every trajectory at once. | F4 |
| T5 | `e2e/bridge.spec.ts` has a designed-in ~1.7 % failure rate (unseeded deals, 4 restarts); Playwright retries hide flakes (`retries: 2`, list reporter, no `failOnFlakyTests`). | F5 |
| T6 | The full suite runs on both Node 22 and 24; the slow files (smoke, botStrength, strategist, bridgeBotStrength, doubleDummy*) carry no Node-version signal. | F6 |
| T7 | CI mechanics: worker uses `npm install` despite a lockfile; setup-node cache ignores the worker lockfile; Playwright browsers re-downloaded every run; the HTML report upload path never exists; the schedule can be cancelled by a push to `main`; no `permissions:`/`timeout-minutes`; no coverage, dependabot, CodeQL, audit or deploy jobs; "nightly" comment for a weekly job. | F6, F7 |
| T8 | Not linted or typechecked: `e2e/`, `worker/src`, and the root config files; no `react-hooks`, `jsx-a11y` or type-aware rules; `tests/ui/setup.ts` imported by hand. | F8 |
| T9 | The weekly bench gate is single-seed (a determinism check, not a statistical one), sits 1.5 pp from tripping on one row, runs N=300 against the script's own "N ≥ 500" advice, has no Bridge row, and failed unnoticed for months. | F9 |
| T10 | Local play is unseeded (`useMatch` uses `unseededPrng()`), so neither testers nor e2e can reproduce a deal. | E5, F5 |

---

## 4. Workstreams

Each item names the finding it closes, the files, the tests that prove it,
and an acceptance check. Effort is in focused days. Items within a workstream
are ordered; workstreams can interleave as the milestone table in §7 shows.

### A. Foundations: one truth per fact, a version you can see

*Goal: nobody has to ask "which version is this?" or "is this doc current?".*

| # | Item | Closes | Files | Effort |
|---|---|---|---|---|
| A1 | **Doc reconciliation** (in the PR adding this file): README architecture map, complete grouped test inventory, script list, keyboard table, playtest steps, "what's next"; ROADMAP intro and status notes; STAGE3_PROTOCOL stale phrasing (deployment target, migrations slot, `lastStateVersion`, rate limit, `handSummaryMs`/`onCommit` in the reducer sketch, `MatchView.aux`); QUICKSTART (Vitest 5 flags, `--port`, tabs, specs, second port); CLAUDE.md (`unseededPrng` carve-out, bench timing); GAME_IMPROVEMENTS and STAGE2 banners; `artifact/README.md` banner; `src/ui/README.md` rows. Establish the **single-source rule**: scripts live in `package.json`; history in CHANGELOG; to-do in ROADMAP/this plan; the wire spec in STAGE3_PROTOCOL; everything else links. — **done**, and **redone** on 2026-09-30 (V3_RELEASE_READINESS 4.1): the copies had drifted again while B–F shipped (40 rows: wire version, test counts, shipped-lists, the hibernation status in three files, `ownPass` in the projection rules, the deprecated `bots/chooseMove.ts`). The single-source rule gained a home for the manual checklists, `docs/TESTING.md`; README and QUICKSTART link it. | D1, D4, D7 | docs | 1 (done) |
| A2 | **Naming pass.** Replace "v3.0"-meaning-the-artifact with "the Stage 1 artifact (artifact v3.0)" in the root docs and CI comments; leave source comments alone unless touched (they are unambiguous in context). CHANGELOG's next heading is `3.0.0`. — **shipped** (ROADMAP, the UI README, GAME_RULES_AUDIT and the `ci.yml` bench comment say "the Stage 1 artifact (artifact v3.0)" where they meant it. STAGE2_PLAN, which uses it on almost every line, got a naming note under its title instead of 50 edits. The CHANGELOG heading reads `Unreleased (3.0.0)`. Source comments are left alone, as planned) | D2 | docs, `ci.yml` | 0.5 |
| A3 | **Build identity.** `vite.config.ts` `define`s `__APP_VERSION__` (from package.json; done in this PR) and `__GIT_SHA__` (from `git rev-parse --short HEAD`, `unknown` outside git); shown in the Welcome brand, the crash screen, remote Diagnostics and `/healthz`. — **shipped** (`__APP_VERSION__` / `__GIT_SHA__` from `vite.config.ts`, `BUILD` in `ui/data/diagnostics.ts`; the Welcome brand, Settings → Rules, the crash screen, the remote connection details and `/healthz` all show it; marked here on 2026-09-30, it had shipped unmarked) | U7 | `vite.config.ts`, `vitest.config.ts`, `src/ui/vite-env.d.ts`, `Brand.tsx`, `ErrorBoundary.tsx`, `worker/src/index.ts` | 0.5 |
| A4 | **Worker version** tracks the root (`worker/package.json` `version` = root, bumped by the release script) or is removed with a note. — **shipped** (the Worker is `2.4.0` with the root, and `tests/version.test.ts` fails when a bump forgets one. There is no release script yet; G5 bumps both) | D3 | `worker/package.json` | 0.1 |
| A5 | **Repo hygiene**: `LICENSE` (owner decision, see §6), `SECURITY.md` (how to report), `.nvmrc`/`.node-version` = 22 and `engine-strict=true` in `.npmrc`, `.editorconfig`, `.gitattributes` (`* text=auto eol=lf`; the Windows quickstart already warns about its absence), `.github/ISSUE_TEMPLATE/bug_report.md` with a "paste diagnostics" block, `.github/pull_request_template.md` mirroring CLAUDE.md's pre-push list, delete `artifact/legacy-tests/` or mark it archived. — **shipped** (MIT `LICENSE`, and `"license": "MIT"` in both package.json files; `SECURITY.md` points at GitHub's private vulnerability reporting; `.nvmrc`, `.npmrc` `engine-strict=true`, `.editorconfig`, `.gitattributes`; a bug-report template with a diagnostics block; a PR template whose checklist is `npm run check`; `artifact/legacy-tests/` deleted. `.node-version` was not added: `.nvmrc` is the one most tools read) | D6 | repo root, `.github/` | 0.5 |
| A6 | **`npm run check`** aggregates typecheck + worker typecheck + lint + fast tests + build + bundle gate, so "before pushing" is one command; CLAUDE.md points at it. — **shipped** (`npm run check`, with `test:fast` = the `engine` and `ui` Vitest projects, leaving the smoke suite to `npm test` and CI; F6 can re-split the tiers) | — | `package.json`, `CLAUDE.md` | 0.2 |

**Acceptance.** The version in the Welcome modal equals `package.json`; a
grep for "v3.0" in root docs finds only the disambiguated phrase; `npm run
check` is green.

### B. Remote play that survives real people (critical path)

*Goal: DoD item 2. Every item here is exercised by the four-person scenario in
§8.*

This workstream bumps **`WIRE_VERSION` to 3** and lands the changes together
behind the existing typed migration slot (`src/wire/migrations/`): presence,
`abandon`, length caps (D4), and an optional per-seat `displayName`. Batching
avoids three separate version bumps and gives "wire v3 ships with 3.0.0" a
clean meaning. Old clients get `wire-version-mismatch`, which E4 turns into
"reload". (3.0.0 shipped wire v4 in the end: Euchre's `trumpSelection` phase
bumped it again before the first deploy.)

| # | Item | Closes | Design | Tests | Effort |
|---|---|---|---|---|---|
| B1 | **Seat presence on the wire.** `ServerWelcome`/`ServerState` gain `presence: SeatTuple<'connected' \| 'away' \| 'bot' \| 'empty'>` (a deliberate field-by-field projection in `view.ts`, public data). `InProcessServer` derives it from sinks + seat bindings + a bot-id set the host registers, and broadcasts a state push on every connect/disconnect (no version bump; `stateVersion` unchanged so moves are unaffected). The seat panel renders "away" / "bot"; the trick area's "X is playing…" becomes "X is away — a bot takes over in 0:42". — **shipped** (as an optional top-level field on `welcome`/`state` computed by `InProcessServer.presence()` — not a `view.ts` projection, since it is transport state; additive within wire v2; `markBot`/`detachBot`; presence-only pushes at an unchanged version; seat chips incl. the south strip, "X is away…" keyed on the controller, "N of 4 seated". The countdown needs a due-time on the wire and rides with B3's wire v3.) | K1, U5 | `server/presence.test.ts`, `wire/schema.test.ts`, `ui/components.test.tsx`, `ui/remoteMatchReconnect.test.tsx` | 1.5 |
| B2 | **Absent-seat policy: grace, then bot takeover, human return supersedes.** A `SeatSteward` in `src/server/` (shared by `WsServer`, `MatchRoom` and `bin/e2e-room-server.ts`) arms a per-seat grace (`awayGraceMs`, default 90 s; 0 in tests) when a seated player's sink is dropped. On expiry it attaches a `LocalClient` (Tactician) **under the same `playerId`** via `server.connect(playerId, botSink)` + `rejoin`, so the seat plays on with no binding change; when the human's socket returns, `wireSocketToServer`'s supersede path replaces the sink and the steward stands the bot down. Snapshot carries the steward's due-times so a restore re-arms them. Mid-hand `leave` follows the same path immediately (the seat is never freed mid-hand). — **shipped** for the disconnect path (`attachSeatSteward`; `MatchRoom` at 90 s, `WsServer` opt-in, e2e room server at 8 s). Due-times are NOT persisted: a restore re-arms a full fresh grace for every absent human (a player 80 s into their grace at a restart gets 90 s more), which is the simpler and safer side to err on. A concluded match gets no stand-in. The mid-hand `leave` change moves to B3 with the wire v3 bump; the e2e stand-in spec is F1's. **Open product call** (decided 2026-09-29: pause; readiness R4 / 2.4)**:** a lone human with three fill bots who goes away also gets a stand-in, and the four bots play the match out to nobody until the idle sweep; deferring the takeover while no other seat or spectator is connected would keep that match where the player left it. | K1 | `server/seatSteward.test.ts` (full grace, takeover plays the seat, return inside the grace, return after the takeover, ignored ids, silent re-attach, `stop()`, restore + `armAllAway`, concluded match), `worker/matchRoom.test.ts` (a closed tab's seat gets a stand-in and the reconnect takes it back; a restart re-arms the grace), `server/wsServer.test.ts` (the opt-in steward over a real socket) | 2.5 |
| B3 | **Leave and abandon.** "Leave table" in the remote header sends `leave` (which now hands the seat to the steward rather than freeing it) and clears `remoteUrl`. A new `ClientAbandon` (any seated human; wire v3) ends the match for everyone: the server broadcasts `matchOver` with `winners: []` and `reason: 'abandoned'`, and the Worker deletes the record so the URL hosts a fresh match. The UI confirms before sending. | K1 | `server/abandon.test.ts`, schema strictness test for the new kind, `ui/remoteApp.test.tsx` — **shipped** with wire v3 (`WIRE_VERSION = 3`: `abandon`; `matchOver.reason` + `abandonedBy`; a mid-match `leave` keeps the seat and `InProcessServer.onSeatLeft` tells the steward, which seats the stand-in at once — before the deal or after the match `leave` still frees the seat; `playerId`/`displayName` capped at 64, the Worker refuses a longer URL id; the transports forget a socket that sent `leave` so its close cannot drop the stand-in's sink. "leave table" / "end match" (inline confirm) in the remote header; no v2→v3 shim — a v2 client cannot read v3 replies anyway. The away-countdown due-time and a per-seat `displayName` were NOT added (per-seat names shipped later as readiness R23): both are additive and can land without a version bump) | 1 |
| B4 | **Rematch.** At `matchOver` the remote banner offers "Play again": the creator's client calls create-match with the same game and bot count and shares the new invite in-place; the old room is released after a 60 s grace (D8) so its URL is reusable too. | K9 | `ui/remoteApp.test.tsx`, `worker/matchRoom.test.ts` (release after grace) — **shipped** together with D8 (`POST_MATCH_RELEASE_MS` = 60 s; sockets close `1000 match over`; the hook closes its transport after a `matchOver` instead of reconnecting into the next match). "Play again" is offered to any seated player, not only the creator (the client does not know who created the room); the lobby is Settings' or else the room URL's own origin, and the bot count comes from the room URL's `bots` param | 0.5 |
| B5 | **Reconnect that does not give up.** Transport: `maxAttempts: Infinity`, delay capped at 15 s, reconnect immediately on `window` `online` and on `visibilitychange` → visible, `attempt` exposed on status. Hook: on `open` after a welcome send `spectate` when `role !== 'seated'`, else `rejoin`; on `rejoin-failed` or `unknown-player` reset the handshake refs and send the initial handshake; keep a queued move until reconnect or explicit cancel (never discard on a timer). UI (E3) shows the banner and disables the dock while `!connected`. — **shipped** (transport defaults + `attempt`/`reconnectNow`, wake listeners, role-aware re-handshake + fallback, banner/dock gating, guarded 5 s fallback) | K2, K3 | `ui/webSocketTransport.test.ts` (infinite backoff, online/visibility triggers), `ui/remoteMatchReconnect.test.tsx` rewritten to drive drop → rejoin → resumed → play, spectator reconnect, `rejoin-failed` fallback | 1.5 |
| B6 | **StrictMode-safe transport lifecycle.** The transport is created inside the effect that opens it and closed in that effect's cleanup (or `close()` becomes non-terminal and the open effect rebuilds on `closed`). Add a `<StrictMode><RemoteApp/></StrictMode>` component test with a mock WebSocket asserting one live socket after mount. — **shipped** (effect-owned transport, `RemoteSession` per URL; `close()` stays terminal) | K4 | `ui/remoteAppStrictMode.test.tsx` | 0.5 |
| B7 | **Identity that survives a new tab.** Key the player id in `localStorage` per room URL (`trystero:identity:<room>`), minted with `crypto.randomUUID()`; a reopened invite reclaims the seat through `rejoin`. Keep `sessionStorage` semantics for "a fresh tab on a *different* room is a new player". | U4, S5 | `ui/identity.test.ts` — **shipped** (`src/ui/data/identity.ts`; keyed on the room URL's origin + path; a tab's pre-3.0 sessionStorage id is adopted for its room; broken storage falls back to an in-memory id. Two tabs of one browser on one room are now one player) | 0.5 |
| B8 | **Hearts pass without the red banner.** In the hook, a `stale-state` reply to a `passSelect` whose own selection is still `awaiting` in the next push is resubmitted once against the new version; the error map (E4) never shows `stale-state` to a human. | K7 | `ui/remotePassResubmit.test.tsx` against a bridged `InProcessServer` with three fast bots — **shipped** (resubmits when the latest push still shows our selection awaiting and is newer than the move; up to three times, one per other seat; the test crosses a manual seat's commit with ours by holding the bridge's inbound side. The E4 error map is still to come (since shipped: E4), so other `stale-state`s still show) | 0.5 |
| B9 | **Sink parity in the DO and the e2e server.** Re-register the sink on identifying messages in `MatchRoom`'s listener (as `WsServer` does), or stop `handleLeave` deleting sinks (sinks are transport-owned). Add the `leave` → `join` on one socket test to `matchRoom.test.ts`. | K8 | `worker/matchRoom.test.ts` — **shipped** (both: `MatchRoom` and the e2e room server re-attach the socket on an identifying message, and every transport forgets a socket that sent `leave`) | 0.3 |

**Acceptance.** The §8 four-person scenario passes on the Node room server
(e2e) and manually against the deployed Worker. `npm run wsdemo` and the
existing server tests still pass with `awayGraceMs: 0`.

### C. Engine and bots: the one defect, the one hog, and the compaction

*Goal: byte-identical play for the nine games, ~200 fewer product lines,
16 MB less memory on first paint.*

| # | Item | Closes | Design | Tests | Effort |
|---|---|---|---|---|---|
| C1 | **Wire-path determinization.** Add `flippedCardHolder?: SeatIndex` to `Trump`, stamped by `flippedTrumpInitial` in `games/phases.ts` for the Whist family (Oh Hell/Wizard leave it unset), projected verbatim (public), and used by `determinize` instead of scanning opponents' hands. `reconstructStateFromPlayerView` seats the real card in that seat's placeholders. Delete the contradictory paragraph in `determinize.ts:85-97`; fix `LocalClient.ts:7-8`. | K5, D5 | `determinize.test.ts`: over `reconstructStateFromPlayerView(projectHandFor(whist, nonDealer))` succeeds and seats the flipped card with the dealer, for all four seats and both Whist variants; `serialization.test.ts` round-trips the new field — **shipped** (`reconstruct` seats the still-held card with its holder for seated and spectator views; a local save without the stamp falls back to scanning its real hands) | 1 |
| C2 | **Lazy, right-sized solver table.** Allocate the transposition table on first `Solver` construction; `TT_BITS` 18 (4 MB) covers the production `nodeCap` of 600 k; the bench may request 20. Then `strategist.ts` dynamically imports `bridgePlay.js` only when `def.botHints.useDoubleDummy` is set, moving the solver and the bidder (~750 lines) out of the app chunk. Verify with a heap measurement in a test and the bundle report. | K6 | `doubleDummy.test.ts` (no ArrayBuffers before first solve), `bundle:check` row for the new lazy chunk — **shipped** (`doubleDummyTable.test.ts`; `setDDTableBits` for the bench, which uses 20; a new optional `BotStrategy.prepare(def)` that the drivers await — `useMatch`, the chunked tournament, `LocalClient` — with the Tactician's card as the not-yet-loaded fallback; `bridgePlay-*.js` is 4.3 KB gz and the main chunk drops 50.9 → 49.6. The bidder stays in the main chunk: the Tactician's Bridge auction uses it) | 1 |
| C3 | **Tactician bid table keyed on the deck**, not the game id (`def.deck.specials?.length`), or a `botHints.bidTable` hint. — **shipped** (keyed on `def.deck.specials`, and so on the deck rather than the game. `tests/botTrajectory.test.ts` pins 99 fixed-seed trajectories, recorded before C3 and C4 and unchanged by both: every game × four bot mixes through the fixtures, the tournament runner, and the UI driver) | K13 | `smoke.test.ts` byte-identical (compare a fixed-seed trajectory before/after) | 0.3 |
| C4 | **One bot driver.** `chooseMoveForPhase(strategy, ctx)` in `src/core/botMove.ts` (which already owns `fallbackMove`) used by `LocalClient`, `useMatch`, `tournament.ts`, `bench/empirical-ladder.ts` and `tests/fixtures.ts`. Removes the three bare-`0` fallbacks. — **shipped** (`chooseMoveForPhase(bot, ctx)` in `core/botMove.ts` takes a structural `MoveChooser`, so core still never imports the bots. `randomCall` moved into core as `randomLegalCall`: a bot without `chooseCall` gets it everywhere, which the Saboteur relies on in Bridge. A bot without `choosePass` passes its first cards in every driver; the UI used to throw. Each driver keeps its own per-seat PRNG streams, which is why the trajectories are unchanged. The bid-less dealer bids 1 through the fixtures, the UI driver, the tournament runner (where a bare 0 used to throw) and `LocalClient`, in `botMove.test.ts` + `botTrajectory.test.ts`. The bench uses the same function and is not separately tested) | K14, P2 | `botMove.test.ts` (a `chooseBid`-less bot on the Oh Hell dealer seat bids 1 in every driver) | 0.5 |
| C5 | **Compaction sweep.** Specialist reuses `ssLeadScore`/`ssFollowScore`; `randomCall` = `legalCalls[rng]` and `strainRank` exported once; `GAMES` `as const satisfies …` with `GameId = keyof typeof GAMES`, `ALL_GAMES = Object.values(GAMES)`, one `gameById()` used by the Worker, `bin/*` and the e2e server; a single `CROSS_TABLE` constant with a comment that only that pairing is supported; delete the dead exports in P7; move `doubleDummyRef.ts` to `tests/oracles/`; move `unseededPrng` to `src/ui/data/` and give `WsClient` an `rng` option. — **shipped** (Specialist scores with `ssLeadScore`/`ssFollowScore` plus its biases; `strainRank` is exported once from `modules/auction`; `randomLegalCall` picks from `legalCalls` — same order, so the same pick. `GAMES` is `as const satisfies`, so `GameId` is its keys, `ALL_GAMES` is derived, and `gameById`/`isGameId` check own keys only; that fixed a bug where persistence's `in GAMES` accepted `'toString'` and friends. `CROSS_TABLE` is used at every hard-wired pairing. Dead exports are deleted or un-exported; `DEFAULT_RECONNECT_CONFIG` stays (a test uses it) and so does `leave` (RemoteApp calls it). The oracle is in `tests/oracles/`. `WsClient` takes an `rng` or seeds one from Web Crypto. `unseededPrng` leaves the public barrel, a deliberate 3.0.0 break. All 99 golden trajectories are unchanged) | P3–P9 | existing suites unchanged; `barrel.test.ts` updated | 1 |
| C6 | **Header-comment truth pass** for the six files in D5, plus `scoring.ts`'s stage list. — **shipped** (comments only. `scoring.ts` lists all nine stages; `LocalClient`'s reconstruction list now includes the viewer's own pass (C9)) | D5 | — | 0.3 |
| C7 | **Type-hole guards.** `encodeCard` throws on a special suit; `dealHand` asserts the hook-rule invariant (`firstBidder` is dealer+1 when `hookRule`); `memory.ts` documents its 13-card/104-point assumption. — **shipped** (the deal also checks a def's own `initialHandState`, since Oh Hell opens bidding through its own protocol object; the invariant never fires for any shipped game across 5 seeds × 4 dealers) | K15 | `doubleDummy.test.ts`, `engineHardening.test.ts` | 0.3 |
| C8 | **Edge-case tests that are cheap and missing**: a Diminishing Whist 1-card hand dealt and played through `applyMove`; the all-four-tie `matchWinners` branch; the largest server push for every game stays under `MAX_WIRE_BYTES` (today 8.5 KB vs 64 KB). — **shipped** (the largest push measured is 8,030 bytes, Bridge IMPs, in a full bot-played match. Each game's is pinned, and the test fails at 2× the pin as well as at the cap) | — | `diminishingWhist.test.ts`, `engine.test.ts`, `wire/pushSize.test.ts` | 0.5 |
| C9 | *(optional)* Project the viewer's **own** `passLog` entry to the viewer only, so remote search bots keep the pass-memory fidelity local bots have. Leaks nothing (it is the viewer's own information). — **shipped** (`PlayerView.ownPass`, an optional field: the server's view is not deep-validated, so there is no wire bump and older clients ignore it. `reconstruct` puts it back as a pass log holding only the viewer's entry, and a remote bot's determinization then seats its passed cards with their recipient) | — | `wire/view.test.ts` (other seats' entries never appear) | 0.3 |
| C10 | **Hot-path relief**: `intersectLegalMoves` returns the single rule directly (behaviour-identical); cache `buildDeck` per `DeckConfig` in a `WeakMap`. Measure with `bench -- 100` before/after. — **shipped** (measured with a micro-benchmark rather than the bench, whose run-to-run noise would drown it: a single-rule `legalMoves` 0.45 → 0.01 µs, and a Whist Strategist decision ~24 → ~15 ms; determinize is unchanged within noise. The shortcut was only behaviour-identical once Wizard's `mustFollowLeadOrSpecial` returned cards in hand order like every other rule: the golden trajectories caught the difference. `tests/legalMoves.test.ts` now pins hand order for every game, and the cached deck is frozen) | P10 | existing suites | 0.3 |

**Acceptance.** `npm test` green with the smoke and serialization suites
unchanged; `bench -- 300` within noise of the documented rows; the import of
`src/ui/App.tsx` allocates no solver memory.

### D. Deployment, security and operations

*Goal: DoD item 5. One tag, one action, a locked-down Worker, logs that
answer questions.*

| # | Item | Closes | Design | Effort |
|---|---|---|---|---|
| D1 | **Hosting and a deploy workflow.** Cloudflare Pages for the UI (pairs with the Worker, one account, free tier). `.github/workflows/deploy.yml` on tag `v*`: build with `VITE_LOBBY_URL` and `VITE_APP_ORIGIN` for the environment, `wrangler pages deploy dist`, `wrangler deploy` for the Worker; a `staging` environment deploys from `main`. PR CI adds `wrangler deploy --dry-run`. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (repository secrets; never in the tree). — **shipped** (`deploy.yml`, gated on the `DEPLOY_ENABLED` repository variable so it skips until configured; per-environment `VITE_LOBBY_URL` / `APP_ORIGIN` variables, the latter passed to the Worker as `ALLOWED_ORIGINS`; `[env.staging]` in `wrangler.toml`; a `/healthz` poll after the deploy; both Worker environments dry-run in PR CI. The UI reads `VITE_LOBBY_URL` as the lobby when Settings has none (`data/buildConfig.ts`). `VITE_APP_ORIGIN` was not baked into the UI — nothing there needs it; invites use the page's own address. D2's fail-closed default is still to come (since shipped: D2), as is the owner's one-time Cloudflare setup in STAGE3_PROTOCOL "Deploying") | U12, U2 | 1 |
| D2 | **Origins locked.** `[env.production.vars] ALLOWED_ORIGINS = "https://<pages-host>"` (and staging); `handleMatchUpgrade` fails closed when the allowlist is unset unless `DEV_OPEN_ORIGINS=1` (documented for `wrangler dev`). The deploy recipe in STAGE3_PROTOCOL says so. — **shipped** (the switch is `DEV_MODE=1` rather than `DEV_OPEN_ORIGINS`, since it also admits D3's ad-hoc rooms; `npm run worker:dev` sets it; an explicit allowlist wins over it; the allowlist itself comes from deploy.yml's `--var` rather than `[env.*.vars]`, so the origin lives in one place, the environment's `APP_ORIGIN`) | S1 | 0.3 |
| D3 | **Issued rooms only.** `create-match` calls the DO stub once (`POST /issue`) to write an `issued` marker; `MatchRoom.fetch` refuses to boot fresh without it (restores still work). Rate-limit the upgrade route per IP like create-match; `persist()` skips when `seatedCount() === 0`. — **shipped** (the marker also carries the bot count, which beats the URL's; it is purged with the record after 24 h idle (counted from the last match's end, or the issue); upgrades are limited to 60/min per IP; a seat-less room writes no record and deletes a stale one; `tests/worker/fetchHandler.test.ts` + `matchRoom.test.ts`) | S2 | 0.7 |
| D4 | **Per-socket limits.** Token bucket per socket (e.g. 20 msg/s, close 1008 on breach); `bufferedAmount`-style backpressure mirror of `WsServer`; `z.maxLength(64)` on `playerId`/`displayName` (wire v3, with B). — **shipped** (token bucket of 40 refilling at 20/s per socket (`MESSAGE_BURST`/`MESSAGE_RATE`), closed `1008 too many messages`; the identity caps shipped with wire v3; the Workers `WebSocket` has no `bufferedAmount`, so there is no backpressure mirror — documented in STAGE3_PROTOCOL) | S3 | 0.5 |
| D5 | **Roles at the upgrade.** `?role=spectator` on the socket URL reserves the seat allowance for players; spectator cap 32, seats never blocked by watchers. — **shipped** (32 player + 32 spectator sockets (`MAX_PLAYER_SOCKETS`/`MAX_SPECTATOR_SOCKETS`); the browser adds `role=spectator` through `withPlayerId`; the Worker forwards it; a spectator socket that tries to join is closed 1008) | S4 | 0.3 |
| D6 | **Observability.** One structured `console.log` per upgrade (ray id, game, matchId, hashed playerId, origin, outcome), per socket open/close (code/reason) and per join/rejoin/spectate/leave/abandon in the DO keyed by `matchKey`; `stateVersion` on "handle threw"; `/healthz` returns `{ ok, version, sha }`. A `docs/RUNBOOK.md` (or a section in STAGE3_PROTOCOL) covers `wrangler tail`, the three things to check when "a friend couldn't join", and how to purge a room. — **shipped** (`worker/src/log.ts`: JSON lines with an `evt`, player ids only as an FNV tag; the room also logs `stand-in`/`stand-down`, `room-refused`/`-restored`/`-purged`; every former `console.error` is structured; `/healthz` reads `APP_VERSION`/`GIT_SHA` vars that deploy.yml passes; a token-guarded `POST /admin/purge` gives the runbook's purge step something to call; `docs/RUNBOOK.md`) | U12 | 0.7 |
| D7 | **DO hygiene.** `blockConcurrencyWhile` around the lazy boot; on `storage.put` failure close all sockets 1011 so clients reconnect and restore from the last good record; bump `compatibility_date`; CI runs `npm ci` in `worker/` with `cache-dependency-path` for both lockfiles. — **shipped** (the boot is `boot()` under `blockConcurrencyWhile`; a failed `put` releases the room (1011) instead of closing sockets only, so the live server cannot run ahead of storage; `compatibility_date` 2026-09-01; CI `npm ci` in `worker/` with both lockfiles as the cache key; deploys and dry-runs name the top-level environment (`--env=`)) | S6, S7, S8 | 0.3 |
| D8 | **Post-match release.** After `matchOver`, `MatchRoom` releases the live room after a 60 s grace so the URL can host a new match (pairs with B4). — **shipped** with B4 | K9 | 0.2 |
| D9 | ~~*(deferred to 3.1 unless DO cost bites)*~~ *shipped in 3.0* **Hibernation.** Design captured: replace the two `setTimeout`s (bot pacing, hand-summary hold) and the steward's grace with one `scheduleNext()` on the single DO alarm, persist `holdDueAt`/`botDueAt`/`awayDueAt`, `acceptWebSocket` + `serializeAttachment({ playerId, role })`, rebuild sinks from `getWebSockets()` on wake, replace the 45 s JSON ping with a constant text pair via `setWebSocketAutoResponse`, key idle release off `getWebSockets().length === 0`. — **shipped** (hibernatable sockets with a `SocketAttachment`; `wake()` restores from the record and re-attaches every open socket with no message to the clients, re-subscribing watchers; the keepalive is the constant `ping`/`pong` text pair (`KEEPALIVE_REQUEST`/`KEEPALIVE_RESPONSE`) answered by `setWebSocketAutoResponse`, and by `WsServer` and the e2e server; the idle sweep closes sockets silent for 10 min and releases a room once none is left. **Not** the single-alarm scheduler: the four timers stay `setTimeout`s, because a pending timer keeps the object from hibernating and all of them are short; an eviction re-derives them (restore re-arms the hold, bots resume, a fresh grace for humans with no socket, a finished match's sockets closed on wake). Tests: the hibernation block in `worker/matchRoom.test.ts`, `server/wsServer.test.ts`, `ui/webSocketTransport.test.ts`) | — | 3 (later) |

**Acceptance.** `git push origin v3.0.0` (any `v*` tag) deploys both; a
`curl` with a foreign `Origin` gets 403; an upgrade to an unissued room gets
404; `wrangler tail` shows a join line for every seat in a test match.

### E. The UI testers will actually meet: phones, failure states, diagnostics

*Goal: DoD items 1, 3, 4. Do E10 first so every other item lands once.*

| # | Item | Closes | Design | Tests | Effort |
|---|---|---|---|---|---|
| E10 | **De-duplicate the two apps.** Extract `useTrickAnnouncer`, `<Sidebar>`, `<ActionDock>` (incl. Bridge dummy wiring), `<AppShell>` (header + status + banners); one `countTricks`; one `passReceiverName`. `RemoteApp` roughly halves. — **shipped** (`hooks/useTrickAnnouncer`, `components/Sidebar`, `components/ActionDock` (`PhasePickers` + the dock with the Bridge dummy, the human dummy's view of a bot declarer's cards, and the inert-while-offline wrapper), `components/AppShell` (+ `Notice`), a `Header` that takes a title and its buttons as children, and `data/tableCounts` for the one `tricksWonBySeat` / `handCountsBySeat` / `passReceiverName`, replacing four `countTricks` and two `passReceiverName`. `App.tsx` 906 → 725 lines and `RemoteBoard` about 245 → 150, but `RemoteApp.tsx` only 1347 → 1164, not half: since the review it gained remote-only surfaces (waiting panel, invite row, diagnostics, session actions, play again, connection banner) that are not duplicated anywhere. One behaviour change: a remote viewer who is Bridge's dummy no longer sees a second copy of their own hand, as local already did. Tests: `ui/tableShell.test.tsx`) | P1 | existing UI tests; snapshot-free component tests for the extracted pieces | 1.5 |
| E1 | **Phone layout.** Below `md`: stacked felt (North strip, West/East as one-line chips, full-width trick area with a 220 px minimum, South fan pinned with `position: sticky; bottom: 0` and `padding-bottom: env(safe-area-inset-bottom)`); card size from a CSS variable (`lg` ≥ 768, `md` ≥ 480, `sm` below); `BotPanel` heights from the grid (`height: 100%`, `minHeight: 0`); Settings modal `w-full min-w-0` inputs, wrapping tabs, `p-4 sm:p-7`; `viewport-fit=cover`, `theme-color`, favicon, `manifest.webmanifest`, apple-touch-icon (a `public/` dir). | U1, K17 | Playwright `mobile` project (`devices['iPhone 13']`): `scrollWidth <= innerWidth` on every screen, four played cards' bounding boxes disjoint, the fan visible without scrolling, settings modal fits — **shipped** (`.t-felt` grid areas + `--t-card-*` in `theme.css`: 72 / 52 / 44 px cards at ≥ 768 / ≥ 480 / below, a `table` card size for the fan and the trick area, a 240 px trick-area floor, the whole action dock sticky below 768 px; the side panels fill the 280 px row (K17) and go compact on phones; the header wraps — at 390 px its buttons had made the page 425 px wide, which a mobile browser answers by zooming out; the trick counter is one element CSS moves into the South strip; `public/` has an SVG icon, 180/192/512 PNGs and the manifest. `e2e/mobile.spec.ts` in a `mobile` project on Chromium — its no-scroll check compares against the device width, since a zoomed-out page widens `innerWidth` too) | 2.5 |
| E2 | **"Play online" in two taps.** Welcome modal gains "Play online → new table" that uses the built-in lobby (`VITE_LOBBY_URL`, overridable in Settings → Network) and lands on a share panel: `navigator.share` when present, clipboard with `execCommand('copy')` fallback, "select and copy" on failure, a warning when the app origin is `localhost`. | U2, U9 | `ui/welcomeOnline.test.tsx`, `ui/share.test.ts` — **shipped** (the intro stage's "Play online with 1/2/3 friends → create table" (tile + one tap; the rest of the seats are bots; shown only when a lobby is known, built-in or typed); the room's waiting panel is the share panel; `data/share.ts` + `CopyButton` (share sheet, clipboard, `execCommand`, then "select and copy") also serve the Network tab; the localhost warning shows in both places. Tests: `ui/localUx.test.tsx` (not `welcomeOnline`), `ui/share.test.ts`) | 1 |
| E3 | **Connection UX** (with B5): `ConnectionBanner` keyed on transport status ("Reconnecting… attempt n", "Connection lost — Reconnect"), dock disabled while `!connected`, the queued move shown as "will send when reconnected" with a cancel. | K3 | `ui/remoteApp.test.tsx` — **shipped** (the banner and dock gating shipped with B5; this adds the hook's `queued` flag, "will send when reconnected" with **cancel** for a queued move, and "sent — waiting for the connection to come back…" for one sent before the drop. Test: `ui/remoteAppUx.test.tsx`) | 0.5 |
| E4 | **Error copy.** A `describeWireError(code)` map (never shows `stale-state`; `wire-version-mismatch` → "A new version is available — reload"; `table-full` → "This table is full — watch instead?" with a one-tap switch to spectator; `rejoin-failed` handled in B5). Move errors clear on the next `state`, not on `pong`. Decode failures `console.warn` in dev. | U3 | `ui/wireErrors.test.ts` — **shipped** (`data/wireErrors.ts`; `stale-state`, `rejoin-failed`, `unknown-player` and `out-of-order-seq` are silent; **reload** and **watch instead** buttons; errors clear on `state`/`welcome` only; undecodable frames `console.warn` under `import.meta.env.DEV`. Tests: `ui/wireErrors.test.ts`, `ui/remoteAppUx.test.tsx`) | 0.5 |
| E5 | **Diagnostics.** "Copy diagnostics" (version, sha, mode, game, room, playerId, seat, stateVersion, hand/phase, seed, user agent) in remote Diagnostics, a new local Diagnostics (Settings → Rules tab footer), and the crash screen. Local deals get a seed: `useMatch` draws one from `crypto.getRandomValues` at each deal, keeps it in the snapshot, shows it in Diagnostics, and honours `?seed=` (dev/e2e). | U7, T10 | `ui/diagnostics.test.tsx`, `useMatch` seed test — **shipped** (`data/diagnostics.ts` + `__GIT_SHA__` (vite `define`: CI's `GITHUB_SHA`, else `git rev-parse`); remote Diagnostics, Settings → Rules footer (both modes) and the crash screen; remote reports carry the Worker's player tag, never the id; each local deal is `mulberry32(dealSeed)` with the seed from Web Crypto or the `seed` stream, kept in the snapshot; `?seed=N` seeds the match and skips reviving a save. Tests: `ui/localUx.test.tsx`, `ui/remoteAppUx.test.tsx` (not a separate `diagnostics.test.tsx`)) | 1 |
| E6 | **Remote parity.** Theme/reduced-motion effects lifted into `App`; the shared `<AppShell>` gives remote mode the Header with Settings and the shortcuts hook. | U5 | `ui/remoteApp.test.tsx` (theme class applied) — **shipped** (theme effects in `App`; remote header gains **settings** and the shortcuts hook (`,`); the Game tab says the room fixes the game instead of offering the picker. There was no shared `<AppShell>` yet (since shipped: E10) — that is E10. Tests: `ui/localUx.test.tsx`, `ui/remoteAppUx.test.tsx`) | 0.5 |
| E7 | **Robustness.** Bot turn in `useMatch` wrapped in try/catch with `fallbackMove` and a toast, plus a watchdog (bot on turn, no state change for 10 s → retry then fallback). `vite:preloadError` → reload once; per-surface error boundaries around `SettingsModal` and `RemoteApp` with a "copy diagnostics" button. Persistence: a `migrate(raw)` chain keyed on `version`; a rejected game blob drops only `game`. — **shipped** (a throwing bot plays `fallbackMove` and the App shows a 6 s notice through `onBotError`; the watchdog (`BOT_WATCHDOG_MS`) re-runs a stalled turn once, then plays the fallback; the preload reload is rate-limited to once per 60 s by a `sessionStorage` stamp; `ErrorBoundary` takes a `surface` prop for the compact panel, used around remote play and both Settings modals; `MIGRATIONS` is empty at v1 and `migrate()` is tested with an injected chain rather than a real v2 bump; a blob from a newer build is ignored but not deleted) | K10, K11, K12 | `ui/useMatch.test.tsx` (throwing bot), `ui/errorBoundary.test.tsx`, `persistence.test.ts` (v1 → v2 migration; bad game keeps settings — flips the current assertion) | 1 |
| E8 | **Touch and a11y.** Hover styles under `@media (hover: hover)`; `min-h-11` on all tap targets; an always-visible legal-card cue (border/glow, not translate-on-hover); one shared `<Modal>` (focus trap + Esc + optional backdrop close) adopted by the five untrapped dialogs; ReplayViewer ignores arrow keys when the slider has focus; fix the README/UI-README arrow-key claim (done in this PR). — **shipped** (the shared piece is a `useDialog` hook (focus trap + Esc + focus return) plus `backdropClose`, applied to the existing dialogs rather than a new `<Modal>` wrapper; the hand-off overlay traps but has no Esc; the legal-card cue is a gold border + glow; the axe pass covers picker, intro, table and Settings in both themes and found contrast failures, fixed in the theme tokens (night's two faintest text tiers, light's lower text tiers and golds) plus unlabelled Settings selects) | U8, K16, K18 | `ui/modal.test.tsx` (trap + Esc + focus return), an `axe` pass on the four main screens in Playwright | 1 |
| E9 | **Bot compute off the main thread.** Run `chooseMoveForPhase` in a Web Worker (`src/ui/workers/bot.worker.ts`; the engine is pure and state is JSON-safe); `useMatch` already treats the bot turn as an async step. Interim if the Worker slips: scale `timeBudgetMs` by `navigator.hardwareConcurrency` and default Bridge to the Tactician below `md`. — **shipped** (no interim needed. `src/ui/workers/bot.worker.ts` runs `runBotRequest` from `botProtocol.ts`, which is shared with the in-thread path. The seat's PRNG goes as its state word and comes back advanced, and the Strategist's reasoning rides the reply. `ui/data/botRunner.ts` answers in-thread and synchronously with no `Worker` (jsdom, a refused or crashed worker), so the in-thread behaviour is unchanged. `useMatch` drops an answer for a table that moved on. The dispatch moved to `bots/chooseMove.ts`, and then (C4) to `core/botMove.ts`. The worker is its own 23 KB gz chunk and carries the Bridge solver. Measured, the plan's premise was half right. On a desktop Bridge's PIMC is mostly under 60 ms a move; the Strategist's unbudgeted IS-MCTS in the other games is the steady 20–60 ms, which at phone speed is 200–350 ms per move. The e2e therefore drives four Hearts Strategists at 6× CPU throttle and asserts on main-thread stalls: about 2.2 s in-thread against 0.3 s with the worker. The Long Tasks API was no use, because Chromium reports the worker's tasks to the page) | U6 | `ui/botWorker.test.ts` (same move as in-thread for a fixed seed), Playwright: input responsive during a Bridge bot turn | 1.5 |
| E11 | **Small things testers notice.** Skip the Welcome modal when a match is in progress (header has "change game"); "That invite link is invalid" for a bad fragment; `eslint-plugin-react-hooks` at `warn` with the three deliberate narrow-deps sites annotated. — **shipped** (the splash stays closed only when the saved match has progress by `isMatchInProgress` and no `?seed=` overrides it; the invalid-invite banner sits above the modal layer and is dismissible; only `rules-of-hooks` and `exhaustive-deps` are on, not the v7 React Compiler rules; the three sites are `useMatch`'s `deal` closures; tests in `ui/robustness.test.tsx` rather than `ui/app.test.tsx`) | U10, U11 | `ui/app.test.tsx` | 0.5 |

**Acceptance.** The Playwright `mobile` project passes; an `axe` run reports
no serious violations; the crash screen's diagnostics paste into a GitHub
issue and identify the build.

### F. Tests and CI that catch what B–E add

*Goal: DoD item 7.*

| # | Item | Closes | Effort |
|---|---|---|---|
| F1 | **Reconnect coverage.** Hook-level: drop → `rejoin` → `welcome{resumed}` → play continues, spectator reconnect, `rejoin-failed` fallback (with B5). e2e: `context.setOffline(true)` mid-hand → banner → `setOffline(false)` → same hand, same cards; reload mid-remote-match keeps the seat; restart `bin/e2e-room-server.ts` mid-hand (the ROADMAP's own acceptance line, never automated). — **shipped** (the hook-level cases shipped with B5. The e2e restart is a `POST /__restart` on the room server: the room's snapshot goes through JSON, its sockets close 1012, and it is restored with the bots resuming and a fresh grace, as `MatchRoom` does, instead of killing the process. Chromium's offline emulation does not close an open WebSocket, so the browser transport now drops its socket on the window `offline` event — a real fix too, since a dead socket can take tens of seconds to report its close. The e2e storage wipe is once per tab so a reload keeps the seat. Tests: three cases in `e2e/remote.spec.ts`, `ui/webSocketTransport.test.ts`) | T2 | 1 |
| F2 | **Worker `fetch` handler tests** with a fake `Env`/`MATCH_ROOM` stub: OPTIONS/CORS with and without the allowlist, 403 foreign origin, 400 missing playerId, 404/426, create-match 429 after 10 hits, `clientIp` precedence, `/healthz` shape. `matchRoom.test.ts` gains playerId-mismatch (1008), oversize (1009), decode-failed (1003), the 503 cap, DO-side supersede, alarm re-arm while active. — **shipped** (added in `fetchHandler.test.ts`: the preflight with and without an allowlist and under DEV_MODE, `clientIp` precedence (CF-Connecting-IP, then the first X-Forwarded-For hop, else one shared bucket), the over-long playerId 400, unknown path and game 404s, and the exact `/healthz` shape. Added in `matchRoom.test.ts`: a forged playerId is closed 1008 and not applied; oversize is measured in UTF-8 bytes; undecodable frames close 1003; the supersede's late close leaves the new socket bound; the alarm re-arms from a socket's own clock. The 503 caps shipped with D5 and the rest of the earlier list with D2/D3/D6) | T1 | 1 |
| F3 | **The local loop.** `useMatch` hook tests (pacing, hot-seat handoff, reset/reseed, snapshot resume, throwing bot); `useSettings`; `ErrorBoundary`; `HandFan`/`PassPicker`/`BidPicker` keyboard paths; a `<StrictMode><App/></StrictMode>` render. e2e: hot-seat handoff, settings round-trip (theme, bot speed, seat strategy, target), tournament Run 10, replay viewer, hand-summary → next hand, match end banner, Bridge over remote. — **shipped** (`ui/localLoop.test.tsx` covers `useMatch` pacing, the trick hold, pause and step, reset/reseed, and `advance`, plus `useSettings`, the keyboard paths and a StrictMode App. The snapshot-resume, throwing-bot and ErrorBoundary cases were already in `localUx`/`robustness`. `e2e/local.spec.ts` has the six local flows, and Bridge over remote is in `e2e/remote.spec.ts`; that test branches on whichever seat the browser gets, since a dummy never sees card play before the scored hand. The e2e found one bug, fixed here: once End disabled the replay's focused step button, focus fell to `<body>` and Esc no longer reached the dialog. `useDialog` now listens on `document` for the topmost dialog only. The PassPicker commit button gained its missing 44 px height) | T1 | 2 |
| F4 | **Determinism over wall-clock.** `vi.waitFor` replaces the 13 sleeps in `wsServer.test.ts`; `strategist.test.ts` asserts iterations, not milliseconds; global `testTimeout` 15 s with explicit budgets on the slow files; `setupFiles` for the `ui` project; bot-strength tests documented as fixed-seed determinism checks with real margins (Forecaster ≥ 20 matches or moved to the bench; Bridge ≥ 1.2× points). — **shipped** (the sleeps now wait on the condition itself, including the server's own trace events, and the negative case waits on a keepalive round trip. The Strategist test counts iterations under a stepped clock: exactly 50 for a 50-tick budget. The smoke suite runs in its own `smoke` project at 90 s, everything else at 15 s. Forecaster plays 20 matches and must win 45% or more; it won 14/20 when written. Bridge requires ≥ 1.2× and at least 20 of 24 boards. The observed result, 8,800 to 0 over 24/24 boards, shows the Random side loses every board by overbidding, so the Bridge test says little about Forecaster declarer play; the weekly bench is the statistical gate) | T3, T4 | 0.7 |
| F5 | **Honest e2e.** `e2e/bridge.spec.ts` on a fixed `?seed=` where the human declares (E5); `failOnFlakyTests: true`; `reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list'` so the failure artifact exists; `reuseExistingServer: false` for the room server or a build-hash check on `/healthz`. — **shipped** (`?seed=28`, where the human declares 1NT; asserts ≥ 2 cards from each of the declarer's hand and the dummy, and fails loudly if the seed stops making the human declare; `failOnFlakyTests` and the HTML reporter in CI only; the room server is never reused) | T5 | 0.5 |
| F6 | **Tiered suite and CI mechanics.** Vitest projects `fast` (everything but the six slow files) and `slow`; `npm run test:fast` / `test:slow`; CI runs `fast` on Node 22 + 24 and `slow` once; `permissions: contents: read`, `timeout-minutes`, `cancel-in-progress` only for PRs, `if: github.event_name != 'schedule'` on PR jobs, Playwright browser cache keyed on the pinned version (`"@playwright/test": "1.63.0"`, `install --with-deps`), fix the "nightly" comment. Target: PR signal < 5 min. — **shipped** (the fast tier stays the two projects `engine` + `ui`, since the UI tests need jsdom; `test:fast` ≈ 40 s, `test:slow` ≈ 1m40s locally; the Playwright cache runs `install-deps` on a hit; no "nightly" comment remained) | T6, T7 | 0.7 |
| F7 | **Supply chain and release.** `dependabot.yml` (root, `worker/`, actions; weekly, grouped), CodeQL, `npm audit --audit-level=high` (advisory first), `@vitest/coverage-v8` with a `test:coverage` script and artifact upload (thresholds on `src/wire`, `src/server`, `worker/src` once measured), the deploy workflow from D1. — **shipped** (Dependabot grouped by minor/patch, Playwright held to patches; CodeQL over `src`, `worker/src`, `bin`, uploading to code scanning only when the `CODE_SCANNING` repo variable is `true`, otherwise keeping the SARIF as an artifact; `audit` is an advisory job; coverage runs on pushes to `main` only because instrumented it takes ~5 min, first baseline 87.7 % lines / 75.3 % branches; thresholds still to set (set by readiness 1.3); deploy shipped with D1) | T7 | 0.7 |
| F8 | **Lint everything that ships.** `eslint src tests bench bin e2e worker/src`; `e2e/` and root config files in a tsconfig; `globals` package instead of hand lists; `eslint-plugin-react-hooks`, `jsx-a11y` for `src/ui`, and type-aware `no-floating-promises`/`no-misused-promises`/`switch-exhaustiveness-check` for `src/**` via `projectService`. Update CLAUDE.md's "e2e is not linted". — **shipped** (`tsconfig.e2e.json` joins `typecheck`; the type-aware rules also cover `worker/src`; Node globals are off in `worker/src`; `jsx-a11y` recommended runs at error through an `overrides` entry, since its peer range stops at ESLint 9; findings fixed: three modal backdrops, one floating promise, one `import()` type) | T8 | 0.7 |
| F9 | **A bench gate you can trust.** Weekly job at N=500 over three seeds, comparing the mean (or a 95 % CI) against the baseline; a Bridge row (Forecaster vs Random points per board); on failure open or update a GitHub issue via `actions/github-script`; README states that `knownDeltaPct` measures "same as the May-2026 baseline", not "as strong as the artifact". — **shipped** (`--seeds=3` pools 3 × 500 hands per row; a row fails when its baseline lies outside the 95 % interval by more than 3pp, or 18 points/board for Bridge, about 2.6 standard errors, so roughly 3 % false-fail chance per whole-table run; the interval uses the per-hand standard error, not the 3-seed spread; the Bridge row is net points per board, since win share saturates against Random; baselines recorded 2026-09-27 (18 rows; the Spades row, 2026-09-30, makes 19); `--json` output is uploaded; the weekly run takes about 10 min on 4 cores; `workflow_dispatch` runs it by hand) | T9 | 0.7 |

**Acceptance.** A PR gets typecheck + lint + fast tests + build + bundle in
under five minutes; `main` gets the slow tier, desktop + mobile e2e and
coverage; a deliberately flaky test fails CI.

### G. The user-testing programme

*Goal: turn "ready" into evidence.*

| # | Item | Effort |
|---|---|---|
| G1 | **Tester kit** (`docs/TESTING.md`, linked from the Welcome modal's "help"): the URL, what to expect, the 20-minute local checklist (exists in README), a new 30-minute **remote script** for four devices (at least one phone): create, invite, play a hand, drop one player for two minutes, leave one player for good, add a spectator, abandon, rematch. What to report and how (copy diagnostics → issue template). — **shipped** 2026-09-30 (`docs/TESTING.md`: where, what to expect, the 20-minute checklist moved out of README, the 30-minute script with the readiness review's three extra steps and a results table, how to report, the host's cadence and exit-criteria table; linked from the Welcome picker) | 0.5 |
| G2 | **Feedback path.** GitHub issue template with a diagnostics block; an in-app "Report a problem" that opens a pre-filled new-issue URL (no backend, no analytics). — **shipped** 2026-09-30 (`ui/data/reportProblem.ts` builds the URL from the template with the diagnostics block filled in; `ReportButton` in Settings → Rules, the remote connection details and the crash screen; `tests/ui/reportProblem.test.ts`, `localUx`, `remoteAppUx`) | 0.3 |
| G3 | **Telemetry-lite.** No client analytics in 3.0. The Worker's structured logs (D6) are the metric source: matches created, completed, abandoned, takeovers, reconnects — a weekly `wrangler tail`-derived tally is enough for a friends-scale test. — **owner, post-release**: the tally and the log line for each column are in `docs/RUNBOOK.md` "The weekly tally" | 0.2 |
| G4 | **Cadence and exit criteria.** Two-week cycles: triage Monday, fix, redeploy from a tag Friday. The testing cycle exits when: ≥ 10 remote matches completed by ≥ 3 groups with zero stalls; zero open P0/P1; no crash-screen report in the last cycle; the mobile e2e project has been green for two weeks. — **owner, post-release**: `docs/TESTING.md` "For the host" carries the authoritative wording, the severity scale and the per-cycle table | — |
| G5 | **Release.** `CHANGELOG.md` `3.0.0` entry (this plan's items, in the existing style); README "Where the project stands (3.0.0)"; ROADMAP re-based on 3.1 (items 5–8); tag `v3.0.0`; the deploy workflow ships it. — **shipped** 2026-10-02 (cut before G4 by the owner's decision; the tag follows the release PR's merge and D1's account setup, and G4's findings ship as 3.0.x) — prepared 2026-09-30 (the CHANGELOG heading, README, ROADMAP and both `package.json` are at 3.0.0 in the tree; the tag is pushed by hand once G4's criteria hold: `git tag v3.0.0 && git push origin v3.0.0`) | 0.3 |

---

## 5. Explicit non-goals for 3.0

Deferred to 3.1+, in the order ROADMAP already has them: partner-aware Spades
and Bridge Tactician and the bag-aware reward (ROADMAP 5), Euchre and the
`effectiveSuit` seam (6), blind nil, the live sandbag counter, Hearts
variants, tournament-harness realism, double-dummy phases 2–4 (7), Knockout
Whist, Bridge matchpoints (8). Also out: an authentication layer beyond the
per-room identity in B7 (the reconnect-token design in STAGE3_PROTOCOL's
"Known limitations" stays a 3.1 item), state-delta pushes and chat.
(Hibernation, D9, was listed here; it shipped in 3.0 after all. So did
ROADMAP 5, ROADMAP 6 — the seam as `GameDef.ranking` — and the live sandbag
counter, folded into 3.0.0 on 2026-10-02.)

## 6. Decisions needed from the owner

*All five were decided in code (annotated 2026-09-30): MIT (A5); Cloudflare
Pages from a tag (D1); wire v3 bumped once (B3); 90 s grace then a Tactician
stand-in, seated only while someone else is at the table (B2, readiness R4:
"pause"); the artifact kept in-tree with a banner (A5).*

1. **License.** The repo has none; a public test URL and a public repo want
   one (MIT or Apache-2.0 are the usual choices for this kind of project).
2. **Hosting.** Cloudflare Pages is recommended (same account and token as
   the Worker; the invite origin and `ALLOWED_ORIGINS` line up). GitHub Pages
   works but splits the deploy.
3. **Wire v3.** Recommended: bump once, in B, with presence + abandon + length
   caps. Alternative: keep v2 and add fields only (presence and length caps
   are additive; `abandon` is not).
4. **Absent-seat defaults.** 90 s grace then Tactician takeover is proposed.
   Alternatives: pause the table with a countdown (worse for the other three),
   or takeover immediately (worse for the phone that just locked).
5. **The Stage 1 artifact.** Keep `artifact/` in-tree with a banner
   (recommended, it is the design record) or move it to a `stage1-artifact`
   tag and delete it from `main` (−840 KB, −7,400 lines).

## 7. Sequencing

| Order | Item(s) | Depends on | Days | Milestone |
|---|---|---|---|---|
| 1 | A1, A3 (version) — *this PR* | — | 1 | alpha |
| 2 | A2, A4, A5, A6 | — | 1.3 | alpha |
| 3 | C1, C2, C3, C4 | — | 2.8 | alpha |
| 4 | B6, B5, B1, B2 | — | 6 | alpha |
| 5 | B3, B4, B7, B8, B9 (wire v3 lands here) | B1, B2 | 2.8 | alpha |
| 6 | C5–C10 | C4 | 2.7 | alpha |
| 7 | E10, E1 | — (E10 before every other E item) | 4 | beta |
| 8 | D1, D2, D3, D6 | — | 2.7 | beta |
| 9 | E2, E3, E4, E5, E6 | B5, D1, E10 | 3.5 | beta |
| 10 | D4, D5, D7, D8 | B3 | 1.3 | beta |
| 11 | E7, E8, E11 | E10 | 2.5 | beta |
| 12 | F1, F2, F4, F5, F6 | B, D | 3.9 | beta |
| 13 | E9 | C4 | 1.5 | beta |
| 14 | F3, F7, F8, F9 | — | 4.1 | release |
| 15 | G1–G5 | everything | 1.3 | release |

Rows 3, 4 and 8 are independent and can run as parallel branches. Row 7 is
the biggest single risk (layout work is iterative); start it as soon as row 4
is understood. Total ≈ 39 days.

## 8. Milestone checklists

**3.0.0-alpha** (rows 1–6). `npm run check` green; K1–K9, K13, K14 closed;
the four-person scenario passes on the Node room server e2e; `npm run dev`
remote play works; importing the app allocates no solver memory.

**3.0.0-beta.1** (rows 7–13). Deployed from a tag to a public origin with
`ALLOWED_ORIGINS` set; the mobile e2e project is green; a phone can play a
local match and a remote match without horizontal scroll; every wire error
maps to copy with an action; "copy diagnostics" works in both modes and on
the crash screen; PR CI < 5 min.

**Manual remote script.** The script lives in `docs/TESTING.md` ("The
remote script", 12 steps, the second-tab, silent-connection and lone-player
cases included); run it once per cycle and before each `v3.0.x` tag. (The
paragraph that stood here had a one-bot table with three humans joining and
"a bot takes over within the grace" after a leave; a leave gets a stand-in
at once since B3, and a three-friend table has no bots.)

**3.0.0** (rows 14–15). Coverage report published; dependabot and CodeQL
running; the bench gate green on three seeds; the tester kit linked from the
app; G4's exit criteria met from at least one two-week beta cycle;
`CHANGELOG.md` `3.0.0` written; tag pushed; deploy workflow ran.

*3.0.0 was cut on 2026-10-02 without a beta.1 and before G4; the beta.1 and
G4 lines above now describe the post-release testing cycle.*

---

*Appendix — how this review was done.* Five parallel read-only reviews
(documentation drift; server/worker/wire; UI; engine/games/bots; tests/CI)
over the whole tree, each returning file:line evidence, followed by a
consolidation pass that re-read the server reducer, the Durable Object, the
remote hook and transport, the core types and engine kernel, and reproduced
the three headline findings (K4 with a StrictMode component render, K5 with a
determinize-over-reconstructed-view script, K6 with a heap measurement). The
full check suite was run on the head this plan describes.
