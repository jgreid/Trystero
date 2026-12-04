# CLAUDE.md — working in this repository

Trystero is a platform for trick-taking card games: a game-agnostic TypeScript
engine, a Vite/React UI, a server-authoritative wire protocol, and a Cloudflare
Workers + Durable Objects reference deployment. Read `README.md` for the
architecture map and `ROADMAP.md` for what is planned next; the `STAGE*_PLAN.md`
and `*_PLAN.md` files are design rationale, `GAME_RULES_AUDIT.md` is the
rules verification record, `CHANGELOG.md` is the authoritative history, and
`V3_HARDENING_PLAN.md` is the review + plan for the 3.0.0 hardening release,
`V3_RELEASE_READINESS.md` its readiness review and gates, `docs/TESTING.md` the
tester kit (the manual checklists live there, nowhere else), and
`docs/RUNBOOK.md` is how to operate a deployment (logs, "a friend could not
join", purging a room).

## Commands

```sh
npm run check              # the pre-push gate in one command: typecheck, worker typecheck,
                           # lint, test:fast, ui:build and bundle:check (~1 min)
npm run typecheck          # engine, UI and e2e/configs, on TypeScript 7's native tsc (see below)
npm run worker:typecheck   # the Cloudflare Worker project (needs `cd worker && npm install` once)
npm run lint               # eslint src tests bench bin e2e worker/src + root configs
                           # (type-aware promise/switch rules on src/** and worker/src)
npm test                   # vitest, every project — ~2.5 min, the smoke suite dominates
npm run test:fast          # the engine and ui projects (~40 s)
npm run test:slow          # the six slow files: smoke, botStrength, strategist, doubleDummy* ... (~2 min)
npm run test:coverage      # the whole suite under v8 coverage → coverage/ (~5 min); per-directory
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

## When you change something

- Add a `CHANGELOG.md` entry under **Unreleased** in the existing style
  (what changed, why, and the tests that cover it).
- Keep `README.md` (architecture map, test list, "What's next"),
  `ROADMAP.md` status lines, and the relevant `STAGE*` document consistent
  with the code; the game-rules audit showed doc drift is the usual defect.
- Player-facing rule text lives in each game's `rulesText` and the
  `gameCatalog` concepts — change both when a rule's wording changes.
- Do not skip, disable, or loosen a test to get green; fix the cause or make
  the assertion robust to the seed.
