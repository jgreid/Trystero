# Trystero 3.0.0 — readiness review and the plan to the tag

*Written 2026-09-28 against `main` at `09819e5` (2.4.0 plus 55 unreleased
commits). This is the follow-up to [`V3_HARDENING_PLAN.md`](./V3_HARDENING_PLAN.md):
that plan said what to build; this document measures where the build stands,
records what a fresh review of the shipped code found, and sequences the work
between here and a `v3.0.0` tag. Every number below was measured on this head
(§1) or read from the code with a file:line (§3). Nothing here re-opens a
finding the plan already closed unless the re-check found it incomplete.*

> **Update 2026-10-02.** The owner chose to cut 3.0.0 before the beta.
> Gates 1, 2, 4.1–4.3 and 4.5 shipped (57 of the plan's 59 items); gate 3
> (deploy + the four-device run) and 4.4 (the exit criteria) are now the
> post-release testing cycle in `docs/TESTING.md`, and what it finds is
> 3.0.x. §0, §1, §2 and §6 are the 2026-09-28 snapshot; the order that holds
> now is under gate 3.

---

## 0. Verdict

**The plan is 52 of 59 items shipped; the release is not yet ready for
testers who play without the author present.** Three things stand between
here and there, in order of cost to a beta:

1. **Two confirmed remote-play defects that a phone tester will hit in the
   first session, plus one product call left open.** A second tab (or an
   invite reopened from a messaging app while the old tab lives) puts the two
   sockets into a 250 ms supersede loop that also rate-limits everyone on that
   Wi-Fi (R1). A socket that dies without a close frame — the normal case
   after iOS backgrounds the page — is never detected by the client, so the
   seat stalls the table for up to 11.5 minutes (R2). A lone player who
   backgrounds the app for 90 s comes back to a match four bots played out
   (R4, the plan's B2 "open product call"). Two independent read-only reviews
   of the server and the UI found R1 without prompting.
2. **Nothing has been deployed, so all the evidence is synthetic.** The deploy
   workflow has only ever run as `skipped` (`DEPLOY_ENABLED` is unset), the
   repository has no tags at all, and the Worker has run only under the test
   fake runtime and `wrangler --dry-run`. The plan's manual four-device script
   (the hardening plan's §8) has never been executed. 1035 unit tests and 34 Playwright tests
   against a Node stand-in are strong evidence for the reducer and the UI;
   they are no evidence for Cloudflare's hibernation, real NATs, or iOS.
3. **`main` is red today and the new bench gate is untested.** The last push
   to `main` failed the e2e job on a wall-clock assertion in
   `e2e/botWorker.spec.ts` (1650 ms against a 1500 ms budget on a shared
   runner) that `failOnFlakyTests` promoted to a failure. The three-seed bench
   gate merged on Saturday and has not yet had a scheduled or manual run.

Honest framing of the velocity: since the 2.4.0 bump on 2026-09-25 the tree
took 55 commits, 249 files, +24,519 / −6,193 lines (product code
+6,479 / −2,330; tests +9,344 / −307) in three days, three quarters of the
repository's commits are AI-authored, and the three defects in §3 all sit in
code whose plan row was marked shipped within the last 48 hours. The code is
in good shape for that pace, but the review-to-merge loop has been faster
than the verify-with-real-people loop, and 3.0.0 is defined by the second.

**Estimate to a `v3.0.0-beta.1` tag on a public origin: 5–6 focused days plus
one evening with four devices. To `v3.0.0`: the two-week beta cycle the plan's
G4 already requires.** *(Superseded 2026-10-02: no beta tag; 3.0.0 is cut
first and the cycle runs on it.)*

---

## 1. Measurements on this head

| Check | Result | Notes |
|---|---|---|
| `npm run check` | green, 41.5 s | typecheck ×3, lint, 91 fast files / 954 tests (19 s), build, budgets |
| `npm run test:slow` | green, 2 m 07 s | 6 files / 81 tests |
| `npm test` (via coverage run) | green | 97 files / 1035 tests, 4 m 24 s instrumented |
| Coverage of `src/` | 87.7 % lines, 75.2 % branches, 81.9 % functions | by directory: games 100, modules 99.4, wire 96.2, bots 95.9, server 91.9, core 89.3, **ui 76.9** |
| Coverage of `worker/src` | 95.0 % lines, 83.1 % branches | **not measured in CI**: `vitest.config.ts` `coverage.include` is `src/**` only |
| `npm run test:e2e` (CI mode, `failOnFlakyTests`) | green locally, 34 passed, 3.2 m | desktop 30 + mobile 4; ran against the container's Chromium |
| Bundle budgets | all 13 rows ok | app 51.5 / 65 KB gz, React 65.9 / 75, worker 22.8 / 28, CSS 7.2 / 8, SettingsModal 4.1 / 5 (83 %) |
| PR CI wall time | ~4 min (run 176: 4 m 07 s) | under the plan's 5-minute target |
| `main` CI, last push | **failure** | e2e job: `botWorker.spec.ts` flaky → failed (run 178); all other jobs green |
| Weekly bench gate (F9) | **never run** since merge | last schedule run (2026-09-26) predates the multi-seed gate; no `workflow_dispatch` runs exist |
| Deploy workflow | 7 runs, all `skipped` | `DEPLOY_ENABLED` unset; no `v*` tag exists |
| Open issues / PRs | 0 / 0 | |
| `.skip` / `.only` / `fixme` in tests | 0 | one legitimate `test.skip` guard on project name in `botWorker.spec.ts` |
| Wall-clock `setTimeout` in tests | 13 | all inside fake-timer or event-driven helpers; none is a sleep-as-sync |
| Unreleased diff since 2.4.0 | 55 commits, 249 files, +24,519 / −6,193 | 16 merged PRs in 3 days |

---

## 2. The plan's own bookkeeping

**Shipped (52 of 59):** A2, A4–A6; B1–B9; C1–C10; D1–D9; E1–E11; F1–F9.
Every "shipped" note that was spot-checked (D2 `DEV_MODE`, D3 issued marker and
60/min upgrade limit, D4 40/20 token bucket and 64-char caps, D5 32/32 sockets,
D6 `/healthz` shape and `log.ts` tags, D7 `blockConcurrencyWhile` and the
2026-09-01 compatibility date, D9 `acceptWebSocket` + auto-response, B7
`trystero:identity:` + `randomUUID`, E5 `?seed=`, E7 `MIGRATIONS`, F5
`seed=28`, F6 the six slow files, B2's 8 s e2e grace + `POST /__restart`) is
present in the code as described.

**Not shipped (6):**

| Item | State |
|---|---|
| A1 doc reconciliation | done once on 2026-09-25; the copies have drifted again (40 rows in §3.4) — **redone** 2026-09-30 (4.1) |
| A3 build identity | implemented (`vite.config.ts` defines, `Brand.tsx`, `RulesTab.tsx`, `ErrorBoundary.tsx`, `/healthz`) but never marked — **marked** 2026-09-30 (4.1) |
| G1 tester kit | `docs/TESTING.md` does not exist; no remote/phone script anywhere — **shipped** 2026-09-30 (4.2) |
| G2 feedback path | issue template exists; no in-app "Report a problem" — **shipped** 2026-09-30 (4.3) |
| G3 / G4 telemetry tally, cadence, exit criteria | process items; no beta cycle has happened — **owner**: the post-release testing cycle, tally and exit tables in `docs/TESTING.md` |
| G5 release | CHANGELOG heading `Unreleased (3.0.0)`, both `package.json` at 2.4.0, README "2.4.0 + unreleased", ROADMAP not re-based, no tag — **prepared** 2026-09-30 (4.5); **shipped** 2026-10-02 (folded into 3.0.0; cut before 4.4 by the owner's decision) |

**The plan's §6 "Decisions needed from the owner":** all five were decided in code (MIT;
Cloudflare Pages; wire v3 bumped once; 90 s grace then Tactician; artifact
kept with a banner) and the section was never annotated — annotated
2026-09-30 (4.1).

---

## 3. Findings register (this review)

IDs continue the plan's scheme with **R**. Severity: **B** blocks user
testing without the author, **H** high, **M** medium, **L** low. Every row was
verified by reading the cited lines on this head.

### 3.1 Remote play (server, transports, browser)

| ID | Sev | Finding | Evidence | Fix | Test |
|---|---|---|---|---|---|
| R1 | B | **Two tabs of one identity loop forever, and take the household's IP with them.** A second socket for the same `playerId` closes the first with `4000 'superseded by reconnect'`; the browser transport ignores the close code and always reconnects; `reconnectAttempts` resets to 0 on every open, so the two tabs alternate every ~250 ms. Each open is a `rejoin` plus a presence broadcast to all four seats, and within seconds the phone's IP exhausts the 60/min upgrade limit, which is keyed on `CF-Connecting-IP` alone, so every friend behind the same NAT gets 429 for the rest of the minute. B7 made this reachable ("two tabs of one browser on one room are now one player"); the supersede path was designed for dead sockets. | `worker/src/MatchRoom.ts:906`, `src/server/transport/WsServer.ts:303`, `src/ui/data/remoteTransport.ts:410-421` (`onclose` ignores the code), `:377` (attempts reset), `worker/src/index.ts:161` | Treat close code 4000 as terminal in the transport: status `error` with "this table is open in another tab" and a **take over here** button that calls `reconnectNow()`. Mark the superseded attachment `released` before closing it so a hibernation wake never re-attaches it. Consider keying the upgrade limiter on IP + room. | `ui/webSocketTransport`: a 4000 close schedules no reconnect; `worker/matchRoom`: a superseded socket is not re-attached on wake; e2e: two pages on one invite, the first shows the notice, the table keeps one seat |
| R2 | B | **A half-open socket is never detected.** The 45 s keepalive sends `ping` but nothing checks that `pong` arrives; the transport drops the reply. After iOS backgrounds the page, or on a Wi-Fi that goes silent without an `offline` event, the socket stays `open` in JS for minutes: the pill says live, a tap sends into the void, the 5 s fallback re-enables the dock, repeat. Server-side the seat only turns `away` after the 10-minute idle sweep and the stand-in arrives 90 s after that. The e2e offline test relies on Chromium's `offline` event, which F1's own note says is the only path exercised. | `src/ui/data/remoteTransport.ts:389`, `src/ui/hooks/useRemoteMatch.ts:606-614`, `worker/src/MatchRoom.ts:114,138` | A pong deadline: two missed `pong`s, or `bufferedAmount` still > 0 after 5 s, drops the socket and enters the reconnect loop; send a keepalive immediately on `visibilitychange` → visible while `open`. | `ui/webSocketTransport`: a fake socket that swallows pings is dropped within two intervals; a socket that answers stays up |
| R3 | H | **A stand-in reverts to a fresh 90 s wait on every hibernation wake or eviction.** `botDriven` and the steward's state are host knowledge, not in the snapshot; `restoreRoom` calls `armAllAway()`, which starts a full grace for every seated id without a sink, including a seat already played by a stand-in and a player who explicitly sent `leave`. A quiet table between bot moves is exactly the room the runtime hibernates, so the other three wait 90 s again after each wake. | `src/server/seatSteward.ts:39-40`, `worker/src/MatchRoom.ts:749`, `src/server/botFill.ts:318-333` | Persist per-id `left` / `standIn` in the room record and let `restoreRoom` take the seat over at once for those ids. | `worker/matchRoom`: hibernate a room with a stand-in active; on wake the stand-in resumes without a new grace; the same for a seat whose player sent `leave` |
| R4 | H | **A lone player who backgrounds the app for 90 s has the match played out by bots.** Documented in the steward as an open product call. With three fill bots at 650 ms a move and 6.5 s holds, a Hearts hand takes ~40 s, so a five-minute phone call ends the match, deletes the record and releases the room. Most first sessions will be one human plus three bots. | `src/server/seatSteward.ts:33-36,108-129` | Decide it: do not take over while no other seated human has a sink and no spectator is subscribed; re-arm the grace instead. | `server/seatSteward`: solo human away → no takeover; a second human present → takeover as today |
| R5 | M | **`abandon` during a hand-summary hold reports pre-hand scores.** The hold's deferred `match` (the post-hand totals) is discarded, so the `state` push and `matchOver.finalScores` omit the hand that was just scored; clients that project `finalizeHand` locally disagree with the server. | `src/server/InProcessServer.ts:665-674,845-855` | In `handleAbandon`, adopt `pendingAdvance.match` (scores only) before clearing it. | `server/abandon`: abandon during the hold → `finalScores` include the scored hand |
| R6 | H | **A persisted remote room that no longer exists is a permanent "Connecting…" screen.** `mode: 'remote'` and `remoteUrl` persist; the next day the Worker answers 404 (record and marker purged), which a browser WebSocket cannot surface, so the transport retries forever, the waiting panel still shows invite links for the dead room, and "leave table" is hidden because there is no seat. The only exit is the small "back to local" header button. | `src/ui/data/persistence.ts:369`, `src/ui/App.tsx:122`, `src/ui/RemoteApp.tsx:430,725,1042`, `worker/src/index.ts:23` | After N failed first connects with no welcome this session, swap the banner to "This table isn't reachable — it may have ended" with a **start a new table** button that runs `onLeaveRoom`; do not persist `mode: 'remote'` unless a welcome arrived. | `ui/remoteApp`: a transport that never opens → the escape button appears and clears the room |
| R7 | M | **After "Play again" the other three are stranded.** Only the creator moves to the new room; the others see "Match over" with no link, and a friend who reloads after the 60 s release lands alone in a fresh match at the old URL. | `src/ui/RemoteApp.tsx:982`, `worker/src/MatchRoom.ts:827-840` | Broadcast the new room URL in the `matchOver` follow-up (additive field, no wire bump), or at least say "ask the host for the new link". | `ui/remoteApp`: a non-creator sees the new link |
| R8 | M | **A throwing bot can abort a broadcast midway and leave the table stuck on its own turn.** The paced bot sink calls `client.receive()` outside the `try` that guards `server.handle`, so an exception propagates out of `broadcastState` after the move was committed: seats later in the map never get the push, the human's socket is closed 1011, and nothing prompts the bot again until an eviction. The 99 golden trajectories make it unlikely; it is the one path to a permanently stuck table found. | `src/server/botFill.ts:344-355`, `src/server/InProcessServer.ts:885-914` | Wrap `receive` with the same `onError`; isolate each sink in `broadcastState` with try/catch. | `server/botFill`: a bot whose `chooseCard` throws once neither stalls the others nor drops the human |
| R9 | M | **Fill-bot ids are logged raw and act as credentials for the bot's seat.** The one raw id in the logs; a socket upgraded with `?playerId=<bot id>` replaces the bot's sink and plays its hand while presence still reads `bot`. Practical risk is low (ids come from Web Crypto and only the operator sees the log). | `worker/src/MatchRoom.ts:799-801`, `src/server/InProcessServer.ts:242-243` | `playerTag(botId)` in the log; refuse (403) an upgrade whose `playerId` is in `botIds`. | `worker/fetchHandler` / `matchRoom`: a bot id on the URL is refused |
| R10 | M | **Open sockets that sent `leave` escape the room cap and are re-attached on wake.** After `leave` the socket leaves `socketsByPlayer` but stays open; a wake re-attaches every `getWebSockets()` entry, calling `noteReconnect` and standing the stand-in down for a seat with nobody behind it. The UI closes the transport on leave, so it needs a lost close frame, but it is a wedge when it happens. The 32-player-socket cap is still fillable by anyone holding the link (D5 separated cooperative watchers only). | `worker/src/MatchRoom.ts:362-370,551-596,1092-1096` | On `leave`, mark the attachment `released` and close it server-side (`1000 'left'`); count `getWebSockets().length` against the cap. | `worker/matchRoom`: leave, keep the socket open, wake → the stand-in stays |
| R11 | L | `abandon` is open to any seated id, including a stranger who took a free seat before the deal; a pre-deal `abandon` ends a waiting room. Fine for friends. **Decided 2026-09-29: stays open to any seated player.** | `src/server/InProcessServer.ts:651-675` | Say so in the tester kit. | — |
| R12 | L | The origin allowlist is a browser control only; a non-browser client sets `Origin`. Documented trust model; everything downstream still holds. | `worker/src/index.ts:239-242` | — | — |

What was checked and found sound in this layer: seat spoofing (message `playerId` must equal the URL id in all three transports), move authorisation by seat, hidden information (field-by-field views, `ownPass` limited to the viewer, presence and `abandonedBy` carry seat indexes only, FNV tags in every log line but R9), malformed-but-valid input (bids range-checked, pass size and ownership checked, anchored regexes, UTF-8 frame measurement, 1003 on decode failure, the token bucket), the production guards (fail-closed origins, issued rooms, the admin purge behind a secret with a constant-time compare, spectator sockets cannot seat), and the state machine (whole-transition-then-commit, wedge snapshots refused, hold → snapshot → restore re-arms the deal, `takeover` re-checks liveness, abandon clears the hold timer). Seq and `stateVersion` edge cases (`MAX_SAFE_INTEGER`, a rejected move's cursor after a wake) are benign.

### 3.2 Browser UI and phones

| ID | Sev | Finding | Evidence | Fix |
|---|---|---|---|---|
| R13 | M | `loadState()` / `saveState()` read `window.localStorage` outside their `try`, and `loadState()` runs before `createRoot`. Chrome and Firefox throw `SecurityError` on the getter when site data is blocked: a white page before the error boundary exists. `identity.ts` does it right. | `src/ui/data/persistence.ts:146,205`, `src/ui/main.tsx:37`, `src/ui/data/identity.ts:67-76` | Copy the identity module's guard. |
| R14 | M | The crash screen has no plain **reload** that keeps storage. "Try again" re-renders a `React.lazy` that stays rejected; after the reload-once guard has fired, only "clear saved match + reload" remains. | `src/ui/components/ErrorBoundary.tsx:147-154`, `src/ui/main.tsx:14-30` | Add a reload button. |
| R15 | M | Landscape phones get the desktop layout: both breakpoints are width-only, so an 844 × 390 phone gets the three-column felt with a 420 px minimum height and a non-sticky fan. | `src/ui/styles/theme.css:182,212,231` | Add `(max-height: 520px)` (or `(pointer: coarse)`) to the phone queries; a landscape case in `e2e/mobile.spec.ts`. |
| R16 | M | The remote header on a phone is six 44 px controls before the felt (title, pill, end match, leave table, settings, back to local), wrapping to ~130 px above the banner, on a 664 px viewport whose bottom 150 px is the sticky fan. The mobile e2e asserts the fan is visible but never that the trick area and the fan are visible together. | `src/ui/RemoteApp.tsx` (`RemoteFrame`, `SessionActions`) | Collapse end/leave into a menu on phones; assert trick area ∩ viewport ≠ ∅ while the fan is visible. |
| R17 | M | Sub-44 px tap targets E8 missed: Network tab mode / bot count / join-as / create / go-to-table (~34 px), IntroStage back (~24 px) and **Full rules** / **Begin** (~36 px, the app's primary call to action), ObservationPanel and TournamentSummary buttons. | `src/ui/components/SettingsModal/NetworkTab.tsx:105,142`, `src/ui/components/WelcomeModal/IntroStage.tsx:74,169,184`, `ObservationPanel.tsx:76,185`, `TournamentSummary.tsx:101,116` | `min-h-11` on each. |
| R18 | M | No `touch-action: manipulation` anywhere; a fast double tap on a card triggers Safari's double-tap zoom mid-hand. | grep of `src/ui` and `index.html` | Add it to `PlayingCard` and buttons in `theme.css`. |
| R19 | M | Webview and Safari are different players: an invite opened in the Messenger/WhatsApp webview and then "Open in Safari" is a second identity → `table-full` → "watch instead", while the webview's seat waits out the 90 s grace. Not fixable client-side without a token in the link. | `src/ui/data/identity.ts` | Make the table-full copy say "already seated from another browser on this phone? go back to it or wait 90 s". A share-link token is 3.1. |
| R20 | L | The 10 s bot watchdog does not account for the Strategist's lazy Bridge chunk on a slow phone or network; the tester can see "X's bot stopped responding" and a fallback card on the first Bridge move. | `src/ui/hooks/useMatch.ts:86`, `src/bots/strategist.ts:219-221` | Exempt the first move after `prepare()` or scale the budget while it is pending. |
| R21 | L | `?seed=` skips reviving the save but `persistGame` still overwrites it with the seeded match. Dev-only. | `src/ui/App.tsx` | Skip persistence when a URL seed is present. |
| R22 | L | No `pagehide` / `pageshow` handling; bfcache restore with a dead socket recovers through the close event, so R2's fix covers it. | grep | — |
| R23 | L | Remote seats are "Seat 1..4" with no names: `displayName` is on the wire (v3) and in the hook, but no UI collects or shows it. Testers will ask "who is Seat 3?". | `src/ui/RemoteApp.tsx:1161`, `src/ui/hooks/useRemoteMatch.ts:90` | A name field on the join panel and the seat panels; additive, no wire bump. |

Checked and found sound: the reconnect loop (infinite, capped, jittered), the wake listeners with the 2 s stall guard, StrictMode-safe transport ownership, the role-aware re-handshake and its once-per-connection loop breaker, the queued-move contract, the 5 s fallback gated on `connected`, trick-hold buffering, `matchOver` handling, the B8 pass resubmit bound, the error copy map, identity fallbacks, the share and copy chain, the preload-error reload guard, the persistence migration chain, the bot worker's in-thread fallback, `useMatch`'s stale-answer drop, the hot-seat state machine, the dialog focus stack, hover gating, the legal-card cue, safe-area padding, the 320 px trick spacing and the theme applied before first paint.

### 3.3 Tests and CI

| ID | Sev | Finding | Evidence | Fix |
|---|---|---|---|---|
| R24 | H | **`main` is red on a wall-clock assertion.** `botWorker.spec.ts` asserts a Settings click lands within 1500 ms of wall time under 6× CPU throttling on a shared runner; it took 1650 ms once, passed on retry, and `failOnFlakyTests` failed the run. The stall budget (< 1200 ms total) is the meaningful assertion; the click timer measures the runner. | `e2e/botWorker.spec.ts:55`, CI run 178 | Drop the wall-clock click assertion, or measure it on-page with `performance.now()` relative to a pre-throttle baseline taken in the same run; keep the stall total. |
| R25 | H | **The three-seed bench gate has never run.** It merged 2026-09-27; the schedule fires Saturdays; no `workflow_dispatch` run exists. The failure path (issue creation via `github-script`) is untested end to end. | `.github/workflows/ci.yml` (`bench-gate`), Actions history | Run it once by hand now and read the JSON; it costs ~10 minutes of CI. |
| R26 | M | **Worker coverage is not measured.** `coverage.include` is `src/**`; `worker/src` measured here at 95.0 % lines / 83.1 % branches from `tests/worker` alone. No thresholds exist anywhere (F7 said "thresholds still to set"). | `vitest.config.ts:73` | Add `worker/src/**` to the include; set per-directory thresholds from the measured baseline (server 90 / wire 95 / worker 93 / modules 98 lines) so a regression fails, not an arbitrary bar. |
| R27 | M | The scenarios in R1–R10 have no test (checked with grep before claiming): client-side close 4000, a socket that swallows pings, hibernate with a stand-in active, `leave` then wake, solo-human takeover, `abandon` during a hold asserting `finalScores`, a bot id as `?playerId=`, a bot that throws in `receive`, hostile-but-valid moves at the server level (huge `seq`, bid 1e9, a 52-card pass; the engine-level cases exist in `engineHardening`). | `tests/**` | Each row's "Test" column in §3.1. |
| R28 | M | Mobile e2e gaps: no landscape case; no "trick area and fan visible together" assertion; the Bridge-over-remote spec branches on whichever seat the browser gets, so the human-declarer-plays-dummy path is not deterministic in CI. | `e2e/mobile.spec.ts`, `e2e/remote.spec.ts:151-159` | Seed the remote room for the Bridge case (the e2e room server can take a seed); add the two mobile assertions. |
| R29 | L | `src/ui` coverage is 76.9 % lines. The uncovered mass is presentational: `App.tsx` 61 %, `TrickArea` 57 %, `StatsPanel` 23 %, `AuctionBox` 21 %, the HandSummaryModal breakdowns 0–6 %, `useSpeechBus` 11 %, `StrategistReasoningPanel` 0 %. None of it is the remote failure-state code, which is well covered. | `coverage/coverage-summary.json` | Not a 3.0 blocker; the e2e specs exercise most of it. A cheap win: one render test per breakdown component. |
| R30 | L | The Playwright pin (1.63.0) expects Chromium build 1243; a machine with another build cannot run e2e without a config override. CI caches on the pin so it is unaffected. | `playwright.config.ts` | Document `launchOptions.executablePath` in QUICKSTART. |

### 3.4 Documentation drift (copies behind their source, again)

The authoritative homes agree with the code: `package.json`,
`src/wire/{types,schema}.ts`, `worker/src`, `deploy.yml`, `docs/RUNBOOK.md`
(every event name, close code, route and `/healthz` field), `SECURITY.md`, the
issue and PR templates, and STAGE3_PROTOCOL's message, error and deploy
sections. Every test file the CHANGELOG names exists (60+ references). The
drift is in the copies, 40 rows in all; the ones that mislead a tester or a
contributor:

| Where | Says | True |
|---|---|---|
| `README.md:7,11-12,373-380` | "2.4.0 + unreleased"; wire v2; unreleased = pacing, spectators, persistence; "What's next" lists A–G as work ahead | wire v3; everything in B–F shipped; only A1/A3 bookkeeping and G remain |
| `README.md:262-263,340-341,361` | 77 files / 805 tests; 5 Playwright specs; Forecaster 5 matches; Whist Forecaster 50 % | 97 files / 1035 tests; 9 specs (the README's own e2e block lists all nine); 20 matches at ≥ 45 %; 14/20 on the current seed |
| `README.md:142-157` | local-only playtest checklist | no remote or phone script exists anywhere (G1) |
| `ROADMAP.md:31-36,372-375` | "B-row items… C1/C2, D1, E1 shipped"; item 8 says the UI has no deploy target | all of C, D, E, F shipped; `deploy.yml` deploys Pages |
| `V3_HARDENING_PLAN.md:250-252,399-414` | A1 "done", A3 unmarked, §6 decisions open | A3 implemented; all five decisions made |
| `STAGE3_PROTOCOL.md:38-41,408-460,783-790` | "should add" heading over the shipped steward; no `ownPass` in the projection rules; "future: per-seat disconnect indicator" | present behaviour; `ownPass` shipped (C9); shipped as `presence` |
| `worker/wrangler.toml:8-14`, `worker/src/MatchRoom.ts:3-4`, `CHANGELOG.md:73` | "Hibernation is still not used" / "remains future work" | D9 shipped; the same files say so further down |
| `QUICKSTART_WINDOWS.md:67,121,185,112-136` | no `.gitattributes`; lint covers four dirs; five specs; no `npm run check` | `.gitattributes` exists; lint covers e2e, worker, configs; nine specs; `check`, `test:fast`, `test:slow`, `test:coverage` |
| `src/ui/README.md:13,20,41,151-157` | five dialogs "do not yet share" the trap; cards are native buttons; two `Header.tsx` rows | `useDialog` covers all; `PlayingCard` is a `div role=button`; one `Header` |
| `CHANGELOG.md:614,1113` | dispatch "moved to `bots/chooseMove.ts`"; "805 tests across 77 files" | the file is gone (C4); 97 / 1035 |
| `tests/botStrength.test.ts:10` | gate is `bench -- 300 --strict` | `500 --seeds=3 --strict --strategist=full` |
| `README.md`, `CLAUDE.md`, `CHANGELOG.md` | `npm test` "~2 min" / "~2.5 min" / "about 115 s" | measured 4 m 24 s instrumented, ~2 m 10 s uninstrumented; one home, or none |

Cosmetic omissions (file lists in README and `src/ui/README.md` missing
`useTrickAnnouncer`, `buildConfig`, `diagnostics`, `identity`, `share`,
`tableCounts`, `wireErrors`, `CopyButton`, `log.ts`, the purge route) are in
the docs reviewer's 40-row table and are all one-line fixes.

*Reconciled 2026-09-30 (gate 4, 4.1): every row above and the cosmetic list.
The `npm test` timing now has one home (CLAUDE.md); the manual checklists
have one home (`docs/TESTING.md`).*

---

## 4. The plan: four gates

The order is by what each gate proves, not by effort. Gates 1 and 2 are code;
gate 3 is the owner's time and real devices; gate 4 is paperwork. Days are
focused days.

### Gate 1 — green and honest (0.5 day) — shipped 2026-09-29

*Proves: the safety net reports the truth before more code lands on it.*

| # | Item | Closes |
|---|---|---|
| 1.1 | Replace the wall-clock click assertion in `botWorker.spec.ts` with an on-page relative measurement; keep the stall budget. — **shipped** (the page stamps pointerdown → first frame with the dialog in the DOM; the throttled open is budgeted at 6× the unthrottled open measured in the same run, with a 150 ms floor, plus one 200 ms frame; nothing of Playwright's round trips or polling is in it) | R24 |
| 1.2 | Run the bench gate by `workflow_dispatch`; read `bench-gate.json`; if a row fails, that is the first real signal from F9 and gets triaged before anything else. — **done** (run by hand on 2026-09-29; every row inside tolerance) | R25 |
| 1.3 | `coverage.include` gains `worker/src/**`; per-directory thresholds from the measured baseline. — **shipped** (the floors are in `vitest.config.ts`, lines and branches per directory, each about two points under the 2026-09-28 measurement) (the coverage job still runs on pushes to `main` only, so a threshold trips after a merge, not on the PR — the PR job would go from 4 to 9 minutes otherwise. Found on the way: the smoke suite's 90 s budget had only 1.6× headroom under instrumentation (57 s on the CI runner), so the `slow` project's timeout now doubles under `--coverage`) | R26 |
| 1.4 | A nightly `e2e` repeat (3 runs, advisory) so the flake rate is a number, not a surprise on a merge to `main`. — **shipped** (`.github/workflows/e2e-repeat.yml`: `--repeat-each 3 --retries 0` nightly and on dispatch; `bin/e2e-flake-report.ts` tallies the JSON report into the job summary and a "Nightly e2e flake report" issue when anything failed; the job is red only when no report was written) | R24 |

Acceptance: `main` green; the gate's JSON artifact exists; a drop of about
3 pp below the 2026-09-28 baseline in `src/server` fails the `main` coverage
job (it runs on pushes to `main`, not on PRs).

### Gate 2 — survives a phone (3–4 days) — shipped 2026-09-29 in two PRs (server half: 2.3, 2.4, 2.5, 2.7; browser half: 2.1, 2.2, 2.6, 2.8, 2.9)

*Proves: DoD item 2 holds against what phones actually do, not against
Chromium's offline switch.*

| # | Item | Closes | Days |
|---|---|---|---|
| 2.1 | Close code 4000 is terminal in the transport, with the "open in another tab / take over" notice; superseded attachments marked `released`; upgrade limiter keyed on IP + room. — **shipped** (the superseded socket is released before its 4000 close; the transport treats 4000 as terminal with a "take over here" button; the upgrade limiter is keyed on IP + room) | R1 | 0.7 |
| 2.2 | Pong deadline and `bufferedAmount` watchdog; keepalive on visible. — **shipped** (`KEEPALIVE_TIMEOUT_MS` 10 s, cleared by any inbound frame; a keepalive on `visibilitychange` → visible. No `bufferedAmount` watchdog: a socket that cannot deliver gets no answer either, so the one deadline covers it) | R2 | 0.5 |
| 2.3 | Persist `left` / `standIn` per id; `restoreRoom` takes over at once for them; `leave` closes the socket server-side and marks it released; cap on `getWebSockets().length`. — **shipped** (the record's `standIns` = the steward's `expiredAway()`, persisted on every takeover / stand-down / deferral; `armAllAway(expired)` takes them over on the first tick. A `leave` does not close the socket — K8 needs it open for a later `join` — but flags its attachment `left`: a wake gives it no sink, it counts toward the cap, and the sweep closes it once silent) | R3, R10 | 0.7 |
| 2.4 | Decide and implement the solo-player policy (recommended: no takeover while nobody else is at the table). **Decided 2026-09-29: pause** — no takeover while no other seated human has a sink and no spectator is subscribed. — **shipped** (deferred until the audience changes; a stand-in already playing keeps playing) | R4 | 0.3 |
| 2.5 | `abandon` during a hold adopts the deferred scores. — **shipped** | R5 | 0.2 |
| 2.6 | Dead-room escape: banner with "start a new table" after N failed first connects; `mode: 'remote'` persisted only after a welcome. — **shipped** (`DEAD_ROOM_ATTEMPTS` = 4, with **keep trying** beside it. The mode is still persisted as before: a reload during an outage must come back to the room, and the escape covers the next-day case) | R6 | 0.4 |
| 2.7 | Bot sink `receive` guarded; `broadcastState` isolates each sink; bot ids tagged in logs and refused on the URL. — **shipped** (plus the innermost net: `LocalClient` plays the fallback move when its strategy throws) | R8, R9 | 0.3 |
| 2.8 | Phone polish in one pass: `localStorage` getter guard, crash-screen reload, landscape query, header menu on phones, the six tap targets, `touch-action`, the webview copy, the watchdog exemption, seat names. — **shipped**; seat names (R23) followed on 2026-09-30 as their own cross-layer PR (`seatNames` on every push, `displayName` on rejoin, a name field in Settings, Play online and the waiting panel) | R13–R20, R23 | 0.8 |
| 2.9 | Tests for every row above (the "Test" column in §3.1) plus the two mobile e2e assertions and a seeded Bridge remote case. — **shipped** (the mobile spec asserts the trick area and the fan on screen together, and a phone held sideways with the whole trick above the fan; the e2e room server takes `?seed=` and the Bridge remote spec plays a seeded deal where the browser is the dummy, so that path runs every time) | R27, R28 | folded in |

Acceptance: the new tests pass; `e2e/remote.spec.ts` gains a two-tab case and
a swallowed-ping case; `npm run check` and `npm test` green; the 99 golden
trajectories unchanged.

### Gate 3 — deployed and exercised (owner: ~0.5 day setup, one evening) — open: the post-release testing cycle on 3.0.0

> **The order that holds (2026-10-02):** merge the release PR → 3.1's
> account setup (`DEPLOY_ENABLED` before the tag, or the deploy skips) →
> `git tag v3.0.0 && git push origin v3.0.0` (deploys production; a tag
> pushed earlier is deployed by running the Deploy workflow by hand on it)
> → the 3.2 checks → fill the URL into `docs/TESTING.md` → the remote script
> (12 steps) on production → two-week cycles (a weekly tally, the script once
> per cycle and before each `v3.0.x` tag) → exit when the four criteria in
> `docs/TESTING.md` "For the host" hold over one full cycle. ROADMAP, the
> hardening plan's G section and the tester kit point here.

*Proves: the thing testers will use exists, and the plan's manual script has
been run once by people who are not the author.*

| # | Item |
|---|---|
| 3.1 | One-time Cloudflare setup from STAGE3_PROTOCOL "Deploying": Pages project, the two secrets, `PAGES_PROJECT`, `DEPLOY_ENABLED`, the `production` and `staging` environments with `VITE_LOBBY_URL` and `APP_ORIGIN`, `ADMIN_TOKEN` per environment. — *groundwork 2026-09-30*: the workflow's steps short of the account were rehearsed (both environments' `wrangler deploy --dry-run` with the workflow's `--var`s; the UI build with a `VITE_LOBBY_URL` under budget), and `docs/RUNBOOK.md` "Before the first deploy" holds the setup order and the 3.2 checks as commands |
| 3.2 | Push to `main` deploys staging; `curl /healthz` shows the version and SHA; a foreign `Origin` gets 403; an unissued room gets 404; `wrangler tail` shows structured lines. — the exact `curl`s are in `docs/RUNBOOK.md` "Before the first deploy" |
| 3.3 | Run `docs/TESTING.md`'s remote script (12 steps; the second-tab R1, silent-connection R2 and lone-player R4 cases are steps 5–7 and 12) on production with four devices, at least one iPhone. Record the outcome per step in its table. |
| 3.4 | Tally the logs weekly, one row per cycle (matches created, completed, abandoned, stand-ins, reconnects); `docs/RUNBOOK.md` "The weekly tally" names the line for each; that is G3. |
| 3.5 | *(Superseded 2026-10-02.)* No beta tag: `v3.0.0` is the first tag and deploys production; fixes ship as `v3.0.x` tags. |

Acceptance: `docs/TESTING.md`'s remote script passes on the deployed build
with the author watching only the tail.

### Gate 4 — the tag — 4.1–4.3 shipped 2026-09-30; 4.5 shipped 2026-10-02 (cut before the beta); 4.4 is the testing cycle's exit

> **Update 2026-10-02.** 4.5 is done: everything under *Unreleased* (seat
> names R23, the §5 testing-strategy tests, the runbook's deploy section,
> ROADMAP 5, 6 and the sandbag counter, wire v4) is folded into 3.0.0, dated
> 2026-10-02. 4.4's exit criteria describe the release's testing cycle.

| # | Item | Closes |
|---|---|---|
| 4.1 | Doc reconciliation, all 40 rows; annotate A1, A3 and §6 in the plan; delete ROADMAP item 8; fix the three "hibernation is future" sentences. — **shipped** (every row of §3.4 and the cosmetic list; A1, A3, G1, G2, G5 and §6 annotated in the plan; the Hosting bullet is gone from ROADMAP 8, whose two content bullets stay; `wrangler.toml`, `MatchRoom.ts` and the 3b CHANGELOG entry say hibernation shipped; the manual checklists now have one home, `docs/TESTING.md`, and README, QUICKSTART and CLAUDE.md link it) | §3.4 |
| 4.2 | `docs/TESTING.md`: the URL, what to expect, the local checklist, the remote script with the three new steps, how to report (copy diagnostics → the issue template). Linked from the Welcome modal. — **shipped** (the URL line is a blank the host fills when gate 3 deploys; the remote script carries a results table for 3.3 and the host section carries G3's tally and G4's exit checklist; the Welcome picker links it) | G1 |
| 4.3 | "Report a problem" in Settings → Rules that opens a pre-filled new-issue URL with the diagnostics block. Small, no backend; worth having before strangers test. — **shipped** (`ui/data/reportProblem.ts` + `ReportButton`: the issue template's sections with the diagnostics block filled in, in Settings → Rules, the remote connection details and the crash screen; the link's href is built at click time so no popup blocker intervenes) | G2 |
| 4.4 | The four exit criteria in `docs/TESTING.md` "For the host" (its wording is authoritative: completed matches, groups, stalls, open P0/P1, crash reports, the mobile rows of the nightly e2e repeat), held over one full cycle. — **owner** | G4 |
| 4.5 | CHANGELOG `3.0.0` heading with a date; README "Where the project stands (3.0.0)"; ROADMAP re-based on 3.1; both `package.json` to 3.0.0; tag `v3.0.0`. — **shipped** 2026-10-02 (CHANGELOG, README, ROADMAP, both `package.json`). The tag precedes 4.4 by the owner's decision: `git tag v3.0.0 && git push origin v3.0.0`, after 3.1's setup so the deploy runs | G5 |

---

## 5. Testing strategy: what to add so this class of gap stops recurring

The suite is broad, deterministic and fast, and it caught nothing in §3
because every scenario there is about **the environment lying to the code**:
a socket that says open and is not, a runtime that evicts between two timers,
a second tab, a shared IP. The additions below target that class.

1. **A liveness layer in the transport tests.** A fake socket with dials for
   "swallow pings", "never deliver close", "deliver close late with code N",
   used by `webSocketTransport.test.ts` for R1 and R2 and reused for any future
   transport change. Today the fake only models clean opens and closes.
2. **Hibernation as a first-class fixture.** `matchRoom.test.ts` already has a
   `hibernate()` helper; give it a seeded room builder with a stand-in
   active, a `leave` in flight and a hold in progress, and run every wake
   assertion against all three. R3 and R10 are the first two cases.
3. **Server-level hostile-but-valid moves.** One table-driven test that
   replays every `engineHardening` case through `InProcessServer.handle` and
   asserts the error code and that no push went to the other seats.
4. **E2e that models people, not Chromium.** Two pages on one invite; a
   page that backgrounds (`page.evaluate` toggling `document.hidden` and
   dispatching `visibilitychange`) with the room server instructed to drop
   the socket silently; landscape and co-visibility on the mobile project; a
   seeded Bridge room so the dummy path runs every time.
5. **Timing assertions that measure the code, not the runner.** Any e2e
   budget in milliseconds is compared against a baseline measured in the same
   run on the same machine (R24), or it is a stall *ratio*, or it is
   advisory. The existing stall total is fine because it is relative to a
   throttled window; the click timer was not.
6. **Coverage as a ratchet, per directory.** Thresholds from the baseline
   (§4 gate 1.3), `worker/src` included, raised only when a PR raises them.
7. **The bench gate run on demand after any bot or engine change**, not just
   Saturdays: the plan's F9 gave it `workflow_dispatch`; the PR template's
   checklist should mention it for `src/bots` and `src/games` changes.
*Audited 2026-09-30: 5 and 6 were in the tree; 1 and 2 are covered by gate
2's transport tests (the keepalive deadline, the 4000 close; the mock socket's
silence is the swallowed-ping dial, `simulateClose(code)` the late close) and
its Durable Object tests (a stand-in and a left socket across a wake); 3
shipped as `tests/server/hostileMoves.test.ts`; 4's two missing cases shipped
in `e2e/remote.spec.ts` (a second tab; `POST /__mute` on the e2e room server
for a socket that dies without a close frame); 7's line is in the PR
template.*

8. **The remote script at least once per two-week cycle, and before each
   `v3.0.x` tag** (gate 3.3), one row per run in `docs/TESTING.md`, so the
   evidence G4 asks for exists in the tree.

---

## 6. Sequencing

| Order | Items | Days | Milestone |
|---|---|---|---|
| 1 | Gate 1 (1.1–1.4) | 0.5 | `main` green, gate exercised |
| 2 | 2.1, 2.2, 2.3, 2.4 (the blockers) | 2.2 | |
| 3 | 2.5–2.9 | 1.7 | alpha, re-run of the e2e suite |
| 4 | Gate 3 (3.1–3.5) | 0.5 + one evening | `v3.0.0-beta.1` |
| 5 | fixes from the four-device evening | 1 (reserve) | |
| 6 | Gate 4 (4.1–4.3) during the beta cycle | 1 | |
| 7 | 4.4, 4.5 | 0.3 | `v3.0.0` |

Rows 2 and 3 can be two parallel branches (server: 2.3, 2.4, 2.5, 2.7;
browser: 2.1, 2.2, 2.6, 2.8) because they touch different files; 2.1's
server half (the `released` attachment) belongs with 2.3. Total ≈ 6 focused
days plus the beta cycle.

*Superseded 2026-10-02: rows 1–3 and 6 shipped (09-29, 09-30); row 7's 4.5
shipped 10-02 and 4.4 is open; there is no beta tag. The order now is the one
under gate 3.*

---

*How this review was done.* The full check suite, the slow tier, the coverage
run and the Playwright suite (CI mode) were run on this head in a clean
container; CI history, issues and PRs were read from GitHub; three parallel
read-only reviews (server/wire/Worker; browser UI and phones; documentation
and release bookkeeping) each returned file:line evidence, and every finding
in §3.1 with severity H or above, plus R24–R26, was re-read in the source by
the consolidating pass before it was kept.
