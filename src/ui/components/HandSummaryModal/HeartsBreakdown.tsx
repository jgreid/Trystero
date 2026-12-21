// Hearts score breakdown: hearts count, Q♠ indicator, the J♦ when that house
// rule is on, total points, and a sentence under the sheet when the moon is shot. The
// shooter's 26 normally lands on the other three; when that would have ended
// the match against the shooter it came off their own score instead
// (modules/scoring.ts heartsMoonChoice, recorded on `match.aux.moonOffOwn`),
// and the sentence and the "hand" column (`heartsHandRow`) say so.

import type { HandScoreResult, MatchState, SeatIndex } from '../../../core/types.js';
import { HEARTS_MOON } from '../../../modules/scoring.js';
import { readBool, readNumber, Row, SEATS } from './primitives.js';

/** The seat whose moon this hand came off their own score, if it did. */
function moonOffOwnSeat(match: MatchState): SeatIndex | undefined {
  const m = (match.aux as { readonly moonOffOwn?: { readonly hand: number; readonly seat: SeatIndex } } | undefined)
    ?.moonOffOwn;
  return m !== undefined && m.hand === match.handNumber ? m.seat : undefined;
}

/** This hand's points as they reached the match total. */
export function heartsHandRow(result: HandScoreResult, match: MatchState): readonly number[] {
  if (moonOffOwnSeat(match) === undefined) return result.handScores;
  return result.handScores.map((s) => s - HEARTS_MOON);
}

export function HeartsBreakdown({
  result,
  seats = SEATS,
}: {
  readonly seats?: readonly SeatIndex[];
  readonly result: HandScoreResult;
}) {
  const hearts = seats.map((s) => readNumber(result.breakdown[s], 'hearts'));
  const queens = seats.map((s) => readBool(result.breakdown[s], 'queen'));
  const points = seats.map((s) => readNumber(result.breakdown[s], 'points'));
  const shotSeat = seats.find((s) => readBool(result.breakdown[s], 'shotTheMoon'));
  const jackRule = seats.some((s) => result.breakdown[s]?.['jack'] !== undefined);
  const jacks = seats.map((s) => readBool(result.breakdown[s], 'jack'));

  return (
    <>
      <Row label="hearts" values={hearts.map((h) => (h === null ? '—' : String(h)))} />
      <Row
        label="queen"
        values={queens.map((q) => (q ? { text: 'Q♠', color: 'var(--t-red)' } : '—'))}
      />
      {jackRule && (
        <Row
          label="jack"
          values={jacks.map((j) => (j ? { text: 'J♦ −10', color: 'var(--t-gold-bright)' } : '—'))}
        />
      )}
      {/* The points row is the hand row said twice unless a jack or a moon moved them apart. */}
      {(jackRule || shotSeat !== undefined) && (
        <Row
          label="points"
          values={points.map((p) => ({
            text: p === null ? '—' : String(p),
            color: p !== null && p <= 0 ? 'var(--t-gold-bright)' : p && p >= 13 ? 'var(--t-red)' : 'var(--t-text)',
          }))}
          bold
        />
      )}
    </>
  );
}

/** A moon, said under the sheet in a sentence: who shot it and where the 26 went. */
export function HeartsMoonNote({ result, match, playerNames, seats = SEATS }: { readonly result: HandScoreResult; readonly match: MatchState; readonly playerNames: readonly [string, string, string, string]; readonly seats?: readonly SeatIndex[] }) {
  const shotSeat = seats.find((s) => readBool(result.breakdown[s], 'shotTheMoon'));
  if (shotSeat === undefined) return null;
  const who = playerNames[shotSeat];
  return (
    <p className="t-sum-note">
      {/* The heading names the shooter; this says only where the 26 went. */}
      {moonOffOwnSeat(match) !== undefined
        ? `The 26 came off ${who === 'You' ? 'your' : 'their'} own score: 26 on each of the others would have ended the match.`
        : 'The moon puts 26 on each of the others.'}
    </p>
  );
}
