// Spades hand-summary breakdown: one line per partnership — the team bid/took
// and made/set, any nil result, and the running sandbag count (from
// MatchState.aux, the cross-hand accumulator). Reads the per-seat breakdown
// blob written by spadesPartnershipPayoff.

import { CROSS_TABLE, type HandScoreResult, type MatchState } from '../../../core/types.js';

interface SpadesBreakdownProps {
  readonly result: HandScoreResult;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
}

type SpadesSeatBd = {
  readonly teamBid?: number;
  readonly teamTricks?: number;
  readonly teamMade?: boolean;
  readonly nil?: boolean;
  readonly nilBonus?: number;
  readonly blindNil?: boolean;
};

export function SpadesBreakdown({ result, match, playerNames }: SpadesBreakdownProps) {
  const bags = (match.aux as { readonly bags?: readonly number[] } | undefined)?.bags;

  return (
    <div
      className="mb-3 flex flex-col items-center gap-1 text-sm"
      style={{ color: 'var(--t-gold-mid)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}
    >
      {/* Team 0 = seats 0 & 2, team 1 = seats 1 & 3: the only pairing supported. */}
      {CROSS_TABLE.map(([a, b], teamIdx) => {
        const bd = (result.breakdown[a] ?? {}) as SpadesSeatBd;
        const teamBid = bd.teamBid ?? 0;
        const teamTricks = bd.teamTricks ?? 0;
        // Read the engine's nil-aware made/set flag rather than recomputing
        // teamTricks >= teamBid: teamTricks is TOTAL team tricks (incl. a nil
        // bidder's), so the naive compare mislabels a set-with-failed-nil hand
        // as "made". teamMade uses contract tricks only (nil tricks excluded).
        const made = bd.teamMade ?? teamTricks >= teamBid;
        const nils = [a, b]
          .filter((s) => (result.breakdown[s] as SpadesSeatBd | undefined)?.nil)
          .map((s) => {
            const ok = ((result.breakdown[s] as SpadesSeatBd | undefined)?.nilBonus ?? 0) > 0;
            const blind = (result.breakdown[s] as SpadesSeatBd | undefined)?.blindNil === true;
            return `${playerNames[s]} ${blind ? 'blind nil' : 'nil'} ${ok ? '✓ +' : '✗ −'}${blind ? 200 : 100}`;
          });
        const bagCount = bags?.[teamIdx];
        const parts = [
          `${playerNames[a]} & ${playerNames[b]}: bid ${teamBid}, took ${teamTricks} — ${made ? 'made' : 'set'}`,
          ...nils,
          ...(bagCount != null ? [`${bagCount} bag${bagCount === 1 ? '' : 's'}`] : []),
        ];
        return <div key={teamIdx}>{parts.join(' · ')}</div>;
      })}
    </div>
  );
}
