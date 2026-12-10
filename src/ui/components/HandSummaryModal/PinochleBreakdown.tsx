// Pinochle hand-summary breakdown: the bid and trump with a MADE / SET badge,
// then each side's sum (meld + points taken in tricks) and what it scored,
// with the reason when the two differ (a set bid, meld lost for taking no
// point, a hand thrown in as not on the board). Reads the per-seat breakdown
// that modules/pinochle.ts pinochleScoring writes.

import type { HandScoreResult, SeatIndex, StandardSuit } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';
import { SUIT_COLOR, SUIT_SYM } from '../../data/cardLabels.js';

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
  const sideName = (team: 0 | 1) => `${playerNames[team]} & ${playerNames[team + 2]}`;
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  const trump = (a.trump ?? null) as StandardSuit | null;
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
  return (
    <div className="my-2 flex flex-col items-center gap-1">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--t-text)' }}>
          {a.bid} {trump && <span style={{ color: SUIT_COLOR[trump] }}>{SUIT_SYM[trump]}</span>}
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-xs font-bold uppercase tracking-widest"
          style={{ background: made ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: made ? '#6cc58c' : '#e06666' }}
        >
          {made ? 'made' : unplayed ? 'not on the board' : 'set'}
        </span>
        <span className="text-xs" style={text}>
          bid by {playerNames[a.declarer]}
        </span>
      </div>
      <table className="w-full text-sm" style={text} aria-label="Meld and tricks">
        <thead>
          <tr className="text-xs uppercase" style={{ color: 'var(--t-text-muted)' }}>
            <th />
            <th scope="col" className="px-2 text-right font-semibold">Meld</th>
            <th scope="col" className="px-2 text-right font-semibold">Tricks</th>
            <th scope="col" className="px-2 text-right font-semibold">Scores</th>
          </tr>
        </thead>
        <tbody>
          {([a, b] as const).map((f, team) => (
            <tr key={team}>
              <th scope="row" className="pr-2 text-left font-semibold" style={{ color: 'var(--t-text)' }}>
                {sideName(team as 0 | 1)}
                {/* Why the side scored what it did, under its name: a fifth column ran off a phone. */}
                {why(f) !== '' && <span className="block text-xs font-normal" style={{ color: 'var(--t-text-muted)' }}>{why(f)}</span>}
              </th>
              <td className="px-2 text-right" style={{ fontFamily: 'JetBrains Mono, monospace' }}>{f.meld ?? 0}</td>
              <td className="px-2 text-right" style={{ fontFamily: 'JetBrains Mono, monospace' }}>{unplayed ? '—' : (f.trickPoints ?? 0)}</td>
              <td className="px-2 text-right font-bold" style={{ fontFamily: 'JetBrains Mono, monospace', color: (f.points ?? 0) < 0 ? '#e06666' : 'var(--t-text)' }}>
                {formatScore(f.points ?? 0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
