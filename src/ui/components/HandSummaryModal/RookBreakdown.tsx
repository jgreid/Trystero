// Rook hand-summary breakdown: the bid and the trump colour with a MADE / SET
// badge, then the counters each side took, who took the nest and what was in
// it, from the per-seat breakdown that modules/rook.ts rookScoring writes.

import type { HandScoreResult, SeatIndex, StandardSuit } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';
import { SUIT_COLOR, SUIT_NAME } from '../../data/cardLabels.js';

interface Props {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}

interface Fields {
  readonly bidders?: boolean;
  readonly declarer?: SeatIndex;
  readonly bid?: number;
  readonly trump?: string | null;
  readonly counters?: number;
  readonly nest?: number;
  readonly tookNest?: boolean;
  readonly made?: boolean;
  readonly points?: number;
}

export function RookBreakdown({ result, playerNames }: Props) {
  const a = result.breakdown[0] as Fields | undefined;
  const b = result.breakdown[1] as Fields | undefined;
  if (!a || !b || a.declarer === undefined) return null;
  const decl = a.declarer;
  const bid = a.bidders ? a : b;
  const other = a.bidders ? b : a;
  const bidSide = (decl % 2) as 0 | 1;
  const sideName = (team: 0 | 1) => `${playerNames[team]} & ${playerNames[team + 2]}`;
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  const trump = (a.trump ?? null) as StandardSuit | null;
  const made = a.made === true;
  const nest = a.nest ?? 0;
  const nestNote = (f: Fields) => (f.tookNest ? `the last trick and the nest${nest > 0 ? ` (${nest} in it)` : ' (nothing in it)'}` : '');
  return (
    <div className="my-3 flex flex-col items-center gap-2">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--t-text)' }}>
          {a.bid}
          {trump && <span style={{ fontSize: '1rem', color: SUIT_COLOR[trump] }}> in {SUIT_NAME[trump].toLowerCase()}</span>}
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-xs font-bold uppercase tracking-widest"
          style={{ background: made ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: made ? '#6cc58c' : '#e06666' }}
        >
          {made ? 'made' : 'set'}
        </span>
        <span className="text-xs" style={text}>
          bid by {playerNames[decl]}
        </span>
      </div>
      <table className="text-xs" style={text} aria-label="Points taken">
        <tbody>
          <tr>
            <th scope="row" className="pr-3 text-left font-semibold" style={{ color: 'var(--t-text)' }}>
              {sideName(bidSide)}
            </th>
            <td className="pr-3">
              {bid.counters ?? 0} of the {a.bid} bid
            </td>
            <td style={{ color: 'var(--t-text-muted)' }}>{nestNote(bid)}</td>
          </tr>
          <tr>
            <th scope="row" className="pr-3 text-left font-semibold" style={{ color: 'var(--t-text)' }}>
              {sideName(bidSide === 0 ? 1 : 0)}
            </th>
            <td className="pr-3">{other.counters ?? 0}</td>
            <td style={{ color: 'var(--t-text-muted)' }}>{nestNote(other)}</td>
          </tr>
        </tbody>
      </table>
      <div className="text-xs" style={{ ...text, color: 'var(--t-text-muted)' }}>
        {made ? 'Bid made: both sides score what they took' : 'Set: the bidders lose their bid'}
        {' · '}
        {sideName(bidSide)} {formatScore(bid.points ?? 0)}, {sideName(bidSide === 0 ? 1 : 0)} {formatScore(other.points ?? 0)}
      </div>
    </div>
  );
}
