// Tricks-board scoreboard variant. Used by Whist, Oh Hell, Wizard (Sprint 2
// expands this with the bid-tension summary). Port of
// artifact/trystero.jsx:3821-3938.
//
// Sprint 1: tricks won this hand + trump indicator. No bid columns yet.

import type { HandState, SeatIndex, Trump } from '../../core/types.js';
import { IS_RED, SUIT_SYM, rankLabel } from '../data/cardLabels.js';
import { formatScore } from '../data/formatScore.js';
import { tricksWonBySeat } from '../data/tableCounts.js';

interface TricksBoardProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly cumulativeScores: readonly [number, number, number, number];
  /** The seats at the table (Ninety-Nine leaves seat 3 empty). Default all four. */
  readonly seats?: readonly SeatIndex[];
}

const ALL_SEATS: readonly SeatIndex[] = [0, 1, 2, 3];

export function TricksBoard({ state, playerNames, cumulativeScores, seats = ALL_SEATS }: TricksBoardProps) {
  const tricks = tricksWonBySeat(state);

  return (
    <div
      className="rounded-xl p-2"
      style={{
        background: 'var(--t-panel)',
        border: '1px solid rgba(201,169,97,0.28)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      <div
        className="mb-1 flex items-baseline justify-between border-b pb-1"
        style={{ borderColor: 'var(--t-border-mid)' }}
      >
        <div
          className="text-xs font-semibold uppercase tracking-widest"
          style={{
            color: 'var(--t-gold-bright)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          tricks
        </div>
        <TrumpReadout trump={state.trump} />
      </div>
      <div className="space-y-1">
        {seats.map((seat) => (
          <div key={seat} className="flex items-center justify-between rounded-sm px-1 py-0.5">
            <span
              className="text-sm"
              style={{
                fontFamily: 'Cormorant Garamond, serif',
                fontStyle: 'italic',
                color: playerNames[seat] === 'You' ? 'var(--t-text)' : 'var(--t-text-3)',
              }}
            >
              {playerNames[seat]}
            </span>
            <div className="flex items-baseline gap-3" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
              <span style={{ fontSize: '1.1rem', color: 'var(--t-text)', fontWeight: 700 }}>
                {tricks[seat]}
              </span>
              <span className="text-xs" style={{ color: 'var(--t-text-fade)' }}>
                trick{tricks[seat] === 1 ? '' : 's'}
              </span>
              <span
                className="text-[11px] uppercase tracking-widest"
                style={{ color: 'var(--t-gold-mid)' }}
              >
                {formatScore(cumulativeScores[seat])}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TrumpReadout({ trump }: { trump: Trump }) {
  return (
    <div className="flex items-center gap-1.5 text-xs" style={{ fontFamily: 'Outfit, sans-serif' }}>
      <span
        className="uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', letterSpacing: '0.14em' }}
      >
        trump
      </span>
      <span
        className="leading-none"
        style={{
          fontSize: '1.4rem',
          color: trump.suit && IS_RED[trump.suit] ? 'var(--t-red)' : 'var(--t-gold-bright)',
        }}
      >
        {trump.suit ? SUIT_SYM[trump.suit] : '—'}
      </span>
      {/* The flipped / turned card. Its suit is spelled out only when it is not
          the trump suit: Euchre's turned card before it is ordered up, or
          after it is turned down. */}
      {trump.flippedCard && (
        <span
          className="text-[10px]"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'JetBrains Mono, monospace' }}
        >
          ({rankLabel(trump.flippedCard)}
          {trump.flippedCard.suit === trump.suit ? '' : SUIT_SYM[trump.flippedCard.suit]})
        </span>
      )}
    </div>
  );
}

// Silence unused-import lint when only used as a type internally.
export type { SeatIndex };
