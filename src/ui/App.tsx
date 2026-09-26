// Top-level routing: local vs remote mode. Local mode is the rich
// pass-and-play / tournament / replay experience built on `useMatch`;
// remote mode (Settings → Network) is a thin shell over `useRemoteMatch`.
//
// Layout structure here is a thin orchestrator over hooks + extracted
// presentational components. The table, header, badges, etc., all live
// under `components/` so RemoteApp can adopt the same chrome without
// reaching into App.tsx.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GAME_CATALOG,
  type GameId,
  scoreboardKind,
} from './data/gameCatalog.js';
import { useMatch } from './hooks/useMatch.js';
import { useSettings } from './hooks/useSettings.js';
import { useTournament } from './hooks/useTournament.js';
import { useSpeechBus } from './hooks/useSpeechBus.js';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts.js';
import { pickRandomBotNames } from './data/names.js';
import { passReceiver } from './data/seatPosition.js';
import { activeHumanSeatOf, decideHandoff, initialViewerSeat } from './data/handoff.js';
import { parseInviteHash } from './data/inviteLink.js';
import { withGameSwitch, type MatchSnapshot } from './data/persistence.js';
import { formatDiagnostics } from './data/diagnostics.js';
import { effectiveLobbyUrl } from './data/buildConfig.js';
import { AuctionBox } from './components/AuctionBox.js';
import { AuctionLedger } from './components/AuctionLedger.js';
import { BidPicker } from './components/BidPicker.js';
import { DeclarerPeek } from './components/DeclarerPeek.js';
import { DummyHand } from './components/DummyHand.js';
import { HandFan } from './components/HandFan.js';
import { VulnerabilityBadge } from './components/VulnerabilityBadge.js';
import { HandSummaryModal } from './components/HandSummaryModal.js';
import { HandoffOverlay } from './components/HandoffOverlay.js';
import { Header } from './components/Header.js';
import { LiveAnnouncer } from './components/LiveAnnouncer.js';
import { MatchBadge } from './components/MatchBadge.js';
import { useReplayRecorder } from './hooks/useReplayRecorder.js';
import { ObservationPanel } from './components/ObservationPanel.js';
import { PassPicker } from './components/PassPicker.js';
import { ShortcutsHint } from './components/ShortcutsHint.js';
import { StatsPanel } from './components/StatsPanel.js';
import { StrategistReasoningPeek } from './components/StrategistReasoningPeek.js';
import { Table } from './components/Table.js';
import { TricksBoard } from './components/TricksBoard.js';
import {
  HeartsBoard,
  SuitPulse,
  SuitsBoard,
} from './components/scoreboards.js';
import { WelcomeModal } from './components/WelcomeModal.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';

// Remote mode is opt-in (Settings → Network); keep the WebSocket transport
// + reconstruction off the first-paint critical path.
const RemoteApp = lazy(() =>
  import('./RemoteApp.js').then((m) => ({ default: m.RemoteApp })),
);

// Code-split: these surfaces are off the first-paint critical path
// (settings + summary modals are only opened on user action; replay viewer
// and tournament summary are opened post-game). Vite emits separate chunks
// that the browser fetches when first mounted. Saves ~30KB gzip from the
// initial bundle.
const SettingsModal = lazy(() =>
  import('./components/SettingsModal.js').then((m) => ({ default: m.SettingsModal })),
);
const ReplayViewer = lazy(() =>
  import('./components/ReplayViewer.js').then((m) => ({ default: m.ReplayViewer })),
);
const TournamentSummary = lazy(() =>
  import('./components/TournamentSummary.js').then((m) => ({ default: m.TournamentSummary })),
);
import type {
  Call,
  Card,
  CompletedTrick,
  HandState,
  Move,
  SeatedCall,
  SeatIndex,
} from '../core/types.js';
import { finalizeHand } from '../core/engine.js';

// App owns settings and routes between modes. Each branch is a distinct
// component so React's Rules-of-Hooks count stays stable per render — the
// branches use the shared settings via props rather than re-calling
// useSettings (which would split state into two separate stores).
export function App() {
  const settingsResult = useSettings();
  const { settings, setSettings } = settingsResult;

  // ─── Theme + reduced motion (both modes, E6) ────────────────────────────
  // Applied here, above the mode switch: a session that booted straight into
  // remote mode (an invite link) used to never get its theme, because only
  // LocalApp ran these effects.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light') root.classList.add('theme-light');
    else root.classList.remove('theme-light');
  }, [settings.theme]);
  useEffect(() => {
    const root = document.documentElement;
    if (settings.reducedMotion) root.classList.add('reduce-motion');
    else root.classList.remove('reduce-motion');
  }, [settings.reducedMotion]);

  // Invite-link entry: a `#join?ws=…&game=…` fragment (see data/inviteLink.ts)
  // switches this session into remote mode pointed at the shared room. Applied
  // once at mount, then stripped from the address bar so a reload doesn't
  // re-apply a stale invite over whatever the user changed since. The guard
  // ref keeps the effect one-shot even as `settings` churns the deps.
  const inviteHandled = useRef(false);
  const [inviteInvalid, setInviteInvalid] = useState(false);
  useEffect(() => {
    if (inviteHandled.current || typeof window === 'undefined') return;
    inviteHandled.current = true;
    if (!window.location.hash.startsWith('#join')) return;
    const invite = parseInviteHash(window.location.hash);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (invite === null || !(invite.gameId in GAME_CATALOG)) {
      // A truncated or tampered link used to be ignored silently (E11).
      setInviteInvalid(true);
      return;
    }
    setSettings({
      ...withGameSwitch(settings, invite.gameId as GameId),
      mode: 'remote',
      remoteUrl: invite.wsUrl,
      remoteRole: invite.role ?? 'seated',
    });
  }, [settings, setSettings]);

  if (settings.mode === 'remote') {
    return (
      <ErrorBoundary
        surface={{
          title: 'Remote play',
          actionLabel: 'back to local',
          onAction: () => setSettings({ ...settings, mode: 'local' }),
        }}
      >
      <Suspense fallback={null}>
        <RemoteApp
          settings={settings}
          onSwitchToLocal={() => setSettings({ ...settings, mode: 'local' })}
          onLeaveRoom={() => setSettings({ ...settings, mode: 'local', remoteUrl: '' })}
          onChangeRoom={(wsUrl) => setSettings({ ...settings, remoteUrl: wsUrl, remoteRole: 'seated' })}
          onChangeSettings={setSettings}
        />
      </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <LocalApp
      settingsResult={settingsResult}
      {...(inviteInvalid ? { onDismissInvalidInvite: () => setInviteInvalid(false) } : {})}
    />
  );
}

interface LocalAppProps {
  readonly settingsResult: ReturnType<typeof useSettings>;
  /** Present while the "invalid invite link" banner should show (E11). */
  readonly onDismissInvalidInvite?: () => void;
}

function LocalApp({ settingsResult, onDismissInvalidInvite }: LocalAppProps) {
  const { settings, setSettings, initialGame, persistGame, clearGame } = settingsResult;

  const namesRef = useRef<readonly [string, string, string, string] | null>(null);
  if (namesRef.current === null) namesRef.current = pickRandomBotNames();
  const botNames = namesRef.current;

  // Welcome modal — opens on mount unless a saved match with progress is
  // about to resume (E11: phone testers reload often, and the header's
  // "change game" reopens it). Closing it (X / Esc / picking the same game)
  // leaves any persisted match intact so they can continue.
  const [welcomeOpen, setWelcomeOpen] = useState(
    () =>
      !(
        initialGame !== null &&
        initialGame.match.defId === GAME_CATALOG[settings.gameId].def.id &&
        seedFromUrl() === null &&
        isMatchInProgress(initialGame.match, initialGame.hand)
      ),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const gameId: GameId = settings.gameId;
  const def = GAME_CATALOG[gameId].def;
  const board = scoreboardKind[gameId];

  // Map seat strategy to a display name. A single human gets "You" whatever
  // seat they occupy; bots get their Pynchon name. With hot-seat, multiple
  // seats are human — name them P1 / P2 / etc. Downstream components key the
  // viewer-emphasis styling off the literal name 'You'.
  const playerNames = useMemo<readonly [string, string, string, string]>(() => {
    const humanCount = settings.seats.filter((s) => s === 'human').length;
    let humanIdx = 0;
    return ([0, 1, 2, 3] as const).map((seat) => {
      if (settings.seats[seat] !== 'human') return botNames[seat];
      humanIdx++;
      if (humanCount === 1) return 'You';
      return `P${humanIdx}`;
    }) as unknown as readonly [string, string, string, string];
  }, [settings.seats, botNames]);

  const onMatchChange = useCallback(
    (snap: MatchSnapshot) => {
      persistGame(snap);
    },
    [persistGame],
  );

  const observationMode = settings.seats.every((s) => s !== 'human');

  const { tournament, cumulativeHistory, runTournament, stopTournament, closeTournamentSummary } =
    useTournament({ def, gameId, seats: settings.seats });

  const { seatSpeech, onBotMove } = useSpeechBus({
    enabled: settings.showBotSpeech,
    seats: settings.seats,
    gameId,
  });

  // Pause is observation-only — never gate the bot when any seat is human or
  // a tournament is running (the tournament loop bypasses useMatch).
  const effectivePaused =
    settings.paused && observationMode && tournament?.active !== true;

  // A bot that failed its turn played a safe card instead (E7): say so briefly.
  const [botNotice, setBotNotice] = useState<string | null>(null);
  const onBotError = useCallback(
    (info: { seat: SeatIndex; kind: 'threw' | 'stalled' }) => {
      setBotNotice(
        `${botNames[info.seat]}'s bot ${info.kind === 'threw' ? 'hit a problem' : 'stopped responding'} and played a safe move instead.`,
      );
    },
    [botNames],
  );
  useEffect(() => {
    if (botNotice === null) return;
    const t = window.setTimeout(() => setBotNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [botNotice]);

  // `?seed=N` (dev / e2e, E5): a reproducible match — every deal comes from a
  // stream seeded by N, and a saved match is not revived over it.
  const urlSeed = useMemo(() => seedFromUrl(), []);

  const { match, hand, log, submit, advance, reset, stepOnce, resetStats, trickHoldActive, dealSeed } = useMatch({
    def,
    seats: settings.seats,
    ...(urlSeed !== null ? { seed: urlSeed } : {}),
    botSpeed: settings.botSpeed,
    ...(settings.targetScore !== undefined ? { targetScore: settings.targetScore } : {}),
    pauseOnHandEnd: true,
    paused: effectivePaused,
    ...(initialGame && initialGame.match.defId === def.id && urlSeed === null
      ? { snapshot: initialGame }
      : {}),
    onChange: onMatchChange,
    onBotMove,
    onBotError: onBotError,
  });

  const togglePause = useCallback(() => {
    setSettings({ ...settings, paused: !settings.paused });
  }, [settings, setSettings]);

  // Reset cumulative stats when the seat-strategy combo changes — the panel
  // accumulates across hands of a single strategy lineup (V3 parity). Game
  // change is already handled by useMatch's def-change effect (resets log).
  const prevSeatsRef = useRef<readonly string[]>(settings.seats);
  useEffect(() => {
    const prev = prevSeatsRef.current;
    const next = settings.seats;
    if (prev.length === next.length && prev.every((v, i) => v === next[i])) return;
    prevSeatsRef.current = next;
    resetStats();
  }, [settings.seats, resetStats]);

  // ─── Hot-seat: viewerSeat + handoff overlay ─────────────────────────────
  // The decision logic lives in `data/handoff.ts` as a pure function so it
  // can be unit-tested. This component only owns the React state.
  const activeHumanSeat = useMemo<SeatIndex | null>(
    () => activeHumanSeatOf(hand, settings.seats),
    [hand, settings.seats],
  );

  // viewerSeat is the seat whose perspective the table renders from. Never
  // initialize it onto a bot's seat — that seat's hand renders face-up in the
  // HandFan and the table draws from its perspective. A single human views from
  // their OWN seat (which may not be seat 0, since any seat can be 'human'); in
  // hot-seat (2+ humans) start on the FIRST human seat so no bot hand is shown
  // before the handoff state machine (decideHandoff) rotates to the active
  // human. All-bot observation has nothing to hide, so it keeps seat 0. This
  // covers both fresh load and resume-from-localStorage, since it keys off the
  // seat layout, not the revived hand.
  const [viewerSeat, setViewerSeat] = useState<SeatIndex>(() =>
    initialViewerSeat(settings.seats),
  );
  const [handoffTarget, setHandoffTarget] = useState<SeatIndex | null>(null);

  useEffect(() => {
    // A pending handoff can go stale: Settings is reachable over the overlay
    // (the `,` shortcut), so the target seat may have been switched to a bot.
    // Following through would park the viewer on the bot's seat and render
    // its hand face-up — cancel the handoff instead.
    if (handoffTarget !== null && settings.seats[handoffTarget] !== 'human') {
      setHandoffTarget(null);
      return;
    }
    const decision = decideHandoff({
      activeHuman: activeHumanSeat,
      viewer: viewerSeat,
      handoffTarget,
      seats: settings.seats,
    });
    if (decision.viewer !== null) setViewerSeat(decision.viewer);
    if (decision.handoffTarget !== undefined && decision.handoffTarget !== null) {
      setHandoffTarget(decision.handoffTarget);
    }
  }, [activeHumanSeat, viewerSeat, handoffTarget, settings.seats]);

  // ─── Phase-action callbacks ─────────────────────────────────────────────
  const contract = hand.contract ?? null;
  const handleHumanPlay = (card: Card) => {
    if (hand.phase.kind !== 'playing') return;
    const cp = hand.phase.currentPlayer;
    // Bridge: the declarer also plays the dummy's turns. The move is recorded
    // for the seat on turn (the card source); only its controller may submit it.
    const controller = contract && cp === contract.dummy ? contract.declarer : cp;
    if (controller !== viewerSeat) return;
    submit({ kind: 'play', seat: cp, card });
  };
  const handleHumanBid = (bid: number) => {
    if (hand.phase.kind !== 'bidding') return;
    if (hand.phase.bidder !== viewerSeat) return;
    submit({ kind: 'bid', seat: viewerSeat, bid } as Move);
  };
  const handleHumanCall = (call: Call) => {
    if (hand.phase.kind !== 'auction') return;
    if (hand.phase.toCall !== viewerSeat) return;
    submit({ kind: 'call', seat: viewerSeat, call });
  };
  const handleHumanPass = (cards: readonly Card[]) => {
    if (hand.phase.kind !== 'passing') return;
    if (hand.phase.pass.selections[viewerSeat] !== null) return;
    submit({ kind: 'passSelect', seat: viewerSeat, cards });
  };

  useKeyboardShortcuts({ settingsOpen, welcomeOpen, setSettingsOpen, setWelcomeOpen });

  // ─── Derived UI state ───────────────────────────────────────────────────
  const lastTrick: CompletedTrick | null =
    hand.completedTricks.length > 0 ? hand.completedTricks.at(-1)! : null;

  // ─── Replay recording ────────────────────────────────────────────────────
  const replay = useReplayRecorder(hand);
  const [replayOpen, setReplayOpen] = useState(false);

  // ─── ARIA live announcer ────────────────────────────────────────────────
  // Init to the current trick count so reviving a mid-hand snapshot doesn't
  // fire a spurious "wins the trick" on mount.
  const lastAnnouncedTrick = useRef(hand.completedTricks.length);
  const lastAnnouncedPhase = useRef<string>(hand.phase.kind);
  const [announcement, setAnnouncementState] = useState({ text: '', seq: 0 });
  // Bump a nonce on every announcement so a repeated identical message (same
  // seat winning back-to-back tricks) still re-announces (see LiveAnnouncer).
  const setAnnouncement = (text: string) => setAnnouncementState((a) => ({ text, seq: a.seq + 1 }));
  useEffect(() => {
    // A new hand restarts the trick counter at 0; reset the high-water mark so
    // trick-win announcements resume (the ref is monotonic within a hand only).
    if (hand.completedTricks.length < lastAnnouncedTrick.current) {
      lastAnnouncedTrick.current = hand.completedTricks.length;
    }
    if (hand.completedTricks.length > lastAnnouncedTrick.current) {
      lastAnnouncedTrick.current = hand.completedTricks.length;
      const winner = lastTrick?.winner;
      if (winner !== undefined) {
        setAnnouncement(`${playerNames[winner]} wins the trick.`);
      }
    }
    if (hand.phase.kind !== lastAnnouncedPhase.current) {
      lastAnnouncedPhase.current = hand.phase.kind;
      if (hand.phase.kind === 'scoring') {
        setAnnouncement('Hand complete.');
      } else if (hand.phase.kind === 'bidding') {
        setAnnouncement('Bidding phase.');
      } else if (hand.phase.kind === 'auction') {
        setAnnouncement('Auction phase.');
      } else if (hand.phase.kind === 'passing') {
        setAnnouncement('Passing phase.');
      }
    }
  }, [hand, lastTrick, playerNames]);

  const tricksWon = countTricks(hand);
  const handCounts: readonly [number, number, number, number] = [
    hand.hands[0].length,
    hand.hands[1].length,
    hand.hands[2].length,
    hand.hands[3].length,
  ];
  const bids = hand.bids;

  // useMatch.advance() (fired by the summary's Continue) is what finalizes the
  // hand into the match — committing the post-hand cumulative totals, the Spades
  // sandbag penalty, and any match winner. Until then `match` still reflects the
  // state BEFORE this hand. Project the finalized match now so the hand-summary
  // modal shows post-hand totals and the correct game-over state instead of a
  // stale pre-hand snapshot. finalizeHand is pure, so this never mutates `match`;
  // Continue still runs the real advance() against the hook's own state.
  const finalizedMatch = useMemo(
    () => (hand.phase.kind === 'scoring' ? finalizeHand(def, hand, match) : match),
    [def, hand, match],
  );
  const gameOver = finalizedMatch.winners !== null && finalizedMatch.winners.length > 0;
  // Defer the hand summary until the trick-hold completes — otherwise the
  // last trick's 4 cards get covered by the modal before the player sees them.
  const showSummary =
    hand.phase.kind === 'scoring' && !welcomeOpen && !settingsOpen && !trickHoldActive;
  const showHandoff = handoffTarget !== null;

  const humanIsActive =
    activeHumanSeat !== null && activeHumanSeat === viewerSeat && !showHandoff;
  const humanIsBidding =
    humanIsActive && hand.phase.kind === 'bidding' && hand.phase.bidder === viewerSeat;
  const humanIsAuctioning =
    humanIsActive && hand.phase.kind === 'auction' && hand.phase.toCall === viewerSeat;
  const humanIsPassing =
    humanIsActive &&
    hand.phase.kind === 'passing' &&
    hand.phase.pass.selections[viewerSeat] === null;
  // Bridge: the viewer is "playing" when it's their own seat's turn OR (they are
  // the declarer and it is the dummy's turn). humanIsActive already encodes the
  // controller mapping (activeHumanSeatOf), so this holds for declarer-plays-dummy.
  const humanIsPlaying = humanIsActive && hand.phase.kind === 'playing';
  // The declarer sees the dummy as interactive; everyone sees it face-up once
  // it's exposed (after the opening lead).
  const viewerIsDeclarer = contract != null && contract.declarer === viewerSeat;
  const dummyExposed = hand.phase.kind === 'playing' && hand.exposedSeat != null;

  // Auction ledger: live calls during the auction, the preserved record after.
  // Shown for any game with an auction, from the first call until the hand ends.
  const auctionCalls: readonly SeatedCall[] =
    hand.phase.kind === 'auction' ? hand.phase.calls : hand.auctionRecord ?? [];
  const showAuctionLedger =
    def.auction != null && (hand.phase.kind === 'auction' || auctionCalls.length > 0);

  return (
    <div
      className="min-h-screen px-4 py-4 font-sans lg:px-6 lg:py-5"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      <LiveAnnouncer message={announcement.text} nonce={announcement.seq} />

      <Header
        gameName={def.name}
        onChangeGame={() => setWelcomeOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {onDismissInvalidInvite && (
        // Fixed above the modal layer: the Welcome splash may be open under it.
        <div
          role="alert"
          className="fixed inset-x-4 top-4 z-[60] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-sm px-4 py-2 text-sm"
          style={{ background: 'var(--t-modal-bg)', border: '1px solid var(--t-gold)', color: 'var(--t-text)' }}
        >
          <span>That invite link is invalid or incomplete. Ask for a fresh link, or start a table here.</span>
          <button
            type="button"
            onClick={onDismissInvalidInvite}
            className="t-hover-text min-h-11 shrink-0 px-2 text-xs uppercase tracking-widest"
            style={{ color: 'var(--t-gold)' }}
          >
            dismiss
          </button>
        </div>
      )}

      {botNotice !== null && (
        <div
          role="status"
          className="mb-4 rounded-sm px-4 py-2 text-sm"
          style={{ background: 'var(--t-panel-soft)', border: '1px solid var(--t-gold)', color: 'var(--t-gold-bright)' }}
        >
          {botNotice}
        </div>
      )}

      {/*
        Three-column desktop layout — restored from V3:
        [left aside 290px][table 1fr][right aside 270px]
        On mobile, single column. Order: table first, then left aside (stats /
        observation), then right aside (scoreboard / match badge). Achieved
        via DOM order + `lg:order-*` so the table never disappears below the
        fold on phones.
      */}
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_250px]">
        <section className="order-2 space-y-3 lg:order-1">
          {/*
            The bid/call panel lives at the TOP of the left column so it sits
            beside the table — in view without scrolling past the felt, and
            using the otherwise-empty left rail. (Bridge's tall auction grid in
            particular pushed the page below the fold when it rendered under the
            table.) The cards stay glanceable in the HandFan beneath the table.
          */}
          {humanIsAuctioning && (
            <AuctionBox
              def={def}
              state={hand}
              seat={viewerSeat}
              onCall={handleHumanCall}
              label={playerNames[viewerSeat] === 'You' ? 'your call' : `${playerNames[viewerSeat]} calls`}
            />
          )}
          {humanIsBidding && hand.phase.kind === 'bidding' && def.bidding && (
            <BidPicker
              maxBid={def.bidding.maxBid(handCounts[viewerSeat])}
              hookForbidden={hand.phase.hookForbidden}
              onPick={handleHumanBid}
              label={playerNames[viewerSeat] === 'You' ? 'your bid' : `${playerNames[viewerSeat]} bids`}
            />
          )}
          {observationMode && (
            <ObservationPanel
              paused={settings.paused}
              onTogglePause={togglePause}
              onStep={stepOnce}
              tournament={
                tournament?.active === true
                  ? {
                      active: true,
                      completed: tournament.completed,
                      target: tournament.target,
                      etaSeconds: estimateEta(
                        tournament.startedAt,
                        tournament.completed,
                        tournament.target,
                      ),
                    }
                  : { active: false }
              }
              onRun={runTournament}
              onStop={stopTournament}
            />
          )}
          <StatsPanel
            handHistory={log}
            strategies={settings.seats}
            playerNames={playerNames}
            lowScoreWins={def.lowScoreWins}
            onReset={resetStats}
          />
          {settings.showBotReasoning && (
            <StrategistReasoningPeek
              hand={hand}
              seats={settings.seats}
              playerNames={playerNames}
            />
          )}
        </section>

        <main className="order-1 lg:order-2">
          <Table
            hand={hand}
            gameId={gameId}
            playerNames={playerNames}
            scores={match.cumulativeScores as readonly [number, number, number, number]}
            tricksWon={tricksWon}
            handCounts={handCounts}
            lastTrick={lastTrick}
            resolvedTrick={trickHoldActive ? lastTrick : null}
            trickHoldActive={trickHoldActive}
            dealer={hand.dealer}
            bids={bids}
            viewerSeat={viewerSeat}
            seats={settings.seats}
            showAllHands={settings.showAllHands}
            seatSpeech={seatSpeech}
          />
        </main>

        <aside className="order-3 space-y-3 lg:order-3">
          {showAuctionLedger && (
            <AuctionLedger
              calls={auctionCalls}
              dealer={hand.dealer}
              viewerSeat={viewerSeat}
              playerNames={playerNames}
              contract={contract}
              toCall={hand.phase.kind === 'auction' ? hand.phase.toCall : null}
              complete={hand.phase.kind !== 'auction'}
            />
          )}
          {board === 'tricks' && (
            <TricksBoard
              state={hand}
              playerNames={playerNames}
              cumulativeScores={match.cumulativeScores as readonly [number, number, number, number]}
            />
          )}
          {board === 'suits' && (
            <>
              <SuitsBoard
                state={hand}
                playerNames={playerNames}
                cumulativeScores={match.cumulativeScores as readonly [number, number, number, number]}
              />
              <SuitPulse state={hand} />
            </>
          )}
          {board === 'avoidance' && (
            <HeartsBoard
              state={hand}
              playerNames={playerNames}
              cumulativeScores={match.cumulativeScores as readonly [number, number, number, number]}
            />
          )}
          {hand.vulnerability && (
            <VulnerabilityBadge vulnerability={hand.vulnerability} viewerSeat={viewerSeat} />
          )}
          <MatchBadge
            handNumber={hand.handNumber}
            targetScore={match.targetScore}
            lowScoreWins={def.lowScoreWins}
            currentHandSize={def.handSize(hand.handNumber)}
            handSizeVaries={gameId === 'diminishingWhist'}
          />
          <ShortcutsHint />
        </aside>
      </div>

      {/*
        Phase-active widget for the viewer seat.
        The bid/call pickers (BidPicker / AuctionBox) now live in the left
        column (see above) so they don't push the play area below the fold;
        the HandFan stays here so the cards remain glanceable while bidding —
        the V3 stack, split across the two regions. PassPicker has its own
        internal fan (it's a card-selection UI), so we don't render HandFan
        during passing.
      */}
      {/* `t-fan-dock`: below 768 px the dock sticks to the bottom of the
          viewport (theme.css), so the cards are always in reach. */}
      <div className="t-fan-dock mt-4 flex flex-col items-center gap-3">
        {humanIsPassing && (
          <PassPicker
            def={def}
            state={hand}
            viewerSeat={viewerSeat}
            onCommit={handleHumanPass}
            receiverName={passReceiverName(hand, playerNames, viewerSeat)}
          />
        )}
        {/* Bridge: the exposed dummy, face-up to all once the opening lead is made;
            interactive only for the declarer (HandFan further restricts to the
            dummy's turn). When the VIEWER is the dummy, this panel would just
            duplicate their own hand (already shown in the HandFan below), so it
            is suppressed — the declarer plays it and the viewer sees it once. */}
        {dummyExposed && hand.exposedSeat != null && hand.exposedSeat !== viewerSeat && (
          <DummyHand
            def={def}
            state={hand}
            dummySeat={hand.exposedSeat}
            dummyName={playerNames[hand.exposedSeat]}
            enabled={viewerIsDeclarer && !showSummary && !trickHoldActive}
            viewerIsDeclarer={viewerIsDeclarer}
            {...(contract ? { declarerName: playerNames[contract.declarer] } : {})}
            {...(viewerIsDeclarer ? { onPlay: handleHumanPlay } : {})}
          />
        )}
        {/* Bridge: when the VIEWER is the dummy, their BOT partner (the declarer)
            plays out the hand. Reveal the declarer's cards face-up (read-only) so
            the human dummy can follow the play instead of staring at the felt.
            The viewer's own (dummy) hand is still the exposed HandFan below.
            Gated to a bot declarer: in hot-seat with a human declarer, this
            would mount the other human's 13 cards on the dummy's screen. */}
        {dummyExposed && hand.exposedSeat === viewerSeat && contract && !viewerIsDeclarer &&
          settings.seats[contract.declarer] !== 'human' && (
          <DeclarerPeek
            def={def}
            state={hand}
            declarerSeat={contract.declarer}
            declarerName={playerNames[contract.declarer]}
          />
        )}
        {(hand.phase.kind === 'playing' ||
          hand.phase.kind === 'bidding' ||
          hand.phase.kind === 'auction') && (
          <HandFan
            def={def}
            state={hand}
            enabled={humanIsPlaying && !showSummary && !trickHoldActive}
            onPlay={handleHumanPlay}
            viewerSeat={viewerSeat}
          />
        )}
      </div>

      {welcomeOpen && (
        <WelcomeModal
          currentGameId={gameId}
          matchInProgress={isMatchInProgress(match, hand)}
          onBegin={(id) => {
            const switchingGames = id !== gameId;
            const inProgress = isMatchInProgress(match, hand);
            if (switchingGames) {
              // Different game: setSettings triggers useMatch's def-change
              // effect which deals a fresh match. Clear the persisted
              // snapshot for the old game so a refresh can't revive it.
              // withGameSwitch also upgrades bot seats to the new game's
              // recommended engine (Bridge → Strategist double-dummy play).
              setSettings(withGameSwitch(settings, id));
              clearGame();
            } else if (inProgress) {
              // Same game, explicit restart (the CTA was labeled "Restart …"
              // and the in-progress caution was shown). Discard + re-deal.
              clearGame();
              reset();
            }
            // Same game, no progress yet → splash dismissal only. Keep the
            // hand that was already dealt at mount.
            setWelcomeOpen(false);
          }}
          onOpenRules={() => {
            setWelcomeOpen(false);
            setSettingsOpen(true);
          }}
          onClose={() => setWelcomeOpen(false)}
          {...(effectiveLobbyUrl(settings.lobbyUrl) !== ''
            ? {
                onPlayOnline: async (id: GameId, friends: number) => {
                  // lobby.ts stays in its lazy chunk: only this click needs it.
                  const { createRemoteMatch } = await import('./data/lobby.js');
                  const { wsUrl } = await createRemoteMatch(effectiveLobbyUrl(settings.lobbyUrl), id, 3 - friends);
                  setSettings({ ...withGameSwitch(settings, id), mode: 'remote', remoteUrl: wsUrl, remoteRole: 'seated' });
                },
              }
            : {})}
        />
      )}

      {settingsOpen && (
        <ErrorBoundary
          surface={{ title: 'Settings', actionLabel: 'close', onAction: () => setSettingsOpen(false) }}
        >
        <Suspense fallback={null}>
          <SettingsModal
            settings={settings}
            onChange={setSettings}
            onClose={() => setSettingsOpen(false)}
            diagnostics={() =>
              formatDiagnostics({
                mode: 'local',
                game: gameId,
                seats: settings.seats.join(','),
                hand: match.handNumber,
                dealer: `seat ${hand.dealer + 1}`,
                phase: hand.phase.kind,
                'deal seed': dealSeed,
                'match seed': urlSeed,
                scores: match.cumulativeScores.join(','),
                target: match.targetScore,
              })
            }
          />
        </Suspense>
        </ErrorBoundary>
      )}

      {showHandoff && handoffTarget !== null && (
        <HandoffOverlay
          toName={playerNames[handoffTarget]}
          {...(phaseSubtitle(hand) ? { subtitle: phaseSubtitle(hand)! } : {})}
          onContinue={() => {
            setViewerSeat(handoffTarget);
            setHandoffTarget(null);
          }}
        />
      )}

      {tournament?.active === false && (
        <Suspense fallback={null}>
          <TournamentSummary
            thisRun={tournament.thisRun}
            cumulative={cumulativeHistory[tournament.key] ?? []}
            playerNames={playerNames}
            lowScoreWins={def.lowScoreWins}
            onClose={closeTournamentSummary}
            onRunAgain={() => {
              const last = tournament.thisRun.length;
              closeTournamentSummary();
              runTournament(last);
            }}
          />
        </Suspense>
      )}

      {showSummary && hand.phase.kind === 'scoring' && !tournament && !replayOpen && (
        <HandSummaryModal
          gameId={gameId}
          result={hand.phase.result}
          match={finalizedMatch}
          playerNames={playerNames}
          gameOver={gameOver}
          winnerSeats={finalizedMatch.winners}
          {...(replay.snapshots.length > 1 ? { onReplay: () => setReplayOpen(true) } : {})}
          onContinue={() => {
            if (gameOver) {
              clearGame();
              reset();
            } else {
              advance();
            }
          }}
        />
      )}

      {replayOpen && (
        <Suspense fallback={null}>
          <ReplayViewer
            snapshots={replay.snapshots}
            playerNames={playerNames}
            onClose={() => setReplayOpen(false)}
            viewerSeat={viewerSeat}
            gameId={gameId}
          />
        </Suspense>
      )}
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** `?seed=N` from the page URL: a non-negative 32-bit integer, else null. */
function seedFromUrl(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null;
  const n = Number(raw);
  return n < 2 ** 32 ? n : null;
}

function countTricks(state: HandState): readonly [number, number, number, number] {
  const c: [number, number, number, number] = [0, 0, 0, 0];
  for (const t of state.completedTricks) c[t.winner]++;
  return c;
}

function estimateEta(startedAt: number, completed: number, target: number): number {
  if (completed === 0) return 0;
  const elapsed = (Date.now() - startedAt) / 1000;
  const rate = completed / elapsed;
  if (rate <= 0) return 0;
  return (target - completed) / rate;
}

function isMatchInProgress(
  match: { handNumber: number; cumulativeScores: readonly number[] },
  hand: HandState,
): boolean {
  if (match.handNumber > 1) return true;
  if (match.cumulativeScores.some((s) => s !== 0)) return true;
  if (hand.completedTricks.length > 0) return true;
  if (hand.bids.some((b) => b !== null)) return true;
  // In-flight progress that wasn't covered by completedTricks/bids alone:
  // a card already played in the current trick, or Hearts pass selections
  // made. Without these, opening the splash mid-trick wrongly suppressed
  // the "current match will be discarded" caution.
  if (hand.phase.kind === 'playing' && hand.phase.trick.plays.length > 0) return true;
  if (
    hand.phase.kind === 'passing' &&
    hand.phase.pass.selections.some((s) => s !== null)
  ) {
    return true;
  }
  return false;
}

function passReceiverName(
  state: HandState,
  names: readonly [string, string, string, string],
  viewer: SeatIndex,
): string {
  if (state.phase.kind !== 'passing') return '—';
  const target = passReceiver(viewer, state.phase.pass.direction);
  return names[target];
}

function phaseSubtitle(state: HandState): string | undefined {
  if (state.phase.kind === 'bidding') return 'your bid';
  if (state.phase.kind === 'auction') return 'your call';
  if (state.phase.kind === 'passing') {
    return 'choose 3 cards to pass';
  }
  if (state.phase.kind === 'playing') return 'your turn to play';
  return undefined;
}
