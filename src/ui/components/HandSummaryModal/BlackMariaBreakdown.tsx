// Black Maria score breakdown: hearts taken, which of the scoring spades
// (A♠ 7, K♠ 10, Q♠ 13), the hand's points, and a ribbon when the table plays
// "shooting the moon" and someone did.

import type { HandScoreResult, SeatIndex } from '../../../core/types.js';
import { readBool, readNumber, Row } from './primitives.js';

export function BlackMariaBreakdown({
  result,
  seats,
}: {
  readonly result: HandScoreResult;
  readonly seats: readonly SeatIndex[];
}) {
  const spades = (s: SeatIndex): string =>
    [readBool(result.breakdown[s], 'ace') ? 'A♠' : '', readBool(result.breakdown[s], 'king') ? 'K♠' : '', readBool(result.breakdown[s], 'queen') ? 'Q♠' : '']
      .filter(Boolean)
      .join(' ');
  return (
    <>
      <Row label="hearts" values={seats.map((s) => String(readNumber(result.breakdown[s], 'hearts') ?? '—'))} />
      <Row label="spades" values={seats.map((s) => (spades(s) ? { text: spades(s), color: 'var(--t-red)' } : '—'))} small />
      <Row
        label="points"
        values={seats.map((s) => {
          const p = readNumber(result.breakdown[s], 'points');
          return {
            text: p === null ? '—' : String(p),
            color: p !== null && p <= 0 ? 'var(--t-gold-bright)' : p !== null && p >= 13 ? 'var(--t-red)' : 'var(--t-text)',
          };
        })}
        bold
      />
    </>
  );
}

export function BlackMariaMoonNote({ result, seats, playerNames }: { readonly result: HandScoreResult; readonly seats: readonly SeatIndex[]; readonly playerNames: readonly [string, string, string, string] }) {
  const shooter = seats.find((s) => readBool(result.breakdown[s], 'shotTheMoon'));
  return shooter === undefined ? null : <p className="t-sum-note">{playerNames[shooter]} shot the moon.</p>;
}
