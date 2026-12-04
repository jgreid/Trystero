# Changelog

Notable changes to Trystero. The Stage 1 single-file React artifact
(artifact v3.0) under `artifact/` is the historical baseline; the TypeScript engine + UI port (the
"v4.x" development lineage) reaches its first stable semver release at **1.0.0**.

## Unreleased

### Added — the text seat (W4, 2026-12-04)

- `npm run play` (`src/sim/textSeat.ts`, `bin/play.ts`): one seat of any of
  the ten games against bots, in plain text, one decision per command, the
  session kept as JSON. Prompts are rendered from `projectHandFor`, the
  wire's player view, so the seat sees what a player sees: bot moves since
  the last decision, trick winners, the cards received in a pass, the table,
  the hand, numbered legal choices (by number or by name: `qs`, `bid 4`,
  `1nt`, `order up`), and a hand summary (tricks, bids made, hand scores).
  Bridge's declarer is prompted for the dummy; Euchre's left bower is marked
  with the suit it plays as (`J♣(=♠)`), and partnership games count tricks
  as us / them. `--explain` with the
  Strategist shows its search share and average outcome per candidate card.
  Bots draw from a per-decision PRNG of (seed, hand, decision), so a session
  plays the same in one process or one process per move. This is what lets
  an agent playtest a game as a player rather than only through the Lab's
  aggregates.
- Tests: `tests/textSeat.test.ts` (every game plays two hands through text
  and no prompt names a card the seat cannot see; parsing and rejection;
  legal bids; the Bridge declarer plays the dummy; identical replay through a
  JSON round trip; the left-bower mark; team trick counts).

### Added — the Bot Arena (W3, 2026-12-04)

- `npm run arena -- <game> --candidate=<bot> --baseline=<bot>`
  (`src/sim/arena.ts`, `bin/arena.ts`): a duplicate-format A/B. Each deal is
  played with the candidate in a seat (a pair of seats in a partnership game)
  against baseline opponents, and again with the baseline in that seat on the
  same cards and RNG streams; the per-seat paired difference in relative hand
  score is the measurement. Sequential stopping at 3 SE (stricter than 95 %
  because it looks after every batch of 25 deals), 50–1,000 deals, verdict
  keep / revert / no-difference, exit 1 on revert. Measured on 300 deals with
  a 15 %-noisy Tactician as the candidate, pairing shrinks the standard error
  2.2–3.8× (Spades 2.2, Hearts 2.4, Oh Hell 2.6, Whist 3.8): 5–15× fewer deals
  for the same confidence.
- `--baseline-ref=<git ref>` loads the baseline bot from another commit
  through a temporary `git worktree`, so a bot change can be A/B'd against
  itself before the change. `--log` appends to the new append-only
  `lab/bot-experiments.md`, seeded with the three dead ends from the 2.x
  decisions log.
- First readings: in Sloppy Seconds the Specialist is indistinguishable from
  the Tactician over 1,000 deals (+0.017 ± 0.055), though both clearly beat
  Random; the Specialist's two-suit commitment, its only difference, is not
  yet earning its place. A Tactician that plays a random card 15 % of the
  time is not detectably weaker in Spades or Oh Hell over 300 deals (it is
  in Whist and Hearts). The Lab's large Random-to-Tactician gap in those two
  games is then probably mostly bidding, since Random also bids at random;
  unconfirmed.
- Tests: `tests/arena.test.ts` (relative score for plain, low-score and
  partnership games; a bot against itself is exactly zero; revert and keep
  verdicts; two seatings per deal in Euchre; determinism).

### Added — the Playtest Lab (W2, 2026-12-04)

- **`npm run lab`** measures game health per game with bots as players
  (`src/sim/lab.ts`, `bin/lab.ts`): skill (Random, Tactician, Forecaster,
  optionally the Strategist, each against three Tacticians, seat rotated),
  luck (do noisy replays of one deal go to the same seat), seat edge by
  position from the dealer, forced and consequential plays, and match shape
  (length, lead changes, comebacks, wire-to-wire, margin). Each number has
  its n and standard error. Baselines for all ten games in `lab/baselines/`;
  `--check` fails on a move beyond 3 combined SEs and runs weekly in CI
  beside the bench gate (`lab-check`, reported by `bench-gate-report`).
- **What the first run says** (field: four Tacticians): in Sloppy Seconds
  the Tactician wins no more hands than Random (22.1% vs 21.7%; the
  Forecaster 46.9%); in Diminishing Whist the skill spread is 4.3 points and
  65.8% of deals go to the same seat on every replay; Euchre's dealer side
  wins 68% of hands, 44% of its plays are forced and 8.9% consequential, and
  a Forecaster pair wins 45.8% against Tacticians; Wizard matches end with a
  49%-of-target margin. Recorded, not yet acted on.
- Tests: `tests/lab.test.ts` (14).

### Changed — one headless game loop (W1, 2026-12-04)

- **`src/sim/runner.ts` is the one place bots play each other.** `actorOf`,
  `standardRngPool`, `playHand` and `playMatch` replace the separate loops in
  the bench, the test fixtures and the in-app tournament. The bench moved
  over bit for bit (the legacy N=100 table and a Bridge gate run are
  identical before and after), so no baseline moved.
- **Matches are real matches.** The fixtures' `playMatch` and the in-app
  tournament dealt every hand as hand 1 of a fresh match: seat 0 always sat
  left of the dealer, Hearts always passed left and Diminishing Whist only
  dealt 7 cards (GAME_RULES_AUDIT note 31, ROADMAP 7). Now the dealer
  rotates and the hand number advances; a tournament run is a sequence of
  real matches, its stats still per hand. The old numbers flattered some
  bots: Diminishing Whist Tactician vs Random fell from 90% to 43% of matches,
  Whist from 87% to 77%, the Whist Forecaster vs Random from 70% to 53%
  (0.40–0.63 over four seeds), so that bar moves from 45% to 35%, under every
  observed value. The Strategist (80 iterations) vs three Tacticians in Whist
  was "~100%" of matches; over real matches it is 0.40–0.53 (30 matches, five
  seeds), so that test plays 30 matches, not 8 (which spread 0.25–0.50), with
  a 35% bar. The `botStrength` comments and README table carry the new
  measurements.
- **Golden trajectories re-recorded on purpose:** the forty `tournament …`
  rows (real match order and the standard RNG pool); every other row is
  unchanged. Tests: `tests/runner.test.ts` (new: whose turn, the pool's
  seeding, dealer rotation, Hearts' pass rotation and the 7→1 cycle in order,
  the target, determinism, the hand cap), `botTrajectory`, `botStrength`.

### Fixed — signals that were quietly off (W0, 2026-12-04)

- **The weekly bench gate reports every run that does not pass.** As one
  job it took 22–32 min on a hosted runner and hit its 45-minute timeout on
  5 of 9 weekly runs (2026-10-03 to 11-21); a cancelled job skipped the
  `if: failure()` issue step, so nothing was reported. The gate now runs as
  one job per game (`--only=<Game>:`, slowest ~10 min) and a
  `bench-gate-report` job that runs after all of them and opens or updates
  the tracking issue on any failure, timeout, cancellation or missing
  result. CLAUDE.md and README no longer quote a single ~10 min figure for CI.
- **Diminishing Whist and Euchre are measured.** Neither had a bench row or
  a strength test, so a bot change could weaken them unnoticed. Four gate
  rows (Tactician vs Random, Forecaster vs Tactician per game; Euchre's as
  partnership rows), recorded 2026-12-04 at the gate's configuration;
  Diminishing Whist deals hand numbers uniformly over its 7→1 cycle (new
  `handCycle` row option; every other row is bit-for-bit unchanged). The
  baselines record two weaknesses as they stand: a Euchre Forecaster pair
  wins 44.3% against a Tactician pair, and the Diminishing Whist Forecaster
  is level with the Tactician (25.9%). Tests: two `botStrength` cases.
- **Bots wait while the welcome modal is open.** They used to play the
  opening cards behind it, so a first-time visitor who picked a game was
  warned "your current match will be discarded" and offered "Switch to …".
  Test: `e2e/smoke.spec.ts` (fails on the old build).
- **The picker's "coming next" no longer lists Euchre.** The teaser is now
  `COMING_NEXT` in `gameCatalog.tsx`, and `tests/ui/gameCatalog.test.ts`
  fails if it names a shipped game.

## 3.0.0 — 2026-10-02

The hardening release: remote play that survives real people, and the
evidence that it does.

- **Remote play:** the beats the local engine imposes (a pause on the
  resolved trick, a readable hand summary); spectator links; Durable Object
  persistence and hibernation (a Worker restart or an eviction no longer
  drops a live table); seat presence with a 90 s grace and a stand-in bot for
  an absent seat (the table waits instead when nobody else is there); leave /
  abandon / rematch and a per-room identity; seat names; a reconnect that
  never gives up and stops only when another tab takes the seat or the match
  is over; a keepalive that notices a dead socket; an escape from a room that
  no longer exists.
- **UI:** a phone layout (portrait and sideways), failure states with a way
  forward, copy-diagnostics and a report-a-problem link, bots off the main
  thread, and a tester kit (`docs/TESTING.md`).
- **Worker:** locked down (origin allowlist, per-IP and per-socket limits,
  structured logs, an admin purge) and deployed from a tag.
- **Tests and CI:** honest e2e, a fast/slow tier, a mobile Playwright project
  and a remote-play spec, a bench gate on three seeds, coverage floors.
- **Toolchain:** ESLint 10, Vite 8, Vitest 5, React 19, Tailwind 4,
  TypeScript 7, zod 4, Node 22/24.
- **Content folded in before the tag:** a partner-aware Spades Tactician and
  a bag-charged search-bot reward; the card-ranking seam and **Euchre** as the
  tenth game (wire v4, a bump that costs nothing before the first
  deployment); a live sandbag counter.

**Release process.** By the owner's decision of 2026-10-02 the tag precedes
the beta: gate 3 (four devices on a deployed origin) and the testing cycle
run on 3.0.0 as released, and their fixes ship as 3.0.x. The review behind
the release is `V3_HARDENING_PLAN.md`; the readiness review and its gates,
`V3_RELEASE_READINESS.md`.

### Fixed — the test programme's loose ends (2026-10-02)

- **An old browser is told to reload.** The Worker answered a handshake at
  another wire version with a bare `1003` close, which the browser retried
  forever; it now sends `error wire-version-mismatch` first, like `WsServer`,
  so the "reload" banner appears after every deploy that bumps the wire
  version and every rollback across one. Test: `worker/matchRoom.test.ts`.
- **A finished match is one log line.** `match-over` is logged when a match
  plays out, so the weekly tally can count completed matches (an `abandon`
  already had its own line). Test: `worker/matchRoom.test.ts`.
- **The connection-details panel shows the player tag, not the key.** The
  raw player id — the only key to a seat — no longer appears on screen, so a
  screenshot of the panel leaks nothing; the diagnostics block never carried
  it.
- **The end-of-match line names the seat** ("Match ended early by Zoë.")
  instead of "Seat 2" when a name is set, like the rest of the table. Test:
  `ui/remoteApp.test.tsx`.
- **The documents, reviewed for the four Cs** (clear, concise, correct,
  complete) against the code, with the tester kit first: `docs/TESTING.md`
  is rewritten around what the UI does (a three-friend table has no bots and
  deals when the fourth sits; the watch link exists only before the deal; a
  second tab and a second browser are different cases; the remote script is
  runnable in order, with a regroup after "play again" and the lone-player
  case from the Network tab; a host section with the release order, a
  severity scale, pass/fail rules, the stall definition, the log line behind
  each tally column and a browser matrix). `docs/RUNBOOK.md` gains a complete
  first-deploy list (the workers.dev subdomain, the token, `DEPLOY_ENABLED`
  before the tag, the admin token after the first deploy), HTTP/1.1 curl
  checks, the tally procedure and the missing close codes. STAGE3_PROTOCOL
  carries wire v4 and the error codes as the server applies them; ROADMAP,
  the hardening plan and the readiness review agree on one order to the tag;
  README, the quickstart and the templates match the registry and the
  scripts; the historical plans carry banners.

### Added — a live sandbag counter (ROADMAP 7)

- **Spades shows the bags as they pile up.** A `BagsBadge` in the score
  column reads the running per-team count from `MatchState.aux.bags` (zeros
  on the first hand, before the accumulator exists), names each pair, turns
  the count red within two bags of the next −100, and says the rule
  (10 = −100). The hand summary's count is unchanged. Tests:
  `ui/components.test.tsx` (the badge's counts, names, the warning colour and
  the rule line; the sidebar shows it for Spades from the deal and not for a
  game without partnerships).

### Added — Euchre (ROADMAP 6, part 2; wire v4)

- **Euchre is the tenth game.** 24 cards (9 to ace), five each, partnerships
  (0,2) vs (1,3), the top of the kitty turned up. Trump is made in a new
  engine phase, `trumpSelection`, that `applyMove` orchestrates generically
  from `modules/trumpSelection.ts` (the legal set every driver and the picker
  share, like `modules/auction` for Bridge): round one, from the dealer's
  left, `orderUp` (its suit is trump; the dealer takes the card — six in hand
  — and must `discard` one, the turned card included) or `pass`; four passes
  turn it down (`trump.ineligible`) and round two lets each seat `name` any
  other suit or pass, except the dealer, who must name — "stick the dealer",
  because `applyMove` has no PRNG and a redeal is not expressible. The turned
  card is `trump.flippedCard` throughout (public; `flippedCardHolder` is the
  dealer while it sits in their hand, so a wire-fed bot's determinization
  seats it, and a discarded turned card is out of every unseen pool). The
  maker is stamped on the hand (`HandState.maker`, public) and the bower
  ranking (`modules/bowers.ts`, `GameDef.ranking`) drives following and
  winning. Scoring: the makers score 1 for three or four tricks, 2 for a
  march; fewer than three and the defenders score 2. First team to 10 (5 and
  15 as presets). Not in v1: going alone (it fights the fixed four seats),
  bot chatter for the calls, and the bots' table memory — it still counts
  the left bower in its printed suit and assumes 13 cards a suit, so on the
  24-card deck the Tactician overestimates the trumps still out and plays its
  winners a little more conservatively than it should (a follow-up; play is
  legal and the goldens pin it).
- **Bots.** `BotStrategy.chooseTrumpCall` (driver default: pass, or the
  forced call, `fallbackTrumpCall`). The Tactician orders up or names on
  "two trumps and an off-ace" (trumps with bowers plus half a point per
  off-suit ace, at 2.5; the dealer's side counts the turned card), a stuck
  dealer names its best suit, and the discard is the lowest off-suit card
  keeping a lone ace; Forecaster, Strategist and Specialist share it; Random
  picks uniformly among the legal calls; the Saboteur takes the driver
  default. The simulator drives the phase with the default.
- **Wire v4.** The `trumpSelection` phase kind on every view (public,
  projected verbatim), the `trumpCall` move (validated strictly by the
  schema), and `maker` on the views (additive). No v3 → v4 shim: a v3 client
  has no rendering for the phase, so the handshake says reload, as for v2 →
  v3 (`STAGE3_PROTOCOL.md` "Versioning").
- **UI.** A `TrumpPicker` beside the table for the human's call (order up /
  pass; the four suits with the turned-down one greyed and "dealer must
  name" when stuck; the six cards to discard), the hand fan visible during
  the selection, the catalog entry and concept cards, the hot-seat handoff,
  the replay recorder's progress ordinal and persistence's phase shape all
  know the phase.
- Tests: `euchre.test.ts` (new, 18: the deal and the turned card; order up,
  the pick-up, the discard and the turned card discarded; out-of-turn and
  wrong-round calls rejected; the turn-down, naming, stick the dealer; the
  bower table and the left bower following trump through `legalMoves`; the
  outcome table, both partners paid, euchred; every bot-played hand pays one
  team and a match to 10 ends; the Tactician's order-up, pass and discard;
  every bot's call legal from every selection state; the phase and maker
  projected and reconstructed for seats and spectators; the schema),
  `ui/trumpPicker.test.tsx` (new: each state's controls and the call each
  button submits), the smoke suite (every bot × Euchre × 25 hands),
  `botTrajectory.test.ts` (eleven Euchre rows recorded; every other row
  unchanged), `wire/pushSize.test.ts` (Euchre's measured max).

### Added — the card-ranking seam (ROADMAP 6, part 1: no behaviour change)

- **`GameDef.ranking`** (`CardRanking`: `effectiveSuit(card, trump)` and
  `rankValue(card, trump)`) decides which suit a card follows and wins as and
  how cards rank inside a suit — the one seam Euchre's bowers need, where the
  jack of the same colour as trump counts as trump and both bowers outrank
  the ace. `STANDARD_RANKING` (the printed suit and rank) is the default:
  `determineWinner`, `effectiveLeadSuit`, `nextLeadSuit` and `wouldWin` take
  the ranking as a trailing optional argument, the engine stores a led card's
  effective suit as the trick's lead and resolves the trick by the def's
  ranking, `mustFollowLeadWith(ranking)` is the follow-suit rule
  (`mustFollowLead` is the standard one, unchanged), and the Tactician's
  trick play reads trump membership and in-suit order through it. Every
  existing game is byte-identical: the golden trajectories are unchanged and
  the seam test runs a frozen copy of the pre-seam resolution against the
  new one on 3000 random tricks from both decks. Not in this part: the bots'
  table memory still counts trumps by printed suit (the Euchre game PR owns
  that with its bidding phase).
- Tests: `cardRanking.test.ts` (new: a Euchre-shaped bower ranking through
  `determineWinner`, `nextLeadSuit`, `effectiveLeadSuit`, `wouldWin`,
  `mustFollowLeadWith` and an engine-resolved trick; the frozen-copy
  differential; every game plays identically with `STANDARD_RANKING` named).

### Changed — a partner-aware Spades Tactician (ROADMAP 5)

- **The Tactician plays for its team in games that declare `partnerships`.**
  Bidding (per-seat bids, Spades): nil on a hand with nothing to win (no
  likely trick, at most three low trumps), never into a partner who already
  bid nil; otherwise a team-aware count — a little under the raw estimate
  (an over-bid costs 20 × the bid, an under-bid one bag), one more when
  covering a partner's nil, and never past what the pair can take once
  partner's bid is on the table. Play: cover partner's nil (lead high, win as
  high as possible before them, overtake a trick they are unluckily winning
  instead of trusting it), and once the team contract is made duck every
  trick that would only be a bag — unless the opponents can still be set,
  when a trick taken from them (−10 × their bid) outweighs a bag.
  `src/bots/partnership.ts` (new) reads both contracts off the table;
  `makeTactician({ partnerAware })` builds the variant, `tacticianBot` is the
  partner-aware one, and the solitaire games are untouched (their golden
  trajectories are unchanged). Measured over 40-match samples at three seeds:
  the new pair beats the old pair 64-73 % of the time (combined over both
  seatings), and both pairs beat a Random pair every time.
- **Bridge is unchanged.** A "second hand low" default for the Tactician was
  tried and measured neutral over 400 Tactician-pair matches (0.517 vs 0.520:
  the seating effect alone), so it was not kept; the PIMC solver is the
  Bridge card player that matters, and the server's fill bots defer to the
  bidder for the auction as before.
- Tests: `spadesPartnerBot.test.ts` (new: both contracts and the "can they
  still be set" flag; nil and never-into-a-nil; the pair cap; one more for a
  nil cover and a little under otherwise; Oh Hell bids identical with the
  option off; covering a nil by lead, by winning high, by overtaking; ducking
  once made vs contesting while the opponents can be set; Bridge identical),
  `botStrength.test.ts` (two Spades partnership rows on `teamWinShare`, a new
  fixture helper), `botTrajectory.test.ts` (the eight Spades rows re-recorded
  on purpose; every other row unchanged).
- **The bench ladder has a Spades row.** `bench/empirical-ladder.ts` seats a
  partner (`Row.partner`, seat 2) beside seat 0 and credits a partnership win
  to the pair, so "Spades: Tactician vs Random" measures the Tactician pair
  against a Random pair by per-hand team win share. The Stage 1 artifact
  published no Spades target, so the row's target is its own baseline,
  recorded 2026-09-30 at the gate's N, seeds and budget: 94.9 % pooled, 95 %
  CI [93.8, 96.0], per seed 95.4 / 94.2 / 95.2. The other eighteen rows
  reproduce their 2026-09-27 baselines bit-for-bit (the change is gated to
  games that declare `partnerships`).
- **The search bots' Spades reward charges every bag its expected cost.**
  `spadesSeatReward` (`src/modules/scoring.ts`, wired through
  `botHints.seatReward`) is the hand score minus 10 per bag the seat's team
  took this hand — the sandbag penalty spread over its threshold — so an
  overtrick is worth −9 net to Forecaster / Strategist rather than +1 (audit
  note 34). It stays hand-local (the reward never reads the match's running
  count) and the reward range constants are unchanged (the charge fits inside
  the documented span). A separate commit so its effect is attributable, and
  at match level it is large: over 80 Forecaster-pair matches to 500 (40 per
  seating, fixed seeds, the same bot with the old reward in its context for
  the other pair), the pair on the charged reward won 87.5 % and 82.5 % of
  them, by 325 and 252 points a match on average over about nine hands. The
  per-hand bag count itself barely moves over 40 hands (4.63 → 4.50), so the
  points come through the bids and the sandbag penalty the other pair keeps
  paying rather than a visible drop in bags; the mechanism was not decomposed
  further. Tests: `spadesReward.test.ts` (new: the
  formula and its zero before scoring; `terminalReward` stays within
  `[0, scale]` and equals the charged score plus the shift on hands that did
  take bags). No golden trajectory uses a search bot on Spades, so the goldens
  are unchanged.

### Docs — before the first deploy (V3_RELEASE_READINESS gate 3 groundwork)

- `docs/RUNBOOK.md` opens with "Before the first deploy": the setup order
  (STAGE3_PROTOCOL's four steps plus `ADMIN_TOKEN` per environment), what was
  rehearsed without an account (both environments' `wrangler deploy
  --dry-run` with the workflow's `--var`s; the UI build with a
  `VITE_LOBBY_URL` under budget) and the gate 3.2 checks as `curl` commands
  (`/healthz`, a foreign `Origin` → 403, an unissued room → 404, create-match,
  the tail), then the four-device script and the tally (run on the released
  3.0.0, since the tag now comes first).

### Added — seat names (V3_RELEASE_READINESS R23)

- **The others read your name, not "Seat 2".** An additive wire field:
  every `welcome` / `state` carries `seatNames` beside `presence` (a
  sanitized display name per seat, null for an unnamed human, a bot and an
  empty seat; public, never an id), and `rejoin` takes `displayName` like
  `join` does. The server keeps a name for as long as the seat binding (a
  mid-match `leave` leaves it for the stand-in; a `leave` that frees the seat
  drops it), carries it in the snapshot (an older snapshot restores unnamed),
  and pushes a rename to the table like a presence change. Names are
  sanitized on both ends (`src/wire/displayName.ts`: control and format
  characters stripped — a zero-width joiner cannot impersonate a name —
  whitespace collapsed, trimmed, capped at 64).
- **Where you set it.** Settings → Network → **Your name** (persisted as
  `remoteName`), the **Play online** block (beside the friends chips), and
  the waiting panel of a remote table (**set name** / **rename**), which also
  lists who has arrived by name. A change while seated re-sends the handshake
  with the new name — no reconnect — and the table sees it at once. On the
  felt the other seats read by name where there is one, "Seat N" where there
  is none, and "You" for yourself.
- Tests: `server/seatNames.test.ts` (new: the welcome and the pushes, a
  spectator, fill bots unnamed, sanitizing, rename by rejoin and by a bound
  join, leave before the deal vs mid-match, the snapshot round-trip and a
  legacy snapshot), `wire/displayName.test.ts` (new), `wire/schema.test.ts`
  (the tuple, the cap, rejoin's name), `ui/seatNames.test.tsx` (new: names on
  the felt and a rename push; the saved name on join; the waiting panel's
  form re-sends the handshake without a reconnect; the Network field),
  `ui/remoteView.test.ts`, `persistence.test.ts`, and `e2e/remote.spec.ts`
  (the spectator sees the player's name after it is set in Settings).

### Tests — the environment lying to the code (V3_RELEASE_READINESS §5)

The readiness review's testing strategy, audited on 2026-09-30: items 5
(timing against a same-run baseline) and 6 (the coverage ratchet, `worker/src`
included) were already in the tree; 1 (a socket that swallows pings or never
closes) and 2 (a hibernated room with a stand-in, a leave in flight) are what
gate 2's transport and Durable Object tests exercise. The three that were
missing:

- **Hostile-but-valid moves through the reducer (§5.3).**
  `tests/server/hostileMoves.test.ts` (new) replays the engine-hardening cases
  through `InProcessServer.handle` with four passive recorder seats: a forged
  suit/rank on a real id is played as the real card and every seat sees the
  real card; an unknown id, another seat's card, a duplicated pass and a
  fractional or NaN bid are `illegal-move` to the sender only, with the `seq`
  echoed and no frame to any other seat; a play naming another seat, out of
  turn or in the wrong phase is `not-your-turn`; a forged pass is canonicalized
  (the sender sees their real cards, the others see `committed`); after a
  rejection the next seq goes through.
- **Two tabs on one invite (§5.4, R1).** `e2e/remote.spec.ts`: a second tab
  of the same browser takes the seat with the same hand, the first stops with
  "open in another tab or app on this device" and does not fight back over
  three seconds, and **take over here** brings the seat back to it.
- **A socket that dies without a close frame (§5.4, R2).** The e2e room
  server gains `POST /__mute`: every socket of a room goes silent without
  closing (no keepalive answer, no pushes, no reads), the way a phone's
  connection dies when it sleeps through the server's close. The spec fires a
  `visibilitychange`, and the browser notices within `KEEPALIVE_TIMEOUT_MS`,
  reconnects on a fresh socket and plays a card through it.
- `tests/ui/mockWebSocket.ts`: `simulateClose(code, reason)` delivers a late
  close with any code; its silence on keepalives is the swallowed-ping dial.
- The PR template's checklist names the bench gate for `src/bots` and
  `src/games` changes (§5.7).

### Added — the tester kit and a report-a-problem link (V3_RELEASE_READINESS gate 4)

- **`docs/TESTING.md` (G1).** Where the game is, what to expect, the 20-minute
  solo checklist (moved out of README so it has one home), the 30-minute
  four-device remote script — the plan's §8 steps plus the readiness review's
  three: the invite opened twice on one phone (R1), a phone backgrounded with
  the socket alive (R2), a lone player backgrounded (R4) — with a results
  table for gate 3's run, how to report, and the host's cadence, weekly tally
  and beta exit checklist (G3, G4). The Welcome picker links it ("read the
  tester guide").
- **Report a problem (G2).** `ui/data/reportProblem.ts` builds a new-issue URL
  with the bug-report template's sections and the diagnostics block already
  filled in — the same text **copy diagnostics** produces, so the build, the
  mode, the room and the player *tag* (never the id) arrive with every report.
  `ReportButton` sits beside **copy diagnostics** in Settings → Rules, under
  a remote table's **connection details**, and on the crash screen (with the
  error as the title). The link's address is built at click time and followed
  as an ordinary new-tab navigation, so no popup blocker gets a say and no
  backend or analytics is involved.
- **Doc reconciliation (4.1).** The 40 drift rows of the readiness review's
  §3.4: wire v3 in README; the shipped-lists in README and ROADMAP; the test
  inventory (101 files / 1071 tests; nine specs; the 20-match Forecaster row);
  hibernation in `wrangler.toml`, `MatchRoom.ts` and the 3b entry below;
  `ownPass` and `presence` in STAGE3_PROTOCOL; the QUICKSTART's
  `.gitattributes`, script list and spec list; the UI README's dialog, card
  and file rows; the bench-gate comment in `tests/botStrength.test.ts`; A1, A3,
  G1, G2, G5 and §6 annotated in `V3_HARDENING_PLAN.md`; the Hosting bullet
  removed from ROADMAP 8 (`deploy.yml` deploys Pages). `npm test`'s timing has
  one home (CLAUDE.md) and the manual checklists one (`docs/TESTING.md`).
- **Worker: wrangler 4.144.0** (lockfile only, within `^4.140.0`): the
  `audit` job went red on 2026-09-30 when new undici advisories
  (GHSA-3wwx-pv8p-q78v and nine more) landed on the miniflare that wrangler
  4.140 bundles; 4.144 carries the patched miniflare / undici 7.29.1.
- Tests: `ui/reportProblem.test.ts` (new: the URL, the template sections, the
  verbatim block, the title, the cap), `ui/localUx.test.tsx` (the crash
  screen's report link carries the error; the Welcome picker links the tester
  guide), `ui/remoteAppUx.test.tsx` (the remote report link carries the player
  tag, never the id).

### Fixed — the browser survives a second tab, a sleeping phone and a dead room (V3_RELEASE_READINESS gate 2, browser half)

- **A second tab no longer fights the first (R1).** Every server closes the
  socket a reconnect replaces with `4000 'superseded by reconnect'`; the
  browser transport treated that like any drop and reconnected, which
  superseded the other tab, which reconnected, every 250 ms for as long as
  both lived — and burned the household's upgrade budget doing it. The
  close code is now terminal (`SUPERSEDED_CLOSE_CODE`): the transport stops
  with `lastClose` saying why, the banner reads "This table is open in
  another tab or app on this device", and only **take over here** reconnects
  (`reconnectNow`), superseding the other tab on purpose. The Worker's upgrade
  limiter is keyed on IP *and* room, so a storm on one table can no longer
  lock a household out of every other table for the rest of the minute.
- **A socket that says open but is dead is noticed (R2).** The 45 s keepalive
  now expects an answer: nothing back within `KEEPALIVE_TIMEOUT_MS` (10 s)
  drops the socket into the reconnect loop, and any inbound frame proves it
  alive, not only the `pong`. A tab coming back to the foreground sends a
  keepalive at once. Before, a phone that slept kept a "live" pill for
  minutes while every tap went into the void and the seat only turned
  `away` after the Worker's 10-minute sweep.
- **A room that never answers has a way out (R6).** After
  `DEAD_ROOM_ATTEMPTS` (4) first connects with no welcome — a room purged
  after a day, a wrong address — the banner says the table isn't reachable
  and offers **keep trying** and **start a new table** (back to local play,
  the room forgotten). A room that answered once is a reconnect, never
  "unreachable".
- **Phones (R13–R20).** `loadState()` / `saveState()` survive a
  `localStorage` getter that throws (site data blocked: a white page before
  the error boundary existed). The crash screen gains a plain **Reload** that
  keeps the saved match. A phone held sideways gets the phone layout (the
  breakpoints are by width *or* by height under 520 px), and when it is also
  wide the side panels flank the trick area so the whole trick is above the
  docked fan at 844 × 390. `touch-action:
  manipulation` on every control, so a fast second tap plays a card instead
  of zooming. On a phone the session controls fold into one **session** menu
  in the header (`useMediaQuery`, one copy in the DOM), so the felt stays on
  screen above the fan. Eleven sub-44 px controls (the Network tab's pickers
  and create button, the intro's back / Full rules / Begin, the observation
  panel's buttons, the tournament summary's) are 44 px tall. "This table is
  full" says what to do when the seat is held from another browser or app on
  the same device. The bot watchdog allows `BOT_PREPARE_WATCHDOG_MS` (30 s)
  while a lazy engine loads, so a slow phone on a slow network is a wait,
  not a stall. A `?seed=` match no longer overwrites the saved match.
- Not done here: seat names (R23) need the server to carry a name per seat,
  an additive wire field; a small cross-layer PR of its own — shipped later
  in this release (see "seat names" above).
- Tests: `ui/webSocketTransport.test.ts` (a 4000 close before and after the
  first open, any other code still reconnects, the keepalive deadline and
  what clears it, the foreground keepalive, `close()` disarms it),
  `ui/remoteAppRecovery.test.tsx` (the superseded banner and take-over, the
  unreachable banner and its way out, a room that answered once is never
  unreachable), `persistence.test.ts` (a throwing getter),
  `ui/robustness.test.tsx` (the reload button; the load budget),
  `worker/fetchHandler.test.ts` (another room is not limited),
  `e2e/mobile.spec.ts` (the trick area and the fan on screen together; a
  phone held sideways, all four cards of a trick above the fan),
  `e2e/remote.spec.ts` (a seeded Bridge deal where the browser is the dummy:
  the e2e room server takes `?seed=` on a room URL; a DOM recorder in the
  page keeps the evidence, since the bot declarer plays the whole hand out
  in about a second).

### Fixed — the table survives evictions, empty rooms and bot bugs (V3_RELEASE_READINESS gate 2, server half)

- **A stand-in survives an eviction (R3).** The room record carries
  `standIns`: the seats whose away grace had already run out — a stand-in
  playing, or a takeover waiting for an audience. A restore (a wake after
  hibernation, a deploy, the idle sweep) takes those seats over again on
  the first tick instead of arming a fresh 90 s grace for every absent
  human, so a quiet table between two bot moves no longer costs the other
  three another minute and a half after each eviction. The steward's
  `armAllAway(expired)` and `expiredAway()` carry it; the room persists on
  every takeover, stand-down and deferral, since the seat itself may not
  commit anything for a while. The e2e room server does the same across its
  simulated restart.
- **Nobody to play against: the table waits (R4, decided "pause").** A
  stand-in is only seated while someone else is at the table — another
  seated human with a transport attached, or a spectator
  (`InProcessServer.othersAtTable`). A lone human's three fill bots no
  longer play the match out to an empty room while they take a call: the
  grace still runs out and the seat reads `away`, the takeover is deferred
  (`stand-in-deferred` in the logs) and happens the moment someone arrives
  (the server's new `onAudienceChange`), or is cancelled by the player's
  return. A stand-in already playing keeps playing. A takeover now always
  runs from a timer (0 ms when due), never inside the server callback that
  made it due, so a mid-match `leave` seats its stand-in on the next tick.
- **`abandon` during a hand-summary hold reports the scored hand (R5).**
  The hold's deferred match holds the post-hand totals; `abandon` now ends
  the match on those — what a match reaching its target reports — while the
  felt keeps the scored hand and the deferred deal is never played. Before,
  the final `state` and `matchOver.finalScores` carried the totals from
  before the hand everyone had just watched being scored.
- **A bot's bug costs a move, never the table (R8).** `LocalClient` plays
  the phase's guaranteed-legal fallback when its strategy throws
  (`onBotError`), so the seat never goes silent; the paced bot sink guards
  its `receive`, so a throw past the strategy goes to `onError` and never
  into the server's broadcast loop; and `InProcessServer` isolates every
  sink during a broadcast — a throw is reported to the new `onSinkError`
  hook (the Worker logs it as `sink-threw`), or rethrown once every other
  sink has been served, so a commit is never half-announced.
- **Fill-bot ids stay in the Worker (R9).** The one log line that carried a
  bot's raw id (`bot-move-failed`) now carries its tag, and an upgrade whose
  `playerId` is one of the room's bot ids is refused with 403
  (`room-refused`, `reason: bot id`).
- **A socket whose player left is not re-attached on a wake (R10).** Its
  attachment is flagged `left`; a wake rebuilds the room from it but gives
  it no sink, so a stand-in is no longer stood down for nobody after a lost
  close frame; the socket's next `join` re-attaches it (K8 still holds).
  Left sockets count toward the player-socket cap and are closed by the
  idle sweep once silent, so an open-and-leave loop cannot hold sockets
  outside both.
- **A superseded socket is released (R1, server half).** The socket a
  reconnect replaces is marked released before its `4000` close, so a wake
  never re-attaches it and its late close never wakes the room.
- Tests: `server/seatSteward.test.ts` (the pause: a lone human's grace runs
  out with no takeover, a spectator or another human unblocks it, a return
  cancels a deferred takeover, a stand-in keeps playing when the audience
  leaves, `armAllAway(expired)` takes over on the next tick),
  `server/abandon.test.ts` (final scores and the felt after an abandon
  during a hold), `server/botErrors.test.ts` (the three nets),
  `worker/matchRoom.test.ts` (a stand-in across a wake, a lone player's
  seat deferred then taken over when a watcher arrives, a left socket not
  re-attached and re-joining later, a bot id refused, left sockets under
  the cap and swept, the superseded socket released),
  `server/snapshot.test.ts` (the PRNG-continuity case plays a short match:
  its bots send synchronously, one recursion level per move, and a full
  200-point match sat within reach of a worker thread's stack).

### Changed — tests and CI that report the truth (V3_RELEASE_READINESS gate 1)

- **The bot-worker e2e measures the page, not the runner (R24).**
  `e2e/botWorker.spec.ts` timed a Settings click with `Date.now()` around
  Playwright's `click()` and `toBeVisible()`, which spans CDP round trips and
  the assertion's polling steps (up to a second apart) on top of anything the
  page did; a shared runner took 1650 ms against a 1500 ms budget with the
  page idle, and `failOnFlakyTests` turned the retry into a red `main`. The
  page now stamps each tap itself, from the pointerdown's own timestamp to
  the first frame after the dialog is in the DOM, and the throttled open is
  budgeted against the unthrottled open measured in the same run (6× for the
  throttle, a 150 ms floor, plus one 200 ms frame). The main-thread stall
  total stays the primary assertion, unchanged.
- **Coverage covers the Worker and has floors (R26).** `npm run
  test:coverage` includes `worker/src` (95.0 % lines / 83.1 % branches when
  measured) and `vitest.config.ts` sets per-directory thresholds for lines and
  branches, each about two points under the 2026-09-28 measurement, so a
  regression fails the coverage job instead of an arbitrary bar. The floors
  are listed with their baselines in the config.
- **A nightly flake census.** `.github/workflows/e2e-repeat.yml` runs every
  Playwright test three times with no retries (nightly, or by dispatch with a
  chosen count) and `bin/e2e-flake-report.ts` tallies the JSON report into
  the job summary; when anything failed it opens or comments on a "Nightly
  e2e flake report" issue, as the bench gate does. The job is red only when
  no report was written. Tests: `tests/e2eFlakeReport.test.ts` (attempts per
  spec and project, skipped attempts ignored, retries counted, nested
  describe blocks, the Markdown, an empty report, a pipe in a title).
- **The smoke budget scales with instrumentation.** Under v8 coverage the
  smoke suite's slowest cases (Hearts and Sloppy Seconds × Forecaster) take
  ~57 s on the CI runner and up to ~100 s on a slower host, against a 90 s
  budget written for their ~29 s uninstrumented time; two runs in a row on
  that host timed both out.
  `vitest.config.ts` doubles the `slow` project's timeout when `--coverage`
  is on the command line, so the budget stays ≥ 3× the measured time in
  both modes. No assertion changed.
- The three-seed bench gate had its first run by hand on 2026-09-29 and
  passed on every row (R25).

### Docs — readiness review (2026-09-28)

- `V3_RELEASE_READINESS.md` measures this head (check, slow tier, coverage,
  Playwright, CI history), records what a fresh review of the shipped code
  found (R1–R30: the two-tab supersede loop, undetected half-open sockets,
  a stand-in reverting to a fresh grace on every wake, the solo-player
  takeover, `abandon` during a hold, the dead-room trap, phone polish, the
  wall-clock e2e assertion that turned `main` red, the unmeasured Worker
  coverage, and 40 doc-drift rows) and sequences the rest of 3.0.0 as four
  gates. No code changes.

### Added — remote pacing (ROADMAP 3a)

- **Server-side hand-summary pause.** `InProcessServer` takes
  `handSummaryMs`: a hand-ending move broadcasts the `scoring` state and holds
  it before the finalized match and the fresh deal go out one push later. The
  scoring push carries the *pre-hand* match (the engine's local shape), so
  clients project the post-hand totals with `finalizeHand` exactly as the
  local UI does; a concluded match never pauses. The next hand is dealt
  eagerly at the hand-ending move (the timer only commits + broadcasts), so
  the transition stays atomic and the RNG order is unchanged. Moves during the
  pause bounce as `not-your-turn`; rejoin returns the scoring view;
  `dispose()` cancels the timer. Absent the option (every in-process caller,
  test and demo) the transition stays synchronous. The Worker sets 6.5 s
  (≈5 s of summary after the final trick's hold).
- **Client-side trick hold.** `useRemoteMatch` applies a push that completes
  a trick, then holds for `trickHoldMs` (default 1.4 s, the local beat).
  Pushes during the hold are buffered, newest wins, and applied when it ends
  (which may start the next hold); `submit()` refuses during the hold and the
  widgets are disabled, so no move is built on a stale version. A
  re-handshake clears the hold. `RemoteApp` renders the resolved trick on the
  felt meanwhile and shows `HandSummaryModal` for a `scoring` push once the
  hold has run (projected through `finalizeHand` mid-match, read as-is at
  match end), with a Dismiss/Close button — the server advances on its own.
- **Spectator links.** Invite links take `&role=spectator` (`seated` is
  accepted as the explicit default; anything else is rejected); the Network
  tab and the waiting panel offer a second "spectator link", and a **Join as**
  picker persists as `settings.remoteRole`. Creating a match writes the room
  URL and the role in one settings write (two successive single-field setters
  each spread the same stale snapshot, and the second undid the first).

### Added — Worker state persistence (ROADMAP 3b)

- **A restarted room resumes where it was.** `InProcessServer` gains
  `snapshot()` / `InProcessServer.restore()` — plain JSON data covering
  match, hand, stateVersion, seat bindings, seq cursors, the PRNG state word
  and a hand-summary hold in progress (kept through `dispose()`, so a
  snapshot taken at teardown still carries the deferred deal; a snapshot with
  a mid-match scoring hand and no deferred deal is refused rather than
  restored as a room that can never advance) — and an `onCommit` hook fired
  after every committed change (a seat bound or freed, a move, the deferred
  deal; never a ping or a no-op `leave`). `MatchRoom` writes the room record
  to Durable Object storage on each commit and, on the first connection after
  a restart (deploy, runtime eviction, idle sweep), restores the server from
  it before serving: the bots re-seat under their original ids via `rejoin`
  (`fillSeatsWithBots` `resume`; the ids are minted up front with
  `mintBotIds` so the bots' own joins commit a complete record), and a
  returning browser's `join`/`rejoin` lands on the same hand, same cards,
  same turn, with `resumed: true`.
- **Deals never repeat.** `mulberry32` exposes its state word
  (`SeedablePRNG.state()`); the snapshot carries it, so a restored room deals
  the cards it would have dealt, never ones players already saw.
- **Record lifecycle.** The idle sweep (10 min of inbound silence) only
  releases the live room — sockets, bots, timers — and keeps the record so a
  returning player resumes; a room silent for 24 h is purged, judged from the
  record's own activity clock (refreshed on every commit, on each socket
  close, and at the sweep; a server-initiated close never counts). A
  concluded match is never persisted or restored — the room URL hosts a fresh
  match, as before — and a record the server can't restore is discarded and
  the room boots fresh instead of wedging. Hibernation remained future work
  at this point (the room's timers would need re-deriving on wake); it
  shipped later in this release — see "the Worker hibernates (D9)" below.

### Added — remote-mode Playwright spec (ROADMAP 3c)

- `e2e/remote.spec.ts`: an invite link seats a real browser at a bot-filled
  table, a card round-trips through the server, and the trick counter
  advances; a spectator link watches the same room without a seat. Backed by
  `bin/e2e-room-server.ts`, a Node stand-in for the Worker (same
  `/match/:gameId/:roomId/ws?playerId=` contract, one isolated room per test
  attempt, three server-side bots, a short hand-summary pause, the same
  socket-supersede rule as `MatchRoom`), started by `playwright.config.ts`
  alongside the preview server. `E2E_ROOM_PORT` moves all three off 8788.

### Changed — dependency refresh (ROADMAP 4)

- **Tooling.** ESLint 9.39 → 10.11 with `@eslint/js` 10 (flat config
  unchanged), typescript-eslint 8.59 → 8.70, Playwright 1.60 → 1.63, Testing
  Library patch bumps, `@types/node` 22 latest, tsx, ws. Worker: wrangler
  4.91 → 4.140 with `@cloudflare/workers-types` 5; the Node-only `ws`
  transports are excluded from the Worker's tsconfig (MatchRoom never imports
  them; the root project still typechecks them). GitHub Actions checkout /
  setup-node / upload-artifact to v5.
- **Runners.** Vite 5 → 8 (`@vitejs/plugin-react` 6), Vitest 2 → 5, jsdom
  25 → 30. `vitest.config.ts` moves from the removed `environmentMatchGlobs`
  to two `projects` — `engine` (node) and `ui` (jsdom) — and sets
  `testTimeout: 120 s` because Vitest 5 enforces the per-test timeout on
  synchronous tests too (the smoke cases run whole matches synchronously;
  assertions unchanged). `npm audit`: 12 findings → 0.
- **Node 20 retired.** jsdom 30 (undici 8) needs Node ≥ 22.22 and Node 20
  reached end-of-life in April 2026: the CI matrix is Node 22 and 24, and
  `package.json` declares `engines.node: ">=22.22.2"`.
- **React 18.3 → 19.3.** Two type-level changes were all the code needed
  (the global `JSX` namespace is gone, so `RemoteApp.tsx` imports it;
  `useRef<T>(null)` is a `RefObject<T | null>`, which `useFocusTrap` returns).
  React 19's runtime is ~24 KB gz larger than 18's, so `vite.config.ts`
  splits react, react-dom and scheduler into `vendor-react-*.js` (rolldown
  `codeSplitting`), cached across app deploys and budgeted at 75 KB gz; the
  main entry chunk is app code only (~51 KB gz, budget 65).
- **Tailwind 3.4 → 4.3** as the `@tailwindcss/vite` plugin: PostCSS config,
  autoprefixer and postcss are gone, and `tailwind.config.js` becomes an
  `@theme` block in `src/ui/styles/theme.css`. The official upgrade tool
  renamed utilities across 25 component files, all meaning-preserving
  (`rounded` → `rounded-sm`, `outline-none` → `outline-hidden`, `blur-sm` →
  `blur-xs`, `x-[var(--t-…)]` → `x-(--t-…)`); a base-layer rule keeps Tailwind v3's
  default border color. CSS chunk 4.6 → 6.6 KB gz of 8.
- **TypeScript 7** (the Go compiler; `tsc` only, no JS API) runs type
  checking and the engine build for all three projects via the npm alias
  `typescript-native`, called by path — root check ~3.5 s → ~0.6 s.
  `typescript` 5.9 → 6.0.3 stays installed for typescript-eslint's
  compiler-API needs alone; drop it once that project supports 7.
- **zod 3.25 → 4.6, via `zod/mini`.** The wire schemas move to zod 4's
  functional, tree-shakeable API (`z.int()`, `z.optional(x)`,
  `z.string().check(z.minLength(1))`) with no change to what they accept or
  reject. The classic zod 4 API would have cost ~26 KB gz in the browser's
  lazy remote chunk (zod 3: ~13); mini costs ~5.

### Fixed — remote play (ROADMAP → V3_HARDENING_PLAN B5/B6)

- **StrictMode-safe transport lifecycle (K4).** `RemoteApp` creates the
  `WebSocketRemoteTransport` inside the effect keyed on the socket URL and
  closes it in that effect's cleanup, rendering a `RemoteSession` (keyed on
  the URL) only once a transport exists. Before, the transport was built
  during render behind a ref and closed — terminally — in an unmount cleanup,
  so under React StrictMode the simulated unmount closed it, the remount never
  rebuilt it, and the hook's `open()` rejected: remote play was dead under
  `npm run dev` (the production preview, without StrictMode, never showed
  it). Now the simulated unmount closes an instance that never opened and the
  remount builds a fresh one; `close()` stays terminal. Tests:
  `ui/remoteAppStrictMode` (one live socket after a StrictMode mount, `join`
  after open, URL swap, unmount).
- **Reconnect that does not give up (K3).** `DEFAULT_RECONNECT_CONFIG` is
  `maxAttempts: Infinity` with the backoff capped at 15 s (it gave up after 8
  attempts, ~32 s, with no way back but a reload). The transport exposes
  `attempt` and `reconnectNow()`, and in a browser retries immediately on
  `window` `online` and on `visibilitychange` → visible while it is trying.
  `reconnectNow()` skips a pending backoff and also aborts a socket still
  CONNECTING (a network switch black-holes the in-flight socket until the
  browser's own connect timeout, which left the button and the wake events
  dead for tens of seconds) — at most once per attempt, so a burst of clicks
  or wake events cannot tear down every socket it spawns; the wake events
  additionally leave a socket alone for its first `WAKE_STALL_MS` (2 s),
  since browsers fire `online` late and a healthy handshake must not be
  restarted by it. `open()` during a reconnect joins the loop instead of
  spawning a second socket; a restart from `'error'` counts as attempt 1.
  The hook exposes `reconnectAttempt` / `reconnectNow`. `RemoteApp` shows a
  `ConnectionBanner` — "Reconnecting… (attempt n)" after a drop,
  "Connecting… (attempt n)" while a first connect keeps failing (a wrong
  address is no longer an endless spinner), "Connection lost" when a finite
  transport gives up — with **Reconnect now** wherever a retry is possible;
  makes the action dock inert while not connected (the pickers stay mounted,
  so a half-made Hearts pass survives a blip); and its 5 s in-flight fallback
  only runs while connected — a card sent just before a drop keeps the dock
  gated until the resumed welcome shows it applied or the fallback re-enables
  it, and the hook's queued move (submitted while the socket is down) is
  resolved only by the next welcome, never by that timer. Tests:
  `ui/webSocketTransport` (defaults pinned, 20 drops with the delay capped,
  `reconnectNow` during backoff / mid-attempt (once per attempt) / from
  error, `open()` during a reconnect, wake events including the stall
  threshold and an event burst), `ui/remoteAppConnection` (gate survives the
  outage, dock disabled, `rejoin` on the reopened socket, fallback fires only
  once connected), `ui/remoteAppConnectionLost` ("Connection lost" and its
  button with a one-shot transport), `ui/remoteAppStrictMode` (the button
  aborts a CONNECTING socket; the first-connect banner).
- **Role-aware re-handshake (K2).** On reopen a seated client sends `rejoin`;
  a spectator re-sends `spectate` (the server drops a spectator's
  subscription on disconnect, so `rejoin` bounced and a spectator could never
  come back). On `rejoin-failed` or `unknown-player` the hook resets its
  handshake refs — and the rendered board with them, so nothing can be
  submitted against the forgotten server's stateVersion while the fallback is
  in flight, and a refused fallback (`table-full`) shows the waiting panel,
  not a dead board — and re-sends the initial `join` / `spectate`, so a client
  is never stranded on a banner; a `join` for an id the server still has
  bound routes to rejoin server-side, so nothing is lost when it does. The
  fallback fires at most once per connection (re-armed by every `open` and
  every welcome), so a transport whose identity guard refuses the fallback's
  own `join` with the same code cannot make it loop; `RemoteApp` no longer
  shows these two codes as an error banner, since the hook answers them
  itself. Tests: `ui/remoteMatchReconnect` (rewritten against a bridged
  `InProcessServer` with bot-filled seats: seated drop → `rejoin` → resumed →
  play, spectator reconnect, `rejoin-failed` fallback against a fresh server,
  the board cleared before the fallback welcome, `table-full` on the
  fallback, `unknown-player`, the loop-breaker against a refusing transport,
  a queued move flushed on reconnect at the same version, transport swap).

### Added — seat presence and an away-seat steward (V3_HARDENING_PLAN B1/B2)

- **Every `welcome` and `state` says who is behind each seat.** A new
  optional `presence` tuple (`connected` / `away` / `bot` / `empty`, public,
  no ids) rides on both messages, and a change that only affects presence —
  a seat bound before the deal, a seated player's transport dropped or
  re-attached, a bot marked or unmarked — re-pushes `state` with an
  unchanged `stateVersion` (and no view before the deal). Additive within
  wire v2: the server-message schemas are shape-only and a client falls back
  to "no presence" from an older server. `InProcessServer` learns which ids
  are bot-driven from its hosts (`markBot` / `detachBot`; bot fill marks its
  bots before they join). In the UI the seat panels draw an **away** / **bot**
  chip, the felt's centre says "Seat 3 is away…" instead of "is playing…",
  and the waiting panel counts "N of 4 seated". Tests:
  `server/presence.test.ts`, `wire/schema.test.ts` (tuple validated, absent
  accepted), `ui/components.test.tsx` (the chips), `ui/remoteMatchReconnect`
  (the hook follows presence-only pushes even during a trick hold).
- **A closed laptop no longer stalls the table.** `src/server/seatSteward.ts`
  is the hosts' away-seat policy: when a seated human's socket drops, the
  seat waits a grace period (`MatchRoom`: 90 s — a locked phone, a network
  switch, a reload) and then a stand-in Tactician takes it **under the same
  `playerId`** — a paced `LocalClient` attaches as the seat's sink and
  `rejoin`s, no binding changes, the seat reads `bot`, and the other three
  keep playing. The player's next socket supersedes the stand-in before its
  own `rejoin` lands; a return inside the grace just cancels it. After a
  restart every human is away until they reconnect, so the steward is
  re-armed for all of them on restore. The Node `WsServer` runs the same
  steward when given `awayGraceMs`; the e2e room server uses an 8 s grace.
  The paced one-slot bot client is factored out of bot fill
  (`pacedBotClient`) so fill bots and stand-ins share it. Tests:
  `server/seatSteward.test.ts` (full grace with the seat away, takeover
  plays the seat, a return inside the grace, a return after the takeover —
  the stand-in never moves again — spectators / strangers / fill bots
  ignored, a silent re-attach is not taken over, `stop()`, restore +
  `armAllAway`, a concluded match gets no stand-in), `worker/matchRoom.test.ts`
  (a closed tab's seat gets a stand-in after `AWAY_GRACE_MS` and the
  reconnect takes it back; a restart re-arms the grace and a reconnect
  cancels it), `server/wsServer.test.ts` (the opt-in steward over a real
  socket: away, then bot-driven, then the player's `rejoin` on a fresh socket
  stands the bot down, with a second recorder seat holding the match still).
  Four existing test files that read "the first state push" or "every push"
  (`rejoin`, `spectator`, `wsServer`, the trick-hold recorder) now skip the
  presence-only pushes, and `LocalClient` no longer re-decides on a push at
  the version it already acted on (a presence-only push), as the protocol
  now requires.
- **Review fixes folded in before merge.** A broadcast reads presence per
  recipient, not once up front: the Worker's `MatchRoom` and the e2e room
  server call `disconnect()` from inside a sink whose send threw, and the
  seats after it were handed the tuple the loop started with (the dropped
  player still `connected`). A bot taking a seat is one push, not two (its
  `connect` no longer re-broadcasts a presence its mark already sent). A
  fill join that bounces `table-full` releases its mark and sink instead of
  leaving them in the room for good. The Node `WsServer` sends nothing to a
  socket that is not open, so the presence pushes a shutdown provokes no
  longer surface as `tx-error` traces. Tests: `server/presence.test.ts` (a
  sink that drops its player mid-broadcast; one push per takeover),
  `server/botFill.test.ts` (bounced ids leave nothing behind).

### Changed — repo hygiene and an engine clean-up (V3_HARDENING_PLAN A2/A4–A6, C5–C10)

- **License and repo files (A5).**
  - Trystero is now **MIT-licensed** (`LICENSE`, and `"license": "MIT"` in
    both package.json files).
  - `SECURITY.md` explains how to report a problem privately.
  - `.nvmrc` pins Node 22, and `.npmrc` sets `engine-strict=true`.
  - `.editorconfig` and `.gitattributes` normalise to LF.
  - A bug-report template has a place to paste diagnostics, and a PR
    template carries the pre-push checklist.
  - `artifact/legacy-tests/`, which nothing ran, is gone.
- **One pre-push command (A6).** `npm run check` runs typecheck, worker
  typecheck, lint, `test:fast` (the unit tests without the smoke suite),
  `ui:build` and `bundle:check`. CLAUDE.md and the README point at it.
- **One version (A4).** `worker/package.json` now tracks the root version
  (then 2.4.0). `tests/version.test.ts` fails if a bump forgets one of them.
- **Naming (A2).** Where the root docs and the CI comments meant the Stage 1
  artifact by "v3.0", they now say "the Stage 1 artifact (artifact v3.0)".
  STAGE2_PLAN has a naming note instead. The CHANGELOG heading was then
  `Unreleased (3.0.0)`.
- **Compaction (C5).**
  - Specialist reuses the Sloppy Seconds scorers instead of a copy of them.
  - `strainRank` is exported once.
  - `randomLegalCall` picks from `legalCalls`, in the same order, so it
    makes the same pick.
  - `GAMES` keeps its key types, so `GameId` is its keys. `ALL_GAMES` is
    derived from it, and `gameById` / `isGameId` replace four hand-rolled
    lookups.
  - `CROSS_TABLE` names the one supported partnership pairing where it was
    hard-wired.
  - Dead exports are gone, and the double-dummy oracle moved to
    `tests/oracles/`.
  - `unseededPrng` now lives in `src/ui/data/`, the one place `Math.random`
    is allowed, and `WsClient` takes an `rng` option or seeds one from Web
    Crypto.
  - **Breaking:** `unseededPrng` is no longer in the public barrel.
- **Fixed: prototype keys counted as game ids (C5).** Persistence checked
  game ids with `in GAMES`, which accepts `'toString'`, `'constructor'` and
  `'__proto__'`. The new lookups check the object's own keys only.
- **Comments that were wrong (C6).** The header comments in determinize,
  saboteur, tactician, spades, scoring (all nine stages), bridgeBidder and
  `LocalClient` now describe what the code does.
- **Guards (C7).**
  - `encodeCard` throws on a special suit instead of encoding garbage.
  - `dealHand` asserts that a hook-rule game's first bidder sits left of the
    dealer. That includes a def that opens bidding through its own
    `initialHandState`.
  - `memory.ts` documents its 13-card, 104-point assumption.
- **The viewer's own Hearts pass reaches the viewer (C9).**
  - `PlayerView.ownPass` carries the seat's own completed pass, and never
    another seat's.
  - `reconstruct` turns it back into a pass log holding only the viewer's
    entry, so a remote bot seats the cards it passed with their recipient,
    as a local bot does.
  - The field is additive and the server's view is not deep-validated, so
    there is no wire bump.
- **Faster hot paths (C10).**
  - `intersectLegalMoves` hands back a single rule unchanged. That was only
    behaviour-identical once Wizard's `mustFollowLeadOrSpecial` returned its
    cards in hand order like every other rule; the golden trajectories
    caught the difference.
  - `buildDeck` caches a frozen deck per config.
  - A single-rule `legalMoves` call went from 0.45 µs to 0.01 µs, and a
    Whist Strategist decision from about 24 ms to about 15 ms.
- **Tests (C8 and the rest).**
  - `diminishingWhist.test.ts`: a one-card hand is dealt and played through
    to scoring.
  - `engine.test.ts`: every branch where all four seats tie.
  - `wire/pushSize.test.ts`: every game's largest push stays under the
    64 KB cap. The largest measured is 8,030 bytes, and each game's is
    pinned.
  - `engineHardening.test.ts`: the hook-rule invariant.
  - `doubleDummy.test.ts`: special suits are refused.
  - `wire/view.test.ts`: `ownPass` is the viewer's own, it never leaks, and a
    remote bot's determinization seats the passed cards.
  - `legalMoves.test.ts`: every game's legal moves are a subset of the hand
    in hand order.
  - `deck.test.ts`: the deck cache.
  - `worker/routing.test.ts`: `gameById` refuses prototype keys.
  - The 99 golden bot trajectories are unchanged throughout.

### Tests — reconnects, the Worker handler, the local loop, determinism (V3_HARDENING_PLAN F1–F4)

- **Reconnects end to end (F1, T2).** `e2e/remote.spec.ts` now covers:
  - going offline mid-hand: the banner shows, and when the connection
    returns the browser has the same hand and it is still its turn;
  - a reload mid-match: the same seat and the same cards;
  - a room restart mid-hand. `bin/e2e-room-server.ts` gains
    `POST /__restart`, which works like a Worker restart: the snapshot goes
    through JSON, the sockets close 1012, and the room is restored with the
    bots resumed. The browser reconnects to the same hand and play goes on.
- **Offline is noticed at once.** The browser transport now drops an open
  socket on the window `offline` event, so the banner says so straight
  away. A dead socket can take tens of seconds to report its close, and
  under DevTools' offline emulation it never does. The `online` event that
  follows reconnects immediately (B5). Covered in
  `ui/webSocketTransport.test.ts`.
- **The Worker's edges (F2, T1).**
  - `worker/fetchHandler.test.ts` covers:
    - the CORS preflight with and without an allowlist, and under DEV_MODE;
    - which client address counts for rate limits: CF-Connecting-IP, else
      the first X-Forwarded-For hop, else one shared bucket;
    - the 400 for an over-long playerId;
    - the 404s for an unknown path or game;
    - the exact `/healthz` shape.
  - `worker/matchRoom.test.ts` covers:
    - a forged playerId: closed 1008 and not applied;
    - an oversize frame: 1009, measured in UTF-8 bytes;
    - an undecodable frame: 1003;
    - the supersede: the old socket's late close leaves the new one bound;
    - the alarm re-arming from an active socket's clock.
- **The local loop (F3, T1).**
  - `ui/localLoop.test.tsx` covers `useMatch` bot pacing, the trick hold,
    pause and step, reset and reseed, and `advance` to the next deal. It
    also covers `useSettings` round-trips, the keyboard paths through a
    card, the pass picker and the bid picker, and
    `<StrictMode><App/></StrictMode>`.
  - `e2e/local.spec.ts` covers the hot-seat hand-off, a settings round-trip
    across a reload, a tournament Run 10, the replay viewer, the hand
    summary to the next hand, and the match-end result. Bridge over remote
    is in `e2e/remote.spec.ts` and holds for whichever seat the browser
    gets.
- **Fixed: Esc was lost in the replay viewer.** After End disabled the
  focused "next" button, focus fell out of the dialog to `<body>` and Esc no
  longer reached it. `useDialog` now handles Esc on `document` for the
  topmost open dialog only, so the hand summary under the replay stays open.
  Covered in `ui/dialogs.test.tsx`. The Hearts pass picker's commit button
  also gains its 44 px height.
- **Determinism over wall-clock (F4, T3/T4).**
  - The 13 sleeps in `server/wsServer.test.ts` are now `vi.waitFor` on the
    thing waited for. The malformed-JSON case proves the bad frames were
    processed by a keepalive round trip, instead of waiting 100 ms.
  - `strategist.test.ts` counts iterations under a stepped clock, not
    milliseconds.
  - `testTimeout` drops from 120 s to 15 s. The smoke suite gets its own
    Vitest project with 90 s, and the slow files carry explicit budgets.
  - The `ui` project has `setupFiles`, so each file no longer imports
    `./setup.js`.
  - The bot-strength tests are documented as fixed-seed determinism checks.
    Forecaster plays 20 matches and must win at least 45%; it won 14/20.
    Bridge must score at least 1.2× and win at least 20 of 24 boards; it won
    24/24.
  - `npm test` takes about 115 s, up from about 100 s, because of the longer
    Forecaster sample.

### Changed — honest e2e, tiered CI, supply chain, lint everything (V3_HARDENING_PLAN F5–F9)

- **The Bridge e2e is deterministic (F5, T5).**
  - `e2e/bridge.spec.ts` plays `?seed=28`. On that seed the scripted human
    opens 1NT and becomes the declarer.
  - The spec used to deal at random and restart whenever the human ended up
    as the dummy, and failed about 1.7% of the time by design.
  - It now asserts that it plays at least two cards from the declarer's
    own hand and at least two from the dummy's. If a bot change ever moves
    the contract, the first assertion fails and says so.
  - In CI, Playwright fails a test that passes only on a retry
    (`failOnFlakyTests`), and writes the HTML report that the failure upload
    expects. The room server is never reused from another checkout.
- **Fixed: the light theme faded in from the night palette.**
  - The theme class was set by an effect, which runs after the first paint.
    So every `transition-colors` element faded from night to light over
    about 150 ms on load.
  - `failOnFlakyTests` exposed this on its first CI run: axe in the
    light-theme a11y spec sometimes measured mid-fade colours and failed
    once before passing on the retry.
  - `main.tsx` now puts the saved theme and reduced-motion classes on
    `<html>` before React renders.
  - `e2e/a11y.spec.ts` asserts that no colour transition is running when
    the picker appears. That assertion failed on the old code and passes now.
- **CodeQL on this repo:**
  - The job needs `actions: read`, which its first run lacked.
  - Results upload to code scanning only when the repository variable
    `CODE_SCANNING` is `true`. Code scanning isn't enabled on this private
    repo, and the upload failed the job.
  - The SARIF file is always kept as an artifact, and the job summary gives
    the number of findings.
- **Tiered suite (F6, T6).**
  - The six files that take most of `npm test` are in a Vitest project named
    `slow`, with a 90 s budget: smoke, botStrength, doubleDummyDifferential,
    bridgeBotStrength, strategist and doubleDummy.
  - `npm run test:fast` runs the `engine` and `ui` projects in about 40 s.
    `npm run test:slow` runs about 1m40s.
  - `npm test` still runs everything.
- **CI mechanics (F6, T7).**
  - The Node 22 + 24 matrix runs the fast tier. `slow-tests` runs once,
    alongside it.
  - Every job has `timeout-minutes`, and the workflow token is
    `contents: read`.
  - Only a PR run is cancelled by a newer push. A push to `main` or the
    weekly gate always finishes.
  - PR jobs skip the schedule trigger.
  - `@playwright/test` is pinned to 1.63.0. The e2e job caches
    `~/.cache/ms-playwright` keyed on that version: `install --with-deps` on
    a miss, `install-deps` on a hit.
- **Supply chain (F7, T7).**
  - `.github/dependabot.yml` updates root npm, `worker/` npm and GitHub
    Actions weekly, grouped by minor/patch. `@playwright/test` is limited to
    patch updates, since the browser cache is keyed on it.
  - `codeql.yml` runs CodeQL (JavaScript/TypeScript) over `src`,
    `worker/src` and `bin` on PRs, on pushes and weekly.
  - An advisory `audit` job runs `npm audit --audit-level=high` for both
    lockfiles.
  - `npm run test:coverage` (`@vitest/coverage-v8`) reports v8 coverage of
    `src/`. A `coverage` job on pushes to `main` uploads it as an artifact
    and writes the totals to the job summary. It only runs on `main`
    because, instrumented, the suite takes about 5 minutes.
  - The first measurement is 87.7% of lines, 85.0% of statements, 81.9% of
    functions and 75.3% of branches. Thresholds come later, from that
    baseline.
  - The deploy workflow already shipped with D1.
- **Lint everything that ships (F8, T8).**
  - `npm run lint` now also covers `e2e/`, `worker/src` and the root config
    files.
  - `tsconfig.e2e.json` typechecks the Playwright specs and
    `playwright.config.ts` / `vite.config.ts` / `vitest.config.ts` as part
    of `npm run typecheck`. It found an `exactOptionalPropertyTypes` error
    in `workers:`.
  - Globals come from the `globals` package, per environment: Node for the
    engine, the browser for the UI, and service-worker plus Cloudflare for
    `worker/src`, where Node globals are switched off. `no-undef` still
    keeps the engine free of `window` and the Worker free of `process`.
  - `eslint-plugin-jsx-a11y`'s recommended rules apply to `src/ui` at error.
    The package declares ESLint ≤ 9 as a peer, so an `overrides` entry lets
    it run on 10.
  - Type-aware `no-floating-promises`, `no-misused-promises` and
    `switch-exhaustiveness-check` apply to `src/**` and `worker/src` via
    `projectService`.
  - Fixed findings:
    - the three modal backdrops are `role="presentation"`, since Escape is
      the keyboard path;
    - the tournament's `done.then` is explicitly `void`;
    - an inline `import()` type in an e2e spec;
    - a stale `/* global */` in a UI test.
- **A bench gate you can trust (F9, T9).**
  - The weekly gate used to be a single seed at N=300, which is a
    determinism check, not a statistical one. One row was 1.5pp from
    tripping, and the gate had failed unnoticed for months.
  - It now runs `npm run bench -- 500 --seeds=3 --strict --strategist=full
    --json bench-gate.json`:
    - it pools 1500 hands per row over seeds 17, 10000017 and 20000017;
    - a row fails when its recorded baseline lies outside the observed 95%
      interval (mean ± 1.96·s/√n over the pooled hands) by more than 3pp,
      or 18 points per board for Bridge.
  - The tolerance is about 2.6 standard errors. A change that should not
    affect strength fails the whole table about 3% of the time, and a real
    shift of 5–6pp is still caught.
  - The interval uses the per-hand standard error. The three-seed spread has
    only two degrees of freedom, so an interval built on it would be wide and
    noisy.
  - Every hand is seeded, so unchanged code reproduces the baselines
    (recorded 2026-09-27) exactly.
  - **New Bridge row:** Forecaster partners against Random partners, scored
    as net points per board. Win share would sit near 100% against random
    bidding.
  - The JSON result (schema `trystero-bench-gate/1`) is uploaded as an
    artifact. On a failure, `actions/github-script` opens a "Weekly bench
    gate failed" issue, or comments on the open one, with the failed rows
    and the table.
  - `workflow_dispatch` runs the gate by hand. It takes about 10 minutes on
    4 cores.
  - `--jobs`, `--only` and the old single-seed `--strict` keep working, and
    `npm run bench -- 100` prints the same numbers as before.
  - The README now says that both the gate and `knownDeltaPct` measure drift
    from a recorded baseline, not strength relative to the Stage 1 artifact.
  - Covered by `tests/bench-ladder-stats.test.ts`: the interval, the gate
    rule and the seed-overlap check.

### Changed — one bot driver, and no game-id branch in the bots (V3_HARDENING_PLAN C3/C4)

- **One driver (C4, K14/P2).** `chooseMoveForPhase(bot, ctx)` in
  `core/botMove.ts`, next to the fallback move, is now the only per-phase
  bot dispatch. Five copies used it before this change's refactor: the
  local UI loop (in-thread and in the bot worker), `LocalClient`,
  `tournament.ts`, `bench/empirical-ladder.ts` and `tests/fixtures.ts`. A
  bot that leaves a decision out now gets the same default in every driver:
  - with no `chooseBid`, the hook-aware fallback bid. Three drivers used a
    bare `0` there, which the engine rejects for the Oh Hell dealer; the
    tournament runner threw on it;
  - with no `chooseCall`, a random legal call. `randomCall` moved into core
    as `randomLegalCall` so core never imports the bots; `bots/random.ts`
    re-exports it;
  - with no `choosePass`, the first cards of the hand. The UI used to throw.
  - `bots/chooseMove.ts` (from E9) is gone.
- **The bid table is keyed on the deck (C3, K13).** The Tactician picks its
  Wizard weights for a deck with special cards (`def.deck.specials`) rather
  than for `defId === 'wizard'`. That was the last game-identity branch in
  the bots.
- **Behaviour is unchanged.** `tests/botTrajectory.test.ts` pins 99
  fixed-seed trajectories, recorded before either change: every game × four
  bot mixes through the fixtures, the tournament runner and the UI driver,
  plus a Forecaster hand. Both changes leave every hash as it was.
- **Tests.**
  - `botMove.test.ts` covers the shared driver's defaults: the bid-less
    dealer bids 1, a pass-less bot passes its first cards, a call-less bot
    makes a legal call.
  - `botTrajectory.test.ts` runs the same bid-less dealer through the
    fixtures, the UI driver, the tournament runner and `LocalClient` over an
    `InProcessServer`.

### Changed — one table shell for both apps (V3_HARDENING_PLAN E10)

- **Shared pieces.** `App` (local) and `RemoteApp` now render the same
  pieces. Each was previously written out twice (P1):
  - `useTrickAnnouncer` for the screen reader;
  - `<Sidebar>`: the auction ledger, the scoreboard for the game,
    vulnerability, and the match badge;
  - `<PhasePickers>`: the bid picker and auction box, with "your bid" or
    "P2 bids";
  - `<ActionDock>`: the pass picker, Bridge's dummy, a human dummy's view of
    a bot declarer's cards, and the hand fan. It keeps the inert, dimmed
    controls while a reconnect is pending;
  - `<AppShell>` and `<Notice>`: the page, the announcer, and the banners
    under the header;
  - a `<Header>` that takes its title and buttons as children. Remote play
    now uses it, so it gains the post horn and the same button style.
- **One copy of each helper.** `data/tableCounts.ts` holds the one
  `tricksWonBySeat` / `handCountsBySeat` / `passReceiverName`. They replace
  four copies of `countTricks` and two of `passReceiverName`.
- **Size.** `App.tsx` goes from 906 to 725 lines. The remote board goes from
  about 245 lines to 150. `RemoteApp.tsx` goes from 1347 to 1164, not the
  plan's "half": what remains is remote-only (waiting panel, invite row,
  diagnostics, session actions, play again, connection banner).
- **One behaviour change.** In remote play, the viewer who is Bridge's
  dummy no longer sees a second copy of their own hand above the fan. Local
  play already worked this way.
- **Tests.** `ui/tableShell.test.tsx` covers:
  - the announcer: no replay on mount, a repeat winner re-announced, phase
    lines;
  - the sidebar per game;
  - the picker labels;
  - the dock's Bridge wiring: the declarer plays the dummy, a defender only
    sees it, the dummy sees its own fan plus a bot declarer's cards;
  - the inert pass picker offline;
  - the header;
  - the tallies.

  `ui/remoteView.test.ts` now imports the tallies from `tableCounts`.

### Changed — bots think off the main thread (V3_HARDENING_PLAN E9)

- **A Web Worker for bot decisions (U6).** The local table's bots now
  decide in `src/ui/workers/bot.worker.ts`. A Strategist search no longer
  freezes taps and animations. On a phone-speed CPU that search is 200–350
  ms a move for the IS-MCTS in the non-Bridge games (which has no time
  budget), and up to 500 ms for Bridge's PIMC.
  - The worker and the in-thread path run the same `runBotRequest`
    (`botProtocol.ts`), so a move is the same either way for a fixed seed.
  - The seat's PRNG is sent as its state word and comes back advanced.
  - The Strategist's reasoning comes back with the move, so the reasoning
    peek works in both modes (`botReasoning`).
  - The worker loads the Bridge solver on its own side.
- **The fallback is exactly the old behaviour.** `BotRunner`
  (`ui/data/botRunner.ts`) thinks in-thread, and answers synchronously,
  whenever there is no `Worker`. That covers jsdom, a browser that refuses
  the worker, and a worker that crashed; a crashed worker's pending
  requests are answered in-thread.
- **`useMatch`** drops a worker answer that arrives after the table moved
  on (a reset, a game switch, or the watchdog's own move). The per-phase
  dispatch moved to `bots/chooseMove.ts` (since removed again: C4 folded it
  into `core/botMove.ts`).
- **Bundle.** The worker is its own chunk: 22.9 KB gz, budget 28, loaded on
  the first bot turn. The main chunk grows 0.6 KB.
- **Tests.**
  - `ui/botWorker.test.tsx`:
    - the protocol makes the in-thread decisions and PRNG stream for three
      bots in three games;
    - failures come back as `ok: false`;
    - the Bridge play is loaded before the Strategist plays;
    - `BotRunner` in-thread, through a Worker, and after a crash;
    - `useMatch` plays a trick through a fake Worker and drops an answer
      held across a reset.
  - `e2e/botWorker.spec.ts`: four Hearts Strategists at 6× CPU throttle
    leave under 1.2 s of main-thread stalls over two tricks. That was 0.3 s
    with the worker and 2.2 s in-thread when it was written. It does not use
    the Long Tasks API, because Chromium reports the worker's tasks to the
    page.

### Changed — the Worker hibernates (V3_HARDENING_PLAN D9)

- **Hibernatable sockets.** `MatchRoom` accepts its sockets with
  `state.acceptWebSocket` and handles them in `webSocketMessage` /
  `webSocketClose` / `webSocketError`. A quiet room is now evicted from
  memory while its sockets stay connected, and is not billed for that
  time. A quiet room is one with a human thinking, or a table of open tabs
  over dinner.
- **Waking.** Each socket carries a small `SocketAttachment`: its player id,
  its role, whether it is watching, when it last spoke, and whether its
  match ended. The next event wakes a fresh instance, and `wake()` rebuilds
  the room.
  - It restores the room from the record, as a restart does.
  - It re-attaches every open socket and re-subscribes the watchers
    (`InProcessServer.resubscribe`), without sending anything to a client.
  - A socket of a finished match is closed `1000 match over`.
  - The close that answers the room's own release does not wake it again.
- **A constant keepalive.** The browser's 45 s heartbeat is now the text
  frame `ping`, answered `pong` (`KEEPALIVE_REQUEST` / `KEEPALIVE_RESPONSE`).
  The Worker registers the pair with `setWebSocketAutoResponse`, so the
  runtime answers it without waking the room. `WsServer` and the e2e room
  server answer it too. It is outside the JSON protocol and costs no
  message budget. The JSON `ping` / `pong` stays for timestamped round
  trips, and older browsers that still send it keep working.
  `RemoteTransport` gains an optional `keepalive()`.
- **The idle sweep counts sockets, not messages.** The alarm closes a
  socket that has sent neither a message nor a keepalive for 10 minutes
  (`1001 idle timeout`, logged `socket-idle`). The room is released, with
  its record kept, once no socket is left and it has been quiet that long.
  A room of open tabs is no longer evicted just for being quiet.
- **Timers are not moved to the alarm.** Paced bot moves, the hand-summary
  hold, the away grace and the post-match release stay `setTimeout`s. A
  pending timer keeps the object awake, and all four are short. An eviction
  re-derives them: the hold is re-armed, the bots resume, and humans with no
  open socket get a fresh grace. The plan's single-alarm scheduler is not
  needed.
- **Tests.**
  - The fake runtime in `worker/matchRoom.test.ts` now implements the
    Hibernation API: accepted sockets, attachments and the auto-response.
    A second instance on the same state is the woken object.
  - New cases: a wake with no handshake where play continues; a watcher
    still subscribed after a wake; a close that wakes the room and starts
    the grace; keepalives holding a socket open while a silent one is
    closed, then the release; the fallback keepalive costs no budget; a
    finished match's sockets closed on a wake; a release's close not waking
    the room.
  - `server/wsServer.test.ts` and `ui/webSocketTransport.test.ts` cover the
    keepalive pair.

### Fixed — robustness, touch and accessibility (V3_HARDENING_PLAN E7/E8/E11)

- **A failing bot can't wedge the table (E7, K10).**
  - `useMatch` runs each bot turn in a `try`/`catch`. A strategy that throws
    plays `fallbackMove` instead, and the App shows "X's bot hit a problem
    and played a safe move instead" for six seconds (`onBotError`).
  - A watchdog covers a bot turn that never lands (a lost timer, a lazy
    engine that never loads). After `BOT_WATCHDOG_MS` (10 s) with no move it
    re-runs the turn once. After another 10 s it plays the fallback move and
    reports `stalled`.
- **Stale chunks and surface crashes (E7, K11).**
  - A `vite:preloadError` after a redeploy reloads the page once. A
    `sessionStorage` stamp stops a reload loop within 60 s.
  - Remote play and both Settings modals sit in their own `ErrorBoundary`.
    Its compact panel names the surface and offers **Copy diagnostics** and
    a way out ("back to local", "close"). The rest of the app keeps
    running.
- **Persistence migrates instead of wiping (E7, K12).**
  - `migrate(raw)` walks an older blob up the `MIGRATIONS` chain to
    `SCHEMA_VERSION`. It is empty at version 1, so a schema bump now means
    adding a step, not losing everyone's settings.
  - A blob from a newer build is ignored but not deleted, so a downgrade
    doesn't lose it. The next save overwrites it.
  - A saved match that fails validation is dropped on its own. The
    settings and lobby address survive. Before, one corrupt hand wiped
    everything.
- **Touch and accessibility (E8, U8/K16/K18).**
  - Every `onMouseEnter`/`onMouseLeave` style swap (16 sites) is gone.
    Hover styles are the `t-hover-*` classes under `@media (hover: hover)`,
    so they no longer stick after a tap.
  - Header, Settings tabs, the StatsPanel reset, remote-header actions and
    replay controls are at least 44 px tall (`min-h-11`).
  - Playable cards always show a gold border and glow, not only on hover.
  - A shared `useDialog` hook gives the hand summary, replay, tournament
    summary, hand-off, Settings and Welcome dialogs the same focus trap and
    focus return. It adds Esc-to-close where the dialog has a close action,
    and `backdropClose` closes on a backdrop click.
  - The replay viewer no longer steps twice on an arrow key while the
    slider has focus.
  - An axe pass found contrast failures. The night theme's `--t-text-fade`
    and `--t-text-fader` tiers, and the light theme's lower text tiers and
    golds, now hold WCAG AA 4.5:1. The Settings selects have accessible
    names.
- **Small things testers notice (E11, U10/U11).**
  - The Welcome splash stays closed when a saved match with progress
    resumes. **change game** still opens it.
  - A `#join` fragment that doesn't parse, or names a game we don't ship,
    shows "That invite link is invalid or incomplete" instead of being
    ignored. The fragment is stripped either way.
  - `eslint-plugin-react-hooks` runs `rules-of-hooks` and `exhaustive-deps`
    at `warn` on `src/ui`. The three deliberate narrow-deps sites in
    `useMatch` are annotated. The v7 React Compiler rules stay off.
- **Tests.**
  - `ui/robustness.test.tsx`: a throwing bot and a stalled bot turn, the
    surface boundary's diagnostics and action, the Welcome skip and keep
    cases, and both invalid-invite cases.
  - `ui/dialogs.test.tsx`: trap, Esc, focus return and backdrop close; the
    replay's single step per key and Esc.
  - `persistence.test.ts`: the migration chain (v1 → v2, pass-through, gaps
    and newer blobs). A bad game blob now keeps the settings; this flips
    the old wipe assertions.
  - `e2e/a11y.spec.ts`: no serious or critical axe violations on the
    picker, intro, table and Settings, in both themes.

### Security — per-socket limits, split room caps, safer boots and writes (V3_HARDENING_PLAN D4/D5/D7)

- **A message budget per socket (D4, S3).** Each socket in a room has a
  token bucket that bursts to 40 messages and refills at 20/s. A socket that
  empties it is closed `1008 too many messages` and logged as
  `rate-limited`. Real clients send a handful of messages a minute. The
  64-character identity caps shipped with wire v3. The Workers `WebSocket`
  has no `bufferedAmount`, so there is no counterpart to `WsServer`'s
  backpressure guard; STAGE3_PROTOCOL says so.
- **Watchers can't lock out players (D5, S4).** The room's single 64-socket
  cap is now two allowances of 32: players and spectators. The browser
  opens a watch link's socket with `?role=spectator` (`withPlayerId`'s new
  role argument, so switching role opens a fresh socket), and the Worker
  forwards it. That socket counts against the spectators and is closed
  `1008` if it tries to take a seat. A reconnect for an id already present
  stays exempt.
- **DO hygiene (D7, S6/S7/S8).**
  - The lazy boot (restore or fresh start) moved into `boot()` and runs under
    `blockConcurrencyWhile`, so two first connections cannot both boot the
    room.
  - A failed record write releases the live room: sockets close
    `1011 storage unavailable`, and the next connection restores the last
    good record. Before, the failure was only logged, and clients believed
    in state that a restart would lose.
  - `compatibility_date` is now 2026-09-01.
  - CI installs the Worker with `npm ci`, keyed on both lockfiles, and deploys
    and dry-runs name the top-level environment (`--env=`).
- **Tests.** In `worker/matchRoom.test.ts`:
  - a steady 10 msg/s client survives, while a 41-message burst is closed;
  - 32 watchers are admitted, the 33rd gets `503`, a player still gets in,
    and a watcher's `join` is closed;
  - a failed write drops the room with `1011`, and the next connection
    resumes at the last good state version;
  - the boot runs once, under `blockConcurrencyWhile`.

  `worker/fetchHandler.test.ts` checks that `role=spectator` is forwarded
  (and that other roles are not). `ui/remoteTransport.test.ts` covers the
  role parameter.

### Added — failure states with a way forward (V3_HARDENING_PLAN E2–E6)

- **Play online in two taps (E2, U2/U9).**
  - The Welcome modal's intro stage has **Play online with 1 / 2 / 3
    friends → create table**. It creates a room on the built-in lobby
    (`VITE_LOBBY_URL`, or Settings → Network) with bots in the other seats,
    and moves the tab into it. The room's waiting panel carries the invite.
    `lobby.ts` stays lazy: the click imports it.
  - Invites now go through `data/share.ts` and a `CopyButton`, in the
    waiting panel and the Network tab. They open the OS share sheet where
    there is one, else copy with the async clipboard, else with
    `execCommand('copy')`. When all of that fails the button says "select and
    copy", instead of doing nothing as it did on plain-http origins.
  - An invite built on a `localhost` page warns that nobody else can open it.

  Tests: `ui/share.test.ts`, `ui/localUx.test.tsx` (the picker → create flow,
  a refused lobby, no section without a lobby, App landing in remote mode at
  the new room).
- **A move made offline says so (E3, K3).** A move the hook queued while the
  socket was down now reads "will send when reconnected" and can be
  **cancelled**. A move sent just before the drop reads "sent — waiting for
  the connection to come back…". The hook exposes `queued`. Test:
  `ui/remoteAppUx.test.tsx`.
- **Server errors in words (E4, U3).** `data/wireErrors.ts` maps every wire
  error code to plain copy:
  - `wire-version-mismatch` → "A new version of Trystero is available", with
    a **reload** button;
  - `table-full` → "This table is full", with **watch instead**, which
    switches the tab to spectating;
  - `stale-state`, `rejoin-failed`, `unknown-player` and `out-of-order-seq`
    are never shown, because the client answers them itself.

  The banner used to be cleared by any message, so a keepalive `pong` wiped
  it within 45 s. Now only the next `state` or `welcome` clears it. In
  development, the transport warns about a frame it cannot decode. Tests:
  `ui/wireErrors.test.ts`, `ui/remoteAppUx.test.tsx`.
- **Copy diagnostics everywhere (E5, U7/T10).** The builder is
  `data/diagnostics.ts`, and the build now has an id: `__GIT_SHA__` (CI's
  `GITHUB_SHA`, else `git rev-parse`). One block, starting
  `trystero: <version> (<sha>)`, is copied from:
  - remote Diagnostics: room, role, seat, transport, state version, phase,
    presence, and a player tag (the same FNV tag the Worker logs, never the
    id);
  - Settings → Rules in both modes (local adds seats, hand, dealer, deal
    seed, match seed, scores);
  - the crash screen (error, path, stack head), which also shows the build.

  Local deals are reproducible now:
  - each hand is `dealHand(…, mulberry32(dealSeed))`, with the seed drawn
    from Web Crypto or from the `seed` option's stream;
  - the seed is kept in the saved snapshot (validated on load; older saves
    have none);
  - `?seed=N` seeds the whole match and skips reviving a save.

  Test: `ui/localUx.test.tsx`.
- **Remote mode is a first-class screen (E6, U5).** App applies the theme and
  reduced motion for both modes: a session that booted into remote mode
  from an invite never got its theme before. The remote header gains
  **settings** (and the `,` shortcut). The Game tab there shows the room's
  game and says why it can't change, instead of a picker that would desync
  the board. Tests: `ui/localUx.test.tsx` (theme in remote mode),
  `ui/remoteAppUx.test.tsx` (header button, `,`, the locked Game tab).
- **Bundle.** The main chunk is 52.0 KB gz (was 49.8; budget 65), since the
  Welcome modal's Play online block and the crash screen's copy button ship
  on first paint. RemoteApp is 19.0 of 30.

### Security — a locked-down Worker (V3_HARDENING_PLAN D2/D3/D6)

- **Origins fail closed (D2, S1).** With `ALLOWED_ORIGINS` unset the Worker
  used to answer CORS with `*` and let any origin open a socket. Now it
  grants no CORS and refuses every upgrade (`403`) unless `DEV_MODE=1`.
  `npm run worker:dev` sets that flag for `wrangler dev`: any origin, and
  ad-hoc rooms. An explicit allowlist still wins over it. The deploy
  workflow already sets the allowlist from each environment's `APP_ORIGIN`.
  Test: `worker/fetchHandler.test.ts`.
- **Issued rooms only (D3, S2).** Before, any `/match/<game>/<anything>/ws`
  spawned a Durable Object, an alarm and a 24-hour record.
  - `create-match` now asks the new room's Durable Object to write an
    `issued` marker (`POST /issue`) before returning the URL.
  - A Durable Object with neither a marker nor a saved match answers an
    upgrade with `404` and stores nothing.
  - The marker's bot count is the room's; the URL's `bots` is only a hint.
  - The marker is purged with the record after 24 h idle, counted from the
    end of the room's last match, or from its issue if it never hosted one.
  - A room that holds no seat (spectators only, or the last seat left before
    the deal) writes no record and deletes a stale one.
  - The upgrade route is rate-limited per IP (60/min) like `create-match`.
    Both now share one `RateLimiter`.

  Tests: `worker/fetchHandler.test.ts` (the issue call, a failed issue is a
  500, both limits), `worker/matchRoom.test.ts` (unissued → 404 with empty
  storage, DEV_MODE ad-hoc boot, the marker's bots win, spectator-only rooms
  unsaved, an issued room nobody joins is purged). Every existing room test
  now issues its room first.
- **Logs that answer questions (D6, U12).**
  - `worker/src/log.ts` writes one JSON line per event: `upgrade` and
    `create-match` in the Worker (ray id, room, player tag, origin, status);
    `socket-open`/`socket-close` (with code and reason); `join`, `rejoin`,
    `spectate`, `leave`, `abandon` (seat, seats bound, match over);
    `stand-in`/`stand-down`; and `room-refused`, `-restored`, `-purged`.
  - The former `console.error` sites are structured too; `handle-threw`
    carries the state version.
  - Player ids, the only credential, are logged as an 8-hex FNV tag.
  - `/healthz` returns `{ ok, version, sha, ts }` from `APP_VERSION` /
    `GIT_SHA`, which deploy.yml now passes.
  - A new `POST /admin/purge` forgets a room now: sockets closed, record and
    marker deleted. It needs `ADMIN_TOKEN` as a Bearer token and does not
    exist when that secret is unset.
  - [`docs/RUNBOOK.md`](./docs/RUNBOOK.md) covers `wrangler tail`, the three
    checks for "a friend couldn't join", purging and rollback.

  Tests: `worker/fetchHandler.test.ts` (the upgrade line has a tag and never
  the id, `/healthz`, purge's 404/401/204/400), `worker/matchRoom.test.ts`
  (`/purge`).

### Fixed — phone layout (V3_HARDENING_PLAN E1)

- **The felt stacks below 768 px (U1).** The table layout moves from inline
  styles to `.t-felt` grid areas in `theme.css`. On desktop it is unchanged:
  West | trick | East, with North above. Below 768 px it stacks: North, then
  West and East side by side as compact panels (no face-down stacks or
  speech; "N cards" as text), then a full-width trick area with a 240 px
  floor, then the South strip. At 375 px the trick area used to be about
  55 px wide and the four cards overlapped.
- **Cards shrink instead of wrapping.** A new `table` card size reads
  `--t-card-*` variables: 72 px wide at ≥ 768 px, 52 at ≥ 480, 44 below. It
  is used by the hand fan and the trick area, so 13 cards fit in two rows of
  seven at 375 px (it was four rows), and every card stays a ≥ 44 px tap
  target.
- **The fan is always in reach.** Below 768 px the action dock sticks to the
  bottom of the viewport, clear of the home indicator (`viewport-fit=cover`
  + `env(safe-area-inset-bottom)`).
- **Side panels fit their row (K17).** The West/East panels fill the felt's
  280 px row instead of a fixed 380 px that overflowed into the South strip.
- **Header and Settings fit a phone.** The header wraps: at 390 px its two
  buttons had made the page 425 px wide, which a mobile browser answers by
  zooming the whole app out. The Settings modal pads `p-4 sm:p-7`, its tabs
  wrap, and the Network inputs lose their 320 px minimum below `sm`.
- **One trick counter.** "trick N / total" is a single element that CSS
  moves from the felt's corner into the South strip on a phone.
- **Home-screen ready.** `index.html` gains `theme-color`, a favicon, an
  apple-touch-icon and `manifest.webmanifest`; `public/` holds the post-horn
  icon as SVG plus 180/192/512 PNGs.
- **Tests.** `e2e/mobile.spec.ts` runs in a new `mobile` Playwright project
  (iPhone 13 metrics on Chromium; the desktop project ignores it). It checks:
  no horizontal scroll on the welcome modal, the table and every Settings
  tab, measured against the device width, since a zoomed-out page widens
  `innerWidth` too; the four trick cards' boxes are disjoint at 390 and at
  320 px; the fan is on screen at scroll 0, in at most two rows, with
  ≥ 44 px cards; the Settings modal is inside the screen on every tab; a
  remote table at phone width. The existing specs pass unchanged.

### Added — a deploy workflow (V3_HARDENING_PLAN D1)

- **One action per environment.** `.github/workflows/deploy.yml` deploys
  the Worker and the UI together:
  - a `v*` tag goes to production (`wrangler deploy`, Pages production
    branch);
  - a push to `main` goes to staging (`wrangler deploy --env staging`,
    Pages `staging` alias);
  - a manual dispatch goes to either.

  Each run does the fast gates (typecheck, worker typecheck, lint, build,
  bundle budget), then builds the UI with that environment's
  `VITE_LOBBY_URL` and deploys the Worker with its `APP_ORIGIN` as
  `ALLOWED_ORIGINS`. It then pushes `dist/` to Pages and polls `/healthz`.
- **Staging has its own Worker.** `wrangler.toml` gains `[env.staging]`
  (`trystero-staging`), a separate Worker with its own Durable Object
  namespace.
- **Config lives in repository settings.** Secrets
  (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) and variables stay out
  of the tree. The workflow is gated on a `DEPLOY_ENABLED` repository
  variable, so it skips instead of failing until the owner has done the
  one-time setup (STAGE3_PROTOCOL "Deploying"). A missing variable fails
  the run with a message naming it.
- **PR CI builds both Worker environments.** It runs
  `wrangler deploy --dry-run` for each.
- **The UI knows its own server.** `src/ui/data/buildConfig.ts` reads
  `VITE_LOBBY_URL`. Settings → Network uses it when its lobby field is
  empty (and shows it as the placeholder), so a deployed build's "Create
  match" works without typing an address. Test: `ui/buildConfig.test.ts`.

### Changed — wire v3: leave, abandon, rematch, identity (V3_HARDENING_PLAN B3/B4/B7/B8/B9, D8)

- **`WIRE_VERSION` became 3** (4 since Euchre, above). A v2 client gets `wire-version-mismatch` at its
  handshake. There is no v2 → v3 shim, because a v2 client could not read a v3
  server's replies anyway. What changed:
  - a new `abandon` message;
  - `matchOver` now requires `reason: 'complete' | 'abandoned'` (plus
    `abandonedBy`);
  - a mid-match `leave` keeps the seat;
  - `playerId` and `displayName` are capped at 64 characters
    (`MAX_IDENTITY_LENGTH`). The Worker refuses a longer `?playerId=` at the
    upgrade.

  Tests: `wire/schema.test.ts` (abandon, the caps, a v2 handshake,
  `matchOver.reason`), `wire/messages.test.ts`.
- **Leaving no longer stalls the table (B3).** A mid-match `leave` used to
  free the seat, and the other three waited for a stranger to join it. Now
  the server keeps the binding, drops the sink (the seat reads `away`) and
  tells `onSeatLeft` listeners. The seat steward skips the grace and seats
  its stand-in at once. The same id coming back supersedes the stand-in, as
  after a drop. Before the first deal and after the match, `leave` still
  frees the seat.
- **Any seated player can end the match for everyone.** `abandon` concludes
  the match with `winners: []` at the current scores and drops a
  hand-summary hold in progress (its deferred deal never lands). The server
  pushes the final state, then `matchOver { reason: 'abandoned', abandonedBy }`.
  That message is replayed to later rejoins and spectators, and `abandonedBy`
  survives a snapshot. The remote header gains **leave table** and **end
  match**; end match asks once, inline, before sending. An abandoned match
  reads "Match ended early by Seat N" (or "You ended the match") and hides the
  dock. Tests: `server/abandon.test.ts` (final state + matchOver to all
  four, spectator refused, pre-deal abandon, replays, snapshot/restore, the
  hold dropped, `reason: 'complete'` for a played-out match),
  `server/seatSteward.test.ts` (a mid-match leave: stand-in at once, seat
  kept, the return stands it down), `server/presence.test.ts` and
  `server/rejoin.test.ts` (mid-match leave keeps the seat away; pre-deal
  leave frees it — the previous assertions encoded the old semantics),
  `ui/remoteApp.test.tsx`.
- **Sink parity for `leave` (B9, K8).** `MatchRoom` and the e2e room server
  now re-attach a socket as the sink on any `join` / `rejoin` / `spectate`
  that finds it is not, as `WsServer` always has. Before, a `leave` then a
  `join` on one socket seated a player with no sink. All three transports
  also forget a socket that sent `leave`, so its later close cannot
  disconnect the stand-in that now owns the id. Tests:
  `worker/matchRoom.test.ts` (leave → join on one socket gets the second
  welcome; a mid-match leave's stand-in keeps playing after the socket
  closes, and the same id reclaims the seat; both fail without the fix).
- **Play again (B4) and post-match release (D8, K9).** A concluded match
  deletes its record at once, as before. `MatchRoom` now also releases the
  live room `POST_MATCH_RELEASE_MS` (60 s) later, closing its sockets with
  `1000 match over`, so the URL hosts a fresh match even while tabs stay
  open. Before, four bound seats and the keepalive held it forever. After a
  `matchOver` the hook closes its transport rather than reconnecting into
  that next match. A finished match's banner offers **play again** to any
  seated player: it creates a room with the same game and bot count (the
  lobby from Settings, else the room URL's own Worker; the bot count from its
  `bots` param) and moves the tab in, and the new invite shows in the waiting
  panel. Tests: `worker/matchRoom.test.ts` (released a minute after an
  abandon, then the URL boots fresh; released after a match played out by
  four bots), `ui/remoteApp.test.tsx` (abandoned banner, no reconnect after
  the release, play again hits `create-match?game=whist&bots=2` and switches
  rooms), `ui/lobby.test.ts` (`lobbyBaseForRoom`, `botCountFromRoomUrl`).
- **A reopened invite reclaims the seat (B7, U4/S5).** Player ids are per
  room in localStorage (`trystero:identity:<origin+path>`,
  `src/ui/data/identity.ts`). Before, they were per tab in sessionStorage,
  so an invite reopened from a messaging app got `table-full` while the old
  seat stayed bound. Ids are minted with `crypto.randomUUID()` (~41 random
  bits before). A tab's pre-3.0 session id is adopted for its room, so a
  reload across the upgrade keeps the seat. Two tabs of one browser on one
  room are now one player. Tests: `ui/identity.test.ts`,
  `ui/remoteApp.test.tsx` (a second mount with fresh sessionStorage connects
  as the same player; another room is another player).
- **Simultaneous Hearts passes stop showing a red banner (B8, K7).** When
  another seat's pass commits while ours is in flight, ours bounces
  `stale-state`. The hook now resubmits the same cards against the new
  version, when the latest push still shows our selection awaiting, and does
  not report the error. It retries at most three times (one per other seat).
  Tests: `ui/remotePassResubmit.test.tsx`, against a real server with the
  crossing forced by holding the bridge's inbound side (it fails without the
  resubmit); a stale-state with nothing newer to build on is still reported.

### Fixed — engine: wire-path Whist determinization and the solver's memory (V3_HARDENING_PLAN C1/C2)

- **A wire-fed search bot can play Whist again (K5).** The Whist family's
  flipped trump card lives in the dealer's hand, and `determinize` found its
  holder by scanning the opponents' *real* hands — which a state
  reconstructed from a `PlayerView` fills with placeholders. The card was
  dropped from the unknown pool and never seated, so every non-dealer seat's
  sample came up one card short: 0 of 40 Whist samples succeeded and the
  Forecaster / Strategist degenerated to `legal[0]` behind any
  `LocalClient` / `WsClient`. `Trump` gains a public `flippedCardHolder`,
  stamped with the dealer by `flippedTrumpInitial` (Oh Hell and Wizard flip a
  top-of-deck card no hand holds and leave it unset) and projected verbatim;
  `determinize` seats the still-held card with that seat, and
  `reconstructStateFromPlayerView` / `…SpectatorView` show the real card in
  the holder's last slot until it is played. A local save from before the
  stamp falls back to the scan, which is sound on real hands. Local play was
  never affected (same samples, same RNG order). Tests:
  `determinize.test.ts` (both Whist variants × four dealers × every seat,
  over a JSON round-tripped projection: the dealer holds the flipped card,
  sizes match, no placeholder or duplicate survives; a played flipped card is
  seated nowhere — 8 of these fail without the fix), `wire/reconstruct.test.ts`
  (seated and spectator reconstruction, a played card left on the table),
  `serialization.test.ts` (the holder survives JSON and the projection; none
  for Oh Hell / Wizard).
- **16 MB less memory on first paint (K6).** The double-dummy solver's
  transposition table — four `Int32Array(1 << 20)` at module scope — is now
  allocated on the first solve, at 2^18 entries (4 MB), which covers the
  production PIMC node cap of 600 k; `setDDTableBits` lets the dd bench keep
  2^20. And the Strategist reaches `bridgePlay.ts` (PIMC, the solver, the
  lead and declarer heuristics) through a dynamic import in
  `bots/bridgePlayLoader.ts`, so it is its own `bridgePlay-*.js` chunk
  (4.3 KB gz, budgeted at 6) and the main chunk drops 50.9 → 49.6 KB gz.
  Bot moves stay synchronous: a new optional `BotStrategy.prepare(def)`
  returns a promise while a bot has something to load, and the drivers that
  can wait do — `useMatch` holds the bot turn until it resolves, the chunked
  tournament runner and `LocalClient` load before acting (`prepareBots`
  never rejects). A caller that does not wait still gets a legal move: until
  the chunk is in, the Strategist plays the Tactician's card at Bridge and
  starts the load; a failed load is remembered, so no driver retries it
  every turn. The Bridge bidder stays in the main chunk (the Tactician's
  auction uses it). Tests: `doubleDummyTable.test.ts` (no table memory and
  under 1 MB of ArrayBuffers on import, 4 MB after the first solve; a resize
  changes no result; importing the bot registry loads neither module;
  `prepare` null off Bridge, a promise until loaded, null after; the
  pre-load card is the Tactician's, the post-load one comes from PIMC).

### Tests

- `server/handSummary.test.ts` (scoring push + hold, +2 across the boundary,
  moves rejected during the pause, rejoin sees scoring, match end never
  pauses, `dispose()`, synchronous default, bot fill through the pause);
  `server/snapshot.test.ts` (round-trip, identical views and next state, PRNG
  continuity across the next deal, a re-armed hold dealing the same hand,
  dispose-then-snapshot, refusal of a wedged snapshot, opaque-PRNG fallback,
  version/game rejection, `onCommit` cadence, bot-fill `ids` and `resume`);
  `prng.test.ts` (state capture).
- `worker/matchRoom.test.ts` drives the real Durable Object class under a
  fake runtime: join → bots → record; a second instance on the same storage
  restores the identical hand and plays on; a spectator-first restore keeps
  the bot ids; a concluded match boots fresh; a corrupt record boots fresh; a
  socket close moves the activity clock; the idle sweep keeps the record and
  the purge deletes it.
- `ui/remoteTrickHold.test.tsx` (real recorded pushes replayed: hold, buffer
  newest-wins, chained holds, submit refused, welcome clears, `0` disables);
  `ui/networkTab.test.tsx` (one settings write for room + role);
  `ui/inviteLink.test.ts` and `persistence.test.ts` gain the spectator role.
  Suite: 805 tests across 77 files (when 3a–3c landed; the README's count is current).

### Docs — review and the 3.0.0 hardening plan

- **`V3_HARDENING_PLAN.md`.** A whole-tree review (five parallel read-only
  passes: documentation drift, server/worker/wire, UI, engine/games/bots,
  tests/CI) and the sequenced plan to a 3.0.0 release that is ready for
  robust user testing. Headline findings, all reproduced: an absent remote
  player stalls the table forever (the UI never sends `leave`, nothing
  broadcasts presence); spectators can never reconnect (`rejoin` is sent
  regardless of role); remote mode does not work under `npm run dev` (React
  StrictMode closes the transport and nothing rebuilds it); Whist /
  Diminishing Whist determinization is wrong for every non-dealer seat fed
  from the wire (the flipped card is searched for in placeholder hands —
  nothing shipped hits it, since server-side fill is the Tactician); the
  double-dummy solver allocates 16 MB at import on the first-paint path; the
  felt is unusable at phone width. Seven workstreams over three milestones.
- **Documentation drift reconciled** (50 items found; the mechanical ones
  fixed here): README's architecture map and a complete grouped test
  inventory (it listed 44 of 72 unit files and one of five e2e specs), script
  list, keyboard table (the fan is Tab + Enter/Space, not arrow keys), the
  reasoning-peek toggle's tab, the stale Wizard bot-strength row, and
  "What's next"; ROADMAP's intro, status notes and numbering note;
  STAGE3_PROTOCOL's "next deployment target", migrations slot,
  `lastStateVersion`, `/healthz` shape, the create-match rate limit, the
  `handSummaryMs`/`onCommit` refinements and `MatchView.aux`; the Windows
  quickstart's Vitest 5 flags, `--port`, spec list and script subset;
  CLAUDE.md's `unseededPrng` carve-out; banners on GAME_IMPROVEMENTS,
  STAGE2_PLAN's inner status block and `artifact/README.md`; `src/ui/README.md`
  rows. "v3.0" now means the release; the artifact is "the Stage 1 artifact
  (artifact v3.0)".
- **The Welcome modal shows the real version.** `__APP_VERSION__` is defined
  from `package.json` at build time (Vite and Vitest) and replaces the
  hard-coded "v4.0".

## 2.4.0 — 2026-09-25

Two threads land together. Remote multiplayer becomes end-to-end playable
against the reference Cloudflare deployment: the browser can actually connect
to it, a lone human can play (server-side bot fill), and matches are created
and shared from the UI (invite links) instead of hand-typed WebSocket URLs.
And a full game-rules audit of all nine games (`GAME_RULES_AUDIT.md`: 616
rules verified, 35 peripheral findings, zero critical) had every finding
remediated — two play-experience majors, ten minors, and a sweep of stale
player-facing copy.

### Fixed

- **The browser UI can now connect to the Cloudflare Worker at all.** The
  Worker rejects a WebSocket upgrade without `?playerId=` (400) and the
  MatchRoom DO closes any socket whose wire-body playerId differs from the
  URL's — but the browser transport opened `settings.remoteUrl` verbatim, so
  the reference UI could only ever reach the Node `WsServer` (which binds
  playerId lazily from the message body). The transport now appends the
  session's playerId via `withPlayerId` (`src/ui/data/remoteTransport.ts`);
  display surfaces keep showing the bare room URL so the session identity
  never leaks into shared text.
- **Settings → Network's placeholder showed a URL the router would reject**
  (`ws://localhost:8787/match/whist` — missing the `/:matchId/ws` suffix).

### Added

- **Server-side bot fill** (`src/server/botFill.ts`): rooms created with
  `bots=N` (0–3) top the table up with server-side Tacticians after the first
  human joins, so a lone browser plays immediately and a `bots=2` room still
  seats a second human. Bot moves are paced (~650 ms) through a one-slot
  coalescing timer per bot (no duplicate moves from the welcome + table-full
  double push) and a server throw on a bot message is contained. The DO stops
  bot timers on idle eviction. The bot count rides in the room URL minted by
  create-match, so every invited client carries the same room config.
- **Create-match + invite links in the UI.** Settings → Network gains a lobby
  flow: point at the Worker (`lobbyUrl`, persisted), pick bot seats, and
  **Create match** calls `/api/lobby/create-match?game=X&bots=N`, points
  remote mode at the fresh room, and yields a copyable **invite link** — the
  app's own URL with a `#join?ws=…&game=…` fragment. `App.tsx` applies the
  fragment once at mount (validated: ws:/wss: scheme only, catalog game ids
  only) and strips it from the address bar. The remote waiting panel shows
  the same invite + copy affordance while seats are open.

### Fixed — game-rules audit (play experience)

- **Hot-seat no longer shows a bot's hand before the first handoff.** With a
  bot on seat 0 and two or more humans, the mount viewer was pinned to seat 0
  and the bot's full fan rendered until the first `HandoffOverlay`. The mount
  viewer is now `initialViewerSeat()` (`src/ui/data/handoff.ts`), the first
  human seat.
- **The hand-summary modal renders the post-hand match.** It previously
  showed the pre-`finalizeHand` snapshot, so the scored hand was missing from
  the match row, a Spades sandbag penalty never visibly landed, and match end
  first offered "Next Hand". `App.tsx` now projects the summary through
  `finalizeHand`.
- **Spades MADE/SET label honors the nil rule** — `SpadesBreakdown` reads the
  engine's `teamMade` instead of recomputing over total tricks.
- **SuitPulse denominator** derives from `POINTS_PER_RANK` (91, ace = 1)
  instead of a hard-coded 104, so the bar can fill.
- **MatchBadge shows the current hand**, not the completed-hand count.
- **"Show all hands (debug)" warns** when enabled alongside more than one
  human seat, since it defeats hot-seat concealment.

### Fixed — game-rules audit (engine, drivers, continuity)

- **Spades declares `partnerships`**, so the tournament harness credits both
  partners on a team win instead of reporting every hand as a tie.
- **Non-integer bids are rejected in-process** (`applyBid` requires
  `Number.isInteger`), matching the wire schema; a fractional bid can no
  longer dodge the hook rule.
- **Bot bid fallback harmonized** across simulator, `LocalClient`, and
  `useMatch` via a shared hook-aware `fallbackBid` (0, or 1 when the hook
  forbids 0). `LocalClient` used to wedge the dealer turn with a bare 0;
  `useMatch` threw inside a timer.
- **An illegal bot move no longer wedges the match.** New `src/core/botMove.ts`
  (`fallbackMove`, `legalizeBotMove`, `applyBotMoveWithFallback`): both real
  drivers re-validate a bot's candidate and substitute a guaranteed-legal
  fallback (with a warning). No shipped bot triggers it; it is a safety net.
- **Corrupt-save validation is structural, not just kind-deep.**
  `isValidHandShape` checks the phase's discriminated-union shape and the
  seat-indexed tuples a resume reads, so a shape-valid-but-crashing blob
  falls back to a fresh deal instead of the ErrorBoundary. Healthy saves are
  never rejected.
- **Replay can no longer splice two deals.** `useReplayRecorder` resets on a
  redeal that lands on the same hand number (Restart during hand 1, switching
  games at hand 1), detected via a monotonic `progressOrdinal`.
- **MC bots remember their own Hearts pass.** The engine stamps
  `HandState.passLog` at the swap; `determinize` seats the perspective's own
  still-unplayed passed cards with the known recipient instead of scattering
  them across all three opponents. `passLog` is server-authoritative / local
  only — never projected onto the wire, so no client learns another seat's
  pass.

### Docs — game-rules audit

Player-facing copy corrected where the code was right and the words were
stale: Hearts "broken" definition and the all-hearts lead exception; Bridge
four-opening-passes pass-out and passed-out scoring; Spades nil-vs-contract,
sandbag penalty in the catalog; Wizard jester-led, led-Wizard-frees-follow,
all-Jesters-to-leader, and the automatic (not dealer-chosen) trump on a
flipped Wizard; Sloppy Seconds aces-count-1, distinct-value ties, always-on
floor. Deliberate behaviors documented in code comments (DeclarerPeek
kibitzer view, board-1 dealer = South, co-win ties, tournament harness plays
every hand as hand #1, public trick history, serialized Hearts passing,
search bots value bags at +1). `GAME_IMPROVEMENTS.md`, the `dealHand`
first-dealer comment, the determinize failure-counter comment, the UI README
Spades pass claim, and the ReplayViewer header were all reconciled.

### CI

- **The weekly bench gate can pass.** Every scheduled `bench-gate` run since
  June had failed on the same two seeded rows (Sloppy Seconds and Oh Hell,
  Strategist vs Tactician, ~9pp under target). The v3.0 targets were measured
  at the full adaptive Strategist budget while the gate ran the 80-iteration
  budget. The job now passes `--strategist=full`; at N=300 that yields 0/17
  drifted rows (largest Strategist shortfall −6.5pp) in ~8 minutes. `--strict`
  without the full budget prints a warning.
- Main-chunk bundle budget raised 100 → 110 KB gz (the chunk had reached
  100% of the old budget; the per-move bot safety net tipped it over).

### Tests

- `server/botFill.test.ts` (lone-human match to completion, two-human room,
  free-seat clamping, `stop()`); `ui/remoteTransport.test.ts` (`withPlayerId`);
  `ui/inviteLink.test.ts` (round-trip + hostile-fragment rejection);
  `ui/lobby.test.ts` (address normalization, create-match contract);
  `worker/routing.test.ts` gains bot-count parsing.
- Audit remediation: `handoff.test.ts`, `botMove.test.ts`,
  `server/localClientFallback.test.ts`, `passMemory.test.ts`,
  `persistence.test.ts` (structural validation), `replay.test.ts` +
  `ui/replayRecorder.test.tsx` (deal-splice), `tournament.test.ts` (Spades
  partnerships), `engineHardening.test.ts` (integer bids), and
  `ui/components.test.tsx` (show-all-hands warning). Suite: 701 tests across
  66 files.

## 2.3.0 — 2026-07-08

Fourth deep-review pass. Eight parallel reviews swept every subsystem; the
engine core, scoring/auction modules, double-dummy solver, and wire projection
layer came through clean this round — the surviving findings clustered in the
worker/server transports, the Monte-Carlo bots, and the UI shell. Every fix
below was traced (and where possible reproduced at runtime) before it was made.

### Security

- **Worker deals are no longer computable by clients.** The reference
  Cloudflare deployment seeded each room's PRNG with a hash of
  `${gameId}:${matchId}` — data every participant holds (it IS the invite
  URL). Since the shuffle ships in the open-source client, any player could
  replay `mulberry32(seedFromString(key))` locally and read all four hands of
  every deal: undetectable perfect-information cheating, contradicting the
  "PRNG seed: server-only" row of the STAGE3_PROTOCOL trust model. The room
  now seeds from `crypto.getRandomValues` at boot, which also stops a room
  rebooted after idle-eviction/deploy from re-dealing cards players had
  already seen face-up.
- **Wire error codes can't be steered by forged card ids.** `classify()`
  regex-matched the whole `InvalidMoveError` message, but the client-supplied
  card id is interpolated into it — an id containing "out of turn" flipped
  `illegal-move` into `not-your-turn`. The patterns are now anchored to the
  engine's `<kind>: ` prefix, ahead of any client-controlled text.

### Fixed — server & transports

- **A `WsServer` bind failure no longer kills the whole Node process.** The
  `WebSocketServer` had no `'error'` listener, so EADDRINUSE at bind was an
  unhandled EventEmitter error — the exact whole-process crash the per-socket
  containment was built to prevent — and `listening()` awaited an event that
  never fires. Errors are now captured and `listening()` rejects.
- **A fresh `join` into a concluded match receives `matchOver`.** Rejoin and
  spectate both replayed it, but a new player joining a seat freed after the
  match ended got a welcome and then silence: no move is ever accepted
  (`match-over`) and done-detection keyed off the message hung forever.
- **The hand-end transition is atomic.** `handleMove` committed the new hand
  and bumped `stateVersion` *before* running `finalizeHand`/`dealHand`; a
  throw there (contained per-socket by the transports) left the room wedged —
  every other client's moves bounced `stale-state` against a version they
  never received. The full transition is now computed before any commit.
- **A seated player can reconnect to a spectator-full room (Worker).** The
  MAX_CONNECTIONS check counted the reconnecting player's own half-open
  socket, so at the cap their reconnect got 503 "room full" until the stale
  socket's close fired. A playerId already in the socket map (a supersede,
  net size change zero) is now exempt from the cap.

### Fixed — bots

- **Hearts pass evaluation no longer simulates corrupted worlds.**
  `determinize` kept other seats' committed pass selections — card objects
  from their *real* hands — in the resampled world. Completing the pass then
  produced hands of wrong sizes with duplicate card ids (59/60 sampled worlds
  in the repro), so the Forecaster's per-sample try/catch silently starved and
  its pass optimizer degenerated to the Tactician base pass for 3 of 4 seats.
  Resampled seats' selections now reset to null (the perspective's own
  committed selection references its kept hand and stays). This was also a
  hidden-information leak into the sampled world.
- **Forecaster bid EV evaluates 0/nil bids under duck play.** Since 2.0.0 the
  Tactician's card play branches on its own bid (0 → duck everything), so
  grading `payoff(t, 0)` against trick-hunting samples systematically buried
  0-bids (and Spades nil). The optimizer now samples two distributions on the
  same determinized worlds — normal bidding and our-seat-forced-to-0 — and
  scores each candidate bid against the matching one.
- **Forecaster's card choice uses a consistent comparator.** The old sort
  treated "means within 0.5" as equal — a non-transitive relation, making the
  result TimSort-implementation-defined and breaking the seeded
  reproducibility the common-random-numbers sampling exists to provide. Now a
  deterministic scan: argmax of mean, lowest variance among near-ties.
- **Bridge declarer takes the hold-up ace on schedule.** The rule-of-seven
  count was recomputed from the *current* combined length, which shrinks ~2
  per round while the round counter grows 1 — a ratchet that never triggered,
  so the declarer ducked until the ace was bare. The count now reconstructs
  the original combined length from cards already played to the suit.
- **Limit raises are a real invitation.** Opener's accept threshold
  `total >= game(13)` was satisfied by every opener by construction (all
  three personas open with at least that), so the decline branch was dead
  code and 3-level limit raises played identically to game raises — game on
  ~23 combined with a flat minimum. Threshold is now `game(14)`.
- **Accepted minor-suit invitations land in game, not 4m.** Both
  responder-rebid accept branches bid `4` of the agreed suit unconditionally;
  in a minor that's a partscore opener then passes, stranding 25+ combined in
  4♣/4♦. A minor accept now places 3NT with a balanced hand, else 5m.
- **Blackwood 5♣ is read as 0 aces, not 4, by an aceless asker.** The
  optimistic read drove slams (and 5NT king-asks) missing all four aces; the
  conservative standard resolution signs off. Same fix for the 5NT/6♣ king
  reply.

### Fixed — UI

- **Hearts passing no longer leaks seat 0's hand or soft-locks (local mode).**
  LocalApp rendered `PassPicker` without `viewerSeat`, so the picker always
  showed **seat 0's** 13 cards — a bot's hand, or another human's in hot-seat —
  for any viewer seated elsewhere, and committing submitted seat-0 card ids as
  the viewer's selection, which the engine rejected; once bot seat 0 committed,
  the picker dimmed to "waiting…" forever and the hand was stuck. RemoteApp
  already passed the prop.
- **Switching local → remote → local no longer rolls the match back and
  clobbers the save.** `useSettings` handed consumers the App-mount-time
  snapshot; LocalApp fully remounts on the mode round-trip, so it revived the
  page-load state and the immediate `persistGame` overwrote the newer save
  with it. It now hands out the live snapshot ref.
- **Version-skewed persisted settings are repaired, not crashed on.** The game
  snapshot's `defId` was validated but settings weren't: an unshipped
  `gameId` crashed at mount (`GAME_CATALOG[gameId].def`), an unknown seat
  strategy threw in `resolveBot`, a bad `botSpeed` made the bot delay NaN.
  Settings are now sanitized field-by-field against defaults on load.
- **A pending hot-seat handoff is cancelled if its target stops being human.**
  Settings is reachable over the overlay (the `,` shortcut); switching the
  target seat to a bot and clicking Continue parked the viewer on the bot's
  seat with its hand face-up.
- **DeclarerPeek requires a bot declarer.** With two humans (declarer +
  dummy), the declarer's 13 cards mounted on the dummy's screen behind the
  92%-alpha handoff overlay — one overlay-timing change away from a full leak.
- **Bridge turn cues respect declarer-controls-dummy.** The felt's
  "your turn" / "N is playing…" line keyed off `currentPlayer == viewerSeat`,
  so a human dummy was told to act (looked like a hang) and a human declarer
  got no cue on the dummy's turn. It now uses the controller mapping.
- **The trick counter's denominator no longer flickers mid-trick.**
  `handCounts[0] + completedTricks` dropped by one after seat 0 played into
  the open trick (worst case: "trick 12 / 12" on the final trick). Now
  `max(handCounts) + completedTricks`.
- **Spades bids are visible during play.** The per-seat BidBadge was gated to
  Oh Hell/Wizard, so all four Spades bids — including a nil — were displayed
  nowhere for the whole play phase.
- **Scoreboards highlight the actual human.** Five components hard-coded
  seat/index 0 as the emphasized "you" row (and the winner heading produced
  "Slothrop win" / "You wins" for a non-seat-0 human). Emphasis now keys off
  the seat named "You".
- **The auction ledger's turn marker survives round boundaries.** The pulsing
  "…" rendered only in an empty cell of the last existing row, which doesn't
  exist when `calls.length % 4 === 0` — it vanished at the start of the
  auction and of every round. A live auction now opens the next row.
- **Tournament summary reads the run it just finished.** Results were filed
  under the run-start `(game, seats)` key but the summary read the *current*
  key, so changing settings mid-run showed an empty/mislabeled cumulative
  section. The completed run now carries its key.
- **Tournament bots get real randomness.** The driver rebuilt each seat's RNG
  from the same per-hand seed on *every* decision, so a seat's random stream
  replayed identically each move — Random's choice was a per-hand constant and
  the Monte-Carlo bots resampled the same worlds every move, biasing the
  strength comparisons the tournament exists to make. Per-seat streams now
  persist across the hand (mirroring `useMatch`).
- **A remote transport swap clears the old server's board.** `useRemoteMatch`
  reset its handshake refs on a new transport but kept the rendered view, so
  the previous server's table stayed on screen (and actionable) during the new
  handshake, and a move clicked then could auto-flush against the new server
  if the state versions coincided.
- **"Show bot reasoning" is labeled as revealing cards.** The Strategist peek
  lists literal cards from the bot's hidden hand; the toggle now says so
  (matching the "Show all hands (debug)" precedent) instead of sounding like
  innocuous commentary.

### Known non-fixes (documented for the next pass)

- The Strategist's IS-MCTS selects with the root seat's reward at *opponent*
  decision nodes (maximax — opponents modeled as cooperative). A real fix
  changes play strength and needs a bench-baseline update alongside it.
- The Worker sink has no outbound backpressure guard (the Node `WsServer`
  got one in 2.1.0); Workers' non-hibernating sockets don't expose
  `bufferedAmount`, so an app-level ack scheme is needed.
- Seats have no priority over spectators at the Worker connection cap.

## 2.2.0 — 2026-07-02

Third deep-review pass, across two rounds. Round one focused on Bridge
correctness; round two swept the areas the first fleet never reached — the
non-bridge bots, the React hooks/state, UI components/a11y, the test suite, an
adversarial engine fuzz, and server/protocol edge cases. Every fix below was
reproduced before it was made. No public-API or wire changes.

Engine core came through the adversarial fuzz clean: 9 games × 60 seeds × up to
3 hands each held every invariant (turn-order, hand-size conservation, no
duplicate card ids, `legalMoves ⊆ hand` and non-empty on turn, valid trick
winners, determinize preserving sizes/voids/perspective, finite scores). The
non-bridge bots review found no illegal-move or NaN paths.

### Fixed

- **Remote refresh no longer soft-locks the board (server).** The per-player seq
  cursor is preserved across a transport `disconnect` so an in-session reconnect
  stays monotonic — but a browser page reload keeps the same `sessionStorage`
  playerId (rejoining the *same* seat) while its client restarts its seq counter
  at 0. With the old cursor still at N, the reloaded client's first N+1 legal
  moves were rejected as `out-of-order-seq` and the board looked frozen after F5.
  `rejoin` now clears the cursor; the `basedOnStateVersion` optimistic-concurrency
  check independently guards against stale/duplicate moves, so this is safe for
  both the Node `WsClient` and the browser.
- **Switching the remote server URL mid-session reconnects cleanly (UI).**
  `useRemoteMatch`'s handshake refs (`welcomedRef` et al.) survived a new
  transport instance, so after `settings.remoteUrl` changed the hook sent
  `rejoin` to a server that never welcomed the player → `rejoin-failed`, leaving
  the client stuck with no seat until a full reload. The transport effect now
  resets those refs so a new transport performs the initial `join`.
- **A lone human seated away from seat 0 no longer sees an opponent's hand.**
  `decideHandoff` returned early on every bot turn *before* pinning the sole
  human's viewer, so a single human at a non-zero seat (a supported config) kept
  viewing seat 0 — a bot — with its cards face-up until their first turn (no
  handoff overlay covers single-human mode). The single-human pin now runs first,
  and `App` initializes the viewer to the sole human's seat.
- **Tournament median is now the true median.** For an even number of hands the
  stat returned the upper-middle element instead of the average of the two central
  values (e.g. `[0,0,10,10]` reported 10, not 5).
- **Persistence rejects a save naming a game we no longer ship.** A version-skewed
  blob whose `defId` isn't in the registry passed shape validation and then
  hard-crashed `useMatch` (which looks the def up by id) on resume; it is now
  rejected on load, falling back to a fresh deal like a version mismatch.
- **"Show all hands (debug)" now actually shows all hands.** The Settings → Bots
  toggle was silently a no-op (`Table` destructured the prop as `_showAllHands`
  and ignored it). It now reveals the three opponent hands face-up (compact
  `MiniCard` rows in each seat, sorted like the viewer's own fan) in local play;
  remote play leaves it off (opponent cards aren't on the client there).

#### Round one — Bridge

- **Bridge (IMPs) — the match now ends when a side reaches the IMP target.** The
  IMP variant scores boards on a one-decimal scale (`impScale`), and summing
  those floats could land a hair below an integer target — e.g. `6.6 + 11.2 +
  12.2 = 29.999999999999996` — so `finalizeHand`'s exact `score >= target` check
  missed a target the scoreboard already rounded to and displayed as reached, and
  the match silently dealt on past its own win condition. The running cumulative
  is now snapped to a millionth before the win check, shedding IEEE-754 drift;
  integer-scoring games are byte-identical (`Math.round(n) === n`).
- **Auction ledger compass letters are now absolute, matching vulnerability.**
  The ledger labelled each seat's column with a *viewer-relative* compass (the
  viewer always South), but Bridge vulnerability and scoring are *absolute* —
  seats {0,2} = N-S, {1,3} = E-W. For any viewer not at seat 0 (all of remote
  play, and hot-seat after a handoff) the ledger named the opposite pair from the
  vulnerability badge on the same screen, telling e.g. a seat-1 player they were
  N-S when they were E-W — a rules-relevant contradiction. The ledger now uses
  the fixed seat→compass mapping (0=S, 1=W, 2=N, 3=E); the table *layout* stays
  viewer-relative (you still sit at the bottom).

### Changed

- **Bridge (IMPs) rules text now describes the scale it actually uses.** The
  in-app rules and game catalog claimed the standard whole-IMP table
  (`100→3, 420→9`), but scoring uses a continuous BBO/Butler-style interpolation
  scored in tenths (`100→3.3, 420→9.8`); the boundary examples (`500→11`,
  `1100→15`) happened to agree, masking the mismatch. The text now states the
  continuous-tenths scale.

## 2.1.0 — 2026-07-01

Second deep-review pass: a repeat tip-to-tail sweep for correctness, dead code,
duplication, and stale documentation, ahead of extended user testing. No
public-API or wire changes; behaviour is unchanged except for the bot/bench
correctness fixes noted below.

### Added

- **React Testing Library harness.** The UI, previously covered only by
  Playwright e2e + manual testing, now has a unit-level component-test seam:
  `tests/ui/**/*.tsx` render in a jsdom environment (scoped via
  `environmentMatchGlobs`) with a first batch of tests over `LiveAnnouncer`
  (including the repeated-message re-announce contract), `SpeechBubble`,
  `ShortcutsHint`, and `PostHorn`. New dev deps: `@testing-library/react`,
  `@testing-library/dom`, `jsdom`.

### Fixed

- **Bridge PIMC — one bad world no longer aborts the whole move.** A
  `DDBudgetError` in a single sampled world now skips that world and continues
  the search instead of discarding the entire move's analysis.
- **Hearts / Spades — leading the point suit breaks it.** Leading a heart (resp.
  spade) now sets the broken flag, which previously only a discard did; the stale
  condition could over-restrict later leads.
- **Wire size guard counts UTF-8 bytes.** The oversize-frame check measured
  UTF-16 code units, under-counting multi-byte payloads; `serialize.ts` and the
  Worker now measure real bytes against one shared `MAX_WIRE_BYTES`.
- **Remote client keepalive.** The browser remote client sends a periodic `ping`
  so an active-but-quiet table isn't evicted by the Worker's idle sweep.
- **Persistence — reject a corrupt `bids` blob** on load instead of crashing on
  resume.
- **WsClient reconnect** must reuse the same instance (the bot driver and seq
  cursor live there); it now throws on misuse, and the test asserts resumed play.
- **useMatch reseeds bot RNGs on game switch**, matching `reset()`.
- **Bench (bridge-eval) off-by-one.** Boards were dealt one hand-number too high,
  stamping the wrong board vulnerability into scoring; fixed to match the tests.
- **Bridge lead** no longer trusts an artificial partner 2♣/2♦/2♥ response to our
  1NT (Stayman / Jacoby transfer) as natural length on opening lead.

### Changed (internal cleanup)

- Removed dead fields and scaffolding: `MatchState.vulnerability`,
  `GameDef.handsPerSeat`, `OnCardPlayedResult.trumpJustSet`, `LocalClient.match`,
  and assorted unused re-exports / test locals.
- De-duplicated shared logic: a `src/games/phases.ts` for the fresh play/bid
  phases and the Whist-family trump flip; a core `controllerOf` helper (declarer
  controls the dummy); shared `tricksWon` / `bridgeRole` / declaring-side split in
  scoring; unified `STRAIN_ORDER` and `isStandardSuit`/`STANDARD_SUITS` usage;
  seat iteration standardized on `SEATS`; one reconstruction projection shared by
  the seated and spectator paths.
- Worker routing test now iterates the live `GAMES` catalog (pins Bridge and
  Bridge IMPs); a replay test asserts its precondition instead of silently
  skipping.

### Documentation

- Corrected stale counts, attributions, and claims across `README`,
  `QUICKSTART_WINDOWS`, `STAGE3_PROTOCOL`, `DD_SOLVER_PLAN`, `STAGE6_BRIDGE_PLAN`,
  `src/ui/README`, and many source-file headers/comments (retry counts, the
  now-shipped double-dummy solver, the Bridge `call` move and projection fields,
  focus-trap coverage, the Worker idle model, and more).

## 2.0.0 — 2026-07-01

Major release. Promotes the accumulated post-1.0 work — the double-dummy PIMC
Bridge card-play engine, the constructive Bridge bidder, playing-style personas,
and a ~2× faster Zobrist double-dummy solver — into a tagged version, alongside a
full tip-to-tail correctness / robustness / accessibility / security review.

### Fixed (full-codebase review)

- **Engine — `firstLeader` honored on direct-to-play deals.** Games that dealt
  straight into the playing phase (Whist, Sloppy Seconds, Diminishing Whist, and
  Hearts' every-4th "hold" hand) hard-coded `currentPlayer: 0`, so **every hand**
  of the no-bidding games opened with seat 0 regardless of dealer rotation, and
  Hearts hold hands ignored the holder-of-2♣ rule. `dealHand` now routes a fresh
  playing phase through `firstLeader`, the single source of truth.
- **Wizard — a led wizard imposes no follow suit.** Playing a real card after a
  led wizard wrongly forced later followers to follow that card's suit (and let
  table-memory infer false voids). A led wizard now sets no suit for the trick.
- **Spades — standard nil scoring.** A nil bidder's tricks no longer count toward
  making the partner's contract; they are only ever bags. The MC bid optimizer's
  nil payoff sign was also inverted (it read breaking a nil as a small *gain*),
  and the Tactician now ducks under its own nil bid rather than busting it.
- **Bridge (IMPs) — passed-out boards scored against par.** A four-pass auction
  hard-coded a zero score and skipped `def.scoring`, making the documented
  passed-out par-IMP penalty unreachable; the pipeline now runs for passed-out
  boards.
- **Bridge bidder — slam sign-offs stay in the agreed trump.** Blackwood /
  king-ask placements below the artificial ace/king response degraded to PASS,
  stranding the contract in the response strain; they now bid the cheapest legal
  level in trump (or NT). A quantitative 4NT over 2NT now needs the 21-count
  maximum to accept (was a no-op at the 20 minimum).
- **Wire — `declarerVulnerable` survives the round-trip.** Remote Bridge bots
  reason over a reconstructed view that dropped the declaring side's
  vulnerability, so they mis-scored every vulnerable board; it is now re-derived
  from the (already public) contract + board vulnerability. Added `table-full` /
  `role-conflict` error codes and made phase-mismatch classification uniform.
- **Reference server / Worker — hardening.** A reducer throw is now contained to
  the offending socket instead of crashing the process/DO; outbound backpressure
  drops a stalled client instead of buffering unboundedly; a leave-then-rejoin on
  the same socket no longer strands a seated-but-unreachable player; exact
  optimistic-concurrency on `stateVersion`. The Worker adds a per-room connection
  cap, oversize-frame rejection, an idle-timeout alarm that evicts silent rooms,
  and an env-driven CORS/Origin allowlist. A server ping/idle heartbeat reaps
  half-open sockets. (The `playerId`-as-sole-credential trust model is documented
  as a known limitation pending session tokens.)
- **Bots — quality + safety.** The Forecaster evaluates every candidate card on a
  shared set of determinized worlds (common random numbers), so sampling luck no
  longer flips the choice (Whist Forecaster win-share 50%→80%); the Strategist
  isolates each MCTS iteration and honors small hard time budgets tightly; the
  Specialist throws on an empty legal set instead of returning undefined.
- **UI / accessibility.** Keyboard card play uses native per-card focus as the
  single source of truth (the roving highlight could desync from DOM focus so
  Enter played the wrong card); the live region re-announces repeated identical
  messages; trick-win announcements resume every hand; the replay viewer renders
  from the viewer's seat; modals trap focus; the remote "silent drop" fallback no
  longer leaves the action widgets enabled-but-dead; the tournament hook aborts on
  unmount; corrupt saved-game blobs are rejected before they can crash a render.
- **Tests + docs.** Replaced meaningless bot-strength thresholds (the Wizard case
  passed even when the bot was worse than Random) with score-based, terminating
  metrics; made a vacuous reasoning-peek assertion deterministic; the barrel now
  exports all nine games (guarded by a test); README architecture map, bot list,
  and "what's next" reconciled with the shipped code.

### Changed

- **Double-dummy solver ~2× faster (Zobrist transposition table).** The solver's
  transposition table was keyed by a rebuilt ~40-character string per
  trick-boundary node (`Map<string, …>`) — enormous allocation and hashing on the
  hottest path. It now uses a 64-bit **Zobrist** hash updated incrementally in
  play/undo (two XORs, no string) into a module-level, generation-stamped, 4-way
  set-associative **typed-array** table reused across solves. Full 64-bit keys are
  stored and verified, so index collisions are misses (never wrong values) and a
  true collision is ~2⁻⁶⁴; results are byte-identical and deterministic. Measured
  ~1.8–2.1× at 5–8 cards/hand (an 8-card solve 484 ms → 231 ms). This is Phase 1 of
  `DD_SOLVER_PLAN.md`; the node-count reducers (quick-tricks bounds, rank
  normalization) in later phases multiply on top and are what unlock a deeper
  `ddMaxCards` and true double-dummy par grading. Guarded by a new differential
  test (`tests/doubleDummyDifferential.test.ts`) that pins every result to a frozen
  pre-optimization oracle (`modules/doubleDummyRef.ts`), plus a benchmark
  (`bench/dd-bench.ts`).

### Added

- **Bridge table readability pass (UI).** Four fixes from play-testing feedback.
  (1) The bid picker (`AuctionBox`) enlarges the level×strain glyphs and adopts a
  four-color-deck palette so ♠ (blue) and ♣ (green) no longer blur together —
  driven by a shared `SUIT_COLOR` map (`ui/data/cardLabels.ts`) that resolves
  from theme variables (`--t-suit-*`), keeping contrast in both night and light
  themes; the felt cards keep the two-color scheme. (2) The hand-summary result
  (`HandSummaryModal/BridgeBreakdown`) now leads with a large **MADE / DOWN**
  badge (green/red) beside the four-colored contract, with tricks taken and any
  IMP swing on a quieter line. (3) The cumulative `StatsPanel` is shorter — the
  strategy row folds into the name header, the wins cell collapses to a single
  `count · %` line, and padding tightens — and the keyboard-shortcut hint moves
  from the left column to the right sidebar. (4) A new read-only `DeclarerPeek`
  reveals the declarer's hand to a **human sitting as dummy** (whose bot partner
  is playing the contract) so they can follow the line of play; it is shown only
  to the dummy about their own partner, never to a defender.
- **Bridge playing-style personas (`bots/bridgePersona.ts`).** Strength tiers
  (Random … Strategist) decide how well a bot searches; a persona decides its
  *style* within that strength, the way real players are "aggressive," "sound,"
  "tricky." A persona is a small bag of dials the bidder and opening-lead engine
  read — opening discipline, game/slam/competitive "shade" (points shaved off a
  threshold), and lead disposition — so one dial moves a whole family of decisions
  coherently. Ships **Standard** (the tuned baseline, all dials neutral —
  behaviour identical to before), **Dasher** (aggressive: light openers, thin
  games and fragile slams, hard competition, active leads), and **Anchor**
  (conservative: sound openers, solid games only, quiet competition, passive
  leads). Wired through `makeStrategistBot({ persona })` (and `makeBridgeBidder`).
  Over 2000 boards the profiles separate cleanly — pass-out rate Anchor 21% ·
  Standard 9% · Dasher 2%; slam-reach 33% · 44% · 56% — with no behaviour change
  when no persona is set. UI seat-selection is the natural follow-up.
- **Constructive Bridge bidding — the bots now reach their games and slams.** The
  auction bidder (`bots/bridgeBidder.ts`) was deliberately timid: opener bid once
  and passed, responder made at most one non-forcing raise, and 1NT was never
  raised to game without a four-card major — so a partnership with 26+ combined
  points died in a partscore. A simulation graded against the human table
  yardstick (combined HCP + best fit → the contract that *should* be reached) put
  game-reach at **8.6%** of the boards that had a game on, and slam-reach at 0%.
  It is now a light Standard American point-count system: responder captaincy
  that jumps straight to the right level (single / limit / game raises), opener
  rebids that show the strength the opening hid, and an invitation-accept layer
  so 25+ combined lands in game. Same simulation now: game-reach **76%**,
  slam-reach **44%**, a **68%** make-rate on the games it bids, and only ~3% thin
  (< 23 HCP) games. Head-to-head with identical double-dummy card play it beats
  the old timid bidder decisively on raw points. The constructive tree also stays
  alive over opponent interference instead of falling silent.
- **Standard bidding conventions.** On top of the existing weak-twos / Stayman /
  Blackwood-answer, the bidder now knows the gadgets a human partner will try:
  **2NT (20–21) and strong 2♣ (22+, game-forcing) openings** and **weak 3-level
  preempts**; **Jacoby transfers** over 1NT (both seats); **Blackwood 4NT** it can
  now *initiate* — asking, then placing the small slam / signing off / driving the
  5NT king-ask for a grand — plus **quantitative 4NT** over a natural notrump
  auction (distinguished from Blackwood by whether a trump is agreed); and
  **takeout doubles** of an opponent's opening with a mandatory advance (never
  left in as a penalty double). Each fires only in its exact sequence and degrades
  to a legal call; a 200-auction fuzz asserts no illegal call is ever produced and
  every auction terminates.
- **Auction-aware Bridge opening leads (`bots/bridgeLead.ts`).** The card play
  only solves the endgame double-dummy; the first ~6 tricks were the generic
  trick-maximiser, which on opening lead just led "the suit with the fewest known
  voids, high card if no trumps are out" — i.e. it happily led away from kings and
  crashed its own honours, gifting declarer the trick that floats a fragile slam.
  The Strategist's defenders now lead by standard rules: partner's bid suit, top
  of a solid honour sequence, a small singleton for a ruff vs a suit contract,
  fourth-best vs notrump, and — the point — a passive honour-preserving lead (a
  trump, or a no-honour suit) rather than breaking a new honour suit, especially
  against a slam. Declarer's leads and all follow-play are unchanged. Effect
  (400-board self-play): declarer's make-rate falls from **64% → 54%** and mean
  result from +0.04 to **−0.32 tricks** — i.e. the defence now finds the killing
  lead instead of handing over tricks. Because only the defence changed, this is a
  strict gain in human play (the bot defends much better; its declaring is
  untouched). It also surfaces the next bottleneck: declarer's *early* play (trump
  management, suit establishment) is now the weaker half and is the natural
  follow-up.
- **Bridge declarer play — trump management + notrump hold-up (`bots/bridgeDeclarer.ts`).**
  The card play only solves the last ~7 cards double-dummy; before that the
  generic trick-maximiser never leads a trump on its own, so a suit-contract
  declarer never *drew* trumps and leaked solid contracts to defensive ruffs. The
  Strategist's declarer now (a) pulls the defenders' trumps when it has control
  and no ruffing value in the short hand, and (b) plays the notrump **hold-up**
  (the rule of seven — ducking a defender's long-suit lead with a lone ace to sever
  their communication). Both read only public info plus the declarer's own two
  hands. Trump management lifts declarer's make-rate **54% → 58%** over 400
  self-play boards and, on the solid 28–30 HCP games it had been misplaying,
  **65% → 71%**. The hold-up is bench-neutral (the trick-maximiser already plays
  second-hand-low, and the double-dummy endgame recovers many hold-up positions),
  but it is correct play that matters more against human defenders than against
  the bench's double-dummy defence. Deeper exact play is *not* the cheap next
  lever: measured double-dummy solve cost is ~13 ms at 6 cards/hand but ~490 ms at
  8, so pushing the endgame solver deeper (which would improve declarer and
  defence together) needs a faster solver — the highest-value future direction.
- **Bridge bot evaluation harness (`bench/bridge-eval.ts`).** Simulates N boards
  and grades bidding (HCP + fit → expected contract) and play (replays each board
  with PIMC, reporting contract make-rate, defensive set-rate, and result vs
  contract), plus an A/B mode that pits a candidate bidder against a baseline with
  identical card play for a clean raw-point differential. `tsx bench/bridge-eval.ts
  1000` for bidding, `--play` / `--ab` for the rest.

- **Double-dummy Bridge card play (Strategist).** A new exact double-dummy
  solver (`modules/doubleDummy.ts`) — alpha-beta with zero-window probing, a
  flagged transposition table, and equivalence collapsing over a bitmask board —
  drives a Perfect-Information Monte-Carlo card player (`bots/bridgePlay.ts`):
  it samples plausible layouts consistent with what the seat knows (the exposed
  dummy is already seated as known), solves each exactly, and plays the move
  optimal across the most layouts. The Strategist uses this for Bridge and
  Bridge (IMPs) instead of IS-MCTS, lifting declarer and defensive play to a
  competent-human standard — it draws trumps, finesses, counts the endgame, and
  never overruffs its own partner. The auction still uses the shared bidder, and
  every other game keeps IS-MCTS. The reasoning peek shows per-move votes and
  expected double-dummy tricks. Selected automatically for Bridge via a new
  per-game recommended-bot default; the engine still never names Bridge (gated on
  the `useDoubleDummy` bot hint).

### Fixed

- **Rule-based bots no longer waste a card beating their own partner.** The
  trick-maximizing Tactician (also the search bots' rollout/fallback policy) was
  partnership-blind: it treated a partner's winning card as an enemy to beat,
  so in Bridge it would overruff or overtake its own partner's winning trick for
  no reason ("dumping a smaller trump on your own higher trump"). It now trusts a
  winning partner and plays its lowest discard — correct third/fourth-hand play.
  Gated on `partnerships`, so the solitaire trick games are untouched.

## 1.0.0

First stable release. The full game canon — **nine games** including Contract
Bridge — with online play, the bot ladder, and a finalized engine API.

### Added

- **Contract Bridge.** The canon's hardest game, added end-to-end behind
  game-agnostic declarative seams (the engine never names Bridge): a multi-round
  auction (`AuctionProtocol`), partnerships, the contract / declarer / dummy, the
  declarer playing the exposed dummy (a server+client authorization concern via
  `controllerForSeat`, not an engine branch), duplicate contract scoring with the
  full doubled/redoubled undertrick ladders, and the standard **16-board
  vulnerability cycle**. Plays local and online; the IS-MCTS bots reason over the
  exposed dummy as a known hand with a per-side reward.
- **Bridge (IMPs).** A sibling variant that scores each board at swing-IMPs (the
  raw point swing → IMPs via the standard table, raced to an IMP target) instead
  of raw points, taming single-board variance. Rides the existing sum-to-target
  match aggregation; the bots keep their raw-swing reward.
- **Hearts: no points on the first trick** — the near-universal rule, as a
  composable legal-move filter.
- **Spades: nil** (bid 0 for ±100 to the team) **and sandbags** (10 accumulated
  overtricks dock the team 100), completing the game's standard scoring.
- **Engine: `finalizeMatch` cross-hand accumulator seam** (`MatchState.aux` + an
  optional `GameDef.finalizeMatch` hook). Default-off, so non-accumulator games
  are byte-identical; it carries the Spades bag counts and unblocks any
  running-counter rule.
- **Remote-mode table parity.** `RemoteApp` is no longer a connection-status
  shell — it now renders the full felt (the same presentational `Table`,
  scoreboards, `HandFan`, `BidPicker`, `PassPicker`, `MatchBadge` as local
  mode) driven entirely by `useRemoteMatch`'s server pushes. The components
  were already server-state-shaped; the only new code is a thin
  view-model (`data/remoteView.ts`) that synthesizes the inputs the wire
  protocol doesn't carry — display names (`You` / `Seat N`), per-seat
  strategy ids (ours `human`, opponents a no-label sentinel), trick/card
  counts, and turn gating (`remoteActionState`). Moves are
  optimistic-concurrency-gated: the action widgets disable while a move is in
  flight so a double-click can't race the authoritative reply. Adds the
  connection states LocalApp never sees — connecting, "waiting for the table
  to fill" (the reference server seats only real players), and a match-over
  banner — plus a live announcer and a collapsible connection-details strip.
  Pure view-model logic is unit-tested against real engine/`reconstruct`
  output. Known follow-ups (separate roadmap chunks): server-side bot fill so
  a lone browser can play, a per-hand summary (the server auto-advances
  scoring → deal in one step today), and a client-side trick-hold beat.

### Changed

- **Spades scoring is now complete** — supersedes the v4.2 note that it "omits
  sandbags and nil bonus." Both ship (see Added). The remaining v4.2 limitation,
  a partner-aware Tactician, is still open.
- **`MatchState` / `MatchView` gain an optional `aux` field** and `GameDef` an
  optional `finalizeMatch` hook (additive; the wire protocol stays at v2 — `aux`
  rides the view pass-through). The seven pre-Bridge games are unchanged.

### Security

- **Bump `ws` to `^8.21.0`** — closes GHSA-96hv-2xvq-fx4p (high-severity
  memory-exhaustion DoS from tiny WebSocket fragments) in the Node
  transport (`src/server/transport/`). Transitive `js-yaml` / `@babel/core`
  advisories patched via the lockfile. (The remaining `vite` / `vitest`
  dev-toolchain advisories need major-version migrations and are deferred.)
- **Engine trusted client-supplied card `suit`/`rank`.** `applyPlay` matched
  a play by `id` only, then stored the client's card object verbatim into
  `completedTricks` / `wonCards` and fed it to `nextLeadSuit`,
  `onCardPlayed`, and `determineWinner`. A hostile client could send a real
  id with a forged suit/rank (e.g. `{suit:'wizard', rank:15,
  id:'diamonds-13'}`) and corrupt the lead suit and trick winner. Both
  `applyPlay` and `applyPassSelect` now canonicalize by `id` against the
  engine's own hand, so forged fields are ignored. Reachable end-to-end via
  the wire reducer (`validateMove` → `applyMove`). Regression tests added.
- **`passSelect` accepted duplicate card ids → deck inflation.** Membership
  was checked per card but uniqueness was not; `performPassSwap` removed a
  duplicated id once (via a `Set`) but distributed the whole array, so
  passing `[A,A,A]` grew the 52-card deck to 54 and duplicated a global card
  id across hands. Duplicate selections are now rejected. Regression test
  added.
- **Worker `MatchRoom` did not bind the socket to its `playerId`.** The DO
  authenticates a socket's identity from the URL `?playerId=` but then fed
  message bodies to the reducer without checking that the body's `playerId`
  matched. A connected client could forge the field to play another seat's
  cards, bid/pass on their behalf, or `leave` their seat. `MatchRoom` now
  rejects (close 1008) any frame whose `playerId` differs from the socket's
  — mirroring `WsServer`'s one-socket-one-identity rule.

### Fixed

- **`InProcessServer` leaked per-player sequence cursors on `leave`.**
  `handleLeave` cleared the seat binding, sink, and spectator subscription
  but not `lastSeqByPlayer`. A later re-`join` under the same `playerId`
  (whose fresh client resets `seq` to 0) had its first move wrongly
  rejected as `out-of-order-seq` — because the seq check precedes the seat
  check — and the map grew unbounded across churned players. The cursor is
  now dropped on `leave` only (a transport `disconnect` still keeps it so an
  in-session `rejoin` stays monotonic). Regression test added.
- **Worker `MatchRoom` reconnect-supersede race.** A second socket for the
  same `playerId` registered a new sink, but the first socket's later
  `close` called `server.disconnect(playerId)` unconditionally and wiped
  it, silently muting the live client. `MatchRoom` now tracks the active
  socket per player and only releases on close if it is still current —
  mirroring the guard already proven in `WsServer`.
- **Duplicate placeholder card ids across opponent hands.** `reconstruct`
  restarted its placeholder index per seat, minting the same
  `__placeholder-0` into three hands; card ids are a global key (Sets/Maps,
  dedup), so it now runs a single counter across all hidden hands. Public
  `placeholderCard(idx)` is unchanged. Regression test added.
- **Hearts e2e "reaches a playable hand" timed out.** The per-game e2e
  waited for the hand fan, but Hearts opens in the passing phase, which
  renders `PassPicker` (not `HandFan`), so the label never appeared. The
  pass picker now carries an accessible `role="group"` / `aria-label`
  (parallel to the hand fan, an a11y win in its own right), and the e2e
  accepts either surface as the "table is playable" signal. (Pre-existing
  failure on `main`, surfaced by this PR's CI.)
- **`InProcessServer` leaked spectator subscriptions on transport drop.**
  `disconnect` removed only the sink; a spectator (which can never send a
  clean `leave` after its socket dies) stayed in the `spectators` set
  forever, so the set grew unbounded across spectator churn and every
  `broadcastState` wasted work iterating dead ids. `disconnect` now reclaims
  the spectator subscription and seq cursor for any non-seated id; seated
  players keep both so `rejoin` still resumes. Regression test added.
- **Remote-mode move submission could soft-lock after a rejected move.**
  `useRemoteMatch` latches `lastSentVersionRef` on send for optimistic
  concurrency, but only cleared it on `welcome`. A *successful* move
  self-heals (the server bumps `stateVersion`), but a *rejected* move leaves
  the version unchanged, so the latch blocked every resubmit at that version
  — wedging the player until reconnect. The latch is now released when a
  move-response `error` arrives.
- **`PassPicker` kept a stale selection across a hand/seat change.** The
  local card selection was reset on commit but not when the hand or viewer
  changed underneath (new deal, pass-and-play handoff). A surviving selection
  of ids no longer in hand left the commit button enabled (it checks the raw
  count) while committing fewer than `passSize` cards — a silent no-op. The
  selection now resets when `viewerSeat` or the hand number changes.

## v4.2 — Stage 3 connectivity + Spades + infrastructure

The landmark Stage-3 release. Adds the seventh game (Spades, the first
partnerships test), the browser-side hook + reference Cloudflare
deployment for server-authoritative multiplayer, and infrastructure
that keeps it honest.

### Added

- **Spades** — partnership trick-taker. Seats (0, 2) vs (1, 3), fixed
  trump, spades-broken legal rule. Per-team scoring routes the same
  payoff to both partner seats so `SeatTuple<number>` is preserved
  without engine changes — partner cumulative scores stay in lockstep
  by construction. v1 limitations documented inline: no sandbags,
  no nil bonus, no partner-aware Tactician (falls back to
  `trickMaximize`).
- **`useRemoteMatch` hook + `RemoteApp` shell.** Browser-side hook
  that mirrors `useMatch`'s surface, driven by server pushes over a
  `RemoteTransport` (WebSocket reference impl ships). The connection
  shell is lazy-loaded (16KB gzipped) and rendered only when
  `settings.mode === 'remote'`.
- **`worker/`** — Cloudflare Workers + Durable Objects reference
  deployment. `MatchRoom` wraps `InProcessServer` one-per-match;
  lobby Worker routes `/match/:gameId/:matchId/ws` to its DO via
  `idFromName`. Engine + wire layer reused verbatim. Independent
  workspace with its own `package.json`, `tsconfig.json`,
  `wrangler.toml`.
- **`src/wire/reconstruct.ts`** — shared `PlayerView` /
  `SpectatorView` → `HandState` reconstruction. Used by both the
  Node-side `LocalClient` and the browser-side `useRemoteMatch`
  hook.
- **`src/wire/migrations/`** — typed slot for future wire-version
  migration shims. Identity migration for `WIRE_VERSION = 2`; rejects
  unknown source versions. Pinned by 10 contract tests.
- **`bin/check-bundle-size.ts`** — gzip-sizes `dist/assets` and gates
  against per-pattern budgets (main 100KB gz, lazy chunks ≤ 30KB gz,
  CSS 8KB gz). Wired into CI after `ui:build`.
- **Bench `--strict` mode** — per-row `knownDeltaPct` absorbs
  documented v3.0 baseline gaps (see `STAGE2_PLAN.md` "What's left
  after the four buckets") so `--strict` is CI-usable. Default
  tolerance widened to 8pp.
- **`StrategistConfig.timeBudgetMs`** — wall-clock budget for
  `chooseCard`. Useful for tight-CPU environments (Cloudflare DO
  WebSocket message budget, slow-device thin clients). Default unset
  preserves v3.0 behavior exactly.
- **E2E specs (Playwright)** — `games.spec.ts` covers all seven games
  via picker → intro → table reaches a playable hand;
  `persistence.spec.ts` verifies `trystero:v1` localStorage survives
  reload with the right game id.
- **Settings → Network tab** — `mode: 'local' | 'remote'` toggle and
  WebSocket URL field. `settings.mode` and `settings.remoteUrl` join
  the persisted blob; old persisted state migrates cleanly via the
  existing `{ ...DEFAULT_SETTINGS, ...persisted }` merge.

### Changed

- **`App.tsx` decomposition** — extracted `useTournament`,
  `useSpeechBus`, `useKeyboardShortcuts` into `src/ui/hooks/`. App.tsx
  shrank from 1167 → 1045 lines without behavior change. App is now a
  thin router between local mode (`LocalApp`) and remote mode
  (`RemoteApp`); the routing preserves React's Rules of Hooks by
  threading `useSettings` once at the top and passing the result down.
- **`LocalClient` refactor** — view reconstruction moved into
  `src/wire/reconstruct.ts`, shared with the browser-side hook.
- **Wire barrel** — `src/wire/index.ts` now re-exports the migrations
  surface (`tryMigrateClient`, `tryMigrateServer`, `isMigratable`,
  `SUPPORTED_SOURCE_VERSIONS`).
- **Bench output** — per-row "(known)" tag flags documented
  baseline-offset rows; warning fires when `--strict` is requested at
  N < 500 (1-sigma variance > 2pp).

### Fixed

- **E2E persistence spec** — earlier draft used
  `addInitScript(() => localStorage.clear())` which runs on every page
  load including reloads, silently wiping the persisted match before
  the test could verify persistence. Replaced with a localStorage
  inspection that doesn't rely on the welcome-modal flow (the modal is
  intentionally re-opened on every mount, V3 parity).
- **E2E games spec** — earlier draft used anchored regexes
  (`/^spades$/i`); picker tile button accessible names concatenate
  name + era + tagline so anchored patterns never matched. Unanchored
  with `.first()`.
- **Cloudflare Worker WS lifecycle** — earlier draft used the
  WebSocket Hibernation API, which loses in-memory state
  (`InProcessServer.match`, `seatBindings`, `stateVersion`) on DO
  eviction; only the WS that sent a message got its sink reconnected;
  `deserializeAttachment()` returns `undefined` not `null` (the
  null-check would crash). Switched to the standard non-hibernation
  pattern (`server.accept()` + event listeners): the DO stays alive
  while any WS is connected, state persists in-memory naturally,
  broadcasts reach every connected client. Hibernation moved to
  documented future work (requires full state serialization).
- **`useRemoteMatch` reference churn** — `hand` was recomputed via
  an IIFE every render and `match` via a ternary, producing fresh
  object identities each pass and churning consumer
  `useMemo`/`useEffect` deps. Both wrapped in `useMemo`.
- **`RemoteApp` transport URL change** — close-and-rebuild side
  effect ran during render. Moved to a `useEffect` keyed on
  `settings.remoteUrl`; lazy-init of the initial transport stays in
  render (approved `useRef` pattern).

### Infrastructure

- 335 unit tests (was 300); CI green across Node 20 and 22 matrix;
  bundle budget enforced; worker typecheck wired into the same
  workflow. New tests:
  `tests/spades.test.ts`, `tests/strategist.test.ts` (+2),
  `tests/wire/migrations.test.ts`, `tests/wire/reconstruct.test.ts`,
  `tests/ui/inMemoryRemoteTransport.test.ts`,
  `tests/worker/routing.test.ts`.

## v4.0 / v4.1 (pre-v4.2)

See git log up to `45b3209` ("Merge pull request #6"): TypeScript
engine port at feature parity with v3.0 (`artifact/trystero.jsx`),
six games on the rules registry (Sloppy Seconds, Whist, Oh Hell,
Hearts, Wizard, Diminishing Whist), six bots (Random, Saboteur,
Tactician, Specialist, Forecaster, Strategist), Vite/React UI with
pass-and-play hot-seat + replay viewer + tournament harness, Stage 3
wire format v2 (`rejoin` + `spectate`, zod-validated), Node
WebSocket reference transport. See [`STAGE2_PLAN.md`](./STAGE2_PLAN.md)
and [`STAGE3_PROTOCOL.md`](./STAGE3_PROTOCOL.md).

## Stage 1 (v3.0)

`artifact/trystero.jsx` (~7.4K lines, single-file React) — the
architectural proof. Five games on a rules registry, six bots, IS-MCTS
Strategist, tournament harness. See [`artifact/PROJECT.md`](./artifact/PROJECT.md).
