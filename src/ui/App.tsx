// Sprint 3: Settings + persistence + pass-and-play hot-seat.
//
// - useSettings holds the SettingsSnapshot and persists to localStorage.
// - useMatch is fed a snapshot if one is persisted; otherwise deals fresh.
// - Compass rotates so the active human is always at south; HandoffOverlay
//   hides the table between two humans' turns.
// - Global Esc / ? / , shortcuts.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GAME_CATALOG,
  type GameId,
  scoreboardKind,
} from './data/gameCatalog.js';
import { useMatch } from './hooks/useMatch.js';
import { useSettings } from './hooks/useSettings.js';
import { pickRandomBotNames } from './data/names.js';
import { passReceiver } from './data/seatPosition.js';
import type { SeatPosition } from './data/seatPosition.js';
import { activeHumanSeatOf, decideHandoff } from './data/handoff.js';
import { STRATEGY_META } from './data/strategyMeta.js';
import { pickBotSpeech, type SpeechEvent } from './data/botLines.js';
import type { MatchSnapshot, SeatStrategyId } from './data/persistence.js';
import { BidBadge } from './components/BidBadge.js';
import { BidPicker } from './components/BidPicker.js';
import { BotPanel } from './components/BotPanel.js';
import { HandFan } from './components/HandFan.js';
import { HandSummaryModal } from './components/HandSummaryModal.js';
import { HandoffOverlay } from './components/HandoffOverlay.js';
import { LiveAnnouncer } from './components/LiveAnnouncer.js';
import { useReplayRecorder } from './hooks/useReplayRecorder.js';
import { ObservationPanel } from './components/ObservationPanel.js';
import { PassPicker } from './components/PassPicker.js';
import { PostHorn } from './components/PostHorn.js';
import type { Speech } from './components/SpeechBubble.js';
import { StatsPanel } from './components/StatsPanel.js';
import { TrickArea } from './components/TrickArea.js';
import { TricksBoard } from './components/TricksBoard.js';
import {
  HeartsBoard,
  SuitPulse,
  SuitsBoard,
} from './components/scoreboards.js';
import { StrategistReasoningPanel } from './components/StrategistReasoningPanel.js';
import { WelcomeModal } from './components/WelcomeModal.js';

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
import { strategistBot } from '../bots/index.js';
import {
  cumulativeKey,
  runTournamentChunked,
  type AsyncRunHandle,
  type HandResult,
} from './data/tournament.js';
import type {
  Card,
  CompletedTrick,
  HandState,
  Move,
  SeatIndex,
} from '../core/types.js';

const SEAT_LABEL: Record<SeatPosition, string> = {
  south: 'S',
  west: 'W',
  north: 'N',
  east: 'E',
};

export function App() {
  const { settings, setSettings, initialGame, persistGame, clearGame } = useSettings();

  const namesRef = useRef<readonly [string, string, string, string] | null>(null);
  if (namesRef.current === null) namesRef.current = pickRandomBotNames();
  const botNames = namesRef.current;

  // Welcome modal — opens on every mount (V3 parity). Even returning users
  // see the splash; closing it (X / Esc / picking the same game) leaves any
  // persisted match intact so they can continue.
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const gameId: GameId = settings.gameId;
  const def = GAME_CATALOG[gameId].def;
  const board = scoreboardKind[gameId];

  // Map seat strategy to a display name. Humans get "You" if seat 0, otherwise
  // "P{seat}"; bots get their Pynchon name. With hot-seat, multiple seats are
  // human — name them P1 / P2 / etc.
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

  // ─── Tournament state ───────────────────────────────────────────────────
  const observationMode = settings.seats.every((s) => s !== 'human');
  const [cumulativeHistory, setCumulativeHistory] = useState<
    Readonly<Record<string, readonly HandResult[]>>
  >({});
  const [tournament, setTournament] = useState<
    | null
    | { active: true; target: number; completed: number; startedAt: number }
    | { active: false; thisRun: readonly HandResult[] }
  >(null);
  const tournamentHandleRef = useRef<AsyncRunHandle | null>(null);

  const runTournament = useCallback(
    (target: number) => {
      if (tournament?.active) return;
      const seatsKey = cumulativeKey(gameId, settings.seats);
      setTournament({ active: true, target, completed: 0, startedAt: Date.now() });
      const handle = runTournamentChunked(
        { def, seats: settings.seats, target },
        (completed) => {
          setTournament((cur) =>
            cur && cur.active ? { ...cur, completed } : cur,
          );
        },
      );
      tournamentHandleRef.current = handle;
      handle.done.then((results) => {
        tournamentHandleRef.current = null;
        setCumulativeHistory((prev) => {
          const existing = prev[seatsKey] ?? [];
          return { ...prev, [seatsKey]: [...existing, ...results] };
        });
        setTournament({ active: false, thisRun: results });
      });
    },
    [def, gameId, settings.seats, tournament],
  );

  const stopTournament = useCallback(() => {
    tournamentHandleRef.current?.abort();
  }, []);

  const closeTournamentSummary = useCallback(() => {
    setTournament(null);
  }, []);

  // ─── Speech state: one optional line per seat ───────────────────────────
  const [seatSpeech, setSeatSpeech] = useState<readonly (Speech | null)[]>([null, null, null, null]);
  const setSpeechFor = useCallback((seat: SeatIndex, text: string) => {
    setSeatSpeech((prev) => {
      const next = [...prev] as (Speech | null)[];
      next[seat] = { text, at: Date.now() };
      return next;
    });
  }, []);

  const onBotMove = useCallback(
    ({
      seat,
      strategyId,
      move,
      prevHand,
      nextHand,
    }: {
      seat: SeatIndex;
      strategyId: string;
      move: Move;
      prevHand: HandState;
      nextHand: HandState;
    }) => {
      if (!settings.showBotSpeech) return;
      const sid = strategyId as SeatStrategyId;
      // Decide which speech events to fire. Order matters: when a play closes
      // the trick, the trickWon event for the winner takes precedence by
      // firing last.
      if (move.kind === 'bid') {
        const line = pickBotSpeech(sid, 'bid', { bid: move.bid });
        if (line) setSpeechFor(seat, line);
        return;
      }
      if (move.kind === 'passSelect') {
        const line = pickBotSpeech(sid, 'pass');
        if (line) setSpeechFor(seat, line);
        return;
      }
      // move.kind === 'play'
      let event: SpeechEvent = 'play';
      if (move.card.suit === 'wizard') event = 'wizardPlay';
      else if (move.card.suit === 'jester') event = 'jesterPlay';
      else if (move.card.suit === 'spades' && move.card.rank === 12 && gameId === 'hearts')
        event = 'queenDrop';
      const playLine = pickBotSpeech(sid, event);
      if (playLine) setSpeechFor(seat, playLine);

      // Trick won?
      if (nextHand.completedTricks.length > prevHand.completedTricks.length) {
        const trick = nextHand.completedTricks.at(-1);
        if (!trick) return;
        const winner = trick.winner;
        const winnerStrategy = settings.seats[winner];
        if (winnerStrategy === 'human') return;
        const wonLine = pickBotSpeech(winnerStrategy, 'trickWon');
        if (wonLine) setSpeechFor(winner, wonLine);
      }
    },
    [settings.showBotSpeech, settings.seats, gameId, setSpeechFor],
  );

  // Pause is observation-only — never gate the bot when any seat is human or
  // a tournament is running (the tournament loop bypasses useMatch).
  const effectivePaused =
    settings.paused && observationMode && tournament?.active !== true;

  const { match, hand, log, submit, advance, reset, stepOnce, resetStats, trickHoldActive } = useMatch({
    def,
    seats: settings.seats,
    botSpeed: settings.botSpeed,
    ...(settings.targetScore !== undefined ? { targetScore: settings.targetScore } : {}),
    pauseOnHandEnd: true,
    paused: effectivePaused,
    ...(initialGame && initialGame.match.defId === def.id
      ? { snapshot: initialGame }
      : {}),
    onChange: onMatchChange,
    onBotMove,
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

  // ─── Theme + reduced motion ─────────────────────────────────────────────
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

  // ─── Hot-seat: viewerSeat + handoff overlay ─────────────────────────────
  // The decision logic lives in `data/handoff.ts` as a pure function so it
  // can be unit-tested. This component only owns the React state.
  const activeHumanSeat = useMemo<SeatIndex | null>(
    () => activeHumanSeatOf(hand, settings.seats),
    [hand, settings.seats],
  );

  // viewerSeat is the seat whose perspective the table renders from. For a
  // single-human setup, this is always seat 0. For hot-seat (multiple humans),
  // it rotates to the active human. When all-bot, it stays at the last viewer.
  const [viewerSeat, setViewerSeat] = useState<SeatIndex>(0);
  const [handoffTarget, setHandoffTarget] = useState<SeatIndex | null>(null);

  useEffect(() => {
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
  const handleHumanPlay = (card: Card) => {
    if (hand.phase.kind !== 'playing') return;
    if (hand.phase.currentPlayer !== viewerSeat) return;
    submit({ kind: 'play', seat: viewerSeat, card });
  };
  const handleHumanBid = (bid: number) => {
    if (hand.phase.kind !== 'bidding') return;
    if (hand.phase.bidder !== viewerSeat) return;
    submit({ kind: 'bid', seat: viewerSeat, bid } as Move);
  };
  const handleHumanPass = (cards: readonly Card[]) => {
    if (hand.phase.kind !== 'passing') return;
    if (hand.phase.pass.selections[viewerSeat] !== null) return;
    submit({ kind: 'passSelect', seat: viewerSeat, cards });
  };

  // ─── Keyboard shortcuts ─────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement) {
        const t = e.target.tagName;
        if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
      }
      if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (welcomeOpen) setWelcomeOpen(false);
      } else if (e.key === '?') {
        e.preventDefault();
        setWelcomeOpen(true);
        setSettingsOpen(false);
      } else if (e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
        setWelcomeOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, welcomeOpen]);

  // ─── Derived UI state ───────────────────────────────────────────────────
  const lastTrick: CompletedTrick | null =
    hand.completedTricks.length > 0 ? hand.completedTricks.at(-1)! : null;

  // ─── Replay recording ────────────────────────────────────────────────────
  const replay = useReplayRecorder(hand);
  const [replayOpen, setReplayOpen] = useState(false);

  // ─── ARIA live announcer ────────────────────────────────────────────────
  const lastAnnouncedTrick = useRef(0);
  const lastAnnouncedPhase = useRef<string>(hand.phase.kind);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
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

  const gameOver = match.winners !== null && match.winners.length > 0;
  // Defer the hand summary until the trick-hold completes — otherwise the
  // last trick's 4 cards get covered by the modal before the player sees them.
  const showSummary =
    hand.phase.kind === 'scoring' && !welcomeOpen && !settingsOpen && !trickHoldActive;
  const showHandoff = handoffTarget !== null;

  const humanIsActive =
    activeHumanSeat !== null && activeHumanSeat === viewerSeat && !showHandoff;
  const humanIsBidding =
    humanIsActive && hand.phase.kind === 'bidding' && hand.phase.bidder === viewerSeat;
  const humanIsPassing =
    humanIsActive &&
    hand.phase.kind === 'passing' &&
    hand.phase.pass.selections[viewerSeat] === null;
  const humanIsPlaying =
    humanIsActive && hand.phase.kind === 'playing' && hand.phase.currentPlayer === viewerSeat;

  return (
    <div
      className="min-h-screen px-4 py-4 font-sans lg:px-6 lg:py-5"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      <LiveAnnouncer message={announcement} />

      <Header
        gameName={def.name}
        onChangeGame={() => setWelcomeOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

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
          <ShortcutsHint />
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
          <MatchBadge
            match={match}
            lowScoreWins={def.lowScoreWins}
            currentHandSize={hand.hands[0].length + hand.completedTricks.length}
            handSizeVaries={gameId === 'diminishingWhist'}
          />
        </aside>
      </div>

      {/*
        Phase-active widget for the viewer seat.
        V3 kept the hand cards visible at all times the seat had a hand —
        through bidding AND play — so the bidder could see what they were
        bidding on. The bid prompt + cards stacked vertically in the hand
        bar (artifact:7087-7160). V4 replicates the stack: BidPicker on top,
        HandFan (disabled) below, so cards remain glanceable while bidding.
        PassPicker has its own internal fan (it's a card-selection UI),
        so we don't render HandFan during passing.
      */}
      <div className="mt-4 flex flex-col items-center gap-3">
        {humanIsBidding && hand.phase.kind === 'bidding' && def.bidding && (
          <BidPicker
            maxBid={def.bidding.maxBid(handCounts[viewerSeat])}
            hookForbidden={hand.phase.hookForbidden}
            onPick={handleHumanBid}
            label={playerNames[viewerSeat] === 'You' ? 'your bid' : `${playerNames[viewerSeat]} bids`}
          />
        )}
        {humanIsPassing && (
          <PassPicker
            def={def}
            state={hand}
            onCommit={handleHumanPass}
            receiverName={passReceiverName(hand, playerNames, viewerSeat)}
          />
        )}
        {(hand.phase.kind === 'playing' || hand.phase.kind === 'bidding') && (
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
              setSettings({ ...settings, gameId: id });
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
        />
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            settings={settings}
            onChange={setSettings}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {showHandoff && handoffTarget !== null && (
        <HandoffOverlay
          toName={playerNames[handoffTarget]}
          {...(phaseSubtitle(hand, handoffTarget) ? { subtitle: phaseSubtitle(hand, handoffTarget)! } : {})}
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
            cumulative={cumulativeHistory[cumulativeKey(gameId, settings.seats)] ?? []}
            playerNames={playerNames}
            lowScoreWins={def.lowScoreWins}
            onClose={closeTournamentSummary}
            onRunAgain={() => {
              const last = tournament.thisRun.length;
              setTournament(null);
              runTournament(last);
            }}
          />
        </Suspense>
      )}

      {showSummary && hand.phase.kind === 'scoring' && !tournament && !replayOpen && (
        <HandSummaryModal
          gameId={gameId}
          result={hand.phase.result}
          match={match}
          playerNames={playerNames}
          gameOver={gameOver}
          winnerSeats={match.winners}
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
          />
        </Suspense>
      )}
    </div>
  );
}

// ─── Layout pieces ──────────────────────────────────────────────────────────

function Header({
  gameName,
  onChangeGame,
  onOpenSettings,
}: {
  readonly gameName: string;
  readonly onChangeGame: () => void;
  readonly onOpenSettings: () => void;
}) {
  return (
    <header
      className="mb-4 flex items-baseline justify-between border-b pb-2"
      style={{ borderColor: 'var(--t-border-soft)' }}
    >
      <div className="flex items-center gap-3">
        <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
        <h1 className="font-serif text-3xl italic" style={{ color: 'var(--t-gold-bright)' }}>
          Trystero
        </h1>
        <span
          className="text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', letterSpacing: '0.2em' }}
        >
          · {gameName}
        </span>
      </div>
      <div className="flex gap-2">
        <HeaderButton onClick={onChangeGame}>change game</HeaderButton>
        <HeaderButton onClick={onOpenSettings}>settings</HeaderButton>
      </div>
    </header>
  );
}

function HeaderButton({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded border px-3 py-1 text-xs font-semibold uppercase tracking-widest transition-colors"
      style={{
        background: 'transparent',
        color: 'var(--t-text-muted)',
        borderColor: 'var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.2em',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.color = 'var(--t-gold-bright)';
        e.currentTarget.style.borderColor = 'var(--t-gold)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.color = 'var(--t-text-muted)';
        e.currentTarget.style.borderColor = 'var(--t-border-mid)';
      }}
    >
      {children}
    </button>
  );
}

interface TableProps {
  readonly hand: HandState;
  readonly gameId: GameId;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly tricksWon: readonly [number, number, number, number];
  readonly handCounts: readonly [number, number, number, number];
  readonly lastTrick: CompletedTrick | null;
  /** When set, the trick-area renders this trick as held-resolved (V3 1.4s beat). */
  readonly resolvedTrick: CompletedTrick | null;
  /** True while the held-resolved trick is on screen — affects trick-counter math. */
  readonly trickHoldActive: boolean;
  readonly dealer: SeatIndex;
  readonly bids: readonly (number | null)[];
  readonly viewerSeat: SeatIndex;
  readonly seats: readonly [string, string, string, string];
  readonly showAllHands: boolean;
  readonly seatSpeech: readonly (Speech | null)[];
}

function Table({
  hand,
  gameId,
  playerNames,
  scores,
  tricksWon,
  handCounts,
  lastTrick,
  resolvedTrick,
  trickHoldActive,
  dealer,
  bids,
  viewerSeat,
  seats,
  showAllHands: _showAllHands,
  seatSpeech,
}: TableProps) {
  const activeSeat = activeSeatOf(hand);
  const hasBidding = gameId === 'ohHell' || gameId === 'wizard';

  // Compute the seat at each compass position from viewer's perspective.
  const seatAt: Record<SeatPosition, SeatIndex> = {
    south: viewerSeat,
    west: ((viewerSeat + 1) % 4) as SeatIndex,
    north: ((viewerSeat + 2) % 4) as SeatIndex,
    east: ((viewerSeat + 3) % 4) as SeatIndex,
  };

  return (
    <section
      className="relative grid gap-3 overflow-x-auto"
      style={{
        gridTemplateColumns: 'minmax(120px, 170px) minmax(0, 1fr) minmax(120px, 170px)',
        // Tightened from 360px middle row + 540 floor → 280 / 420 so the table
        // plus hand fan fits under a ~768px laptop chrome budget.
        gridTemplateRows: 'auto 280px auto',
        background:
          'radial-gradient(circle at 50% 35%, var(--t-felt-1), var(--t-felt-2) 60%, var(--t-felt-3) 100%)',
        border: '1px solid var(--t-felt-border)',
        borderRadius: 16,
        padding: 12,
        minHeight: 420,
        boxShadow: 'inset 0 0 60px var(--t-felt-shadow)',
      }}
    >
      <div className="col-start-2 row-start-1">
        <SeatSlot
          seat={seatAt.north}
          playerNames={playerNames}
          scores={scores}
          handCounts={handCounts}
          tricksWon={tricksWon}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.north]}
          position="north"
          bids={bids}
          hasBidding={hasBidding}
          speech={seatSpeech[seatAt.north] ?? null}
        />
      </div>

      <div className="col-start-1 row-start-2 flex flex-col items-stretch gap-1">
        <SeatSlot
          seat={seatAt.west}
          playerNames={playerNames}
          scores={scores}
          handCounts={handCounts}
          tricksWon={tricksWon}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.west]}
          position="west"
          bids={bids}
          hasBidding={hasBidding}
          speech={seatSpeech[seatAt.west] ?? null}
        />
      </div>

      <div className="col-start-2 row-start-2">
        <TrickArea
          trick={hand.phase.kind === 'playing' ? hand.phase.trick : { leadSuit: null, plays: [] }}
          trumpSuit={hand.trump.suit}
          ineligibleSuit={hand.trump.ineligible}
          breakStatus={hand.breakStatus}
          lastTrick={lastTrick}
          resolved={resolvedTrick}
          currentPlayer={
            hand.phase.kind === 'playing' ? hand.phase.currentPlayer : null
          }
          isHumanTurn={
            hand.phase.kind === 'playing' &&
            hand.phase.currentPlayer === viewerSeat &&
            seats[viewerSeat] === 'human'
          }
          gameId={gameId}
          playerNames={playerNames}
          viewerSeat={viewerSeat}
        />
      </div>

      {/*
        "Trick N / total" overlay — V3 parity (artifact:6798-6804).
        During the hold, show the trick that's still on screen (don't preview
        the next one); during play, show the in-progress trick number.
      */}
      {(hand.phase.kind === 'playing' || hand.phase.kind === 'scoring') && (() => {
        const total = handCounts[0] + hand.completedTricks.length;
        if (total === 0) return null;
        const shown = trickHoldActive || hand.phase.kind === 'scoring'
          ? hand.completedTricks.length
          : Math.min(hand.completedTricks.length + 1, total);
        return (
          <div
            className="pointer-events-none absolute left-3 top-3 text-xs uppercase tracking-widest"
            style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif' }}
          >
            trick {shown} / {total}
          </div>
        );
      })()}

      <div className="col-start-3 row-start-2 flex flex-col items-stretch gap-1">
        <SeatSlot
          seat={seatAt.east}
          playerNames={playerNames}
          scores={scores}
          handCounts={handCounts}
          tricksWon={tricksWon}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.east]}
          position="east"
          bids={bids}
          hasBidding={hasBidding}
          speech={seatSpeech[seatAt.east] ?? null}
        />
      </div>

      <div className="col-span-3 col-start-1 row-start-3 flex flex-wrap items-baseline justify-center gap-2">
        <span
          className="text-[11px] font-semibold uppercase leading-none"
          style={{
            color: 'var(--t-gold-bright)',
            background: 'var(--t-border-soft)',
            border: '1px solid rgba(201,169,97,0.45)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
            padding: '2px 5px',
          }}
        >
          {SEAT_LABEL.south}
        </span>
        <span
          className="text-xl italic"
          style={{
            color: activeSeat === seatAt.south ? 'var(--t-gold-bright)' : 'var(--t-text)',
            fontFamily: 'Cormorant Garamond, serif',
          }}
        >
          {playerNames[seatAt.south]}
        </span>
        {dealer === seatAt.south && (
          <span
            className="text-[11px] font-semibold uppercase tracking-widest"
            style={{ color: 'var(--t-text-dim)' }}
          >
            D
          </span>
        )}
        {activeSeat === seatAt.south && (
          <span
            className="ml-2 animate-pulse text-[11px] uppercase tracking-widest"
            style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif' }}
          >
            {hand.phase.kind === 'bidding'
              ? 'your bid'
              : hand.phase.kind === 'passing'
                ? 'choose 3'
                : 'your turn'}
          </span>
        )}
        <span
          className="ml-3 text-[11px] uppercase tracking-widest"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
        >
          {tricksWon[seatAt.south]} trick{tricksWon[seatAt.south] === 1 ? '' : 's'}
        </span>
        {hasBidding && (
          <span className="ml-2">
            <BidBadge bid={bids[seatAt.south] ?? null} tricks={tricksWon[seatAt.south]} variant="wide" />
          </span>
        )}
      </div>
    </section>
  );
}

function SeatSlot({
  seat,
  playerNames,
  scores,
  handCounts,
  tricksWon,
  activeSeat,
  dealer,
  strategyId,
  position,
  bids,
  hasBidding,
  speech,
}: {
  readonly seat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly handCounts: readonly [number, number, number, number];
  readonly tricksWon: readonly [number, number, number, number];
  readonly activeSeat: SeatIndex | null;
  readonly dealer: SeatIndex;
  readonly strategyId: string;
  readonly position: SeatPosition;
  readonly bids: readonly (number | null)[];
  readonly hasBidding: boolean;
  readonly speech: Speech | null;
}) {
  const meta = STRATEGY_META[strategyId];
  return (
    <>
      <BotPanel
        name={playerNames[seat]}
        score={scores[seat]}
        handCount={handCounts[seat]}
        tricksWon={tricksWon[seat]}
        isActive={activeSeat === seat}
        isDealer={dealer === seat}
        seatLabel={SEAT_LABEL[position]}
        {...(meta ? { strategyShort: meta.short } : {})}
        position={position}
        speech={speech}
      />
      {hasBidding && (
        <div
          className={position === 'west' || position === 'east' ? 'mt-1 flex justify-center' : 'mt-1 flex justify-end pr-2'}
        >
          <BidBadge
            bid={bids[seat] ?? null}
            tricks={tricksWon[seat]}
            variant={position === 'north' ? 'wide' : 'compact'}
          />
        </div>
      )}
    </>
  );
}

function MatchBadge({
  match,
  lowScoreWins,
  currentHandSize,
  handSizeVaries,
}: {
  readonly match: { handNumber: number; targetScore: number };
  readonly lowScoreWins: boolean;
  readonly currentHandSize: number;
  readonly handSizeVaries: boolean;
}) {
  return (
    <div
      className="rounded-xl px-3 py-2 text-xs"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.14em',
      }}
    >
      <span className="uppercase">hand</span>
      <span className="mx-1" style={{ color: 'var(--t-text)' }}>
        {match.handNumber}
      </span>
      {handSizeVaries && (
        <>
          <span className="uppercase">·</span>
          <span
            className="mx-1"
            style={{ color: 'var(--t-gold-mid)', fontFamily: 'JetBrains Mono, monospace' }}
            title="cards dealt this hand"
          >
            {currentHandSize}c
          </span>
        </>
      )}
      <span className="uppercase">·</span>
      <span className="mx-1 uppercase">target</span>
      <span style={{ color: 'var(--t-text)' }}>{match.targetScore}</span>
      {lowScoreWins && (
        <span
          className="ml-2 italic"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
        >
          (low score wins)
        </span>
      )}
    </div>
  );
}

function StrategistReasoningPeek({
  hand,
  seats,
  playerNames,
}: {
  readonly hand: HandState;
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly playerNames: readonly [string, string, string, string];
}) {
  if (hand.phase.kind !== 'playing') return null;
  const seat = hand.phase.currentPlayer;
  if (seats[seat] !== 'strategist') return null;
  const reasoning = strategistBot.lastReasoning.get(seat) ?? null;
  return (
    <StrategistReasoningPanel
      reasoning={reasoning}
      playerName={playerNames[seat]}
      seat={seat}
    />
  );
}

function ShortcutsHint() {
  return (
    <div
      className="rounded-xl px-3 py-2 text-[10px] uppercase tracking-widest"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-fade)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.18em',
      }}
    >
      <kbd style={kbdStyle}>?</kbd> picker · <kbd style={kbdStyle}>,</kbd> settings ·
      {' '}<kbd style={kbdStyle}>esc</kbd> close
    </div>
  );
}

const kbdStyle: React.CSSProperties = {
  background: 'var(--t-border-soft)',
  border: '1px solid var(--t-border-mid)',
  borderRadius: 3,
  padding: '1px 4px',
  color: 'var(--t-gold-bright)',
  fontFamily: 'JetBrains Mono, monospace',
};

// ─── Helpers ────────────────────────────────────────────────────────────────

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

function activeSeatOf(state: HandState): SeatIndex | null {
  if (state.phase.kind === 'bidding') return state.phase.bidder;
  if (state.phase.kind === 'playing') return state.phase.currentPlayer;
  return null;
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

function phaseSubtitle(state: HandState, _seat: SeatIndex): string | undefined {
  if (state.phase.kind === 'bidding') return 'your bid';
  if (state.phase.kind === 'passing') {
    return 'choose 3 cards to pass';
  }
  if (state.phase.kind === 'playing') return 'your turn to play';
  return undefined;
}
