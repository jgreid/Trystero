// Bid Whist hand-summary breakdown: the bid as it was played ("4♠ uptown")
// with a MADE / SET badge, then the books each side took (the kitty counted
// as the bidder's first) and what the hand scored, from the per-seat
// breakdown that modules/bidWhist.ts bidWhistScoring writes.

import type { BidDirection, HandScoreResult, SeatIndex, StandardSuit } from '../../../core/types.js';
import { booksNeeded, directionWord } from '../../../modules/bidWhist.js';
import { formatScore } from '../../data/formatScore.js';
import { SUIT_COLOR, SUIT_SYM } from '../../data/cardLabels.js';

interface Props {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}

interface Fields {
  readonly bidders?: boolean;
  readonly declarer?: SeatIndex;
  readonly level?: number;
  readonly direction?: BidDirection;
  readonly trump?: string | null;
  readonly noTrump?: boolean;
  readonly books?: number;
  readonly made?: boolean;
  readonly boston?: boolean;
  readonly points?: number;
}

export function BidWhistBreakdown({ result, playerNames }: Props) {
  const a = result.breakdown[0] as Fields | undefined;
  const b = result.breakdown[1] as Fields | undefined;
  if (!a || !b || a.declarer === undefined) return null;
  const decl = a.declarer;
  const bid = a.bidders ? a : b;
  const other = a.bidders ? b : a;
  const sideName = (team: 0 | 1) => `${playerNames[team]} & ${playerNames[team + 2]}`;
  const bidSide = (decl % 2) as 0 | 1;
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  const trump = (a.trump ?? null) as StandardSuit | null;
  const level = a.level ?? 3;
  const made = a.made === true;
  const way = directionWord(a.direction ?? 'up');
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', color: 'var(--t-text)' }}>
          {level}
          {trump ? <span style={{ color: SUIT_COLOR[trump] }}>{SUIT_SYM[trump]}</span> : ' NT'} <span style={{ fontSize: "1rem" }}>{way}</span>
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-sm font-bold uppercase tracking-widest"
          style={{ background: made ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: made ? '#6cc58c' : '#e06666' }}
        >
          {bid.boston ? 'boston' : made ? 'made' : 'set'}
        </span>
        <span className="text-base" style={text}>
          bid by {playerNames[decl]}
        </span>
      </div>
      <table className="text-base" style={text} aria-label="Books">
        <tbody>
          <tr>
            <th scope="row" className="pr-3 text-left font-semibold" style={{ color: 'var(--t-text)' }}>
              {sideName(bidSide)}
            </th>
            <td className="pr-3">
              {bid.books ?? 0} books of the {booksNeeded(level)} bid
            </td>
            <td style={{ color: 'var(--t-text-muted)' }}>{(bid.books ?? 1) - 1} tricks and the kitty</td>
          </tr>
          <tr>
            <th scope="row" className="pr-3 text-left font-semibold" style={{ color: 'var(--t-text)' }}>
              {sideName(bidSide === 0 ? 1 : 0)}
            </th>
            <td className="pr-3">{other.books ?? 0} books</td>
            <td style={{ color: 'var(--t-text-muted)' }}>{(other.points ?? 0) === 0 ? 'no score for defending' : ''}</td>
          </tr>
        </tbody>
      </table>
      <div className="text-base" style={{ ...text, color: 'var(--t-text-muted)' }}>
        {made
          ? `${(bid.books ?? 0) - 6} over six${a.noTrump ? ', doubled at no trump' : ''}`
          : `Set: minus the bid${a.noTrump ? ', doubled at no trump' : ''}`}
        {' · '}
        {sideName(bidSide)} {formatScore(bid.points ?? 0)}
        {(other.points ?? 0) !== 0 ? `, ${sideName(bidSide === 0 ? 1 : 0)} ${formatScore(other.points ?? 0)}` : ''}
      </div>
    </div>
  );
}
