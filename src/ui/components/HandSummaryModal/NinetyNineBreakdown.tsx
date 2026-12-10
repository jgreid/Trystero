// Ninety-Nine's score breakdown: each player's bid (the suits they laid
// aside), the tricks they took, and what the hand paid — a trick a point,
// the success bonus, and a declare / reveal premium either way.

import type { HandScoreResult, HandState, SeatIndex } from '../../../core/types.js';
import { SUIT_SYM } from '../../data/cardLabels.js';
import { hitColor, readNumber, Row } from './primitives.js';

export function NinetyNineBreakdown({
  result,
  hand,
  seats,
}: {
  readonly result: HandScoreResult;
  readonly hand?: HandState;
  readonly seats: readonly SeatIndex[];
}) {
  const blob = (s: SeatIndex) => result.breakdown[s];
  const bids = seats.map((s) => readNumber(blob(s), 'bid'));
  const tooks = seats.map((s) => readNumber(blob(s), 'tricks'));
  const premiumOf = (s: SeatIndex) => (blob(s)?.['premiumBid'] as 'declare' | 'reveal' | undefined) ?? null;
  return (
    <div className="mb-1">
      {hand?.discards && (
        <Row
          label="bid with"
          small
          values={seats.map((s) => (hand.discards?.[s] ?? []).map((c) => SUIT_SYM[c.suit]).join(' ') || '—')}
        />
      )}
      <Row
        label="bid"
        values={seats.map((s, i) => {
          const b = bids[i];
          const p = premiumOf(s);
          return b === null || b === undefined ? '—' : p ? { text: String(b), sub: p === 'reveal' ? 'revealed' : 'declared' } : String(b);
        })}
      />
      <Row
        label="took"
        values={tooks.map((took, i) => ({ text: took === null ? '—' : String(took), color: hitColor(bids[i] ?? null, took) }))}
        bold
      />
      <Row label="bonus" small values={seats.map((s) => String(readNumber(blob(s), 'bonus') ?? 0))} />
      <Row label="premium" small values={seats.map((s) => String(readNumber(blob(s), 'premium') ?? 0))} />
    </div>
  );
}
