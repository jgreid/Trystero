// Hearts score breakdown: hearts count, Q♠ indicator, total points, and a
// shot-the-moon ribbon when applicable.

import type { HandScoreResult } from '../../../core/types.js';
import { readBool, readNumber, Row, SEATS } from './primitives.js';

export function HeartsBreakdown({
  result,
  playerNames,
}: {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}) {
  const hearts = SEATS.map((s) => readNumber(result.breakdown[s], 'hearts'));
  const queens = SEATS.map((s) => readBool(result.breakdown[s], 'queen'));
  const points = SEATS.map((s) => readNumber(result.breakdown[s], 'points'));
  const shotSeat = SEATS.find((s) => readBool(result.breakdown[s], 'shotTheMoon'));

  return (
    <div className="mb-2 space-y-1">
      <Row label="hearts" values={hearts.map((h) => (h === null ? '—' : String(h)))} />
      <Row
        label="queen"
        values={queens.map((q) => (q ? { text: 'Q♠', color: 'var(--t-red)' } : '—'))}
      />
      <Row
        label="points"
        values={points.map((p) => ({
          text: p === null ? '—' : String(p),
          color: p === 0 ? 'var(--t-gold-bright)' : p && p >= 13 ? 'var(--t-red)' : 'var(--t-text)',
        }))}
        bold
      />
      {shotSeat !== undefined && (
        <div
          className="mt-2 rounded-sm border px-3 py-2 text-center text-sm uppercase tracking-widest"
          style={{
            color: 'var(--t-gold-bright)',
            borderColor: 'var(--t-gold)',
            background: 'var(--t-border-soft)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
          }}
        >
          ✦ {playerNames[shotSeat]} shot the moon — others +26
        </div>
      )}
    </div>
  );
}
