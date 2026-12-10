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
      className="rounded-xl p-3"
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
            letterSpacing: '0.08em',
          }}
        >
          tricks
        </div>
        <TrumpReadout trump={state.trump} />
      </div>
      {/* One row a seat: tricks this hand (the number that matters now) and the
          match score, each under its own heading so a bare number is never a guess. */}
      <table className="w-full text-sm" style={{ fontFamily: 'Outfit, sans-serif' }}>
        <thead>
          <tr className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
            <th className="text-left font-normal"><span className="sr-only">Player</span></th>
            <th className="px-2 text-right font-normal">Tricks</th>
            <th className="text-right font-normal">Score</th>
          </tr>
        </thead>
        <tbody>
          {seats.map((seat) => (
            <tr key={seat}>
              <td
                className="py-0.5 text-lg"
                style={{
                  fontFamily: 'Cormorant Garamond, serif',
                  fontStyle: 'italic',
                  color: playerNames[seat] === 'You' ? 'var(--t-text)' : 'var(--t-text-3)',
                }}
              >
                {playerNames[seat]}
              </td>
              <td className="px-2 text-right text-lg font-bold" style={{ color: tricks[seat] > 0 ? 'var(--t-gold-bright)' : 'var(--t-text)' }}>
                {/* One mark a trick: the hand's standing reads as four bars, not four digits. */}
                <span aria-hidden="true" className="mr-2 inline-flex gap-0.5 align-middle">
                  {Array.from({ length: tricks[seat] }, (_, i) => (
                    <span key={i} className="t-trick-pip inline-block h-3 w-1.5 rounded-sm" style={{ background: 'var(--t-gold)' }} />
                  ))}
                </span>
                {tricks[seat]}
              </td>
              <td className="text-right" style={{ color: 'var(--t-text-2)' }}>
                {formatScore(cumulativeScores[seat])}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrumpReadout({ trump }: { trump: Trump }) {
  return (
    <div className="flex items-center gap-1.5 text-xs" style={{ fontFamily: 'Outfit, sans-serif' }}>
      <span
        className="uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', letterSpacing: '0.06em' }}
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
          className="text-xs"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}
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
