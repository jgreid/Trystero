// The match so far as a line a side (the data deep dive, 2026-12-10): the
// score after each hand, so a lead that is growing reads differently from one
// that is being caught. It needs two hands to say anything, and only a local
// match keeps the hands' scores, so a remote table draws none. Lazy.

import type { SeatIndex } from '../../core/types.js';
import { formatScore } from '../data/formatScore.js';

interface ScoreLineProps {
  /** The cumulative scores after each finished hand, oldest first. */
  readonly history: readonly (readonly number[])[];
  /** A side is a partnership, or one player where there are none. */
  readonly sides: readonly (readonly SeatIndex[])[];
  readonly playerNames: readonly string[];
  readonly viewerSeat: SeatIndex;
}

export default function ScoreLine({ history, sides, playerNames, viewerSeat }: ScoreLineProps) {
  if (history.length < 2) return null;
  const n = history.length;
  // Every line starts from nothing at the deal of hand one.
  const series = sides.map((side) => ({ side, ours: side.includes(viewerSeat), points: [0, ...history.map((h) => h[side[0]!] ?? 0)] }));
  const all = series.flatMap((s) => s.points);
  const lo = Math.min(...all);
  const hi = Math.max(...all, lo + 1);
  const y = (v: number): number => hi - v;
  const said = series.map((s) => `${s.side.map((seat) => playerNames[seat]).join(' & ')} ${s.points.slice(1).map(formatScore).join(', ')}`).join('; ');
  return (
    <div className="px-3" style={{ fontFamily: 'Outfit, sans-serif' }}>
      <div className="flex justify-between text-xs" style={{ color: 'var(--t-text-muted)' }}>
        <span>Score after each hand</span>
        <span>hand {n}</span>
      </div>
      <svg className="mt-1 block w-full overflow-visible" style={{ height: '3.5rem' }} viewBox={`0 ${y(hi)} ${n} ${hi - lo}`} preserveAspectRatio="none" role="img" aria-label={`Score after each hand: ${said}`}>
        {/* Where nothing is: the line every score started from. */}
        <line x1={0} x2={n} y1={y(0)} y2={y(0)} stroke="var(--t-border-mid)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {series.map((s) => (
          <polyline
            key={s.side[0]}
            points={s.points.map((v, i) => `${i},${y(v)}`).join(' ')}
            fill="none"
            stroke={s.ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)'}
            strokeWidth={s.ours ? 2.5 : 1.25}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
    </div>
  );
}
