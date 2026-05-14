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
├── App.tsx                  top-level layout, hot-seat/tournament/persistence wiring
├── tsconfig.json            UI project (DOM lib + jsx)
├── styles/theme.css         CSS variables (--t-*); night/light themes
├── components/              presentational; no engine calls
│   ├── ErrorBoundary.tsx    catches render escapes; "clear saved match + reload"
│   ├── BidPicker.tsx        bid input with hook-rule disable
│   ├── BidBadge.tsx         per-seat bid display (compact + wide variants)
│   ├── BotPanel.tsx         seat tile (name / score / hand-count / dealer / strategy)
│   ├── HandFan.tsx          seat-0 cards with legal-move gating + keyboard nav
│   ├── HandSummaryModal.tsx end-of-hand score summary + Replay/Continue
│   ├── HandoffOverlay.tsx   pass-the-device curtain between two humans
│   ├── LiveAnnouncer.tsx    aria-live region for trick winners + phase changes
│   ├── MiniCard.tsx         compact card glyph (trick history)
│   ├── PassPicker.tsx       Hearts 3-card pass commit UI
│   ├── PlayingCard.tsx      full card art
│   ├── PostHorn.tsx         brand glyph
│   ├── ReplayViewer.tsx     trick-by-trick scrubber over recorded snapshots
│   ├── scoreboards.tsx      TricksBoard / SuitsBoard / HeartsBoard
│   ├── SettingsModal.tsx    Rules / Game / Bots / Visual tabs
│   ├── SpeechBubble.tsx     per-seat ephemeral line render
│   ├── StrategistReasoningPanel.tsx  top-5 MCTS candidates
│   ├── ObservationPanel.tsx    pause/step + Run 10/50/200/1000 + Stop (left aside)
│   ├── StatsPanel.tsx          cumulative wins/avg/total + win-share bar (left aside)
│   ├── TournamentSummary.tsx   this-run + cumulative stats modal
│   ├── TrickArea.tsx        compass-orientated trick display
│   ├── TricksBoard.tsx      per-seat tricks side panel
│   └── WelcomeModal.tsx     game picker + per-game intro
├── hooks/
│   ├── useMatch.ts          (matchState, handState) state; bot driver
│   ├── useReplayRecorder.ts snapshot accumulator keyed by phase progress
│   └── useSettings.ts       SettingsSnapshot + persistence wire-up
└── data/                    pure helpers (no React)
    ├── botLines.ts          v3.0 personality lines + frequencies
    ├── cardLabels.ts        rank/suit display strings
    ├── gameCatalog.tsx      GameId → GameDef + scoreboardKind metadata
    ├── handoff.ts           hot-seat state-machine (pure)
    ├── names.ts             Pynchon-themed bot names + BOT_SPEED_MS
    ├── persistence.ts       trystero:v1 localStorage I/O
    ├── seatPosition.ts      seat↔compass mapping (rotates with viewer)
    ├── strategyMeta.ts      strategyId → short label + tooltip
    └── tournament.ts        sync + chunked run; per-hand result + stats
```

## State ownership

- **`useMatch`** is the engine bridge. Holds `(matchState, handState)`,
  drives bot turns on a `BOT_SPEED_MS` cadence, fires `onChange` for
  persistence and `onBotMove` for speech.
- **`useSettings`** is the settings + persistence layer. Reads/writes
  `trystero:v1`. Exposes `persistGame(snapshot)` so `App.tsx` can mirror
  the live match state.
- **`App.tsx`** owns hot-seat state (`viewerSeat`, `handoffTarget`) and
  tournament/replay UI state. Decision logic lives in
  `data/handoff.ts::decideHandoff` (pure, tested in
  `tests/handoff.test.ts`).

## Adding a new component

1. Drop a `.tsx` in `components/`.
2. Keep it presentational — props in, render out. No `useMatch` calls inside
   leaf components; the parent passes the slice it needs.
3. If the component mounts conditionally and isn't on the first-paint critical
   path, code-split it via `lazy(() => import(...))` in `App.tsx` and wrap the
   render in `<Suspense fallback={null}>`. Current lazy chunks: `SettingsModal`,
   `ReplayViewer`, `TournamentSummary`.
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
- Focus trapping for modals is not yet implemented — Tab can escape an open
  modal. Tracked as a follow-up. The Esc-to-close shortcut compensates.
- Seat 0's hand fan is keyboard-navigable: arrow keys move focus, Enter
  plays. Disabled cards have `aria-disabled="true"`.

## Theming

CSS variables under `--t-*` in `styles/theme.css`. The `light` theme adds
`html.theme-light` to the root and overrides the same variables. Reduced
motion adds `html.reduce-motion`; component animations gate on that class.
