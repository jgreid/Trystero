// Five Hundred hand-summary breakdown: the contract with a MADE / SET badge,
// the declaring side's tricks and score, and the defenders' trick points, from
// the per-seat breakdown that modules/fiveHundred.ts fiveHundredScoring
// writes. A thrown-in hand (everyone passed) gets a one-line note. When the
// defenders' trick points ran into the cap (they stop 10 short of the target,
// so only a made bid wins), the note says how many counted, and the summary's
// "hand" row shows what was added (`fiveHundredHandRow`), so it agrees with the
// match total.

import type { HandScoreResult, MatchState, SeatIndex, StandardSuit, Strain } from '../../../core/types.js';
import { fiveHundredCapped } from '../../../modules/fiveHundred.js';
import { formatScore } from '../../data/formatScore.js';
import { SUIT_COLOR, SUIT_SYM } from '../../data/cardLabels.js';

interface Props {
  readonly result: HandScoreResult;
  /** The match after this hand: its `aux` says what the cap held back. */
  readonly match: MatchState;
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
  readonly misere?: 'closed' | 'open';
}

/** This hand's points as they reached the match total: the scored points less anything the cap held back. */
export function fiveHundredHandRow(result: HandScoreResult, match: MatchState): readonly number[] {
  const capped = fiveHundredCapped(match.aux);
  return result.handScores.map((p, s) => p + (capped?.[s] ?? 0));
}

export function FiveHundredBreakdown({ result, match, playerNames }: Props) {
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
  const defSeat = ((decl + 1) % 4) as SeatIndex;
  const held = -(fiveHundredCapped(match.aux)?.[defSeat] ?? 0);
  return (
    <div className="my-3 flex flex-col items-center gap-1">
      <div className="flex items-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--t-text)' }}>
          {makers.misere ? (
            makers.misere === 'open' ? 'Open misère' : 'Misère'
          ) : (
            <>
              {makers.level}
              <span style={{ color }}>{glyph}</span>
            </>
          )}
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
      <div className="text-[13px]" style={{ ...text, color: 'var(--t-text-muted)' }}>
        {makers.misere ? (
          <>
            {(makers.teamTricks ?? 0) === 0 ? 'No tricks taken' : `Took ${makers.teamTricks} trick${makers.teamTricks === 1 ? '' : 's'}`}:
            declarers {formatScore(makers.points ?? 0)}; the defenders of a misère score nothing
          </>
        ) : (
          <>
            {makers.teamTricks ?? 0} of 10 tricks: declarers {formatScore(makers.points ?? 0)}, defenders{' '}
            {formatScore(defender.points ?? 0)}
          </>
        )}
      </div>
      {held > 0 && (
        <div className="text-center text-[13px]" style={{ ...text, color: 'var(--t-text-muted)' }}>
          The defenders’ trick points stop at {match.targetScore - 10}: only a made bid wins, so{' '}
          {(defender.points ?? 0) - held === 0 ? 'none of them count' : `only ${formatScore((defender.points ?? 0) - held)} counts`}.
        </div>
      )}
    </div>
  );
}
