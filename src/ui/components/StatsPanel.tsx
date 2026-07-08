// Cumulative hand-history stats panel. Port of artifact/trystero.jsx:5644-5748.
//
// Data source is the `log` array from useMatch — each entry contains the
// per-hand scores and the cumulative-after-hand scores. We derive a per-hand
// winner from the scores using the game's lowScoreWins flag, matching the V3
// behavior where `handHistory[i].winner` was stored alongside the scores.
//
// Stats accumulate across consecutive hands of the same match; clear via the
// reset button (calls `useMatch.resetStats()`).

import type { SeatStrategyId } from '../data/persistence.js';
import { STRATEGY_META } from '../data/strategyMeta.js';
import { formatScore } from '../data/formatScore.js';

interface HandHistoryEntry {
  readonly handScores: readonly number[];
}

interface StatsPanelProps {
  readonly handHistory: readonly HandHistoryEntry[];
  readonly strategies: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly playerNames: readonly [string, string, string, string];
  readonly lowScoreWins: boolean;
  readonly onReset: () => void;
}

export function StatsPanel({
  handHistory,
  strategies,
  playerNames,
  lowScoreWins,
  onReset,
}: StatsPanelProps) {
  const N = handHistory.length;

  if (N === 0) {
    return <StatsEmpty />;
  }

  const totals: [number, number, number, number] = [0, 0, 0, 0];
  const wins: [number, number, number, number] = [0, 0, 0, 0];
  for (const h of handHistory) {
    for (const i of [0, 1, 2, 3] as const) totals[i] += h.handScores[i] ?? 0;
    const w = winnerOf(h.handScores, lowScoreWins);
    if (w === 0 || w === 1 || w === 2 || w === 3) wins[w]++;
  }
  const avgs: readonly number[] = totals.map((t) => t / N);
  const maxWins = Math.max(...wins);
  const bestAvg = lowScoreWins ? Math.min(...avgs) : Math.max(...avgs);

  const COLS = 'grid grid-cols-[38px_1fr_1fr_1fr_1fr] items-baseline gap-1';
  const rowLabel = (text: string) => (
    <div
      className="text-[10px] uppercase tracking-widest"
      style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
    >
      {text}
    </div>
  );

  return (
    <div
      className="rounded-xl p-2.5"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      }}
    >
      <div
        className="mb-1.5 flex items-center justify-between border-b pb-1.5"
        style={{ borderColor: 'var(--t-border-mid)' }}
      >
        <div
          className="text-sm font-semibold uppercase tracking-widest"
          style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
        >
          stats · {N} {N === 1 ? 'hand' : 'hands'}
        </div>
        <button
          type="button"
          onClick={onReset}
          className="text-[10px] uppercase tracking-widest transition-colors"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'var(--t-gold-bright)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--t-text-fade)';
          }}
        >
          reset
        </button>
      </div>

      {/* Header — name over its strategy, merged into one compact row */}
      <div className={`mb-1.5 ${COLS}`} style={{ fontFamily: 'Outfit, sans-serif' }}>
        <div />
        {playerNames.map((n, i) => (
          <div key={i} className="text-center leading-tight">
            <div
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: n === 'You' ? 'var(--t-gold-mid)' : 'var(--t-text-3)' }}
            >
              {n.slice(0, 4)}
            </div>
            <div className="text-[9px] uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
              {STRATEGY_META[strategies[i]!]?.short ?? strategies[i]}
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
                fontFamily: 'JetBrains Mono, monospace',
                color: isLeader ? 'var(--t-gold-mid)' : 'var(--t-text-2)',
                fontWeight: isLeader ? 700 : 500,
              }}
            >
              <span style={{ fontSize: '1rem' }}>{w}</span>
              <span className="text-[10px]" style={{ color: 'var(--t-text-fade)' }}>
                {' '}· {Math.round((w / N) * 100)}%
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
                fontFamily: 'JetBrains Mono, monospace',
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
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: '0.8rem',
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
                title={`${playerNames[i]}: ${w}`}
              />
            ) : null;
          })}
        </div>
      </div>
    </div>
  );
}

function StatsEmpty() {
  return (
    <div
      className="rounded-xl px-3 py-6 text-center"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-fade)',
      }}
    >
      <div
        className="italic"
        style={{
          fontSize: '0.95rem',
          fontFamily: 'Cormorant Garamond, serif',
          lineHeight: 1.5,
        }}
      >
        we await silent
        <br />
        tristero's empire
      </div>
      <div
        className="mt-3 text-[10px] uppercase"
        style={{
          letterSpacing: '0.25em',
          color: 'var(--t-text-fader)',
          fontFamily: 'Outfit, sans-serif',
        }}
      >
        stats appear after one hand
      </div>
    </div>
  );
}

function winnerOf(scores: readonly number[], lowScoreWins: boolean): number | null {
  if (scores.length < 4) return null;
  const target = lowScoreWins
    ? Math.min(scores[0]!, scores[1]!, scores[2]!, scores[3]!)
    : Math.max(scores[0]!, scores[1]!, scores[2]!, scores[3]!);
  const winners: number[] = [];
  for (let i = 0; i < 4; i++) if (scores[i] === target) winners.push(i);
  return winners.length === 1 ? winners[0]! : null;
}
