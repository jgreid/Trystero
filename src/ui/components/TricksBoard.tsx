// The score column's table for trick-count games (Whist, Oh Hell, Wizard,
// Spades): one row a seat, the match score, and this hand's bid and tricks.
//
// Each number once (docs/DESIGN_ETHOS.md): where the seats on the felt carry
// the bid and the tricks (`atSeats`), the wide column shows the score alone
// and those cells are `t-at-seat`; the Ledger look turns that round (figures
// in the table, names on the felt), and a phone's score sheet shows it all.
// Trump is the goal bar's to say; only a turned card that is not trump's own
// mark is named here.

import type { CSSProperties } from 'react';
import type { HandState, SeatIndex } from '../../core/types.js';
import { IS_RED, SUIT_SYM, rankLabel } from '../data/cardLabels.js';
import { formatScore } from '../data/formatScore.js';
import { tricksWonBySeat } from '../data/tableCounts.js';

interface TricksBoardProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly cumulativeScores: readonly [number, number, number, number];
  /** The seats at the table (Ninety-Nine leaves seat 3 empty). Default all four. */
  readonly seats?: readonly SeatIndex[];
  /** The seats on the felt show each bid and trick count (every game but plain partnership tricks). */
  readonly atSeats?: boolean;
  /** The game has per-seat bids: a Bid column. A hidden bid reads "?". */
  readonly viewerSeat?: SeatIndex;
  readonly bids?: boolean;
  /** The match score a seat: off for a partnership game, whose score pad has one row a side. */
  readonly score?: boolean;
}

const ALL_SEATS: readonly SeatIndex[] = [0, 1, 2, 3];

export function TricksBoard({ state, playerNames, cumulativeScores, seats = ALL_SEATS, atSeats = false, bids = false, viewerSeat = 0, score = true }: TricksBoardProps) {
  const tricks = tricksWonBySeat(state);
  const dup = atSeats ? ' t-at-seat' : '';
  const bidOf = (seat: SeatIndex): string => {
    const b = state.bids[seat] ?? null;
    if (state.hiddenBids?.[seat] === true && seat !== viewerSeat) return '?';
    return b === null ? '–' : String(b);
  };

  return (
    <div
      // With its figures at the seats and the score on the pad, only names are left: the panel stands down where the seats speak.
      // Partners count together on the goal bar: each seat's share is the first panel a tight column drops (TrickLog).
      className={`t-scores rounded-xl px-3 py-2${atSeats && !score ? ' t-all-at-seat' : ''}${!atSeats && !score ? ' t-tight-hide' : ''}`}
      style={{
        background: 'var(--t-panel)',
        border: '1px solid rgba(201,169,97,0.28)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      {/* One row a seat: tricks this hand (the number that matters now) and the
          match score, each under its own heading so a bare number is never a guess. */}
      <table className="w-full text-sm" style={{ fontFamily: 'Outfit, sans-serif' }}>
        <thead>
          <tr className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
            <th className="text-left font-normal">
              <span className="sr-only">Player</span>
              {/* Trump is the goal bar's; a turned card is named here, on the headings' line. */}
              {state.trump.flippedCard && (
                <>
                  Turned card {rankLabel(state.trump.flippedCard)}
                  <span style={{ color: IS_RED[state.trump.flippedCard.suit] ? 'var(--t-red)' : 'var(--t-text)' }}>{SUIT_SYM[state.trump.flippedCard.suit]}</span>
                </>
              )}
            </th>
            {bids && <th className={`t-col-bid px-2 text-right font-normal${dup}`}>Bid</th>}
            <th className={`px-2 text-right font-normal${dup}`}>Tricks</th>
            {score && <th className="t-col-score text-right font-normal">Score</th>}
          </tr>
        </thead>
        <tbody>
          {seats.map((seat) => (
            <tr key={seat}>
              <td
                className="leading-tight"
                style={{
                  fontFamily: 'Cormorant Garamond, serif',
                  fontStyle: 'italic',
                  color: playerNames[seat] === 'You' ? 'var(--t-text)' : 'var(--t-text-3)',
                }}
              >
                {playerNames[seat]}
              </td>
              {bids && <td className={`t-col-bid px-2 text-right leading-tight${dup}`}>{bidOf(seat)}</td>}
              <td className={`px-2 text-right font-bold leading-tight${dup}`} style={{ color: tricks[seat] > 0 ? 'var(--t-gold-bright)' : 'var(--t-text)' }}>
                {/* One mark a trick: the hand's standing reads as four bars, not four digits. */}
                {/* Ledger rules a dimension line under the marks, as long as the bid: the tricks are read against it (looks.css). */}
                <span aria-hidden="true" className="t-dim mr-2 inline-flex gap-0.5 align-middle" style={typeof state.bids[seat] === 'number' && (state.hiddenBids?.[seat] !== true || seat === viewerSeat) ? ({ '--bid': state.bids[seat] } as CSSProperties) : undefined}>
                  {Array.from({ length: tricks[seat] }, (_, i) => (
                    <span key={i} className="t-trick-pip inline-block h-3 w-1.5 rounded-sm" style={{ background: 'var(--t-gold)' }} />
                  ))}
                </span>
                {tricks[seat]}
              </td>
              {score && (
                <td className="t-col-score text-right" style={{ color: 'var(--t-text-2)' }}>
                  {formatScore(cumulativeScores[seat])}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
