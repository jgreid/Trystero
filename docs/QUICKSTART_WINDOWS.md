# Trystero — Windows Desktop QuickStart

A focused setup guide for running Trystero (TypeScript engine + Vite/React UI + the reference server) on Windows 10/11. The toolchain is Node-only and cross-platform; the notes below are the bits that bite specifically on Windows.

For the canonical architecture overview and full script reference, see [`README.md`](../README.md).

---

## 1. Prerequisites

| Tool          | Version          | Notes                                                       |
|---------------|------------------|-------------------------------------------------------------|
| Node.js       | 22.x (≥ 22.22.2) or 24.x LTS | CI runs on both; `package.json` declares `engines.node`. Avoid odd-numbered (non-LTS) releases. |
| npm           | bundled with Node | `package-lock.json` is committed — use `npm`, not yarn/pnpm. |
| Git for Windows | latest         | Brings `git` and a usable Bash if you want one.             |
| Modern Chromium-based browser | latest | For `npm run dev` (Edge, Chrome, Brave all work). |
| Playwright browsers | optional   | Only required for `npm run test:e2e`; downloaded on demand. |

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
git clone https://github.com/jgreid/Trystero.git
cd Trystero
npm install
```

`npm install` pulls ~300 MB of dev tooling (TypeScript, Vite, Vitest, ESLint, Tailwind, React types). First run takes a minute or two; subsequent installs are near-instant thanks to npm's cache.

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
npm run test:e2e:install                # one-time download of Playwright's Chromium, Firefox and WebKit
npm run test:e2e                        # Playwright browser smoke
npm run bench                           # empirical ladder, N=100 (~2 min)
npm run bench -- 500                    # tighter numbers (~10 min)
npm run bench -- 500 --strategist=full  # full adaptive Strategist budget (~6× slower)
npm run demo                            # in-process Stage 3 server + 4 bot clients, whist
npm run demo -- hearts                  # any game id from src\games\index.ts
npm run demo -- whist quiet             # suppress the per-message trace
npm run dev                             # Vite dev server (http://localhost:5173)
npm run ui:build                        # Production bundle into dist/
npm run ui:preview                      # Serve the prod bundle on http://localhost:4173
npm run bundle:check                    # gzipped chunk-size budgets (after ui:build)
npm run wsdemo -- whist --spectate      # WebSocket transport: 4 bots over real frames + a spectator
```

## 6. The manual pass

The manual checklists have one home: `docs/TESTING.md` ("The local
checklist", about 40 minutes, and the four-device remote script). On Windows,
also run the production bundle once — `npm run ui:build`, then
`npm run ui:preview`, then visit <http://localhost:4173> — so Vite's prod build
cannot mask anything the dev server smooths over. Keyboard shortcuts: `?` =
welcome / game picker, `,` = settings, `Esc` = close modal, `Tab`/`Shift+Tab`
= move focus across the legal cards, `Enter`/`Space` = play the focused card.

## 7. Running tests

`npm test` runs the whole suite. Every test file opens with a comment saying
what it covers, so there is no list to keep here:

```powershell
npx vitest run tests/engine.test.ts                      # one file
Get-Content tests\engine.test.ts -TotalCount 3           # what a file covers
npm run test:e2e:install                                 # first time only: Playwright's browsers
npm run ui:build; npm run test:e2e                       # the Playwright specs in e2e\, against the production bundle
```

## 8. If something looks broken

- **`tsc` errors but `npm run dev` works.** Run `npm run typecheck` — the UI project and the engine project are typechecked separately and the dev server doesn't gate on either.
- **Vitest hangs or flakes under load.** Reduce parallelism: `npx vitest run --no-file-parallelism` (Vitest 5 removed the old `--poolOptions` flags). The pure engine doesn't need parallel workers; they're just there for speed.
- **Playwright "Executable doesn't exist" on Windows.** You skipped `npm run test:e2e:install`. Run it, then retry.
- **`tsx` complains about ESM specifiers ending in `.js`.** Expected — the engine ships ESM with `.js` import specifiers. Vite and `tsx` both resolve them; don't "fix" them to `.ts`.
- **Stuck on an old in-progress match.** Open DevTools → Application → Local Storage → delete the `trystero:v1` key, then reload.
