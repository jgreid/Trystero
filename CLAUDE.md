# CLAUDE.md — working in this repository

Trystero is a platform for trick-taking card games: a game-agnostic TypeScript
engine, a Vite/React UI, a server-authoritative wire protocol, and a Cloudflare
Workers + Durable Objects reference deployment.

Where things are written down (keep it to these; a fact lives in one place):

- `README.md` — what the project is, the architecture map, how to run things.
- `ROADMAP.md` — what is open, grouped by kind. An item that ships is deleted
  from it; the CHANGELOG is the record.
- `CHANGELOG.md` — what changed and why (4.10.0 and earlier in `docs/history/`).
- `STAGE3_PROTOCOL.md` — the wire protocol spec.
- `docs/TESTING.md` — the tester kit (the manual checklists live there, nowhere
  else); `docs/RUNBOOK.md` — operating a deployment; `docs/QUICKSTART_WINDOWS.md`.
- `docs/PRIVACY.md` — what the app keeps and what reaches a server, for players;
  Settings → Save carries its short form. Change both when what is stored or sent changes.
- `lab/` — Playtest Lab baselines, `lab/bot-experiments.md`, the append-only
  log of bot ideas tried, kept and reverted, and `lab/rule-experiments.md`,
  the same for rule ideas (`npm run experiment -- <spec> --log "note"`).
- `docs/DESIGN_ETHOS.md` — what the table must say and the rules for laying
  it out (Tufte, Bauhaus, Pynchon); the table looks (Settings → Visual).
- `docs/N_SEAT_PLAN.md` — the plan for seats that drop out and N-seat tables: shipped
  for Knockout Whist, Ninety-Nine and tables of three to six; what is left (seat types
  typed by table size) is in `ROADMAP.md`.
- `docs/history/` — finished plans and audits (Stage 2, Bridge, the double-dummy
  solver, the 3.0 hardening plan and readiness review, the 2.x rules audit,
  the 2.4–3.1 roadmap). Read them for why something is the way it is; do not
  update them. Code comments cite their items by name (e.g.
  "V3_HARDENING_PLAN C4"; "ROADMAP 5" is an item of `ROADMAP-3.0.md`).
- "The Stage 1 artifact" in comments is the single-file prototype the project
  grew from. It left the tree in 3.5.0; `git show v3.4.0:artifact/trystero.jsx`
  (and `artifact/PROJECT.md`) has it.

## Commands

```sh
npm run check              # the pre-push gate in one command: typecheck, worker typecheck,
                           # lint, provenance:check, version:check, test:fast, ui:build and bundle:check (~1 min)
npm run bump -- minor      # a release's version in every place that states it, and the changelog's
                           # Unreleased becomes the dated release (bin/bump-version.ts; --dry-run);
                           # `npm run version:check`, part of `check`, fails when one disagrees
npm run feedback -- --host=https://<worker>   # the playtest feedback as one page of Markdown
                           # (bin/feedback.ts; token in TRYSTERO_ADMIN_TOKEN, never in a flag or a file)
npm run provenance:check   # dependency licences, and every shipped package, asset and web font credited
                           # in THIRD_PARTY_NOTICES.md (bin/check-provenance.ts; no install needed)
npm run typecheck          # engine, UI and e2e/configs, on TypeScript 7's native tsc (see below)
npm run worker:typecheck   # the Cloudflare Worker project (needs `cd worker && npm install` once)
npm run lint               # eslint src tests bench bin e2e worker/src + root configs
                           # (type-aware promise/switch rules on src/** and worker/src)
npm test                   # vitest, every project — ~2.5 min, the smoke suite dominates
npm run test:fast          # the engine and ui projects (~40 s)
npm run test:slow          # the six slow files: smoke, botStrength, strategist, doubleDummy* ... (~2 min)
npm run test:coverage      # the whole suite under v8 coverage → coverage/ (~15 min); per-directory
                           # floors in vitest.config.ts fail it on a regression (src/ and worker/src)
npx vitest run tests/<file>          # one file
npm run ui:build && npm run bundle:check   # production bundle + gzipped size budgets
npm run test:e2e           # Playwright (starts vite preview + bin/e2e-room-server.ts)
npm run lab -- --quick     # Playtest Lab: game-health metrics per game (skill, luck, seat edge,
                           # dead/consequential decisions, match shape); full run ~5 min
npm run lab -- --check     # compare with lab/baselines (CI weekly); --write-baseline re-records
npm run arena -- hearts --candidate=forecaster --baseline=tactician
                           # Bot Arena: duplicate A/B, keep / revert / no-difference (exit 1 = revert);
                           # --baseline-ref=main A/Bs a bot against itself at another commit;
                           # --log "note" appends to lab/bot-experiments.md (append-only)
npm run experiment -- euchre-dealers-partner
                           # rule experiment (a spec in bench/experiments/): variants on the same deals,
                           # two seeds, did the bots notice, habits settled, a verdict; --quick, --log "note"
npm run play -- new hearts  # text seat: play one seat in plain text, one decision per command
                           # (`npm run play -- 3`, `-- qs`, `-- next`); --bots=strategist --explain
npm run bench -- 500 --seeds=3 --strict --strategist=full --json bench-gate.json
                           # the weekly gate: 95 % CI per row vs recorded baselines (~10 min on
                           # 4 local cores; CI runs it as one job per game, ~30 CPU-min in all)
```

Two TypeScript packages are installed on purpose: `typescript-native`
(an npm alias for `typescript@7`, the Go compiler — no JavaScript API) runs
`tsc` for `typecheck` and `build`, and `typescript` (6.x, the last JS-based
line) exists only because ESLint's TypeScript parser needs the compiler API.
Do not "fix" the duplication; drop `typescript` 6 once typescript-eslint
supports 7. The build and test runners transpile with esbuild/oxc and use
neither.

Before pushing, run `npm run check`, and `npm test` when the engine, the bots
or a game changed (the `slow` project is the one thing `check` leaves out). CI runs
the fast tier on Node 22 and 24, the `slow` project once, plus e2e, on every PR;
`package.json` declares `engines.node` ≥ 22.22.2 (engine-strict: npm refuses older) (jsdom 30 / undici 8 need it).

## Conventions that matter

- **`wizard` in code is Maxwell's Demon to the player.** "Wizard" is its
  publisher's trademark, so since 4.5 every player-facing string says
  Maxwell's Demon and calls the winning cards Demons. The game id, the
  `'wizard'` suit on the wire and the identifiers are unchanged (saved
  matches and remote tables depend on them): do not rename them, and do not
  put "Wizard" in new player-facing text outside the Rules tab's sources.
- **The engine never branches on game identity.** `src/core/engine.ts` only
  asks a `GameDef` questions (`legalMoves`, `scoring`, `firstLeader`, …). A
  new rule is a composable module under `src/modules/`, a new game is a
  declarative `GameDef` under `src/games/`. Do not special-case a game id in
  core, wire, or server code.
- **No `Math.random` in core, modules, games, bots, or server.** Everything
  takes a `PRNG` (`src/modules/prng.ts`, seedable mulberry32). Game
  randomness in the UI goes through `unseededPrng()` in
  `src/ui/data/unseededPrng.ts`; `src/ui` may use `Math.random` only for
  non-game randomness (ids, backoff jitter, chatter). `WsClient` takes an
  `rng` option and otherwise seeds one from Web Crypto. Tests use fixed
  seeds; a test that depends on an unseeded random must assert a property
  that holds for every seed.
- **Hidden information stays hidden.** Wire views (`src/wire/view.ts`) and
  reconstruction (`src/wire/reconstruct.ts`) are built field-by-field, never
  by spreading `HandState`. Anything new on `HandState` is server-only until
  it is deliberately projected.
- **The server is the reducer.** `InProcessServer` validates with
  `validateMove` and applies with `applyMove`; every transport (Node
  `WsServer`, the Worker's `MatchRoom`, the e2e room server) only moves bytes.
  Its state is a plain-data `snapshot()`; the Worker persists it on every
  `onCommit`.
- **Bots must always produce a legal move.** Drivers re-validate and
  substitute a legal fallback (`src/core/botMove.ts`), but a bot that relies
  on it is a bug.
- **Bundle budgets are real.** `bin/check-bundle-size.ts` gates gzipped chunk
  sizes. React's runtime is split into `vendor-react-*.js` (vite.config.ts)
  so the main-chunk budget measures our code only. Lazy-load surfaces that
  are off the first-paint path.
- **Strict TypeScript.** `exactOptionalPropertyTypes` and
  `noUncheckedIndexedAccess` are on: spread optional fields conditionally and
  index with `!` only where the invariant is documented.

## Tests

- Unit tests live in `tests/` (flat for the engine, games and bots;
  `tests/{wire,server,ui,worker}` for those layers), run in Node; only
  `tests/ui/**/*.tsx` gets jsdom. Worker tests under `tests/worker/` drive the
  real Durable Object class with fake storage / `WebSocketPair` / `Response`.
- Server tests drive `InProcessServer` with bot-driven `LocalClient`s through
  the wire format; a passive recorder seat is the standard way to stall play
  at a chosen point.
- Playwright specs in `e2e/` run against the production bundle; the remote
  spec uses one isolated room per test attempt so retries never collide.

## Evidence

A claim about strength, balance or fun needs a measurement, and the
measurement needs to exercise the code path you think it does (the 2.x bug
B6 ran the wrong AI for weeks and invalidated every number taken under it).

- Bot change: `npm run arena -- <game> --candidate=<bot> --baseline-ref=main`
  (or `--baseline=<bot>`); put the verdict in the PR and `--log` it to
  `lab/bot-experiments.md`, kept or reverted. Check the log first: an idea
  recorded there as failed is not retried without a new reason.
- Rule or game change: `npm run lab -- <game>` before and after (or two
  `GameDef`s through `runLab` + `compareReports`); for "which rule is
  better?", a spec under `bench/experiments/` and `npm run experiment`, not
  a new bench file, and `--log` it to `lab/rule-experiments.md`; a metric that moves on
  purpose re-records `lab/baselines` with `--write-baseline` and says why.
- To see a game as a player does: `npm run play -- new <game>` and play a few
  hands; the Lab measures, the text seat shows what the numbers feel like.
- Report intervals, not single numbers, and say how many deals or matches.

## When you change something

- Add a `CHANGELOG.md` entry under **Unreleased** in the existing style
  (what changed, why, and the tests that cover it).
- Something a returning player should try gets a line in the newest note of
  `src/ui/data/whatsNew.ts` (a new note, with a new id, for a new release):
  the home screen shows it once.
- Keep `README.md` (the games table, the architecture map) and `ROADMAP.md`
  consistent with the code; doc drift is the usual defect. There is no
  hand-kept test list or test count: give a new test file a header comment
  saying what it covers instead.
- A new plan goes in the PR description or a short doc; when it ships, move
  it to `docs/history/` rather than keeping it current.
- A new dependency, image, sound or web font is credited in
  `THIRD_PARTY_NOTICES.md` (`npm run provenance:check` fails otherwise); a new
  game adds its designer, publisher or trademark there when it has one. No
  secret goes in the tree: CI scans every commit (`.gitleaks.toml`).
- Player-facing rule text lives in `src/games/rulesText.ts` (one entry per
  game, loaded only by the Rules tab; not on `GameDef`) and the
  `gameCopy` concepts (`src/ui/data/gameCopy.tsx`) — change both when a rule's wording changes.
- Do not skip, disable, or loosen a test to get green; fix the cause or make
  the assertion robust to the seed.
