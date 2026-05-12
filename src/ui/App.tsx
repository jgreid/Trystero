// Sprint 3: Settings + persistence + pass-and-play hot-seat.
//
// - useSettings holds the SettingsSnapshot and persists to localStorage.
// - useMatch is fed a snapshot if one is persisted; otherwise deals fresh.
// - Compass rotates so the active human is always at south; HandoffOverlay
//   hides the table between two humans' turns.
// - Global Esc / ? / , shortcuts.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { STRATEGY_META } from './data/strategyMeta.js';
import { pickBotSpeech, type SpeechEvent } from './data/botLines.js';
import type { SeatStrategyId } from './data/persistence.js';
import { BidBadge } from './components/BidBadge.js';
import { BidPicker } from './components/BidPicker.js';
import { BotPanel } from './components/BotPanel.js';
import { HandFan } from './components/HandFan.js';
import { HandSummaryModal } from './components/HandSummaryModal.js';
import { HandoffOverlay } from './components/HandoffOverlay.js';
import { LiveAnnouncer } from './components/LiveAnnouncer.js';
import { ReplayViewer } from './components/ReplayViewer.js';
import { useReplayRecorder } from './hooks/useReplayRecorder.js';
import { PassPicker } from './components/PassPicker.js';
import { PostHorn } from './components/PostHorn.js';
import { SettingsModal } from './components/SettingsModal.js';
import type { Speech } from './components/SpeechBubble.js';
import { TrickArea } from './components/TrickArea.js';
import { TricksBoard } from './components/TricksBoard.js';
import {
  HeartsBoard,
  SuitPulse,
  SuitsBoard,
} from './components/scoreboards.js';
import { StrategistReasoningPanel } from './components/StrategistReasoningPanel.js';
import { TournamentControls } from './components/TournamentControls.js';
import { TournamentSummary } from './components/TournamentSummary.js';
import { WelcomeModal } from './components/WelcomeModal.js';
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

  // Welcome modal — open on first visit (no persisted settings), closed
  // afterwards.
  const [welcomeOpen, setWelcomeOpen] = useState(initialGame === null);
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
    (snap: { match: ReturnType<typeof Object>; hand: ReturnType<typeof Object> }) => {
      persistGame(snap as never);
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

  const { match, hand, submit, advance, reset } = useMatch({
    def,
    seats: settings.seats,
    botSpeed: settings.botSpeed,
    ...(settings.targetScore !== undefined ? { targetScore: settings.targetScore } : {}),
    pauseOnHandEnd: true,
    ...(initialGame && initialGame.match.defId === def.id
      ? { snapshot: initialGame }
      : {}),
    onChange: onMatchChange,
    onBotMove,
  });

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
  const activeHumanSeat = useMemo<SeatIndex | null>(() => {
    if (hand.phase.kind === 'bidding') {
      const s = hand.phase.bidder;
      return settings.seats[s] === 'human' ? s : null;
    }
    if (hand.phase.kind === 'playing') {
      const s = hand.phase.currentPlayer;
      return settings.seats[s] === 'human' ? s : null;
    }
    if (hand.phase.kind === 'passing') {
      for (const i of [0, 1, 2, 3] as const) {
        if (settings.seats[i] === 'human' && hand.phase.pass.selections[i] === null) {
          return i;
        }
      }
      return null;
    }
    return null;
  }, [hand, settings.seats]);

  // viewerSeat is the seat whose perspective the table renders from. For a
  // single-human setup, this is always seat 0. For hot-seat (multiple humans),
  // it rotates to the active human. When all-bot, it stays at the last viewer.
  const humanCount = settings.seats.filter((s) => s === 'human').length;
  const [viewerSeat, setViewerSeat] = useState<SeatIndex>(0);
  const [handoffTarget, setHandoffTarget] = useState<SeatIndex | null>(null);

  useEffect(() => {
    if (activeHumanSeat === null) return;
    if (humanCount <= 1) {
      // No rotation needed; viewer stays put. If single human is not seat 0,
      // pin viewer to that seat.
      const onlyHuman = settings.seats.findIndex((s) => s === 'human');
      if (onlyHuman !== -1 && onlyHuman !== viewerSeat) {
        setViewerSeat(onlyHuman as SeatIndex);
      }
      return;
    }
    if (activeHumanSeat !== viewerSeat && handoffTarget === null) {
      setHandoffTarget(activeHumanSeat);
    }
  }, [activeHumanSeat, viewerSeat, handoffTarget, humanCount, settings.seats]);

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
  const showSummary = hand.phase.kind === 'scoring' && !welcomeOpen && !settingsOpen;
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
      className="min-h-screen px-4 py-6 font-sans lg:px-8 lg:py-8"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      <LiveAnnouncer message={announcement} />

      <Header
        gameName={def.name}
        onChangeGame={() => setWelcomeOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Table
          hand={hand}
          gameId={gameId}
          playerNames={playerNames}
          scores={match.cumulativeScores as readonly [number, number, number, number]}
          tricksWon={tricksWon}
          handCounts={handCounts}
          lastTrick={lastTrick}
          dealer={hand.dealer}
          bids={bids}
          viewerSeat={viewerSeat}
          seats={settings.seats}
          showAllHands={settings.showAllHands}
          seatSpeech={seatSpeech}
        />

        <aside className="space-y-3">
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
          {observationMode && (
            <TournamentControls
              active={tournament?.active === true}
              completed={tournament?.active === true ? tournament.completed : 0}
              target={tournament?.active === true ? tournament.target : 0}
              {...(tournament?.active === true
                ? { etaSeconds: estimateEta(tournament.startedAt, tournament.completed, tournament.target) }
                : {})}
              onRun={runTournament}
              onStop={stopTournament}
            />
          )}
          {settings.showBotReasoning && (
            <StrategistReasoningPeek
              hand={hand}
              seats={settings.seats}
              playerNames={playerNames}
            />
          )}
          <ShortcutsHint />
        </aside>
      </div>

      {/* Phase-active widget for the viewer seat */}
      <div className="mt-6 flex flex-col items-center gap-4">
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
        {hand.phase.kind === 'playing' && (
          <HandFan
            def={def}
            state={hand}
            enabled={humanIsPlaying && !showSummary}
            onPlay={handleHumanPlay}
            viewerSeat={viewerSeat}
          />
        )}
      </div>

      {welcomeOpen && (
        <WelcomeModal
          initialGameId={gameId}
          onBegin={(id) => {
            setSettings({ ...settings, gameId: id });
            setWelcomeOpen(false);
            if (id === gameId) reset();
          }}
          onOpenRules={() => {
            setWelcomeOpen(false);
            setSettingsOpen(true);
          }}
          onClose={() => setWelcomeOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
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
        <ReplayViewer
          snapshots={replay.snapshots}
          playerNames={playerNames}
          onClose={() => setReplayOpen(false)}
        />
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
      className="mb-6 flex items-baseline justify-between border-b pb-3"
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
        gridTemplateRows: 'auto 360px auto',
        background:
          'radial-gradient(circle at 50% 35%, var(--t-felt-1), var(--t-felt-2) 60%, var(--t-felt-3) 100%)',
        border: '1px solid var(--t-felt-border)',
        borderRadius: 16,
        padding: 12,
        minHeight: 540,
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
          lastTrick={lastTrick}
          playerNames={playerNames}
          viewerSeat={viewerSeat}
        />
      </div>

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

function passReceiverName(
  state: HandState,
  names: readonly [string, string, string, string],
  viewer: SeatIndex,
): string {
  if (state.phase.kind !== 'passing') return '—';
  const target = passReceiver(viewer, state.phase.pass.direction);
  return names[target];
}

function phaseSubtitle(state: HandState, seat: SeatIndex): string | undefined {
  if (state.phase.kind === 'bidding') return 'your bid';
  if (state.phase.kind === 'passing') {
    return 'choose 3 cards to pass';
  }
  if (state.phase.kind === 'playing') return 'your turn to play';
  return undefined;
}

// silence unused-arg lint when seat unused in subtitle
void phaseSubtitle;

// re-export to bypass unused-import warning in TS with verbatimModuleSyntax
export type { SeatPosition };
