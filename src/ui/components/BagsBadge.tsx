// Spades' live sandbag counter (ROADMAP 7): the running per-team overtrick
// count from `MatchState.aux.bags` (the engine's cross-hand accumulator),
// with the threshold at which the next penalty lands. The hand summary
// already shows the count after each hand; this keeps it in view during play.

import { SPADES_BAG_PENALTY, SPADES_BAG_THRESHOLD } from '../../modules/scoring.js';
import type { Partnerships } from '../../core/types.js';

interface BagsBadgeProps {
  /** Per-team bag counts, in `partnerships` order. */
  readonly bags: readonly [number, number];
  readonly partnerships: Partnerships;
  readonly playerNames: readonly [string, string, string, string];
}

export function BagsBadge({ bags, partnerships, playerNames }: BagsBadgeProps) {
  return (
    <div
      className="rounded-xl px-3 py-2 text-xs"
      role="group"
      aria-label="Sandbags"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.06em',
      }}
    >
      <span className="uppercase">bags</span>
      {partnerships.map(([a, b], team) => {
        const count = bags[team] ?? 0;
        // Bags are docked in tens; what is left is how close the next −100 is.
        const toPenalty = SPADES_BAG_THRESHOLD - (count % SPADES_BAG_THRESHOLD);
        return (
          <span key={team} className="ml-2" title={`${playerNames[a]} & ${playerNames[b]}: ${count} bag${count === 1 ? '' : 's'}, ${toPenalty} more cost ${SPADES_BAG_PENALTY}`}>
            <span style={{ color: 'var(--t-text-muted)' }}>{playerNames[a]}&{playerNames[b]}</span>
            <span className="ml-1" style={{ color: toPenalty <= 2 ? 'var(--t-red)' : 'var(--t-text)', fontFamily: 'JetBrains Mono, monospace' }}>
              {count}
            </span>
          </span>
        );
      })}
      <span className="ml-2 italic" style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}>
        ({SPADES_BAG_THRESHOLD} = −{SPADES_BAG_PENALTY})
      </span>
    </div>
  );
}
