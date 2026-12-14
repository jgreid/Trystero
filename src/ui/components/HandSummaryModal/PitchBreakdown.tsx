// Pitch hand-summary breakdown: the bid with a MADE / SET badge, then the four
// points and which side won each (High and Low with the card, Game with the
// count), from the per-seat breakdown that modules/pitch.ts pitchScoring writes.

import type { HandScoreResult, SeatIndex, StandardSuit } from '../../../core/types.js';
import { pitchBidLabel } from '../../../modules/pitch.js';
import { formatScore } from '../../data/formatScore.js';
import { SUIT_COLOR, SUIT_SYM } from '../../data/cardLabels.js';

interface Props {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}

interface Fields {
  readonly declarer?: SeatIndex;
  readonly level?: number;
  readonly made?: boolean;
  readonly high?: boolean;
  readonly low?: boolean;
  readonly jack?: boolean;
  readonly jackInPlay?: boolean;
  readonly game?: boolean;
  readonly gameCount?: number;
  readonly trump?: string | null;
  readonly highRank?: number | null;
  readonly lowRank?: number | null;
  readonly points?: number;
}

const RANK: Readonly<Record<number, string>> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rankText = (r: number | null | undefined): string => (r == null ? '' : (RANK[r] ?? String(r)));


export function PitchBreakdown({ result, playerNames }: Props) {
  const a = result.breakdown[0] as Fields | undefined;
  const b = result.breakdown[1] as Fields | undefined;
  if (!a || !b || a.declarer === undefined) return null;
  const decl = a.declarer;
  const sideName = (team: 0 | 1) => `${playerNames[team]} & ${playerNames[team + 2]}`;
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  const trump = (a.trump ?? null) as StandardSuit | null;
  const glyph = trump ? SUIT_SYM[trump] : '';
  const color = trump ? SUIT_COLOR[trump] : 'var(--t-text)';
  const made = a.made === true;
  const who = (mine: boolean | undefined, theirs: boolean | undefined) => (mine ? sideName(0) : theirs ? sideName(1) : 'nobody');
  const card = (rank: number | null | undefined) =>
    rank == null ? null : (
      <span style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', color }}>
        {rankText(rank)}
        {glyph}
      </span>
    );
  const rows: readonly { readonly label: string; readonly what: React.ReactNode; readonly to: string }[] = [
    { label: 'High', what: card(a.highRank), to: who(a.high, b.high) },
    { label: 'Low', what: card(a.lowRank), to: who(a.low, b.low) },
    { label: 'Jack', what: a.jackInPlay ? card(11) : 'not dealt', to: a.jackInPlay ? who(a.jack, b.jack) : 'nobody' },
    { label: 'Game', what: `${a.gameCount ?? 0} to ${b.gameCount ?? 0}`, to: a.game || b.game ? who(a.game, b.game) : 'tied: nobody' },
  ];
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex items-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', color: 'var(--t-text)' }}>
          {pitchBidLabel(a.level ?? 2)} <span style={{ color }}>{glyph}</span>
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-sm font-bold uppercase tracking-widest"
          style={{ background: made ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: made ? '#6cc58c' : '#e06666' }}
        >
          {made ? 'made' : 'set back'}
        </span>
        <span className="text-base" style={text}>
          bid by {playerNames[decl]}
        </span>
      </div>
      <table className="text-base" style={text} aria-label="The four points">
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row" className="pr-3 text-left font-semibold" style={{ color: 'var(--t-text)' }}>
                {r.label}
              </th>
              <td className="pr-3">{r.what}</td>
              <td style={{ color: 'var(--t-text-muted)' }}>{r.to}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="text-base" style={{ ...text, color: 'var(--t-text-muted)' }}>
        {sideName(0)} {formatScore(a.points ?? 0)}, {sideName(1)} {formatScore(b.points ?? 0)}
      </div>
    </div>
  );
}
