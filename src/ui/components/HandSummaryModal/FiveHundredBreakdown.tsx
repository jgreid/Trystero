// Five Hundred hand-summary breakdown: the contract with a MADE / SET badge,
// the declaring side's tricks and score, and the defenders' trick points, from
// the per-seat breakdown that modules/fiveHundred.ts fiveHundredScoring
// writes. A thrown-in hand (everyone passed) gets a one-line note.

import type { HandScoreResult, SeatIndex, StandardSuit, Strain } from '../../../core/types.js';
import { formatScore } from '../../data/formatScore.js';
import { SUIT_COLOR, SUIT_SYM } from '../../data/cardLabels.js';

interface Props {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}

interface Fields {
  readonly passedOut?: boolean;
  readonly makers?: boolean;
  readonly declarer?: SeatIndex;
  readonly level?: number;
  readonly strain?: Strain;
  readonly teamTricks?: number;
  readonly made?: boolean;
  readonly slam?: boolean;
  readonly points?: number;
}

export function FiveHundredBreakdown({ result, playerNames }: Props) {
  const any = result.breakdown[0] as Fields | undefined;
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  if (!any || any.passedOut || any.declarer === undefined) {
    return (
      <div className="my-3 text-center text-[13px]" style={text}>
        Everyone passed: the hand is thrown in and nobody scores.
      </div>
    );
  }
  const decl = any.declarer;
  const makers = result.breakdown[decl] as Fields;
  const defender = result.breakdown[((decl + 1) % 4) as SeatIndex] as Fields;
  const strain = makers.strain ?? 'notrump';
  const glyph = strain === 'notrump' ? 'NT' : SUIT_SYM[strain];
  const color = strain === 'notrump' ? 'var(--t-gold-bright)' : SUIT_COLOR[strain as StandardSuit];
  const made = makers.made === true;
  return (
    <div className="my-3 flex flex-col items-center gap-1">
      <div className="flex items-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--t-text)' }}>
          {makers.level}
          <span style={{ color }}>{glyph}</span>
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-xs font-bold uppercase tracking-widest"
          style={{ background: made ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: made ? '#6cc58c' : '#e06666' }}
        >
          {made ? (makers.slam ? 'slam' : 'made') : 'set'}
        </span>
        <span className="text-[13px]" style={text}>
          by {playerNames[decl]}
        </span>
      </div>
      <div className="text-[13px]" style={{ ...text, color: 'var(--t-text-fade)' }}>
        {makers.teamTricks ?? 0} of 10 tricks: declarers {formatScore(makers.points ?? 0)}, defenders{' '}
        {formatScore(defender.points ?? 0)}
      </div>
    </div>
  );
}
