// Sprint 2: all five games with their phase-specific UIs.
//
// Seat 0 = human in every match. The WelcomeModal lets the user pick a game;
// every game then routes through the same shell: BotPanels for 1/2/3, an
// active phase widget for seat 0 (BidPicker / PassPicker / HandFan), a
// game-aware scoreboard sidebar, and a HandSummaryModal at the end.

import { useMemo, useRef, useState } from 'react';
import { BOTS } from '../bots/index.js';
import {
  GAME_CATALOG,
  type GameId,
  scoreboardKind,
} from './data/gameCatalog.js';
import { useMatch } from './hooks/useMatch.js';
import type { SeatConfig } from './hooks/useMatch.js';
import { pickRandomBotNames } from './data/names.js';
import { passReceiver } from './data/seatPosition.js';
import { STRATEGY_META } from './data/strategyMeta.js';
import { BidBadge } from './components/BidBadge.js';
import { BidPicker } from './components/BidPicker.js';
import { BotPanel } from './components/BotPanel.js';
import { HandFan } from './components/HandFan.js';
import { HandSummaryModal } from './components/HandSummaryModal.js';
import { PassPicker } from './components/PassPicker.js';
import { PostHorn } from './components/PostHorn.js';
import { TrickArea } from './components/TrickArea.js';
import { TricksBoard } from './components/TricksBoard.js';
import {
  HeartsBoard,
  SuitPulse,
  SuitsBoard,
} from './components/scoreboards.js';
import { WelcomeModal } from './components/WelcomeModal.js';
import type {
  Card,
  CompletedTrick,
  HandState,
  Move,
  SeatIndex,
} from '../core/types.js';

const SEAT_LABEL: Record<'south' | 'west' | 'north' | 'east', string> = {
  south: 'S',
  west: 'W',
  north: 'N',
  east: 'E',
};

export function App() {
  // Pynchon names — picked once per session, stable across re-renders and
  // game switches. Seat 0 is "You" when human.
  const namesRef = useRef<readonly [string, string, string, string] | null>(null);
  if (namesRef.current === null) namesRef.current = pickRandomBotNames();
  const botNames = namesRef.current;

  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [gameId, setGameId] = useState<GameId>('whist');

  const def = GAME_CATALOG[gameId].def;
  const board = scoreboardKind[gameId];

  // For Sprint 2 the seat strategy is fixed (you + 3 Tacticians). Sprint 3
  // exposes this via Settings.
  const seats = useMemo<readonly [SeatConfig, SeatConfig, SeatConfig, SeatConfig]>(
    () => ['human', BOTS.tactician!, BOTS.tactician!, BOTS.tactician!],
    [],
  );

  const playerNames = useMemo<readonly [string, string, string, string]>(
    () => ['You', botNames[1], botNames[2], botNames[3]],
    [botNames],
  );

  const { match, hand, submit, advance, reset } = useMatch({
    def,
    seats,
    botSpeed: 'normal',
    pauseOnHandEnd: true,
  });

  // ─── Phase-action callbacks ────────────────────────────────────────────

  const handleHumanPlay = (card: Card) => {
    if (hand.phase.kind !== 'playing') return;
    if (hand.phase.currentPlayer !== 0) return;
    submit({ kind: 'play', seat: 0, card });
  };

  const handleHumanBid = (bid: number) => {
    if (hand.phase.kind !== 'bidding') return;
    if (hand.phase.bidder !== 0) return;
    submit({ kind: 'bid', seat: 0, bid } as Move);
  };

  const handleHumanPass = (cards: readonly Card[]) => {
    if (hand.phase.kind !== 'passing') return;
    if (hand.phase.pass.selections[0] !== null) return;
    submit({ kind: 'passSelect', seat: 0, cards });
  };

  // ─── Derived UI state ──────────────────────────────────────────────────

  const lastTrick: CompletedTrick | null =
    hand.completedTricks.length > 0 ? hand.completedTricks.at(-1)! : null;

  const tricksWon = countTricks(hand);
  const handCounts: readonly [number, number, number, number] = [
    hand.hands[0].length,
    hand.hands[1].length,
    hand.hands[2].length,
    hand.hands[3].length,
  ];

  const bids = hand.bids;

  const gameOver = match.winners !== null && match.winners.length > 0;
  const showSummary = hand.phase.kind === 'scoring' && !welcomeOpen;

  const humanIsBidding = hand.phase.kind === 'bidding' && hand.phase.bidder === 0;
  const humanIsPassing =
    hand.phase.kind === 'passing' && hand.phase.pass.selections[0] === null;
  const humanIsPlaying =
    hand.phase.kind === 'playing' && hand.phase.currentPlayer === 0;

  return (
    <div
      className="min-h-screen px-4 py-6 font-sans lg:px-8 lg:py-8"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      <Header
        gameName={def.name}
        onChangeGame={() => setWelcomeOpen(true)}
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
          <MatchBadge match={match} lowScoreWins={def.lowScoreWins} />
        </aside>
      </div>

      {/* Phase-active widget for seat 0 — bid, pass, or play */}
      <div className="mt-6 flex flex-col items-center gap-4">
        {humanIsBidding && hand.phase.kind === 'bidding' && def.bidding && (
          <BidPicker
            maxBid={def.bidding.maxBid(handCounts[0])}
            hookForbidden={hand.phase.hookForbidden}
            onPick={handleHumanBid}
          />
        )}
        {humanIsPassing && (
          <PassPicker
            def={def}
            state={hand}
            onCommit={handleHumanPass}
            receiverName={passReceiverName(hand, playerNames)}
          />
        )}
        {(humanIsPlaying || hand.phase.kind === 'playing') && (
          <HandFan
            def={def}
            state={hand}
            enabled={humanIsPlaying && !showSummary}
            onPlay={handleHumanPlay}
          />
        )}
      </div>

      {welcomeOpen && (
        <WelcomeModal
          initialGameId={gameId}
          onBegin={(id) => {
            setGameId(id);
            setWelcomeOpen(false);
            if (id !== gameId) {
              // useMatch reseeds itself on def change; nothing else needed.
            } else {
              reset();
            }
          }}
          onClose={() => setWelcomeOpen(false)}
        />
      )}

      {showSummary && hand.phase.kind === 'scoring' && (
        <HandSummaryModal
          gameId={gameId}
          result={hand.phase.result}
          match={match}
          playerNames={playerNames}
          gameOver={gameOver}
          winnerSeats={match.winners}
          onContinue={() => {
            if (gameOver) {
              reset();
            } else {
              advance();
            }
          }}
        />
      )}
    </div>
  );
}

// ─── Layout pieces ──────────────────────────────────────────────────────────

function Header({
  gameName,
  onChangeGame,
}: {
  readonly gameName: string;
  readonly onChangeGame: () => void;
}) {
  return (
    <header
      className="mb-6 flex items-baseline justify-between border-b pb-3"
      style={{ borderColor: 'var(--t-border-soft)' }}
    >
      <div className="flex items-center gap-3">
        <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
        <h1
          className="font-serif text-3xl italic"
          style={{ color: 'var(--t-gold-bright)' }}
        >
          Trystero
        </h1>
        <span
          className="text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', letterSpacing: '0.2em' }}
        >
          · {gameName}
        </span>
      </div>
      <button
        type="button"
        onClick={onChangeGame}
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
        change game
      </button>
    </header>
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
}: TableProps) {
  const activeSeat = activeSeatOf(hand);
  const hasBidding = gameId === 'ohHell' || gameId === 'wizard';
  const tactShort = STRATEGY_META.tactician!.short;

  return (
    <section
      className="relative grid gap-3"
      style={{
        gridTemplateColumns: '170px minmax(0, 1fr) 170px',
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
        <BotPanel
          name={playerNames[2]}
          score={scores[2]}
          handCount={handCounts[2]}
          tricksWon={tricksWon[2]}
          isActive={activeSeat === 2}
          isDealer={dealer === 2}
          seatLabel={SEAT_LABEL.north}
          strategyShort={tactShort}
          position="north"
        />
        {hasBidding && (
          <div className="mt-1 flex justify-end pr-2">
            <BidBadge bid={bids[2] ?? null} tricks={tricksWon[2]} variant="wide" />
          </div>
        )}
      </div>

      <div className="col-start-1 row-start-2 flex flex-col items-stretch gap-1">
        <BotPanel
          name={playerNames[1]}
          score={scores[1]}
          handCount={handCounts[1]}
          tricksWon={tricksWon[1]}
          isActive={activeSeat === 1}
          isDealer={dealer === 1}
          seatLabel={SEAT_LABEL.west}
          strategyShort={tactShort}
          position="west"
        />
        {hasBidding && (
          <div className="flex justify-center">
            <BidBadge bid={bids[1] ?? null} tricks={tricksWon[1]} variant="compact" />
          </div>
        )}
      </div>

      <div className="col-start-2 row-start-2">
        <TrickArea
          trick={hand.phase.kind === 'playing' ? hand.phase.trick : { leadSuit: null, plays: [] }}
          trumpSuit={hand.trump.suit}
          lastTrick={lastTrick}
          playerNames={playerNames}
        />
      </div>

      <div className="col-start-3 row-start-2 flex flex-col items-stretch gap-1">
        <BotPanel
          name={playerNames[3]}
          score={scores[3]}
          handCount={handCounts[3]}
          tricksWon={tricksWon[3]}
          isActive={activeSeat === 3}
          isDealer={dealer === 3}
          seatLabel={SEAT_LABEL.east}
          strategyShort={tactShort}
          position="east"
        />
        {hasBidding && (
          <div className="flex justify-center">
            <BidBadge bid={bids[3] ?? null} tricks={tricksWon[3]} variant="compact" />
          </div>
        )}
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
            color: activeSeat === 0 ? 'var(--t-gold-bright)' : 'var(--t-text)',
            fontFamily: 'Cormorant Garamond, serif',
          }}
        >
          {playerNames[0]}
        </span>
        {dealer === 0 && (
          <span
            className="text-[11px] font-semibold uppercase tracking-widest"
            style={{ color: 'var(--t-text-dim)' }}
          >
            D
          </span>
        )}
        {activeSeat === 0 && (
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
          {tricksWon[0]} trick{tricksWon[0] === 1 ? '' : 's'}
        </span>
        {hasBidding && (
          <span className="ml-2">
            <BidBadge bid={bids[0] ?? null} tricks={tricksWon[0]} variant="wide" />
          </span>
        )}
      </div>
    </section>
  );
}

function MatchBadge({
  match,
  lowScoreWins,
}: {
  readonly match: { handNumber: number; targetScore: number };
  readonly lowScoreWins: boolean;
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

// ─── Helpers ────────────────────────────────────────────────────────────────

function countTricks(state: HandState): readonly [number, number, number, number] {
  const c: [number, number, number, number] = [0, 0, 0, 0];
  for (const t of state.completedTricks) c[t.winner]++;
  return c;
}

function activeSeatOf(state: HandState): SeatIndex | null {
  if (state.phase.kind === 'bidding') return state.phase.bidder;
  if (state.phase.kind === 'playing') return state.phase.currentPlayer;
  return null;
}

function passReceiverName(
  state: HandState,
  names: readonly [string, string, string, string],
): string {
  if (state.phase.kind !== 'passing') return '—';
  const target = passReceiver(0, state.phase.pass.direction);
  return names[target];
}
