// Sloppy Seconds score breakdown: per-suit credited points + floor row.

import type { HandScoreResult } from '../../../core/types.js';
import { STANDARD_SUITS } from '../../../core/types.js';
import { IS_RED, SUIT_NAME, SUIT_SYM } from '../../data/cardLabels.js';
import { Row, SEATS } from './primitives.js';

export function SuitsBreakdown({ result }: { readonly result: HandScoreResult }) {
  return (
    <>
      {STANDARD_SUITS.map((suit) => (
        <Row
          key={suit}
          label={<span aria-label={SUIT_NAME[suit]} style={{ color: IS_RED[suit] ? 'var(--t-suit-hearts)' : 'var(--t-text)', fontSize: '1.4em', lineHeight: 1, letterSpacing: 0 }}>{SUIT_SYM[suit]}</span>}
          values={SEATS.map((s) => {
            const credited = (result.breakdown[s] as Record<string, unknown>)[suit];
            return credited !== undefined ? { text: String(credited), color: 'var(--t-gold-bright)' } : '—';
          })}
          bold
        />
      ))}
      {/* A hand that would have scored below the floor says what it was held to. */}
      {result.floored.some(Boolean) && (
        <Row label="floor" small values={SEATS.map((s) => (result.floored[s] ? { text: String(result.handScores[s]), color: 'var(--t-gold-mid)' } : '—'))} />
      )}
    </>
  );
}
