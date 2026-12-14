// Pinochle hand-summary breakdown: the bid and trump with a MADE / SET badge,
// then each side's sum (meld + points taken in tricks) and what it scored,
// with the reason when the two differ (a set bid, meld lost for taking no
// point, a hand thrown in as not on the board). Reads the per-seat breakdown
// that modules/pinochle.ts pinochleScoring writes.

import type { HandScoreResult, SeatIndex, StandardSuit } from '../../../core/types.js';
import { SUIT_COLOR, SUIT_SYM } from '../../data/cardLabels.js';
import { Row } from './primitives.js';

interface Props {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}

interface Fields {
  readonly bidders?: boolean;
  readonly declarer?: SeatIndex;
  readonly bid?: number;
  readonly trump?: string | null;
  readonly meld?: number;
  readonly trickPoints?: number;
  readonly unplayed?: boolean;
  readonly made?: boolean;
  readonly saved?: boolean;
  readonly points?: number;
}

export function PinochleBreakdown({ result, playerNames }: Props) {
  const a = result.breakdown[0] as Fields | undefined;
  const b = result.breakdown[1] as Fields | undefined;
  if (!a || !b || a.declarer === undefined) return null;
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  const trump = (a.trump ?? null) as StandardSuit | null;
  const made = a.made === true;
  const unplayed = a.unplayed === true;
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', color: 'var(--t-text)' }}>
          {a.bid} {trump && <span style={{ color: SUIT_COLOR[trump] }}>{SUIT_SYM[trump]}</span>}
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-sm font-bold uppercase tracking-widest"
          style={{ background: made ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: made ? '#6cc58c' : '#e06666' }}
        >
          {made ? 'made' : unplayed ? 'not on the board' : 'set'}
        </span>
        <span className="text-base" style={text}>
          bid by {playerNames[a.declarer]}
        </span>
      </div>
    </div>
  );
}

/** Why each side scored what it did, a word under its name on the sheet. */
export function pinochleWhy(result: HandScoreResult): readonly string[] {
  const a = result.breakdown[0] as Fields | undefined;
  const b = result.breakdown[1] as Fields | undefined;
  if (!a || !b) return [];
  const made = a.made === true;
  const unplayed = a.unplayed === true;
  const why = (f: Fields): string =>
    f.bidders
      ? unplayed
        ? 'not on the board: thrown in'
        : made
          ? 'made the bid'
          : `${(f.bid ?? 0) - (f.meld ?? 0) - (f.trickPoints ?? 0)} short: set`
      : unplayed
        ? 'meld only'
        : f.saved
          ? ''
          : 'took no point: meld lost';
  return [why(a), why(b)];
}

/** The sheet's own columns at Pinochle: each side's meld and what it took in tricks. */
export function PinochleColumns({ result }: { readonly result: HandScoreResult }) {
  const sides = [result.breakdown[0] as Fields | undefined, result.breakdown[1] as Fields | undefined];
  const unplayed = sides[0]?.unplayed === true;
  return (
    <>
      <Row label="meld" values={sides.map((f) => String(f?.meld ?? 0))} />
      <Row label="tricks" values={sides.map((f) => (unplayed ? '—' : String(f?.trickPoints ?? 0)))} />
    </>
  );
}
