# Trystero — Windows Desktop QuickStart

A focused setup guide for running Trystero (TypeScript engine + Vite/React UI + the reference server) on Windows 10/11. The toolchain is Node-only and cross-platform; the notes below are the bits that bite specifically on Windows.

For the canonical architecture overview and full script reference, see [`README.md`](./README.md).

---

## 1. Prerequisites

| Tool          | Version          | Notes                                                       |
|---------------|------------------|-------------------------------------------------------------|
| Node.js       | 22.x (≥ 22.22) or 24.x LTS | CI runs on both; `package.json` declares `engines.node`. Avoid odd-numbered (non-LTS) releases. |
| npm           | bundled with Node | `package-lock.json` is committed — use `npm`, not yarn/pnpm. |
| Git for Windows | latest         | Brings `git` and a usable Bash if you want one.             |
| Modern Chromium-based browser | latest | For `npm run dev` (Edge, Chrome, Brave all work). |
| Playwright Chromium | optional   | Only required for `npm run test:e2e`; downloaded on demand. |

Install Node from <https://nodejs.org/> (MSI installer) **or** via a package manager:

```powershell
# winget (built into Windows 11 / recent Win 10)
winget install OpenJS.NodeJS.LTS

# chocolatey
choco install nodejs-lts

# scoop
scoop install nodejs-lts
```

Verify:

```powershell
node --version   # v22.x (22.22 or later) or v24.x
npm  --version
git  --version
```

## 2. Clone and install

Open **Windows Terminal** (PowerShell 7+ recommended; classic `powershell.exe` and `cmd.exe` also work). Pick a path without spaces or OneDrive sync if you can — both are fine, just less surprising.

```powershell
git clone https://github.com/jgreid/trystero.git
cd trystero
npm install
```

`npm install` pulls ~400 MB of dev tooling (TypeScript, Vite, Vitest, ESLint, Tailwind, React types). First run takes a minute or two; subsequent installs are near-instant thanks to npm's cache.

## 3. Run the app

```powershell
npm run dev
```

Open <http://localhost:5173> in your browser. The welcome modal appears on first visit — pick a game, click **Begin**. Bots play their seats automatically; click a card in your fan to play yours.

To stop the dev server: `Ctrl+C` in the terminal (PowerShell will ask once to confirm if it considers the job a batch).

## 4. Windows-specific gotchas

These are the ones worth knowing up front. None block the project; most you'll only hit if you go off the happy path.

### Line endings
The repo's `.gitattributes` (`* text=auto eol=lf`) checks every text file out with LF regardless of your global `core.autocrlf`, so a fresh clone is fine as is. If you cloned before it existed, or you keep `core.autocrlf=true` (the Git for Windows installer's default) and see whole-file diffs, normalise once with `git add --renormalize .`. Recommended global setting:

```powershell
git config --global core.autocrlf input
```

### Long paths
`node_modules` nests deeply. If you see `ENAMETOOLONG` or `EPERM` during install, enable long-path support once:

```powershell
# Run PowerShell as Administrator
git config --system core.longpaths true
New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" `
  -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force
```

### PowerShell execution policy
If `npm` refuses to run scripts (`cannot be loaded because running scripts is disabled`), allow signed local scripts for your user:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

### Passing arguments to npm scripts
Use `--` as the separator, exactly as on Linux/macOS. PowerShell preserves it:

```powershell
npm run demo -- hearts
npm run bench -- 500
npm run bench -- 500 --strategist=full
```

### Port 5173 already in use
Vite is configured with `strictPort: false`, so it will auto-pick the next free port (5174, 5175, …). Watch the dev-server banner for the actual URL. If you want to force a port:

```powershell
npm run dev -- --port 5180
```

### Windows Defender / corporate AV
Real-time scanning slows `npm install` and the Vitest worker pool noticeably. If you control your AV, add an exclusion for the repo's `node_modules\` folder.

### Firewall prompt
The first time you run `npm run dev` or `npm run test:e2e`, Windows Defender Firewall asks whether to allow Node.js to accept inbound connections. Local-only (private networks) is fine for development.

## 5. All scripts (PowerShell)

The subset a Windows playtester needs, with the syntax shown for PowerShell; the full list (Worker, bench, demos) is in `package.json` and `README.md`:

```powershell
npm run check                           # the pre-push gate: typecheck, worker typecheck, lint, test:fast, ui:build, bundle:check
npm run typecheck                       # TypeScript 7 native tsc --noEmit (engine, UI, e2e + root configs)
npm run worker:typecheck                # same, for the Cloudflare Worker (needs `cd worker; npm install` once)
npm test                                # vitest run — every project
npm run test:fast                       # the engine and ui projects (what `check` runs)
npm run test:slow                       # the six heavy files (smoke, botStrength, strategist, doubleDummy*, …)
npm run test:coverage                   # the whole suite under coverage → coverage\
npm run test:watch                      # vitest in watch mode
npm run lint                            # ESLint over src, tests, bench, bin, e2e, worker\src and the root configs
npm run test:e2e:install                # one-time Playwright Chromium download (~150 MB)
npm run test:e2e                        # Playwright browser smoke
npm run bench                           # empirical ladder, N=100 (~2 min)
npm run bench -- 500                    # tighter numbers (~10 min)
npm run bench -- 1000                   # the Stage 1 artifact's sample size (~30–60 min)
npm run bench -- 500 --strategist=full  # full adaptive Strategist budget (~6× slower)
npm run demo                            # in-process Stage 3 server + 4 bot clients, whist
npm run demo -- hearts                  # other game: sloppySeconds | whist | ohHell | hearts | wizard | diminishingWhist | spades | bridge | bridgeImps
npm run demo -- whist quiet             # suppress the per-message trace
npm run dev                             # Vite dev server (http://localhost:5173)
npm run ui:build                        # Production bundle into dist/
npm run ui:preview                      # Serve the prod bundle on http://localhost:4173
npm run bundle:check                    # gzipped chunk-size budgets (after ui:build)
npm run wsdemo -- whist --spectate      # WebSocket transport: 4 bots over real frames + a spectator
```

## 6. Key features to check (20-minute manual pass)

A clean smoke test of the surface area no headless suite covers. Use the in-app keyboard shortcuts: `?` = welcome / game picker, `,` = settings, `Esc` = close modal, `Tab`/`Shift+Tab` = move focus across the legal cards, `Enter`/`Space` = play the focused card.

1. **All nine games launch.** Cycle through the welcome modal (`?`), play one full hand each of: Sloppy Seconds, Whist, Oh Hell, Hearts, Wizard, Diminishing Whist, Spades, Bridge, Bridge (IMPs).
2. **Hot-seat handoff.** Settings (`,`) → **Bots** → swap two seats to `human`. Between those seats' turns the `HandoffOverlay` should hide the table.
3. **Replay.** Finish a hand, click **Replay** on the summary modal, scrub through the tricks.
4. **Tournament harness.** Settings → **Bots** → all four seats to bots → click **Run 50**. Confirm the cumulative-stats modal opens, with strict / shared-best / shared-worst columns plus means, medians, streaks.
5. **Settings persistence.** Settings → **Visual** → switch theme to **light**, reload — theme stays. (Backing store: `trystero:v1` in `localStorage`; an in-progress match resumes too.)
6. **Strategist reasoning peek.** Settings → **Bots** → seat 0 = `strategist`, and on the same tab enable **Show bot reasoning**. The panel should refresh per turn with the top-5 MCTS candidates.
7. **Speech bubbles.** Leave bot seats on their default strategies and watch the per-personality lines fire across plays, passes, and Hearts queens.
8. **Production bundle.** `npm run ui:build`, then `npm run ui:preview`, then visit <http://localhost:4173>. Confirms Vite's prod build doesn't mask anything the dev server smooths over.

## 7. Key tests to run (what each one guards)

Run the whole suite with `npm test`. The notable files (see `tests/`):

| Test file                       | What it pins down                                                        |
|---------------------------------|--------------------------------------------------------------------------|
| `engine.test.ts`                | Full-hand completion per game, scoring invariants, illegal-move rejection. |
| `smoke.test.ts`                 | Every non-Strategist bot × every game × 25 hands (1125 hands across 9 games). The big regression net. |
| `strategist.test.ts`            | Strategist completes every game; reasoning peek; cache invalidation; reward inversion; timeBudgetMs early-exit. |
| `botStrength.test.ts`           | Tactician > Random (≥35%), Saboteur < Tactician (≤18%), Forecaster > Random (Whist). |
| `trickWinner.test.ts`           | Wizard precedence, jester-led, effective lead.                           |
| `legalMoves.test.ts`            | Hearts 2♣ opening, hearts-broken rule, Wizard specials always legal.     |
| `scoring.test.ts`               | The base scoring pipelines, shoot-the-moon, hook-rule miss. (Bridge/Spades scoring: `bridgeScoring`, `bridgeImpScoring`, `spadesSandbags` tests.) |
| `memory.test.ts`                | Void inference with and without special-card pollution.                  |
| `determinize.test.ts`           | Hand-size preservation, void respect, Wizard specials.                   |
| `simulator.test.ts`             | Reaches scoring per game; all cards consumed; idempotent.                |
| `deck.test.ts`                  | Deck composition for STANDARD_52 / WIZARD_60 / Pinochle-shaped doubles.  |
| `diminishingWhist.test.ts`      | Variable hand size (7→1 cycle), 1-card hand completion, match termination. |
| `serialization.test.ts`         | HandState / MatchState JSON round-trip, mid-trick restore, Wizard identity. |
| `wire/messages.test.ts`         | Wire-message round-trip per kind, version negotiation, malformed-input rejection. |
| `wire/view.test.ts`             | `PlayerView` hides opponents' hands; passing-phase selection masking.    |
| `wire/validate.test.ts`         | `validateMove` rejection codes (`not-your-turn` / `illegal-move`).       |
| `server/inProcessServer.test.ts`| Stage 3 reference server: handshake, validation, full match via wire.    |
| `handoff.test.ts`               | UI hot-seat handoff overlay logic. (UI tsconfig project.)                |
| `persistence.test.ts`           | `localStorage` blob round-trip; resume after reload. (UI.)               |
| `replay.test.ts`                | Replay scrubber state. (UI.)                                             |
| `tournament.test.ts`            | Tournament harness aggregates. (UI.)                                     |

To run just one file:

```powershell
npx vitest run tests/engine.test.ts
```

For the nine Playwright specs — `smoke` (welcome modal mounts, `Begin` advances, `,` opens settings, `?` reopens welcome), `games` (all nine reach the table), `persistence`, `bridge` (auction → dummy → play), `local` (hot-seat, settings across a reload, replay, next hand, match end), `a11y` (axe), `botWorker` (bots off the main thread), `mobile` (the phone project) and `remote` (invite link → bot-filled table; this one starts `bin/e2e-room-server.ts` on port 8788, so expect a second firewall prompt):

```powershell
npm run test:e2e:install   # first time only
npm run test:e2e
```

## 8. If something looks broken

- **`tsc` errors but `npm run dev` works.** Run `npm run typecheck` — the UI project and the engine project are typechecked separately and the dev server doesn't gate on either.
- **Vitest hangs or flakes under load.** Reduce parallelism: `npx vitest run --no-file-parallelism` (Vitest 5 removed the old `--poolOptions` flags). The pure engine doesn't need parallel workers; they're just there for speed.
- **Playwright "Executable doesn't exist" on Windows.** You skipped `npm run test:e2e:install`. Run it, then retry.
- **`tsx` complains about ESM specifiers ending in `.js`.** Expected — the engine ships ESM with `.js` import specifiers. Vite and `tsx` both resolve them; don't "fix" them to `.ts`.
- **Stuck on an old in-progress match.** Open DevTools → Application → Local Storage → delete the `trystero:v1` key, then reload.
