// Cumulative hand-history stats panel. Port of the Stage 1 artifact.
//
// Data source is the `log` array from useMatch — each entry contains the
// per-hand scores and the cumulative-after-hand scores. We derive a per-hand
// winner from the scores using the game's lowScoreWins flag, matching the V3
// behavior where `handHistory[i].winner` was stored alongside the scores.
//
// In a partnership game the panel is the match's score sheet instead (`sides`):
// a row a hand, each side's change and running total.
//
// Stats accumulate across consecutive hands of the same match; clear via the
// reset button (calls `useMatch.resetStats()`).
//
// It is a look back, so it lives in the table's Data view (DataPanels), not
// in the score column: there the per-seat fold is open (`open`).

import type { SeatStrategyId } from '../data/persistence.js';
import { STRATEGY_META } from '../data/strategyMeta.js';
import { formatScore } from '../data/formatScore.js';
import { hasScorecard } from '../data/impScorecard.js';
import { lazy, Suspense } from 'react';
import type { SeatIndex } from '../../core/types.js';

// Duplicate Bridge's scorecard: only that game's, off the first paint.
const ImpScorecard = lazy(() => import('./ImpScorecard.js'));

interface HandHistoryEntry {
  readonly handNumber?: number;
  /** The scored hand's breakdown, where the log keeps it (Duplicate Bridge). */
  readonly breakdown?: readonly unknown[];
  readonly handScores: readonly number[];
  /** The match scores after the hand (the score sheet's running totals). */
  readonly cumulativeScores?: readonly number[];
}

interface StatsPanelProps {
  readonly handHistory: readonly HandHistoryEntry[];
  readonly strategies: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly playerNames: readonly [string, string, string, string];
  readonly lowScoreWins: boolean;
  readonly onReset: () => void;
  /** The chairs in play: all four by default, three in a three-player game. */
  readonly seats?: readonly number[];
  /** A partnership game's two sides: the panel is then the match's score sheet, a row a hand. */
  readonly sides?: readonly (readonly number[])[] | undefined;
  /** The per-seat fold starts open (the Data view); shut by default. */
  readonly open?: boolean;
  /** Whose side an IMP scorecard is read from. */
  readonly viewerSeat?: SeatIndex;
}

export function StatsPanel({
  handHistory,
  strategies,
  playerNames,
  lowScoreWins,
  onReset,
  seats = [0, 1, 2, 3],
  sides,
  open = false,
  viewerSeat = 0,
}: StatsPanelProps) {
  const N = handHistory.length;
  // Boards scored against a field: the player's scorecard, a line a board with its contract, score and IMPs.
  const scored = handHistory.flatMap((h) => (h.handNumber !== undefined ? [{ ...h, handNumber: h.handNumber }] : []));
  if (sides && hasScorecard(scored)) {
    return (
      <div className="rounded-xl p-2.5" style={{ background: 'var(--t-panel-soft)', border: '1px solid var(--t-border-mid)' }}>
        <Suspense fallback={null}>
          <ImpScorecard boards={scored} viewerSeat={viewerSeat} />
        </Suspense>
      </div>
    );
  }
  // Per-seat wins and averages say nothing true about two sides that score together.
  if (sides && N > 0) return <ScoreSheet handHistory={handHistory} sides={sides} playerNames={playerNames} />;

  // Nothing to show before the first hand ends: no placeholder panel (playtest
  // feedback, 2026-12-06: the table had too much on it that said nothing).
  if (N === 0) return null;

  // Indexed by column (one per chair in play), not by seat.
  const totals: number[] = seats.map(() => 0);
  const wins: number[] = seats.map(() => 0);
  for (const h of handHistory) {
    seats.forEach((seat, col) => (totals[col]! += h.handScores[seat] ?? 0));
    const w = winnerOf(h.handScores, lowScoreWins, seats);
    const col = w === null ? -1 : seats.indexOf(w);
    if (col >= 0) wins[col]!++;
  }
  const names = seats.map((seat) => playerNames[seat] ?? '');
  const strats = seats.map((seat) => strategies[seat]);
  const avgs: readonly number[] = totals.map((t) => t / N);
  const maxWins = Math.max(...wins);
  const bestAvg = lowScoreWins ? Math.min(...avgs) : Math.max(...avgs);

  const COLS = `grid ${seats.length === 3 ? 'grid-cols-[3.2rem_1fr_1fr_1fr]' : 'grid-cols-[3.2rem_1fr_1fr_1fr_1fr]'} items-baseline gap-1`;
  const rowLabel = (text: string) => (
    <div
      className="text-xs uppercase tracking-widest"
      style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
    >
      {text}
    </div>
  );

  return (
    // How often each seat has won is a look back, not something the hand in play needs.
    <details
      open={open}
      className="t-stats rounded-xl px-2.5"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-mid)',
      }}
    >
      <summary
        className="flex min-h-9 cursor-pointer items-center text-sm font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
      >
        stats · {N} {N === 1 ? 'hand' : 'hands'}
      </summary>
      <div className="mb-1.5 flex justify-end border-b" style={{ borderColor: 'var(--t-border-mid)' }}>
        <button
          type="button"
          onClick={onReset}
          className="t-hover-text min-h-9 px-2 text-xs uppercase tracking-widest transition-colors"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
        >
          reset
        </button>
      </div>

      {/* Header — name over its strategy, merged into one compact row */}
      <div className={`mb-1.5 ${COLS}`} style={{ fontFamily: 'Outfit, sans-serif' }}>
        <div />
        {names.map((n, i) => (
          <div key={i} className="text-center leading-tight">
            <div
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: n === 'You' ? 'var(--t-gold-mid)' : 'var(--t-text-3)' }}
            >
              {n.slice(0, 4)}
            </div>
            <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
              {STRATEGY_META[strats[i]!]?.short ?? strats[i]}
            </div>
          </div>
        ))}
      </div>

      {/* Wins — count and % on one line */}
      <div className={`mb-1 ${COLS}`}>
        {rowLabel('wins')}
        {wins.map((w, i) => {
          const isLeader = w === maxWins && w > 0;
          return (
            <div
              key={i}
              className="text-center"
              style={{
                fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
                color: isLeader ? 'var(--t-gold-mid)' : 'var(--t-text-2)',
                fontWeight: isLeader ? 700 : 500,
              }}
            >
              <span style={{ fontSize: '1rem' }}>{w}</span>
              <span className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                {' '}{Math.round((w / N) * 100)}%
              </span>
            </div>
          );
        })}
      </div>

      {/* Avg */}
      <div className={`mb-1 ${COLS}`}>
        {rowLabel('avg')}
        {avgs.map((a, i) => {
          const isLeader = a === bestAvg;
          return (
            <div
              key={i}
              className="text-center"
              style={{
                fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
                fontSize: '0.95rem',
                color: isLeader ? 'var(--t-gold-mid)' : 'var(--t-text-2)',
                fontWeight: isLeader ? 700 : 500,
              }}
            >
              {a.toFixed(1)}
            </div>
          );
        })}
      </div>

      {/* Total */}
      <div className={COLS}>
        {rowLabel('total')}
        {totals.map((t, i) => (
          <div
            key={i}
            className="text-center"
            style={{
              fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
              fontSize: '0.875rem',
              color: 'var(--t-text-muted)',
            }}
          >
            {formatScore(t)}
          </div>
        ))}
      </div>

      {/* Win-share bar */}
      <div className="mt-1.5 border-t pt-1.5" style={{ borderColor: 'var(--t-border-mid)' }}>
        <div className="flex h-2 overflow-hidden rounded-full" style={{ background: 'var(--t-border-soft)' }}>
          {wins.map((w, i) => {
            const pct = (w / N) * 100;
            const bgColors = ['var(--t-gold-mid)', '#a89060', '#7a6a48', '#4a4030'];
            return pct > 0 ? (
              <div
                key={i}
                style={{ width: `${pct}%`, background: bgColors[i], transition: 'width 0.3s' }}
                title={`${names[i]}: ${w}`}
              />
            ) : null;
          })}
        </div>
      </div>
    </details>
  );
}

/** A signed change: "+40", "-140", and a dash for a hand that moved nothing. */
const signed = (n: number): string => (n === 0 ? '–' : `${n > 0 ? '+' : ''}${formatScore(n)}`);

/**
 * The match as the paper score sheet a partnership table keeps: a row a hand,
 * and for each side what the hand added or took and the total it left. A
 * total that drops by a whole bid, goes below nothing or climbs back to it
 * can be followed down the column (Five Hundred playtest, 2026-12-10: the
 * totals alone "seemed to reset and go negative").
 */
function ScoreSheet({
  handHistory,
  sides,
  playerNames,
}: {
  readonly handHistory: readonly HandHistoryEntry[];
  readonly sides: readonly (readonly number[])[];
  readonly playerNames: readonly string[];
}) {
  const firsts = sides.map((side) => side[0] ?? 0);
  const rows = handHistory.map((h, i) =>
    firsts.map((seat) => {
      const total = h.cumulativeScores?.[seat] ?? 0;
      // The change is the difference of two totals, so it is what the match added (a cap included).
      const before = i > 0 ? (handHistory[i - 1]!.cumulativeScores?.[seat] ?? 0) : total - (h.handScores[seat] ?? 0);
      return { total, change: total - before };
    }),
  );
  const num = { fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' } as const;
  // The hand's own number where the log has it (a log cleared mid-match does not start at one).
  const h = (i: number): number => handHistory[i]?.handNumber ?? i + 1;
  return (
    <div className="rounded-xl p-2.5" style={{ background: 'var(--t-panel-soft)', border: '1px solid var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}>
      <table className="w-full text-sm" aria-label="Score sheet: each hand's points and the running total">
        <thead>
          <tr className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
            <th className="pb-1 text-left font-semibold uppercase tracking-widest" style={{ color: 'var(--t-gold)' }}>Hand</th>
            {sides.map((side, k) => (
              <th key={k} colSpan={2} className="pb-1 pl-2 text-right font-semibold" style={{ color: 'var(--t-text-3)' }}>
                {side.map((s) => playerNames[s]).join(' & ')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{ borderTop: '1px solid var(--t-border-soft)' }}>
              <td className="py-0.5" style={{ color: 'var(--t-text-muted)' }}>{h(i)}</td>
              {row.map((c, k) => [
                <td key={`c${k}`} className="pl-2 text-right" style={{ ...num, color: c.change < 0 ? 'var(--t-red)' : 'var(--t-text-muted)' }}>
                  {signed(c.change)}
                </td>,
                <td key={`t${k}`} className="pl-2 text-right font-semibold" style={{ ...num, color: 'var(--t-text)' }}>
                  {formatScore(c.total)}
                </td>,
              ])}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function winnerOf(scores: readonly number[], lowScoreWins: boolean, seats: readonly number[]): number | null {
  if (scores.length < 4) return null;
  const inPlay = seats.map((s) => scores[s]!);
  const target = lowScoreWins ? Math.min(...inPlay) : Math.max(...inPlay);
  const winners = seats.filter((s) => scores[s] === target);
  return winners.length === 1 ? winners[0]! : null;
}
