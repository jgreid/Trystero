# `src/ui/` — Trystero React UI

The UI is the React layer that drives the engine in a browser. It owns no
game logic — every move goes through `applyMove` from `src/core/engine.ts`,
and bots are pulled from `src/bots/`. If the UI ever needs to compute
something game-specific, that logic belongs in `src/core/` or `src/games/`,
not here.

## Module layout

Every file opens with a comment saying what it is, so the index is the files
themselves (`head -n 3 src/ui/components/*.tsx`); this is only the map.

```
src/ui/
├── main.tsx          entry; mounts <ErrorBoundary><App/></ErrorBoundary>
├── App.tsx           thin router: LocalApp (the bots, pass-and-play) or one of the lazy apps below
├── RemoteApp.tsx     a table with friends, over useRemoteMatch
├── DailyApp.tsx      the daily Bridge board (`?daily`)
├── HornDailyApp.tsx  the daily dispatch, The Muted Horn's lot of the day (`?daily=horn`)
├── DailyHandApp.tsx  the daily hand of Hearts or Spades (`?daily=hearts`, `?daily=spades`), scored against eight bot tables;
│                     DailyRoute.tsx picks between the daily pages
├── FeedbackAdmin.tsx the playtest feedback page (`?feedback`)
├── HelpPage.tsx      the help page in plain words (`?help`)
├── styles/           theme.css (Tailwind 4 @theme, the --t-* variables, night / light, the responsive
│                     felt), parlor.css (Paris, the default look's Art Deco dress) and looks.css (New York and London,
│                     `ledger` and `theatre` in code): whichever the saved look needs is in place before the
│                     first render (main.tsx); and one sheet per lazy screen, loaded with it (`ls styles/`)
├── components/       presentational, no engine calls. The table (Table, TableLayout, GoalBar, BotPanel,
│                     TrickArea, HandFan, DummyHand, ActionDock), a picker per phase (BidPicker,
│                     PassPicker, TrumpPicker, AuctionBox), the score column (Sidebar and the boards),
│                     and the dialogs: WelcomeModal/ (home and intro), SettingsModal/ (one file a tab),
│                     HandSummaryModal/ (the score sheet's primitives and each scoring family's columns)
├── hooks/            useMatch (the local engine and bot driver), useRemoteMatch (the same surface
│                     from server pushes), useSettings, useDialog + useFocusTrap, and smaller ones
├── workers/          bot.worker.ts (the table's bots) and reference.worker.ts (the other table at
│                     Duplicate Bridge), each with its protocol file
└── data/             pure helpers, no React: gameCatalog, persistence, goalLine and the other
                      view-models, the remote transport, the daily board, diagnostics
```

## State ownership

- **`useMatch`** is the local engine bridge. Holds `(matchState, handState)`,
  drives bot turns on a `BOT_SPEED_MS` cadence, fires `onChange` for
  persistence and `onBotMove` for speech. Each bot decision goes through a
  `BotRunner`: to `workers/bot.worker.ts` when the browser has Web Workers,
  in-thread and synchronously when not. An answer for a table that has
  moved on is dropped.
- **`useRemoteMatch`** is the server-authoritative bridge for remote mode.
  It mirrors `useMatch`'s surface (`match`, `hand`, `submit`) but the state
  arrives as wire pushes — `submit` sends a move and the authoritative state
  comes back from the server. There is no local bot driver. It does own the
  trick-hold beat: a push that completes a trick is rendered and held ~1.4 s,
  pushes arriving meanwhile are buffered (newest wins), and `submit` refuses
  during the hold. `data/remoteView.ts` synthesizes the table inputs the wire
  protocol doesn't carry (display names, per-seat strategy ids, turn gating).
  `RemoteApp` shows the hand summary for a `scoring` push (the server pauses
  before dealing on) and takes the join role (player / spectator) from
  `settings.remoteRole`. Reconnects are role-aware — a seated client sends
  `rejoin`, a spectator re-sends `spectate` — and `rejoin-failed` /
  `unknown-player` fall back to the initial handshake; the hook exposes
  `reconnectAttempt` / `reconnectNow()`. `RemoteApp` owns the transport in an
  effect keyed on the socket URL (created there, closed in its cleanup —
  StrictMode-safe) and mounts one `RemoteSession` per transport. The hook
  also exposes `presence` (who is behind each seat, from every push); the
  seat panels draw an "away" / "bot" chip from it, the trick area says
  "X is away…", and the waiting panel counts the seats filled.
- **`useSettings`** is the settings + persistence layer. Reads/writes
  `trystero:v1`. Exposes `persistGame(snapshot)` so `LocalApp` can mirror
  the live match state.
- **`App.tsx`** is a thin router that picks `LocalApp` or `RemoteApp` from
  `settings.mode`. **`LocalApp`** owns hot-seat state (`viewerSeat`,
  `handoffTarget`) and tournament/replay UI state; the handoff decision logic
  lives in `data/handoff.ts::decideHandoff` (pure, tested in
  `tests/handoff.test.ts`).

## Adding a new component

1. Drop a `.tsx` in `components/`.
2. Keep it presentational — props in, render out. No `useMatch` calls inside
   leaf components; the parent passes the slice it needs.
3. If the component mounts conditionally and isn't on the first-paint critical
   path, code-split it via `lazy(() => import(...))` in `App.tsx` and wrap the
   render in `<Suspense fallback={null}>` (`grep -rn "lazy(" src/ui` lists the
   current chunks; `bin/check-bundle-size.ts` holds their budgets).
4. If it owns side effects (animations, audio, timers), put the cleanup in
   the same `useEffect`'s return — the bot driver in `useMatch` is the
   reference pattern.

## Adding a new game

The engine work is in `src/games/<id>.ts`. The UI side is one entry in
`data/gameCatalog.tsx` plus, if the scoreboard shape is novel, a new
component in `components/scoreboards.tsx`. The settings modal and welcome
modal pick up new entries automatically via the catalog.

## A11y conventions

- All modal dialogs use `role="dialog"` + `aria-modal="true"` + `aria-label`.
- The hidden `<LiveAnnouncer>` is the single `aria-live="polite"` region for
  trick winners and phase changes.
- Every dialog — the welcome/picker stages, `SettingsModal`,
  `HandSummaryModal`, `ReplayViewer`, `TournamentSummary`, `HandoffOverlay` —
  goes through `useDialog`: the focus trap (`useFocusTrap`: Tab/Shift+Tab
  cycle within the dialog; focus returns to the opener on close), Esc-to-close
  and backdrop close (`tests/ui/dialogs.test.tsx`).
- The viewer's hand fan is keyboard-navigable: every legal card is a
  `div role="button"` with `tabIndex`, so Tab / Shift+Tab move focus and
  Enter / Space play. Disabled cards have `aria-disabled="true"`.

## Theming

CSS variables under `--t-*` in `styles/theme.css`. The `light` theme adds
`html.theme-light` to the root and overrides the same variables. Reduced
motion adds `html.reduce-motion`; component animations gate on that class.
The two other looks (Settings → Visual: New York and London) restyle the same markup from `styles/looks.css`,
and the default look's period dress is `styles/parlor.css`;
`docs/DESIGN_ETHOS.md` has the rules for laying the table out.
