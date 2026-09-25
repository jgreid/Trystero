// Live peek at the Strategist's IS-MCTS top-5 candidates for whichever seat
// is currently playing. Renders nothing when the active player isn't running
// the Strategist strategy. Port of artifact/trystero.jsx:6902-7000.

import type { Reasoning } from '../../bots/strategist.js';
import type { SeatIndex } from '../../core/types.js';
import { IS_RED, SUIT_SYM } from '../data/cardLabels.js';

interface PanelProps {
  readonly reasoning: Reasoning | null;
  readonly playerName: string;
  readonly seat: SeatIndex;
}

export function StrategistReasoningPanel({ reasoning, playerName, seat }: PanelProps) {
  if (!reasoning) return null;
  const top5 = reasoning.candidates.slice(0, 5);
  if (top5.length === 0) return null;

  // V3 (artifact:6837) ranked candidates by share of total visits — gives a
  // quick sense of how peaked the search was.
  const totalVisits = reasoning.candidates.reduce((s, c) => s + c.visits, 0) || 1;

  return (
    <div
      className="rounded-xl p-3"
      style={{
        background: 'var(--t-panel)',
        border: '1px solid var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      <div className="mb-2 flex items-baseline justify-between">
        <div
          className="text-xs font-semibold uppercase tracking-widest"
          style={{
            color: 'var(--t-gold-bright)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          strategist · {playerName}
        </div>
        <div
          className="text-[10px] uppercase tracking-widest"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'JetBrains Mono, monospace' }}
        >
          seat {seat}
        </div>
      </div>
      <ol className="space-y-1">
        {top5.map((c) => {
          const chosen = c.cardId === reasoning.chosen;
          const isSpecial = c.suit === 'wizard' || c.suit === 'jester';
          const suitChar = SUIT_SYM[c.suit as keyof typeof SUIT_SYM] ?? '?';
          const cardColor = isSpecial
            ? c.suit === 'wizard'
              ? '#e9d27a'
              : 'var(--t-text-dim)'
            : IS_RED[c.suit as keyof typeof IS_RED]
              ? 'var(--t-red)'
              : 'var(--t-text)';
          const pct = Math.round((c.visits / totalVisits) * 100);
          return (
            <li
              key={c.cardId}
              className="flex items-baseline justify-between gap-2 rounded-sm px-2 py-1"
              style={{
                background: chosen ? 'var(--t-border-soft)' : 'transparent',
                fontFamily: 'JetBrains Mono, monospace',
              }}
            >
              <div className="flex items-baseline gap-2">
                <span
                  className="text-[10px] uppercase"
                  style={{ color: chosen ? 'var(--t-gold-bright)' : 'var(--t-text-fade)' }}
                >
                  {chosen ? '▶' : ' '}
                </span>
                <span style={{ color: cardColor, fontSize: '1.1rem' }}>
                  {isSpecial ? (c.suit === 'wizard' ? 'W' : 'J') : rankFor(c.rank)}
                </span>
                <span style={{ color: cardColor, fontSize: '1.1rem' }}>{suitChar}</span>
              </div>
              <div
                className="flex items-baseline gap-2 text-xs tabular-nums"
                style={{ color: 'var(--t-text-2)' }}
              >
                <span title="visits" style={{ color: 'var(--t-text-fade)' }}>
                  {c.visits}v
                </span>
                <span
                  title="share of total visits"
                  style={{ color: chosen ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}
                >
                  {pct}%
                </span>
                <span title="mean value" style={{ color: 'var(--t-gold-mid)' }}>
                  μ {c.meanValue.toFixed(2)}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      <div
        className="mt-2 border-t pt-1.5 text-center text-[9px] uppercase"
        style={{
          borderColor: 'var(--t-border-soft)',
          color: 'var(--t-text-fader)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.2em',
        }}
      >
        visits · share · mean value
      </div>
    </div>
  );
}

function rankFor(rank: number): string {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}
