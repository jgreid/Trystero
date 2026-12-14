// Rook hand-summary breakdown: the bid and the trump colour with a MADE / SET
// badge, then the counters each side took, who took the nest and what was in
// it, from the per-seat breakdown that modules/rook.ts rookScoring writes.

import type { HandScoreResult, SeatIndex, StandardSuit } from '../../../core/types.js';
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
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  const trump = (a.trump ?? null) as StandardSuit | null;
  const made = a.made === true;
  return (
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', color: 'var(--t-text)' }}>
          {a.bid}
          {trump && <span style={{ fontSize: '1rem', color: SUIT_COLOR[trump] }}> in {SUIT_NAME[trump].toLowerCase()}</span>}
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-sm font-bold uppercase tracking-widest"
          style={{ background: made ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: made ? '#6cc58c' : '#e06666' }}
        >
          {made ? 'made' : 'set'}
        </span>
        <span className="text-base" style={text}>
          bid by {playerNames[decl]}
        </span>
      </div>
  );
}

/** What each side took, a line under its name on the sheet: the count against the bid, and where the nest went. */
export function rookWhy(result: HandScoreResult): readonly string[] {
  const a = result.breakdown[0] as Fields | undefined;
  const b = result.breakdown[1] as Fields | undefined;
  if (!a || !b) return [];
  const nest = a.nest ?? 0;
  const why = (f: Fields): string =>
    `took ${f.counters ?? 0}${f.bidders ? ` of the ${a.bid} bid` : ''}${f.tookNest ? `, the nest with the last trick (${nest > 0 ? `${nest} in it` : 'nothing in it'})` : ''}`;
  return [why(a), why(b)];
}
