// Sprint 1: a human-playable Whist match.
//
// Seat 0 = you (south), seats 1/2/3 = Tactician bots (west/north/east).
// The hand fan honors `def.legalMoves(state, 0)` so the click affordance is
// always consistent with the engine. After each hand the summary modal pauses
// the auto-advance so you can read the scoring before pressing Next Hand.

import { useMemo, useRef, useState } from 'react';
import { whist } from '../games/index.js';
import { BOTS } from '../bots/index.js';
import { useMatch } from './hooks/useMatch.js';
import type { SeatConfig } from './hooks/useMatch.js';
import { pickRandomBotNames } from './data/names.js';
import { BotPanel } from './components/BotPanel.js';
import { HandFan } from './components/HandFan.js';
import { HandSummaryModal } from './components/HandSummaryModal.js';
import { PostHorn } from './components/PostHorn.js';
import { TrickArea } from './components/TrickArea.js';
import { TricksBoard } from './components/TricksBoard.js';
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
  // Pynchon name pool, picked once per session. Seat 0 stays "You" when human.
  const namesRef = useRef<readonly [string, string, string, string] | null>(null);
  if (namesRef.current === null) namesRef.current = pickRandomBotNames();
  const botNames = namesRef.current;

  // Seat configuration. Sprint 1 fixes seat 0 = human; later sprints expose
  // this via Settings.
  const seats = useMemo<readonly [SeatConfig, SeatConfig, SeatConfig, SeatConfig]>(
    () => ['human', BOTS.tactician!, BOTS.tactician!, BOTS.tactician!],
    [],
  );

  const playerNames = useMemo<readonly [string, string, string, string]>(
    () => ['You', botNames[1], botNames[2], botNames[3]],
    [botNames],
  );

  const [resetKey, setResetKey] = useState(0);

  const { match, hand, submit, advance, reset } = useMatch({
    def: whist,
    seats,
    botSpeed: 'normal',
    pauseOnHandEnd: true,
  });

  const handleHumanPlay = (card: Card) => {
    if (hand.phase.kind !== 'playing') return;
    if (hand.phase.currentPlayer !== 0) return;
    const move: Move = { kind: 'play', seat: 0, card };
    submit(move);
  };

  const lastTrick: CompletedTrick | null =
    hand.completedTricks.length > 0 ? hand.completedTricks.at(-1)! : null;

  const tricksWon = countTricks(hand);
  const handCounts: readonly [number, number, number, number] = [
    hand.hands[0].length,
    hand.hands[1].length,
    hand.hands[2].length,
    hand.hands[3].length,
  ];

  const gameOver = match.winners !== null && match.winners.length > 0;
  const showSummary = hand.phase.kind === 'scoring';

  return (
    <div
      className="min-h-screen px-4 py-6 font-sans lg:px-8 lg:py-8"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      <Header gameName={whist.name} />

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <Table
          hand={hand}
          playerNames={playerNames}
          scores={match.cumulativeScores as readonly [number, number, number, number]}
          tricksWon={tricksWon}
          handCounts={handCounts}
          lastTrick={lastTrick}
          dealer={hand.dealer}
        />

        <aside className="space-y-3">
          <TricksBoard
            state={hand}
            playerNames={playerNames}
            cumulativeScores={match.cumulativeScores as readonly [number, number, number, number]}
          />
          <MatchBadge match={match} />
        </aside>
      </div>

      <div className="mt-6">
        <HandFan
          def={whist}
          state={hand}
          enabled={!showSummary}
          onPlay={handleHumanPlay}
        />
      </div>

      {showSummary && hand.phase.kind === 'scoring' && (
        <HandSummaryModal
          result={hand.phase.result}
          match={match}
          playerNames={playerNames}
          gameOver={gameOver}
          winnerSeats={match.winners}
          onContinue={() => {
            if (gameOver) {
              reset();
              setResetKey((k) => k + 1);
            } else {
              advance();
            }
          }}
        />
      )}

      {/* a reset-keyed div forces the hand-fan ring/animation state to clear */}
      <span key={resetKey} aria-hidden hidden />
    </div>
  );
}

// ─── Layout pieces ──────────────────────────────────────────────────────────

function Header({ gameName }: { gameName: string }) {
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
      </div>
      <span
        className="text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', letterSpacing: '0.2em' }}
      >
        {gameName}
      </span>
    </header>
  );
}

interface TableProps {
  readonly hand: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly tricksWon: readonly [number, number, number, number];
  readonly handCounts: readonly [number, number, number, number];
  readonly lastTrick: CompletedTrick | null;
  readonly dealer: SeatIndex;
}

function Table({
  hand,
  playerNames,
  scores,
  tricksWon,
  handCounts,
  lastTrick,
  dealer,
}: TableProps) {
  const activeSeat = hand.phase.kind === 'playing' ? hand.phase.currentPlayer : null;

  return (
    <section
      className="relative grid gap-3"
      style={{
        gridTemplateColumns: '160px minmax(0, 1fr) 160px',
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
      {/* North */}
      <div className="col-start-2 row-start-1">
        <BotPanel
          name={playerNames[2]}
          score={scores[2]}
          handCount={handCounts[2]}
          tricksWon={tricksWon[2]}
          isActive={activeSeat === 2}
          isDealer={dealer === 2}
          seatLabel={SEAT_LABEL.north}
          strategyShort="Tact"
          position="north"
        />
      </div>

      {/* West */}
      <div className="col-start-1 row-start-2 flex items-stretch">
        <BotPanel
          name={playerNames[1]}
          score={scores[1]}
          handCount={handCounts[1]}
          tricksWon={tricksWon[1]}
          isActive={activeSeat === 1}
          isDealer={dealer === 1}
          seatLabel={SEAT_LABEL.west}
          strategyShort="Tact"
          position="west"
        />
      </div>

      {/* Center: trick area */}
      <div className="col-start-2 row-start-2">
        <TrickArea
          trick={hand.phase.kind === 'playing' ? hand.phase.trick : { leadSuit: null, plays: [] }}
          trumpSuit={hand.trump.suit}
          lastTrick={lastTrick}
          playerNames={playerNames}
        />
      </div>

      {/* East */}
      <div className="col-start-3 row-start-2 flex items-stretch">
        <BotPanel
          name={playerNames[3]}
          score={scores[3]}
          handCount={handCounts[3]}
          tricksWon={tricksWon[3]}
          isActive={activeSeat === 3}
          isDealer={dealer === 3}
          seatLabel={SEAT_LABEL.east}
          strategyShort="Tact"
          position="east"
        />
      </div>

      {/* South label strip — the actual fan lives below the table */}
      <div className="col-span-3 col-start-1 row-start-3 flex items-baseline justify-center gap-2">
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
            your turn
          </span>
        )}
        <span
          className="ml-3 text-[11px] uppercase tracking-widest"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
        >
          {tricksWon[0]} trick{tricksWon[0] === 1 ? '' : 's'}
        </span>
      </div>
    </section>
  );
}

function MatchBadge({ match }: { match: { handNumber: number; targetScore: number } }) {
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
    </div>
  );
}

function countTricks(state: HandState): readonly [number, number, number, number] {
  const c: [number, number, number, number] = [0, 0, 0, 0];
  for (const t of state.completedTricks) c[t.winner]++;
  return c;
}
