# `src/ui/` — Trystero React UI

The UI is the React layer that drives the engine in a browser. It owns no
game logic — every move goes through `applyMove` from `src/core/engine.ts`,
and bots are pulled from `src/bots/`. If the UI ever needs to compute
something game-specific, that logic belongs in `src/core/` or `src/games/`,
not here.

## Module layout

```
src/ui/
├── main.tsx                 entry; mounts <ErrorBoundary><App/></ErrorBoundary>
├── App.tsx                  thin router: LocalApp (rich pass-and-play) vs RemoteApp
├── RemoteApp.tsx            full remote table over useRemoteMatch (lazy chunk)
├── tsconfig.json            UI project (DOM lib + jsx)
├── styles/theme.css         CSS variables (--t-*); night/light themes; the responsive felt (.t-felt, --t-card-*)
├── components/              presentational; no engine calls
│   ├── ErrorBoundary.tsx    catches render escapes; report a problem / copy diagnostics / reload
│   ├── Table.tsx            four-compass felt; server-state-shaped, reused by both apps
│   ├── TrickArea.tsx        compass-orientated trick display
│   ├── BotPanel.tsx         seat tile (name / score / one stat / dealer; strategy in the tooltip)
│   ├── TableLayout.tsx      the 3.1 redesign's page: felt + dock, log column (lg) or the phone's log sheet
│   ├── RotatePrompt.tsx     "turn your phone upright" for a sideways touch screen (dismissible)
│   ├── GoalBar.tsx          the 3.1 redesign's goal bar above the felt (words from data/goalLine.ts)
│   ├── BidPicker.tsx        bid input with hook-rule disable
│   ├── BidBadge.tsx         per-seat bid display (compact + wide variants)
│   ├── AuctionBox.tsx       Bridge: call picker (level/strain, pass/double/redouble)
│   ├── AuctionLedger.tsx    Bridge: the auction so far, by seat
│   ├── VulnerabilityBadge.tsx Bridge: this board's NS/EW vulnerability
│   ├── HandFan.tsx          viewer-seat cards with legal-move gating + keyboard nav
│   ├── DummyHand.tsx        Bridge: exposed dummy, face-up to all after the opening lead
│   ├── DeclarerPeek.tsx     Bridge: declarer's hand, read-only, shown to a human dummy
│   ├── PassPicker.tsx       Hearts 3-card pass commit UI
│   ├── PlayingCard.tsx      full card art
│   ├── MiniCard.tsx         compact card glyph (trick history)
│   ├── MatchBadge.tsx       hand N · target · low-score-wins badge
│   ├── scoreboards.tsx      SuitsBoard / HeartsBoard (+ SuitPulse)
│   ├── TricksBoard.tsx      per-seat tricks side panel
│   ├── HandSummaryModal.tsx end-of-hand score summary + Replay/Continue (+ HandSummaryModal/)
│   ├── SettingsModal.tsx    Rules / Game / Bots / Visual / Network tabs (+ SettingsModal/)
│   ├── AppShell.tsx         page shell (announcer, header, banners) + Notice; both apps
│   ├── Header.tsx           title + game + the buttons each app passes (HeaderButton)
│   ├── Sidebar.tsx          score column: auction ledger, scoreboard, badges; both apps
│   ├── ActionDock.tsx       PhasePickers + the dock: pass picker, Bridge dummy, hand fan
│   ├── WelcomeModal.tsx     the home screen (Continue, daily board, filtered library, Learn) + per-game intro (WelcomeModal/ stages)
│   ├── HandoffOverlay.tsx   pass-the-device curtain between two humans
│   ├── NewToGame.tsx        "New to this game?" banner: picks Learn or Play once per game
│   ├── TakeBackButton.tsx   the misclick window's "Take back" (useMatch canTakeBack / takeBack)
│   ├── ReplayViewer.tsx     trick-by-trick scrubber over recorded snapshots
│   ├── TournamentSummary.tsx   this-run + cumulative stats modal
│   ├── ObservationPanel.tsx    pause/step + Run 10/50/200/1000 + Stop (left aside)
│   ├── StatsPanel.tsx          cumulative wins/avg/total + win-share bar (left aside)
│   ├── StrategistReasoningPanel.tsx  top-5 MCTS candidates
│   ├── StrategistReasoningPeek.tsx   left-aside reasoning summary
│   ├── SpeechBubble.tsx     per-seat ephemeral line render
│   ├── LiveAnnouncer.tsx    aria-live region for trick winners + phase changes
│   ├── SeatCardModal.tsx    the seat card opened from a seat's name (facts from data/seatCard.ts)
│   ├── ShortcutsHint.tsx    keyboard-shortcut legend (right sidebar)
│   ├── CopyButton.tsx       copy (or share) with feedback; "select and copy" when the clipboard is blocked
│   ├── ReportButton.tsx     "report a problem": a new-issue link pre-filled with the diagnostics (G2)
│   └── PostHorn.tsx         brand glyph
├── hooks/
│   ├── useMatch.ts          local engine bridge: (matchState, handState); bot driver
│   ├── useRemoteMatch.ts    server-authoritative bridge; mirrors useMatch's surface
│   ├── useSettings.ts       SettingsSnapshot + persistence wire-up
│   ├── useTournament.ts     sync / chunked tournament run loop
│   ├── useSpeechBus.ts      bot-move → per-seat speech events
│   ├── useKeyboardShortcuts.ts  global ? / , / Esc bindings
│   ├── useFocusTrap.ts      cycle Tab/Shift+Tab within a dialog; restore focus on close
│   ├── useDialog.ts         focus trap + Esc-to-close + backdropClose for every dialog
│   ├── useTrickAnnouncer.ts trick winners + phase changes for <LiveAnnouncer> (both apps)
│   ├── useTableHelp.ts      the game's Learn/Play/Expert density and whether card play needs a confirm tap
│   ├── useMediaQuery.ts     a media query as state; PHONE_MEDIA_QUERY = the stylesheet's phone breakpoint
│   └── useReplayRecorder.ts snapshot accumulator keyed by phase progress
├── workers/
│   ├── bot.worker.ts        the local bots' Web Worker (E9)
│   └── botProtocol.ts       request/reply types + runBotRequest (shared with in-thread)
└── data/                    pure helpers (no React)
    ├── gameCatalog.tsx      GameId → GameDef + scoreboardKind metadata
    ├── botRunner.ts         bot decisions: the worker, or in-thread without one
    ├── tableCounts.ts       tricksWonBySeat, handCountsBySeat, passReceiverName
    ├── handStory.ts         the hand summary's one sentence about the turning point
    ├── rivals.ts            the bots' names kept between visits and each bot's record against you
    ├── seatCard.ts          a seat card's public facts: who, partner, roles, calls/bid, cards played, voids
    ├── gameFilters.ts       the home screen's library traits and filters (players, partners, bidding, Lab-measured length)
    ├── playHints.ts         why a card is dimmed (dimReason) and which seat is winning the trick
    ├── goalLine.ts          the goal bar's words (goal, pips, facts, turn) and each seat's one stat
    ├── remoteTransport.ts   WebSocket browser transport (RemoteTransport)
    ├── remoteView.ts        remote view-model: seat names (from the wire, or "Seat N"), seat strategies, turn gating
    ├── feedback.ts          playtest 👍 👎: the Worker endpoint, an anonymous tester id, the send
    ├── seatPosition.ts      seat↔compass mapping (rotates with viewer)
    ├── handoff.ts           hot-seat state-machine (pure)
    ├── strategyMeta.ts      strategyId → short label + tooltip
    ├── persistence.ts       trystero:v1 localStorage I/O
    ├── auctionLedger.ts     Bridge auction → ledger rows (pure)
    ├── formatScore.ts       score formatting
    ├── lobby.ts             create-match client (address normalization, fetch contract)
    ├── inviteLink.ts        #join?ws=…&game=…[&role=spectator] build / parse
    ├── share.ts             share sheet, clipboard, execCommand fallbacks
    ├── identity.ts          per-room player ids (trystero:identity:*)
    ├── buildConfig.ts       VITE_LOBBY_URL and the Settings override
    ├── diagnostics.ts       BUILD (version + sha), the player tag, the "copy diagnostics" block
    ├── reportProblem.ts     the problem report: GitHub issue, email or clipboard (VITE_REPORT_TO); the tester-guide URL
    ├── wireErrors.ts        every wire error code in words, with an action where there is one
    ├── unseededPrng.ts      the one sanctioned Math.random (UI only)
    ├── tournament.ts        sync + chunked run; per-hand result + stats
    ├── names.ts             Pynchon-themed bot names + BOT_SPEED_MS
    ├── botLines.ts          the Stage 1 artifact's personality lines + frequencies
    └── cardLabels.ts        rank/suit display strings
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
   render in `<Suspense fallback={null}>`. Current lazy chunks: `RemoteApp`,
   `SettingsModal`, `ReplayViewer`, `TournamentSummary`.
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
