// The score pad (the data deep dive, 2026-12-10): one ruled row a side for a
// partnership game: who, the match score, how far that is to the target, and
// Spades' sandbags as a figure in its own column. It replaces a line of
// running text for the score, a second line for the bags, and (in Spades) a
// score column that listed four players for two scores.

import { SPADES_BAG_PENALTY, SPADES_BAG_THRESHOLD } from '../../modules/scoring.js';
import type { Partnerships, SeatIndex } from '../../core/types.js';
import { formatScore } from '../data/formatScore.js';

interface ScorePadProps {
  readonly partnerships: Partnerships;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly viewerSeat: SeatIndex;
  /** Per-side sandbags, in `partnerships` order; null for a game without them. */
  readonly bags: readonly [number, number] | null;
  /** The score the match is played to; null when it is counted in hands. */
  readonly target: number | null;
}

export function ScorePad({ partnerships, playerNames, scores, viewerSeat, bags, target }: ScorePadProps) {
  return (
    <div className="px-3" role="group" aria-label="Match score" style={{ fontFamily: 'Outfit, sans-serif' }}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
            <th className="text-left font-normal">Score{target !== null && <span> to {target}</span>}</th>
            {bags && (
              <th className="px-2 text-right font-normal">
                <span title={`${SPADES_BAG_THRESHOLD} bags cost ${SPADES_BAG_PENALTY} points`}>Bags</span>
              </th>
            )}
            <th className="text-right font-normal"><span className="sr-only">Points</span></th>
          </tr>
        </thead>
        <tbody>
          {partnerships.map((side, team) => {
            const names = side.map((s) => playerNames[s]).join(' & ');
            const score = scores[side[0]] ?? 0;
            const ours = side.includes(viewerSeat);
            const count = bags?.[team] ?? 0;
            // Bags are docked in tens; what is left is how close the next penalty is.
            const toPenalty = SPADES_BAG_THRESHOLD - (count % SPADES_BAG_THRESHOLD);
            const pct = target !== null && target > 0 ? Math.max(0, Math.min(100, (score / target) * 100)) : null;
            return (
              <tr key={team} style={{ borderTop: '1px solid var(--t-border-soft)' }}>
                <td className="relative py-1" style={{ color: ours ? 'var(--t-text)' : 'var(--t-text-3)' }}>
                  {names}
                  {pct !== null && (
                    <span aria-hidden="true" className="absolute bottom-0 left-0 block h-[3px]" style={{ width: `${pct}%`, background: ours ? 'var(--t-gold-bright)' : 'var(--t-text-2)' }} />
                  )}
                </td>
                {bags && (
                  <td className="px-2 text-right" title={`${names}: ${count} bag${count === 1 ? '' : 's'}, ${toPenalty} more cost ${SPADES_BAG_PENALTY}`} style={{ color: toPenalty <= 2 ? 'var(--t-red)' : 'var(--t-text-2)', fontWeight: 600 }}>
                    {count}
                  </td>
                )}
                <td className="text-right text-lg font-semibold" style={{ color: ours ? 'var(--t-gold-bright)' : 'var(--t-text)' }}>
                  {formatScore(score)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
