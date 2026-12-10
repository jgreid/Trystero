// Sloppy Seconds score breakdown: per-suit credited points + floor row.

import type { HandScoreResult } from '../../../core/types.js';
import { STANDARD_SUITS } from '../../../core/types.js';
import { IS_RED, SUIT_NAME, SUIT_SYM } from '../../data/cardLabels.js';
import { SEATS } from './primitives.js';

export function SuitsBreakdown({ result }: { readonly result: HandScoreResult }) {
  return (
    <div className="mb-1">
      {STANDARD_SUITS.map((suit) => (
        <div key={suit} className="grid grid-cols-5 items-center gap-2 py-0.5">
          <div className="flex items-center gap-2">
            <span
              style={{
                color: IS_RED[suit] ? 'var(--t-red)' : 'var(--t-gold-bright)',
                fontSize: '1.25rem',
                lineHeight: 1,
              }}
            >
              {SUIT_SYM[suit]}
            </span>
            <span
              className="t-hide-phone"
              style={{
                color: 'var(--t-text-3)',
                fontFamily: 'Outfit, sans-serif',
                fontSize: '0.95rem',
              }}
            >
              {SUIT_NAME[suit]}
            </span>
          </div>
          {SEATS.map((s) => {
            const credited = (result.breakdown[s] as Record<string, unknown>)[suit];
            return (
              <div
                key={s}
                className="text-center"
                style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem' }}
              >
                {credited !== undefined ? (
                  <span style={{ color: 'var(--t-gold-bright)', fontWeight: 800 }}>{String(credited)}</span>
                ) : (
                  <span style={{ color: 'var(--t-text-muted)', fontWeight: 500 }}>—</span>
                )}
              </div>
            );
          })}
        </div>
      ))}
      <FloorRow result={result} />
    </div>
  );
}

function FloorRow({ result }: { readonly result: HandScoreResult }) {
  if (!result.floored.some(Boolean)) return null;
  return (
    <div className="grid grid-cols-5 items-center gap-2 py-0.5">
      <div
        className="text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
      >
        floor
      </div>
      {SEATS.map((s) => (
        <div
          key={s}
          className="text-center"
          style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.95rem' }}
        >
          {result.floored[s] ? (
            <span style={{ color: 'var(--t-gold-mid)' }}>floored to {result.handScores[s]}</span>
          ) : (
            <span style={{ color: 'var(--t-text-muted)' }}>—</span>
          )}
        </div>
      ))}
    </div>
  );
}
