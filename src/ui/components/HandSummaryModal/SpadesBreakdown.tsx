// Spades hand-summary breakdown: one line per partnership — the team bid/took
// and made/set, any nil result, and the running sandbag count (from
// MatchState.aux, the cross-hand accumulator). Reads the per-seat breakdown
// blob written by spadesPartnershipPayoff.

import { CROSS_TABLE, type HandScoreResult, type MatchState } from '../../../core/types.js';
import { Row } from './primitives.js';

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

/** The sheet's own columns at Spades: each side's bid, what it took (red when set) and its bags. */
export function SpadesColumns({ result, match }: Omit<SpadesBreakdownProps, 'playerNames'>) {
  const bags = (match.aux as { readonly bags?: readonly number[] } | undefined)?.bags;
  const sides = CROSS_TABLE.map(([a]) => (result.breakdown[a] ?? {}) as SpadesSeatBd);
  return (
    <>
      <Row label="bid" values={sides.map((bd) => String(bd.teamBid ?? 0))} />
      <Row
        label="took"
        // The engine's nil-aware made/set flag, not teamTricks >= teamBid: teamTricks counts a nil
        // bidder's tricks too, so the naive compare calls a set-with-failed-nil hand "made".
        values={sides.map((bd) => ({ text: String(bd.teamTricks ?? 0), color: (bd.teamMade ?? (bd.teamTricks ?? 0) >= (bd.teamBid ?? 0)) ? 'var(--t-gold-bright)' : 'var(--t-red)', sub: (bd.teamMade ?? (bd.teamTricks ?? 0) >= (bd.teamBid ?? 0)) ? 'made' : 'set' }))}
        bold
      />
      {bags !== undefined && <Row label="bags" values={CROSS_TABLE.map((_, i) => String(bags[i] ?? 0))} />}
    </>
  );
}

/** A nil is a player's own bet inside the side's hand: said in a sentence under the sheet. */
export function SpadesBreakdown({ result, playerNames }: Omit<SpadesBreakdownProps, 'match'>) {
  const nils = CROSS_TABLE.flatMap(([a, b]) => [a, b])
    .filter((s) => (result.breakdown[s] as SpadesSeatBd | undefined)?.nil)
    .map((s) => {
      const bd = result.breakdown[s] as SpadesSeatBd | undefined;
      const ok = (bd?.nilBonus ?? 0) > 0;
      const blind = bd?.blindNil === true;
      const who = playerNames[s];
      return `${who === 'You' ? 'Your' : `${who}'s`} ${blind ? 'blind nil' : 'nil'} ${ok ? 'held' : 'failed'}: ${ok ? '+' : '−'}${blind ? 200 : 100}.`;
    });
  if (nils.length === 0) return null;
  return <p className="t-sum-note">{nils.join(' ')}</p>;
}
